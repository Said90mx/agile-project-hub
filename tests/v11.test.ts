import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/domain/seed';
import {
  assignToSprint, closeSprint, createItem, createProject, createSprint, dodImpact, emptyState, moveItem,
  reviewDod, sprintPendingItems, startSprint, toggleDod, updateItem, updateProject,
} from '../src/domain/ops';
import { addDays, todayStr } from '../src/domain/dates';
import { computeBurndown } from '../src/domain/burndown';
import { applyImport, buildExport, summarizeImport, validateImport } from '../src/domain/exchange';
import { loadState, migrate, STORAGE_KEY } from '../src/domain/storage';
import type { AppState, BacklogItem, Result } from '../src/domain/types';

const ok = (r: Result): AppState => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.state; };
const item = { title: 'Tarea', description: '', priority: 'must' as const, storyPoints: 3, dueDate: null as string | null };

function proj(dod = ['A', 'B']) {
  let s = emptyState();
  const r = createProject(s, { name: 'P1', description: '', productGoal: 'Meta', wipLimit: 3, dod });
  s = ok(r);
  return { s, pid: (r as { id: string }).id };
}
function withSprint() {
  let { s, pid } = proj();
  s = ok(createSprint(s, pid, { name: 'S1', goal: 'g', startDate: '2026-12-01', endDate: '2026-12-14' }));
  return { s, pid, sid: s.sprints[0].id };
}
function finish(s: AppState, id: string): AppState {
  s = ok(moveItem(s, id, 'inprogress'));
  for (const d of s.projects[0].dod) s = ok(toggleDod(s, id, d.id));
  return ok(moveItem(s, id, 'done'));
}

describe('V1.1 #1 fecha compromiso dentro del sprint', () => {
  it('rechaza asignar una actividad cuya fecha está fuera del sprint', () => {
    let { s, pid, sid } = withSprint();
    s = ok(createItem(s, pid, { ...item, dueDate: '2026-12-20' }));
    const r = assignToSprint(s, s.items[0].id, sid);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors._).toMatch(/dentro de «S1»/);
    s = ok(createItem(s, pid, { ...item, dueDate: '2026-11-30' }));
    expect(assignToSprint(s, s.items[1].id, sid).ok).toBe(false);
  });
  it('acepta fechas en los extremos del sprint y sin fecha', () => {
    let { s, pid, sid } = withSprint();
    for (const d of ['2026-12-01', '2026-12-14', null]) s = ok(createItem(s, pid, { ...item, title: String(d), dueDate: d }));
    for (const i of s.items) s = ok(assignToSprint(s, i.id, sid));
    expect(s.items.every((i) => i.sprintId === sid)).toBe(true);
  });
  it('rechaza editar la fecha fuera del sprint al que ya pertenece', () => {
    let { s, pid, sid } = withSprint();
    s = ok(createItem(s, pid, item));
    s = ok(assignToSprint(s, s.items[0].id, sid));
    const r = updateItem(s, s.items[0].id, { ...item, dueDate: '2027-01-01' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.dueDate).toMatch(/dentro de «S1»/);
    expect(updateItem(s, s.items[0].id, { ...item, dueDate: '2026-12-05' }).ok).toBe(true);
  });
  it('no permite acortar el sprint dejando fuera fechas compromiso asignadas', () => {
    let { s, pid, sid } = withSprint();
    s = ok(createItem(s, pid, { ...item, dueDate: '2026-12-12' }));
    s = ok(assignToSprint(s, s.items[0].id, sid));
    const r = (end: string) => import('../src/domain/ops').then((m) => m.updateSprint(s, sid, { name: 'S1', goal: 'g', startDate: '2026-12-01', endDate: end }));
    return Promise.all([r('2026-12-10'), r('2026-12-13')]).then(([bad, good]) => { expect(bad.ok).toBe(false); expect(good.ok).toBe(true); });
  });
});

describe('V1.1 #2 cambios de DoD y actividades terminadas', () => {
  it('guarda evidencia de los criterios vigentes al cerrar', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    s = finish(s, s.items[0].id);
    const ev = s.items[0].dodEvidence;
    expect(ev).toHaveLength(1);
    expect(ev[0].kind).toBe('closed');
    expect(ev[0].criteria.map((c) => [c.text, c.checked])).toEqual([['A', true], ['B', true]]);
  });
  it('agregar un criterio exige confirmación y NO reabre la actividad', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    s = finish(s, s.items[0].id);
    const p = s.projects[0];
    const newDod = [...p.dod, { id: 'nuevo', text: 'Seguridad revisada' }];
    const imp = dodImpact(s, pid, newDod);
    expect(imp.affected).toHaveLength(1);
    expect(imp.added[0].text).toBe('Seguridad revisada');
    const input = { name: p.name, description: '', productGoal: p.productGoal, wipLimit: 3, dod: newDod };
    const blocked = updateProject(s, pid, input);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.errors.dodImpact).toBe('1');
    expect(s.projects[0].dod).toHaveLength(2); // nada cambió
    s = ok(updateProject(s, pid, input, { confirmDodImpact: true }));
    const it = s.items[0];
    expect(it.status).toBe('done'); // sigue Done: sin reapertura silenciosa
    expect(it.dodReview?.needsCheck).toEqual(['nuevo']);
    expect(it.dodChecked).not.toContain('nuevo');
    expect(it.dodEvidence[0].criteria).toHaveLength(2); // la evidencia al cierre se conserva intacta
  });
  it('modificar texto afecta; quitar o cambiar solo el nombre del proyecto no', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    s = finish(s, s.items[0].id);
    const p = s.projects[0];
    expect(dodImpact(s, pid, [p.dod[0], { ...p.dod[1], text: 'B (más estricto)' }]).affected).toHaveLength(1);
    expect(dodImpact(s, pid, [p.dod[0]]).affected).toHaveLength(0);
    expect(dodImpact(s, pid, p.dod).affected).toHaveLength(0);
    const r = updateProject(s, pid, { name: 'Otro', description: '', productGoal: p.productGoal, wipLimit: 3, dod: p.dod });
    expect(r.ok).toBe(true);
  });
  it('no se pueden alterar criterios de una actividad Done con toggleDod', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    s = finish(s, s.items[0].id);
    expect(toggleDod(s, s.items[0].id, s.projects[0].dod[0].id).ok).toBe(false);
  });
  function pendingReview() {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    s = finish(s, s.items[0].id);
    const p = s.projects[0];
    s = ok(updateProject(s, pid, { name: p.name, description: '', productGoal: p.productGoal, wipLimit: 3, dod: [...p.dod, { id: 'nuevo', text: 'Nuevo' }] }, { confirmDodImpact: true }));
    return { s, id: s.items[0].id };
  }
  it('revisión: exige nota y confirmar cada criterio; deja evidencia y mantiene Done', () => {
    const { s, id } = pendingReview();
    expect(reviewDod(s, id, { outcome: 'compliant', checkedIds: ['nuevo'], note: ' ' }).ok).toBe(false);
    expect(reviewDod(s, id, { outcome: 'compliant', checkedIds: [], note: 'ok' }).ok).toBe(false);
    const done = ok(reviewDod(s, id, { outcome: 'compliant', checkedIds: ['nuevo'], note: 'Verificado con el PO' }));
    expect(done.items[0]).toMatchObject({ status: 'done', dodReview: null });
    expect(done.items[0].dodEvidence.map((e) => e.kind)).toEqual(['closed', 'review-compliant']);
    expect(done.items[0].dodChecked).toContain('nuevo');
  });
  it('revisión: reabrir es explícito, queda en historial y en la evidencia', () => {
    const { s, id } = pendingReview();
    const r = ok(reviewDod(s, id, { outcome: 'reopen', checkedIds: [], note: 'No cumple seguridad' }));
    expect(r.items[0]).toMatchObject({ status: 'todo', dodReview: null });
    expect(r.items[0].dodEvidence.map((e) => e.kind)).toEqual(['closed', 'review-reopened']);
    expect(r.items[0].history.slice(-1)[0]?.note).toMatch(/Reabierta tras revisión de DoD/);
  });
  it('sin revisión pendiente no se puede revisar', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    expect(reviewDod(s, s.items[0].id, { outcome: 'compliant', checkedIds: [], note: 'x' }).ok).toBe(false);
  });
});

describe('V1.1 #3 cierre de sprint con confirmación', () => {
  function active() {
    let { s, pid, sid } = withSprint();
    for (const t of ['A', 'B', 'C']) s = ok(createItem(s, pid, { ...item, title: t }));
    for (const i of s.items) s = ok(assignToSprint(s, i.id, sid));
    s = ok(startSprint(s, sid));
    s = finish(s, s.items[0].id);
    s = ok(moveItem(s, s.items[1].id, 'inprogress'));
    return { s, sid };
  }
  it('lista las pendientes y no cierra sin confirmación', () => {
    const { s, sid } = active();
    expect(sprintPendingItems(s, sid).map((i) => i.title)).toEqual(['B', 'C']);
    const r = closeSprint(s, sid);
    expect(r.ok).toBe(false);
    expect(s.sprints[0].state).toBe('active');
    expect(s.items.filter((i) => i.sprintId === sid)).toHaveLength(3);
  });
  it('al confirmar, regresa las pendientes registrando el historial y conserva lo terminado', () => {
    const { s, sid } = active();
    const c = ok(closeSprint(s, sid, true));
    expect(c.sprints[0]).toMatchObject({ state: 'closed' });
    expect(c.sprints[0].closedAt).toBeTruthy();
    expect(c.items[0]).toMatchObject({ status: 'done', sprintId: sid });
    expect(c.items[1]).toMatchObject({ status: 'todo', sprintId: null });
    expect(c.items[1].history.some((h) => h.field === 'sprint' && h.from === sid && h.to === null)).toBe(true);
    expect(c.items[1].history.some((h) => h.field === 'status' && h.from === 'inprogress' && h.to === 'todo')).toBe(true);
  });
  it('sin pendientes cierra normalmente', () => {
    let { s, pid, sid } = withSprint();
    s = ok(createItem(s, pid, item));
    s = ok(assignToSprint(s, s.items[0].id, sid));
    s = ok(startSprint(s, sid));
    s = finish(s, s.items[0].id);
    expect(closeSprint(s, sid).ok).toBe(true);
  });
});

describe('V1.1 #6 historial de estado y prioridad', () => {
  it('registra creación, cambios de estado y de prioridad con fecha', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    const id = s.items[0].id;
    s = ok(moveItem(s, id, 'inprogress'));
    s = ok(updateItem(s, id, { ...item, priority: 'should' }));
    const h = s.items[0].history;
    expect(h.map((x) => [x.field, x.from, x.to])).toEqual([
      ['status', null, 'todo'], ['priority', null, 'must'], ['status', 'todo', 'inprogress'], ['priority', 'must', 'should'],
    ]);
    expect(h.every((x) => !Number.isNaN(Date.parse(x.at)))).toBe(true);
  });
  it('no registra nada si no hay cambio', () => {
    let { s, pid } = proj();
    s = ok(createItem(s, pid, item));
    const before = s.items[0].history.length;
    s = ok(updateItem(s, s.items[0].id, { ...item, title: 'Solo título' }));
    s = ok(moveItem(s, s.items[0].id, 'todo'));
    expect(s.items[0].history).toHaveLength(before);
  });
});

describe('V1.1 #7 burndown con datos reales', () => {
  const at = (d: string) => `${d}T12:00:00.000Z`;
  const mkItem = (id: string, pts: number, events: Partial<BacklogItem>): BacklogItem => ({
    id, projectId: 'p', title: id, description: '', priority: 'must', status: 'todo', storyPoints: pts, sprintId: 's',
    dueDate: null, dodChecked: [], pointsHistory: [{ at: at('2026-12-01'), from: null, to: pts, reason: '' }],
    history: [], dodEvidence: [], dodReview: null, createdAt: at('2026-12-01'), updatedAt: at('2026-12-01'), ...events,
  });
  const sprint = { id: 's', projectId: 'p', name: 'S', goal: 'g', startDate: '2026-12-01', endDate: '2026-12-05', state: 'active' as const, closedAt: null };
  const join = (d: string) => ({ at: at(d), field: 'sprint' as const, from: null, to: 's', note: '' });
  const done = (d: string) => ({ at: at(d), field: 'status' as const, from: 'inprogress', to: 'done', note: '' });

  it('calcula restante por día a partir del historial (incluye reestimación y trabajo agregado)', () => {
    const a = mkItem('a', 5, { history: [join('2026-12-01'), done('2026-12-03')], status: 'done' });
    const b = mkItem('b', 3, { history: [join('2026-12-01')], pointsHistory: [{ at: at('2026-12-01'), from: null, to: 3, reason: '' }, { at: at('2026-12-04'), from: 3, to: 8, reason: '' }] });
    const c = mkItem('c', 2, { history: [join('2026-12-02')] });
    const r = computeBurndown(sprint, [a, b, c], '2026-12-04');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.committed).toBe(8); // a(5) + b(3) al día de inicio
    expect(r.points.map((p) => p.remaining)).toEqual([8, 10, 5, 10, null]);
    expect(r.points[0].ideal).toBe(8);
    expect(r.points[4].ideal).toBe(0);
  });
  it('NO grafica si faltan datos históricos (no inventa nada)', () => {
    const a = mkItem('a', 5, { history: [join('2026-12-01')] });
    const legacy = mkItem('legacy', 3, {}); // en el sprint pero sin historial de asignación
    const r = computeBurndown(sprint, [a, legacy], '2026-12-03');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/no tienen historial/);
    expect(computeBurndown(sprint, [], '2026-12-03').ok).toBe(false);
  });
  it('no grafica un sprint planificado ni uno que aún no inicia', () => {
    expect(computeBurndown({ ...sprint, state: 'planned' }, [], '2026-12-03').ok).toBe(false);
    expect(computeBurndown(sprint, [mkItem('a', 1, { history: [join('2026-12-01')] })], '2026-11-20').ok).toBe(false);
  });
  it('los datos de demostración (sin historial) no generan burndown', () => {
    const seed = buildSeed('2026-11-29');
    const sp = seed.sprints.find((x) => x.state === 'active')!;
    expect(computeBurndown(sp, seed.items.filter((i) => i.projectId === sp.projectId), '2026-11-29').ok).toBe(false);
  });
  it('flujo real de la app produce un burndown consistente', () => {
    let { s, pid } = proj();
    s = ok(createSprint(s, pid, { name: 'S', goal: 'g', startDate: todayStr(), endDate: addDays(todayStr(), 5) }));
    const sid = s.sprints[0].id;
    s = ok(createItem(s, pid, item)); s = ok(createItem(s, pid, { ...item, title: 'B', storyPoints: 5 }));
    for (const i of s.items) s = ok(assignToSprint(s, i.id, sid));
    s = ok(startSprint(s, sid));
    s = finish(s, s.items[0].id);
    const r = computeBurndown(s.sprints[0], s.items, todayStr());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.committed).toBe(8); // alcance comprometido al cierre del día de inicio (3 + 5)
      expect(r.points[0].remaining).toBe(5);
    }
  });
});

describe('V1.1 #4 exportar / importar JSON', () => {
  const text = (o: unknown) => JSON.stringify(o);
  it('exporta e importa sin pérdida (todo y por proyecto)', () => {
    const seed = buildSeed('2026-11-29');
    const all = validateImport(text(buildExport(seed)), seed);
    expect(all.ok).toBe(true);
    if (all.ok) expect(applyImport(emptyState(), all.file)).toEqual(seed);
    const one = validateImport(text(buildExport(seed, 'proj-mrp')), seed);
    expect(one.ok).toBe(true);
    if (one.ok) {
      expect(one.file.data.items.every((i) => i.projectId === 'proj-mrp')).toBe(true);
      const merged = applyImport(seed, one.file);
      expect(merged.projects).toHaveLength(2);
      expect(merged.items).toHaveLength(seed.items.length);
    }
  });
  it('rechaza JSON roto, de otra aplicación y de otro formato', () => {
    expect(validateImport('{no json').ok).toBe(false);
    expect(validateImport(text({ app: 'otra', formatVersion: 1 })).ok).toBe(false);
    expect(validateImport(text({ app: 'agile-project-hub', formatVersion: 99, scope: 'all', data: {} })).ok).toBe(false);
    expect(validateImport('[]').ok).toBe(false);
  });
  it('detecta errores estructurales y referenciales con mensajes claros', () => {
    const seed = buildSeed('2026-11-29');
    const bad = JSON.parse(text(buildExport(seed)));
    bad.data.items[0].priority = 'urgente';
    bad.data.items[1].sprintId = 'no-existe';
    bad.data.items[2].storyPoints = 4;
    bad.data.items[3].projectId = 'fantasma';
    bad.data.sprints[0].startDate = '2026-02-31';
    bad.data.projects[0].wipLimit = 0;
    const r = validateImport(text(bad), seed);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const t = r.errors.join(' | ');
      for (const piece of ['prioridad MoSCoW inválida', 'sprint inexistente', 'fuera de la escala', 'proyecto inexistente', 'fechas inválidas', 'WIP inválido'])
        expect(t).toContain(piece);
    }
  });
  it('detecta fecha compromiso fuera de sprint, ids duplicados, doble sprint activo y exceso de WIP', () => {
    const seed = buildSeed('2026-11-29');
    const bad = JSON.parse(text(buildExport(seed)));
    bad.data.items[3].dueDate = '2099-01-01'; // it-4 está en sp-2
    bad.data.items[1].id = bad.data.items[0].id;
    bad.data.sprints[2].state = 'active';
    bad.data.projects[0].wipLimit = 1; // hay 2 In Progress
    const r = validateImport(text(bad), seed);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const t = r.errors.join(' | ');
      expect(t).toContain('fuera de su sprint');
      expect(t).toContain('id duplicado');
      expect(t).toContain('más de un sprint activo');
      expect(t).toContain('excede su límite WIP');
    }
  });
  it('importar un proyecto con nombre o ids que chocan con otro proyecto existente se rechaza', () => {
    const seed = buildSeed('2026-11-29');
    const f = JSON.parse(text(buildExport(seed, 'proj-mrp')));
    f.data.projects[0].id = 'otro-id';
    f.data.items.forEach((i: { projectId: string }) => { i.projectId = 'otro-id'; });
    f.data.sprints.forEach((x: { projectId: string }) => { x.projectId = 'otro-id'; });
    f.data.projects[0].name = 'Portal de Proveedores — Exploración';
    const r = validateImport(text(f), seed);
    expect(r.ok).toBe(false);
  });
  it('resume qué se reemplaza', () => {
    const seed = buildSeed('2026-11-29');
    const all = validateImport(text(buildExport(seed)), seed);
    if (!all.ok) throw new Error('debía ser válido');
    expect(summarizeImport(all.file, seed)).toMatchObject({ replacesAll: true, projects: 2 });
    const one = validateImport(text(buildExport(seed, 'proj-onb')), seed);
    if (!one.ok) throw new Error('debía ser válido');
    expect(summarizeImport(one.file, seed).replacing).toEqual(['Portal de Proveedores — Exploración']);
  });
});

describe('V1.1 migración de datos guardados por la V1.0', () => {
  it('migra el esquema 1 → 2 sin inventar historial', () => {
    const v1 = JSON.parse(JSON.stringify(buildSeed('2026-11-29')));
    v1.version = 1;
    v1.items.forEach((i: Record<string, unknown>) => { delete i.history; delete i.dodEvidence; delete i.dodReview; });
    v1.sprints.forEach((x: Record<string, unknown>) => { delete x.closedAt; });
    const store = { getItem: (k: string) => (k === STORAGE_KEY ? JSON.stringify(v1) : null) };
    const loaded = loadState(store)!;
    expect(loaded.version).toBe(2);
    expect(loaded.items.every((i) => i.history.length === 0 && i.dodEvidence.length === 0 && i.dodReview === null)).toBe(true);
    expect(loaded.sprints.every((x) => x.closedAt === null)).toBe(true);
    expect(loaded.items).toHaveLength(buildSeed('2026-11-29').items.length);
  });
  it('migrate ignora basura', () => { expect(migrate(null)).toBeNull(); expect(migrate({ version: 7 })).toEqual({ version: 7 }); });
});

// ── V1.2: datos de demostración ──
describe('V1.2: datos de demostración restaurables', () => {
  it('buildSeed es determinista, válido y ficticio', async () => {
    const { buildSeed } = await import('../src/domain/seed');
    const a = buildSeed('2026-03-10'), b = buildSeed('2026-03-10');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.projects.length).toBe(2);
    expect(JSON.stringify(a)).toContain('ficticia');
    expect(JSON.stringify(a)).not.toMatch(/honeywell|uveg/i);
  });
});

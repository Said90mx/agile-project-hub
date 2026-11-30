import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/domain/seed';
import {
  assignToSprint, closeSprint, createItem, createProject, createSprint, deleteProject, deleteSprint,
  emptyState, moveItem, reestimate, startSprint, toggleDod, updateItem, updateProject,
} from '../src/domain/ops';
import { itemDaysOverdue, projectMetrics, sprintTiming } from '../src/domain/metrics';
import { isValidDate, addDays, diffDays } from '../src/domain/dates';
import { isAppState, loadState, saveState, STORAGE_KEY } from '../src/domain/storage';
import type { AppState, Result } from '../src/domain/types';

const TODAY = '2026-11-29';
const ok = (r: Result): AppState => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.state; };
const item = { title: 'Tarea', description: '', priority: 'must' as const, storyPoints: 3, dueDate: null };

function base() {
  let s = emptyState();
  const r = createProject(s, { name: 'P1', description: '', productGoal: 'Meta', wipLimit: 2, dod: ['A', 'B'] });
  s = ok(r);
  return { s, pid: (r as { id: string }).id };
}

describe('dates', () => {
  it('valida fechas reales', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('')).toBe(false);
    expect(isValidDate('29/11/2026')).toBe(false);
  });
  it('diffDays y addDays son consistentes', () => {
    expect(diffDays('2026-11-29', '2026-12-03')).toBe(4);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(diffDays('2026-12-03', '2026-11-29')).toBe(-4);
  });
});

describe('R01 campos obligatorios', () => {
  it('rechaza proyecto vacío o solo espacios', () => {
    const r = createProject(emptyState(), { name: '   ', description: '', productGoal: '', wipLimit: 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.errors.name).toBeTruthy(); expect(r.errors.productGoal).toBeTruthy(); }
  });
  it('rechaza nombre duplicado (sin distinguir mayúsculas)', () => {
    const { s } = base();
    expect(createProject(s, { name: ' p1 ', description: '', productGoal: 'x', wipLimit: 3 }).ok).toBe(false);
  });
  it('rechaza actividad sin título', () => {
    const { s, pid } = base();
    const r = createItem(s, pid, { ...item, title: '  ' });
    expect(r.ok).toBe(false);
  });
  it('rechaza sprint sin nombre, objetivo o fechas', () => {
    const { s, pid } = base();
    const r = createSprint(s, pid, { name: '', goal: '', startDate: '', endDate: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['endDate', 'goal', 'name', 'startDate']);
  });
});

describe('R02 fechas, estimaciones y consistencia', () => {
  it('rechaza estimaciones fuera de la escala', () => {
    const { s, pid } = base();
    for (const bad of [0, 4, -1, 2.5, 100, NaN]) expect(createItem(s, pid, { ...item, storyPoints: bad }).ok).toBe(false);
    expect(createItem(s, pid, { ...item, storyPoints: 13 }).ok).toBe(true);
    expect(createItem(s, pid, { ...item, storyPoints: null }).ok).toBe(true);
  });
  it('rechaza fecha compromiso inválida', () => {
    const { s, pid } = base();
    expect(createItem(s, pid, { ...item, dueDate: '2026-02-31' }).ok).toBe(false);
  });
  it('rechaza sprint con fin anterior al inicio, >31 días o traslapado', () => {
    const { s, pid } = base();
    expect(createSprint(s, pid, { name: 'S', goal: 'g', startDate: '2026-12-10', endDate: '2026-12-01' }).ok).toBe(false);
    expect(createSprint(s, pid, { name: 'S', goal: 'g', startDate: '2026-12-01', endDate: '2027-02-01' }).ok).toBe(false);
    const s2 = ok(createSprint(s, pid, { name: 'S1', goal: 'g', startDate: '2026-12-01', endDate: '2026-12-14' }));
    expect(createSprint(s2, pid, { name: 'S2', goal: 'g', startDate: '2026-12-10', endDate: '2026-12-20' }).ok).toBe(false);
    expect(createSprint(s2, pid, { name: 'S2', goal: 'g', startDate: '2026-12-15', endDate: '2026-12-28' }).ok).toBe(true);
  });
  it('no permite asignar a sprint sin estimar ni Won\'t Have', () => {
    let { s, pid } = base();
    s = ok(createSprint(s, pid, { name: 'S', goal: 'g', startDate: '2026-12-01', endDate: '2026-12-14' }));
    const sid = s.sprints[0].id;
    s = ok(createItem(s, pid, { ...item, storyPoints: null }));
    expect(assignToSprint(s, s.items[0].id, sid).ok).toBe(false);
    s = ok(createItem(s, pid, { ...item, priority: 'wont' }));
    expect(assignToSprint(s, s.items[1].id, sid).ok).toBe(false);
  });
  it('no permite iniciar/terminar sin estimación', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, { ...item, storyPoints: null }));
    expect(moveItem(s, s.items[0].id, 'inprogress').ok).toBe(false);
  });
});

describe('A03 historial de estimaciones', () => {
  it('registra estimación inicial y cada cambio con motivo', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, item));
    const id = s.items[0].id;
    expect(s.items[0].pointsHistory).toHaveLength(1);
    s = ok(reestimate(s, id, 8, 'Más complejo de lo esperado'));
    s = ok(reestimate(s, id, 5, 'Se simplificó'));
    const h = s.items[0].pointsHistory;
    expect(h.map((x) => [x.from, x.to])).toEqual([[null, 3], [3, 8], [8, 5]]);
    expect(h[1].reason).toBe('Más complejo de lo esperado');
  });
  it('no agrega historial si la estimación no cambia', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, item));
    s = ok(updateItem(s, s.items[0].id, { ...item, title: 'Otro título' }));
    expect(s.items[0].pointsHistory).toHaveLength(1);
  });
});

describe('A04 cálculo de días', () => {
  it('días restantes y atraso del sprint', () => {
    const sp = { startDate: '2026-11-20', endDate: '2026-12-03' };
    expect(sprintTiming(sp, '2026-11-29')).toMatchObject({ phase: 'running', daysRemaining: 4, totalDays: 14 });
    expect(sprintTiming(sp, '2026-12-03')).toMatchObject({ phase: 'running', daysRemaining: 0 });
    expect(sprintTiming(sp, '2026-12-06')).toMatchObject({ phase: 'ended', daysOverdue: 3 });
    expect(sprintTiming(sp, '2026-11-18')).toMatchObject({ phase: 'upcoming', daysToStart: 2 });
  });
  it('atraso de actividades abiertas, no de terminadas', () => {
    const seed = buildSeed(TODAY);
    const od = (id: string) => itemDaysOverdue(seed.items.find((i) => i.id === id)!, seed.sprints, TODAY);
    expect(od('it-5')).toBe(1); // vencía ayer y está In Progress
    expect(od('it-3')).toBe(0); // vencida pero Done
    expect(od('it-4')).toBe(0); // vence en el futuro
    expect(od('it-7')).toBe(0); // sin fecha propia: usa fin del sprint (futuro)
  });
});

describe('R03 Definition of Done', () => {
  it('bloquea Done si faltan criterios y lo permite al cumplirlos', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, item));
    const id = s.items[0].id;
    s = ok(moveItem(s, id, 'inprogress'));
    const blocked = moveItem(s, id, 'done');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.errors._).toMatch(/Definition of Done/);
    const [d1, d2] = s.projects[0].dod;
    s = ok(toggleDod(s, id, d1.id));
    expect(moveItem(s, id, 'done').ok).toBe(false); // falta uno
    s = ok(toggleDod(s, id, d2.id));
    expect(moveItem(s, id, 'done').ok).toBe(true);
  });
  it('también bloquea saltar de To Do directo a Done', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, item));
    expect(moveItem(s, s.items[0].id, 'done').ok).toBe(false);
  });
  it('un proyecto sin DoD permite terminar', () => {
    let s = emptyState();
    const r = createProject(s, { name: 'X', description: '', productGoal: 'g', wipLimit: 2 });
    s = ok(r);
    s = ok(createItem(s, (r as { id: string }).id, item));
    expect(moveItem(s, s.items[0].id, 'done').ok).toBe(true);
  });
});

describe('R04 límite WIP configurable', () => {
  it('bloquea al alcanzar el límite y respeta cambios de configuración', () => {
    let { s, pid } = base(); // WIP = 2
    for (let k = 0; k < 3; k++) s = ok(createItem(s, pid, { ...item, title: 'T' + k }));
    s = ok(moveItem(s, s.items[0].id, 'inprogress'));
    s = ok(moveItem(s, s.items[1].id, 'inprogress'));
    const r = moveItem(s, s.items[2].id, 'inprogress');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors._).toMatch(/WIP/);
    const p = s.projects[0];
    s = ok(updateProject(s, pid, { name: p.name, description: '', productGoal: p.productGoal, wipLimit: 3 }));
    expect(moveItem(s, s.items[2].id, 'inprogress').ok).toBe(true);
  });
  it('no permite un límite menor que lo que ya está en curso, ni inválido', () => {
    let { s, pid } = base();
    for (let k = 0; k < 2; k++) s = ok(createItem(s, pid, { ...item, title: 'T' + k }));
    s = ok(moveItem(s, s.items[0].id, 'inprogress'));
    s = ok(moveItem(s, s.items[1].id, 'inprogress'));
    const p = s.projects[0];
    const mk = (wipLimit: number) => updateProject(s, pid, { name: p.name, description: '', productGoal: p.productGoal, wipLimit });
    expect(mk(1).ok).toBe(false);
    expect(mk(0).ok).toBe(false);
    expect(mk(1.5).ok).toBe(false);
    expect(mk(NaN).ok).toBe(false);
    expect(mk(21).ok).toBe(false);
  });
});

describe('R05 eliminación de proyectos', () => {
  it('bloquea eliminar con actividades; permite sin ellas', () => {
    let { s, pid } = base();
    s = ok(createItem(s, pid, item));
    const r = deleteProject(s, pid);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors._).toMatch(/1 actividad asociada/);
    expect(s.projects).toHaveLength(1);
    s = { ...s, items: [] };
    expect(ok(deleteProject(s, pid)).projects).toHaveLength(0);
  });
  it('el proyecto de demostración tampoco se puede eliminar', () => {
    const seed = buildSeed(TODAY);
    expect(deleteProject(seed, 'proj-mrp').ok).toBe(false);
  });
});

describe('A08 sprints', () => {
  it('flujo planificar → iniciar → cerrar devuelve lo pendiente al backlog', () => {
    let { s, pid } = base();
    s = ok(createSprint(s, pid, { name: 'S1', goal: 'g', startDate: '2026-11-25', endDate: '2026-12-08' }));
    const sid = s.sprints[0].id;
    expect(startSprint(s, sid).ok).toBe(false); // sin actividades
    s = ok(createItem(s, pid, { ...item, title: 'A' }));
    s = ok(createItem(s, pid, { ...item, title: 'B' }));
    s = ok(assignToSprint(s, s.items[0].id, sid));
    s = ok(assignToSprint(s, s.items[1].id, sid));
    s = ok(startSprint(s, sid));
    expect(s.sprints[0].state).toBe('active');
    // terminar A
    s = ok(moveItem(s, s.items[0].id, 'inprogress'));
    s = ok(toggleDod(s, s.items[0].id, s.projects[0].dod[0].id));
    s = ok(toggleDod(s, s.items[0].id, s.projects[0].dod[1].id));
    s = ok(moveItem(s, s.items[0].id, 'done'));
    // V1.1 (cambio funcional justificado): con pendientes, el cierre exige confirmación explícita.
    expect(closeSprint(s, sid).ok).toBe(false);
    s = ok(closeSprint(s, sid, true));
    expect(s.items[0]).toMatchObject({ status: 'done', sprintId: sid });
    expect(s.items[1]).toMatchObject({ status: 'todo', sprintId: null });
  });
  it('solo un sprint activo por proyecto y solo se eliminan los planificados', () => {
    let { s, pid } = base();
    s = ok(createSprint(s, pid, { name: 'S1', goal: 'g', startDate: '2026-11-25', endDate: '2026-12-08' }));
    s = ok(createSprint(s, pid, { name: 'S2', goal: 'g', startDate: '2026-12-09', endDate: '2026-12-22' }));
    s = ok(createItem(s, pid, item));
    s = ok(assignToSprint(s, s.items[0].id, s.sprints[0].id));
    s = ok(startSprint(s, s.sprints[0].id));
    s = ok(assignToSprint(s, s.items[0].id, s.sprints[1].id));
    expect(startSprint(s, s.sprints[1].id).ok).toBe(false);
    expect(deleteSprint(s, s.sprints[0].id).ok).toBe(false);
    expect(deleteSprint(s, s.sprints[1].id).ok).toBe(true);
  });
});

describe('A07 métricas', () => {
  it('calcula avance, pendientes y puntos sobre el seed (excluye Won\'t Have)', () => {
    const seed = buildSeed(TODAY);
    const items = seed.items.filter((i) => i.projectId === 'proj-mrp');
    const m = projectMetrics(items, seed.sprints, TODAY);
    expect(m.totalItems).toBe(12);
    expect(m.wontCount).toBe(1);
    expect(m.done).toBe(3);
    expect(m.pending).toBe(9);
    expect(m.pointsDone).toBe(5 + 3 + 8);
    expect(m.pointsTotal).toBe(5 + 3 + 8 + 8 + 5 + 3 + 2 + 8 + 5 + 13 + 2);
    expect(m.pctPoints).toBe(Math.round((16 / 62) * 100));
    expect(m.unestimated).toBe(1);
    expect(m.overdue).toBe(1);
  });
  it('sin actividades no divide por cero', () => {
    const m = projectMetrics([], [], TODAY);
    expect(m.pctPoints).toBe(0);
    expect(m.pctItems).toBe(0);
  });
});

describe('A09 persistencia', () => {
  const mem = () => {
    const d: Record<string, string> = {};
    return { getItem: (k: string) => d[k] ?? null, setItem: (k: string, v: string) => { d[k] = v; }, d };
  };
  it('guarda y recupera el estado completo', () => {
    const st = mem();
    const seed = buildSeed(TODAY);
    expect(saveState(seed, st)).toBe(true);
    expect(loadState(st)).toEqual(seed);
  });
  it('ignora datos corruptos o de otra forma', () => {
    const st = mem();
    st.d[STORAGE_KEY] = '{no es json';
    expect(loadState(st)).toBeNull();
    st.d[STORAGE_KEY] = JSON.stringify({ version: 1, projects: 'x' });
    expect(loadState(st)).toBeNull();
    expect(isAppState(null)).toBe(false);
  });
  it('saveState no lanza si el almacenamiento falla', () => {
    const bad = { setItem: () => { throw new Error('quota'); } };
    expect(saveState(buildSeed(TODAY), bad)).toBe(false);
  });
});

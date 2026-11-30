import type {
  AppState, BacklogItem, ChangeEntry, DodEvidence, DodItem, Errors, Priority, Project, Result, Sprint, Status,
} from './types';
import {
  validateItemInput, validateProjectInput, validateSprintInput, validateStoryPoints,
  type ItemInput, type ProjectInput, type SprintInput,
} from './validation';
import { formatDate } from './dates';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

const fail = (errors: Errors): Result => ({ ok: false, errors });
const err = (msg: string): Result => fail({ _: msg });
const nowIso = () => new Date().toISOString();

export const emptyState = (): AppState => ({ version: 2, projects: [], items: [], sprints: [] });

const findItem = (s: AppState, id: string) => s.items.find((i) => i.id === id);
const replaceItem = (s: AppState, item: BacklogItem): AppState => ({
  ...s, items: s.items.map((i) => (i.id === item.id ? item : i)),
});
const entry = (field: ChangeEntry['field'], from: string | null, to: string | null, note: string, at = nowIso()): ChangeEntry =>
  ({ at, field, from, to, note });
const dateRangeText = (sp: Sprint) => `${formatDate(sp.startDate)} → ${formatDate(sp.endDate)}`;

/** V1.1 (R02): la fecha compromiso de una actividad en sprint debe caer dentro de las fechas del sprint. */
export function dueDateSprintError(due: string | null, sp: Sprint | undefined): string | null {
  if (!due || !sp) return null;
  if (due < sp.startDate || due > sp.endDate)
    return `La fecha compromiso debe estar dentro de «${sp.name}» (${dateRangeText(sp)}).`;
  return null;
}

/* ───────────── Proyectos (A01, R01, R04, R05) ───────────── */

export function createProject(s: AppState, input: ProjectInput & { dod?: string[] }): Result {
  const errors = validateProjectInput(input, s.projects.map((p) => p.name));
  if (Object.keys(errors).length) return fail(errors);
  const dod: DodItem[] = (input.dod ?? []).map((t) => t.trim()).filter(Boolean).map((text) => ({ id: uid(), text }));
  const p: Project = {
    id: uid(), name: input.name.trim(), description: input.description.trim(),
    productGoal: input.productGoal.trim(), wipLimit: input.wipLimit, dod, createdAt: nowIso(),
  };
  return { ok: true, state: { ...s, projects: [...s.projects, p] }, id: p.id };
}

/* ── V1.1: impacto de un cambio de DoD sobre actividades ya terminadas ── */
export interface DodImpact {
  added: DodItem[];
  modified: { before: DodItem; after: DodItem }[];
  removed: DodItem[];
  affected: BacklogItem[]; // actividades Done que requerirán revisión explícita
}

export function dodImpact(s: AppState, projectId: string, newDod: DodItem[]): DodImpact {
  const cur = s.projects.find((p) => p.id === projectId);
  const old = cur?.dod ?? [];
  const norm = (d: DodItem) => ({ id: d.id, text: d.text.trim() });
  const next = newDod.map(norm);
  const added = next.filter((n) => !old.some((o) => o.id === n.id));
  const modified = next.flatMap((n) => {
    const o = old.find((x) => x.id === n.id);
    return o && o.text.trim() !== n.text ? [{ before: o, after: n }] : [];
  });
  const removed = old.filter((o) => !next.some((n) => n.id === o.id));
  const strict = added.length > 0 || modified.length > 0; // quitar criterios no invalida lo terminado
  const affected = strict ? s.items.filter((i) => i.projectId === projectId && i.status === 'done') : [];
  return { added, modified, removed, affected };
}

export function updateProject(
  s: AppState, id: string, input: ProjectInput & { dod?: DodItem[] }, opts: { confirmDodImpact?: boolean } = {},
): Result {
  const cur = s.projects.find((p) => p.id === id);
  if (!cur) return err('El proyecto no existe.');
  const errors = validateProjectInput(input, s.projects.filter((p) => p.id !== id).map((p) => p.name));
  const inProgress = s.items.filter((i) => i.projectId === id && i.status === 'inprogress').length;
  if (!errors.wipLimit && input.wipLimit < inProgress)
    errors.wipLimit = `Hay ${inProgress} actividades In Progress; el límite no puede ser menor. Mueve actividades primero.`;
  const dodList = (input.dod ?? cur.dod).map((d) => ({ id: d.id, text: d.text.trim() }));
  if (dodList.some((d) => !d.text)) errors.dod = 'Los criterios de la Definition of Done no pueden estar vacíos.';
  if (Object.keys(errors).length) return fail(errors);

  const impact = dodImpact(s, id, dodList);
  if (impact.affected.length > 0 && !opts.confirmDodImpact)
    return fail({
      _: `El cambio de DoD afecta a ${impact.affected.length} actividad(es) terminada(s); requiere confirmación explícita.`,
      dodImpact: String(impact.affected.length),
    });

  const keep = new Set(dodList.map((d) => d.id));
  const changedIds = [...impact.added.map((d) => d.id), ...impact.modified.map((m) => m.after.id)];
  const at = nowIso();
  const summary = [
    impact.added.length ? `criterios nuevos: ${impact.added.map((d) => `«${d.text}»`).join(', ')}` : '',
    impact.modified.length ? `criterios modificados: ${impact.modified.map((m) => `«${m.after.text}»`).join(', ')}` : '',
  ].filter(Boolean).join('; ');
  const affectedIds = new Set(impact.affected.map((i) => i.id));

  const updated: Project = {
    ...cur, name: input.name.trim(), description: input.description.trim(),
    productGoal: input.productGoal.trim(), wipLimit: input.wipLimit, dod: dodList,
  };
  return {
    ok: true, id,
    state: {
      ...s,
      projects: s.projects.map((p) => (p.id === id ? updated : p)),
      items: s.items.map((i) => {
        if (i.projectId !== id) return i;
        const kept = i.dodChecked.filter((c) => keep.has(c));
        if (!affectedIds.has(i.id)) return kept.length === i.dodChecked.length ? i : { ...i, dodChecked: kept };
        // Actividad Done afectada: NO se reabre; se marca pendiente de revisión y se desmarcan los criterios nuevos/modificados.
        const prev = i.dodReview?.needsCheck ?? [];
        const needsCheck = [...new Set([...prev, ...changedIds])].filter((c) => keep.has(c));
        return {
          ...i,
          dodChecked: kept.filter((c) => !changedIds.includes(c)),
          dodReview: { since: i.dodReview?.since ?? at, needsCheck, summary: i.dodReview ? `${i.dodReview.summary} | ${summary}` : summary },
          updatedAt: at,
        };
      }),
    },
  };
}

/** R05: no se puede eliminar un proyecto con actividades asociadas. */
export function deleteProject(s: AppState, id: string): Result {
  if (!s.projects.some((p) => p.id === id)) return err('El proyecto no existe.');
  const n = s.items.filter((i) => i.projectId === id).length;
  if (n > 0)
    return err(`No se puede eliminar: el proyecto tiene ${n} actividad${n === 1 ? '' : 'es'} asociada${n === 1 ? '' : 's'}. Elimínalas primero.`);
  return {
    ok: true,
    state: {
      ...s,
      projects: s.projects.filter((p) => p.id !== id),
      sprints: s.sprints.filter((sp) => sp.projectId !== id),
    },
  };
}

/* ───────────── Product Backlog (A01, A03, A06) ───────────── */

export function createItem(s: AppState, projectId: string, input: ItemInput, reason = 'Estimación inicial'): Result {
  if (!s.projects.some((p) => p.id === projectId)) return err('El proyecto no existe.');
  const errors = validateItemInput(input);
  if (Object.keys(errors).length) return fail(errors);
  const at = nowIso();
  const item: BacklogItem = {
    id: uid(), projectId, title: input.title.trim(), description: input.description.trim(),
    priority: input.priority, status: 'todo', storyPoints: input.storyPoints, sprintId: null,
    dueDate: input.dueDate, dodChecked: [],
    pointsHistory: input.storyPoints === null ? [] : [{ at, from: null, to: input.storyPoints, reason: reason.trim() || 'Estimación inicial' }],
    history: [entry('status', null, 'todo', 'Creación de la actividad', at), entry('priority', null, input.priority, 'Prioridad inicial', at)],
    dodEvidence: [], dodReview: null,
    createdAt: at, updatedAt: at,
  };
  return { ok: true, state: { ...s, items: [...s.items, item] }, id: item.id };
}

/** A03: si cambia la estimación se registra el cambio (de → a, fecha y motivo). */
export function updateItem(s: AppState, id: string, input: ItemInput, reason = ''): Result {
  const cur = findItem(s, id);
  if (!cur) return err('La actividad no existe.');
  const errors = validateItemInput(input);
  if (input.priority === 'wont' && cur.sprintId) errors.priority = "Una actividad Won't Have no puede estar en un sprint. Quítala del sprint primero.";
  if (cur.status !== 'todo' && input.storyPoints === null) errors.storyPoints = 'Una actividad en curso o terminada debe conservar su estimación.';
  if (!errors.dueDate) {
    const e = dueDateSprintError(input.dueDate, s.sprints.find((x) => x.id === cur.sprintId));
    if (e) errors.dueDate = e;
  }
  if (Object.keys(errors).length) return fail(errors);
  const at = nowIso();
  const changed = cur.storyPoints !== input.storyPoints;
  const prioChanged = cur.priority !== input.priority;
  const next: BacklogItem = {
    ...cur, title: input.title.trim(), description: input.description.trim(), priority: input.priority,
    storyPoints: input.storyPoints, dueDate: input.dueDate, updatedAt: at,
    pointsHistory: changed
      ? [...cur.pointsHistory, { at, from: cur.storyPoints, to: input.storyPoints, reason: reason.trim() || 'Sin motivo indicado' }]
      : cur.pointsHistory,
    history: prioChanged
      ? [...cur.history, entry('priority', cur.priority, input.priority, '', at)]
      : cur.history,
  };
  return { ok: true, state: replaceItem(s, next), id };
}

export function deleteItem(s: AppState, id: string): Result {
  if (!findItem(s, id)) return err('La actividad no existe.');
  return { ok: true, state: { ...s, items: s.items.filter((i) => i.id !== id) } };
}

/** Reestimación rápida (sin editar el resto de campos). */
export function reestimate(s: AppState, id: string, points: number | null, reason: string): Result {
  const cur = findItem(s, id);
  if (!cur) return err('La actividad no existe.');
  return updateItem(s, id, {
    title: cur.title, description: cur.description, priority: cur.priority, dueDate: cur.dueDate, storyPoints: points,
  }, reason);
}

/* ───────────── Tablero (A02, R03, R04) ───────────── */

export function dodMissing(project: Project, item: BacklogItem): DodItem[] {
  return project.dod.filter((d) => !item.dodChecked.includes(d.id));
}

const evidenceOf = (project: Project, checked: string[]): DodEvidence['criteria'] =>
  project.dod.map((d) => ({ id: d.id, text: d.text, checked: checked.includes(d.id) }));

export function toggleDod(s: AppState, itemId: string, dodId: string): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  const project = s.projects.find((p) => p.id === cur.projectId)!;
  if (!project.dod.some((d) => d.id === dodId)) return err('El criterio no existe.');
  const checked = cur.dodChecked.includes(dodId);
  const dodChecked = checked ? cur.dodChecked.filter((c) => c !== dodId) : [...cur.dodChecked, dodId];
  if (cur.status === 'done')
    return err(cur.dodReview
      ? 'Esta actividad está en Done y tiene una revisión de DoD pendiente; usa «Revisar DoD» para confirmarla o reabrirla.'
      : 'La actividad está en Done; muévela a otra columna antes de cambiar un criterio de la DoD.');
  return { ok: true, state: replaceItem(s, { ...cur, dodChecked, updatedAt: nowIso() }) };
}

export function moveItem(s: AppState, itemId: string, to: Status): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  if (cur.status === to) return { ok: true, state: s, id: itemId };
  const project = s.projects.find((p) => p.id === cur.projectId)!;
  if (cur.priority === 'wont') return err("Las actividades Won't Have están fuera de alcance y no pueden ejecutarse.");
  if (to !== 'todo' && cur.storyPoints === null)
    return err('Estima la actividad (story points) antes de iniciarla o terminarla.');
  if (to === 'inprogress') {
    const n = s.items.filter((i) => i.projectId === cur.projectId && i.status === 'inprogress' && i.id !== cur.id).length;
    if (n >= project.wipLimit)
      return err(`Límite WIP alcanzado (${n}/${project.wipLimit} en In Progress). Termina una actividad antes de iniciar otra.`);
  }
  if (to === 'done') {
    const missing = dodMissing(project, cur);
    if (missing.length)
      return err(`No cumple la Definition of Done. Falta: ${missing.map((m) => `«${m.text}»`).join(', ')}.`);
  }
  const at = nowIso();
  const next: BacklogItem = {
    ...cur, status: to, updatedAt: at,
    history: [...cur.history, entry('status', cur.status, to, '', at)],
    // Evidencia: criterios de la DoD vigentes en el momento del cierre.
    dodEvidence: to === 'done'
      ? [...cur.dodEvidence, { at, kind: 'closed', criteria: evidenceOf(project, cur.dodChecked), note: 'Criterios vigentes al cerrar la actividad' }]
      : cur.dodEvidence,
    dodReview: to === 'done' ? cur.dodReview : null,
  };
  return { ok: true, state: replaceItem(s, next), id: itemId };
}

/**
 * V1.1: revisión explícita de una actividad Done afectada por un cambio de DoD.
 * - compliant: el usuario confirma cada criterio nuevo/modificado; queda evidencia; sigue en Done.
 * - reopen: la actividad regresa a To Do por decisión explícita (queda en el historial).
 */
export function reviewDod(
  s: AppState, itemId: string, input: { outcome: 'compliant' | 'reopen'; checkedIds: string[]; note: string },
): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  if (cur.status !== 'done' || !cur.dodReview) return err('La actividad no tiene una revisión de DoD pendiente.');
  if (!input.note.trim()) return fail({ note: 'Escribe una nota que justifique la revisión.' });
  const project = s.projects.find((p) => p.id === cur.projectId)!;
  const at = nowIso();
  if (input.outcome === 'compliant') {
    const missing = cur.dodReview.needsCheck.filter((id) => !input.checkedIds.includes(id));
    if (missing.length)
      return fail({ _: `Confirma todos los criterios pendientes (${missing.length}) o reabre la actividad.` });
    const dodChecked = [...new Set([...cur.dodChecked, ...input.checkedIds.filter((id) => project.dod.some((d) => d.id === id))])];
    return {
      ok: true, id: itemId,
      state: replaceItem(s, {
        ...cur, dodChecked, dodReview: null, updatedAt: at,
        dodEvidence: [...cur.dodEvidence, { at, kind: 'review-compliant', criteria: evidenceOf(project, dodChecked), note: input.note.trim() }],
      }),
    };
  }
  const sp = s.sprints.find((x) => x.id === cur.sprintId);
  const leaveSprint = sp?.state === 'closed';
  return {
    ok: true, id: itemId,
    state: replaceItem(s, {
      ...cur, status: 'todo', dodReview: null, updatedAt: at, sprintId: leaveSprint ? null : cur.sprintId,
      dodEvidence: [...cur.dodEvidence, { at, kind: 'review-reopened', criteria: evidenceOf(project, cur.dodChecked), note: input.note.trim() }],
      history: [
        ...cur.history,
        entry('status', 'done', 'todo', `Reabierta tras revisión de DoD: ${input.note.trim()}`, at),
        ...(leaveSprint ? [entry('sprint', cur.sprintId, null, `Salió de «${sp!.name}» (cerrado) al reabrirse`, at)] : []),
      ],
    }),
  };
}

/* ───────────── Sprints (A08) ───────────── */

export function createSprint(s: AppState, projectId: string, input: SprintInput): Result {
  if (!s.projects.some((p) => p.id === projectId)) return err('El proyecto no existe.');
  const errors = validateSprintInput(input, s.sprints.filter((sp) => sp.projectId === projectId));
  if (Object.keys(errors).length) return fail(errors);
  const sp: Sprint = {
    id: uid(), projectId, name: input.name.trim(), goal: input.goal.trim(),
    startDate: input.startDate, endDate: input.endDate, state: 'planned', closedAt: null,
  };
  return { ok: true, state: { ...s, sprints: [...s.sprints, sp] }, id: sp.id };
}

export function updateSprint(s: AppState, id: string, input: SprintInput): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state === 'closed') return err('Un sprint cerrado no se puede editar.');
  const errors = validateSprintInput(input, s.sprints.filter((x) => x.projectId === cur.projectId && x.id !== id));
  if (!Object.keys(errors).length) {
    // V1.1: las nuevas fechas no pueden dejar fuera la fecha compromiso de actividades ya asignadas.
    const out = s.items.filter((i) => i.sprintId === id && i.dueDate && (i.dueDate < input.startDate || i.dueDate > input.endDate));
    if (out.length)
      errors.endDate = `Las nuevas fechas dejan fuera la fecha compromiso de: ${out.map((i) => `«${i.title}»`).join(', ')}. Ajusta esas fechas primero.`;
  }
  if (Object.keys(errors).length) return fail(errors);
  const next = { ...cur, name: input.name.trim(), goal: input.goal.trim(), startDate: input.startDate, endDate: input.endDate };
  return { ok: true, id, state: { ...s, sprints: s.sprints.map((x) => (x.id === id ? next : x)) } };
}

export function startSprint(s: AppState, id: string): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state !== 'planned') return err('Solo se puede iniciar un sprint planificado.');
  if (s.sprints.some((x) => x.projectId === cur.projectId && x.state === 'active'))
    return err('Ya existe un sprint activo en este proyecto. Ciérralo antes de iniciar otro.');
  if (!s.items.some((i) => i.sprintId === id)) return err('Selecciona al menos una actividad del backlog para el sprint antes de iniciarlo.');
  return { ok: true, id, state: { ...s, sprints: s.sprints.map((x) => (x.id === id ? { ...x, state: 'active' } : x)) } };
}

/** V1.1: actividades que regresarían al Product Backlog al cerrar el sprint. */
export function sprintPendingItems(s: AppState, id: string): BacklogItem[] {
  return s.items.filter((i) => i.sprintId === id && i.status !== 'done');
}

/**
 * V1.1: si hay actividades pendientes, el cierre exige confirmación explícita (`confirmReturn`)
 * del regreso de esas actividades al Product Backlog (estado To Do). Nunca es silencioso.
 */
export function closeSprint(s: AppState, id: string, confirmReturn = false): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state !== 'active') return err('Solo se puede cerrar un sprint activo.');
  const pending = sprintPendingItems(s, id);
  if (pending.length > 0 && !confirmReturn)
    return err(`El sprint tiene ${pending.length} actividad(es) pendiente(s). Confirma su regreso al Product Backlog para cerrarlo.`);
  const at = nowIso();
  return {
    ok: true, id,
    state: {
      ...s,
      sprints: s.sprints.map((x) => (x.id === id ? { ...x, state: 'closed', closedAt: at } : x)),
      items: s.items.map((i) =>
        i.sprintId === id && i.status !== 'done'
          ? {
              ...i, sprintId: null, status: 'todo' as Status, updatedAt: at,
              history: [
                ...i.history,
                ...(i.status !== 'todo' ? [entry('status', i.status, 'todo', `Regresó al Product Backlog al cerrar «${cur.name}»`, at)] : []),
                entry('sprint', id, null, `Regresó al Product Backlog al cerrar «${cur.name}»`, at),
              ],
            }
          : i),
    },
  };
}

export function deleteSprint(s: AppState, id: string): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state !== 'planned') return err('Solo se pueden eliminar sprints planificados.');
  const at = nowIso();
  return {
    ok: true,
    state: {
      ...s,
      sprints: s.sprints.filter((x) => x.id !== id),
      items: s.items.map((i) => (i.sprintId === id
        ? { ...i, sprintId: null, history: [...i.history, entry('sprint', id, null, `Salió de «${cur.name}» (sprint eliminado)`, at)] }
        : i)),
    },
  };
}

/** Selección de actividades del backlog para un sprint (A08). */
export function assignToSprint(s: AppState, itemId: string, sprintId: string | null): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  const at = nowIso();
  if (sprintId === null) {
    if (cur.status !== 'todo') return err('Solo se puede quitar del sprint una actividad en To Do.');
    if (cur.sprintId === null) return { ok: true, state: s, id: itemId };
    const old = s.sprints.find((x) => x.id === cur.sprintId);
    return {
      ok: true, id: itemId,
      state: replaceItem(s, { ...cur, sprintId: null, updatedAt: at, history: [...cur.history, entry('sprint', cur.sprintId, null, `Quitada de «${old?.name ?? 'sprint'}»`, at)] }),
    };
  }
  const sp = s.sprints.find((x) => x.id === sprintId);
  if (!sp || sp.projectId !== cur.projectId) return err('El sprint no pertenece al proyecto de la actividad.');
  if (sp.state === 'closed') return err('No se pueden agregar actividades a un sprint cerrado.');
  if (cur.status === 'done') return err('Una actividad terminada no puede asignarse a un sprint.');
  if (cur.priority === 'wont') return err("Las actividades Won't Have están fuera de alcance y no entran a un sprint.");
  if (cur.storyPoints === null) return err('Estima la actividad (story points) antes de asignarla a un sprint.');
  const dueErr = dueDateSprintError(cur.dueDate, sp);
  if (dueErr) return err(`No se puede asignar: ${dueErr} Edita la fecha compromiso de la actividad primero.`);
  if (cur.sprintId === sprintId) return { ok: true, state: s, id: itemId };
  const old = s.sprints.find((x) => x.id === cur.sprintId);
  return {
    ok: true, id: itemId,
    state: replaceItem(s, {
      ...cur, sprintId, updatedAt: at,
      history: [...cur.history, entry('sprint', cur.sprintId, sprintId, old ? `Movida de «${old.name}» a «${sp.name}»` : `Asignada a «${sp.name}»`, at)],
    }),
  };
}

export type { Priority };
export { validateStoryPoints };

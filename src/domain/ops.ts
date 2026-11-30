import type { AppState, BacklogItem, DodItem, Errors, Project, Result, Sprint, Status } from './types';
import {
  validateItemInput, validateProjectInput, validateSprintInput, validateStoryPoints,
  type ItemInput, type ProjectInput, type SprintInput,
} from './validation';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

const fail = (errors: Errors): Result => ({ ok: false, errors });
const err = (msg: string): Result => fail({ _: msg });
const nowIso = () => new Date().toISOString();

export const emptyState = (): AppState => ({ version: 1, projects: [], items: [], sprints: [] });

const findItem = (s: AppState, id: string) => s.items.find((i) => i.id === id);
const replaceItem = (s: AppState, item: BacklogItem): AppState => ({
  ...s, items: s.items.map((i) => (i.id === item.id ? item : i)),
});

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

export function updateProject(
  s: AppState, id: string, input: ProjectInput & { dod?: DodItem[] },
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
  const keep = new Set(dodList.map((d) => d.id));
  const updated: Project = {
    ...cur, name: input.name.trim(), description: input.description.trim(),
    productGoal: input.productGoal.trim(), wipLimit: input.wipLimit, dod: dodList,
  };
  return {
    ok: true, id,
    state: {
      ...s,
      projects: s.projects.map((p) => (p.id === id ? updated : p)),
      items: s.items.map((i) =>
        i.projectId === id ? { ...i, dodChecked: i.dodChecked.filter((c) => keep.has(c)) } : i),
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
  if (Object.keys(errors).length) return fail(errors);
  const at = nowIso();
  const changed = cur.storyPoints !== input.storyPoints;
  const next: BacklogItem = {
    ...cur, title: input.title.trim(), description: input.description.trim(), priority: input.priority,
    storyPoints: input.storyPoints, dueDate: input.dueDate, updatedAt: at,
    pointsHistory: changed
      ? [...cur.pointsHistory, { at, from: cur.storyPoints, to: input.storyPoints, reason: reason.trim() || 'Sin motivo indicado' }]
      : cur.pointsHistory,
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

export function toggleDod(s: AppState, itemId: string, dodId: string): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  const project = s.projects.find((p) => p.id === cur.projectId)!;
  if (!project.dod.some((d) => d.id === dodId)) return err('El criterio no existe.');
  const checked = cur.dodChecked.includes(dodId);
  const dodChecked = checked ? cur.dodChecked.filter((c) => c !== dodId) : [...cur.dodChecked, dodId];
  if (checked && cur.status === 'done')
    return err('La actividad está en Done; muévela a otra columna antes de desmarcar un criterio de la DoD.');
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
  return { ok: true, state: replaceItem(s, { ...cur, status: to, updatedAt: nowIso() }), id: itemId };
}

/* ───────────── Sprints (A08) ───────────── */

export function createSprint(s: AppState, projectId: string, input: SprintInput): Result {
  if (!s.projects.some((p) => p.id === projectId)) return err('El proyecto no existe.');
  const errors = validateSprintInput(input, s.sprints.filter((sp) => sp.projectId === projectId));
  if (Object.keys(errors).length) return fail(errors);
  const sp: Sprint = {
    id: uid(), projectId, name: input.name.trim(), goal: input.goal.trim(),
    startDate: input.startDate, endDate: input.endDate, state: 'planned',
  };
  return { ok: true, state: { ...s, sprints: [...s.sprints, sp] }, id: sp.id };
}

export function updateSprint(s: AppState, id: string, input: SprintInput): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state === 'closed') return err('Un sprint cerrado no se puede editar.');
  const errors = validateSprintInput(input, s.sprints.filter((x) => x.projectId === cur.projectId && x.id !== id));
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

/** Al cerrar, las actividades sin terminar regresan al Product Backlog (estado To Do). */
export function closeSprint(s: AppState, id: string): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state !== 'active') return err('Solo se puede cerrar un sprint activo.');
  return {
    ok: true, id,
    state: {
      ...s,
      sprints: s.sprints.map((x) => (x.id === id ? { ...x, state: 'closed' } : x)),
      items: s.items.map((i) =>
        i.sprintId === id && i.status !== 'done' ? { ...i, sprintId: null, status: 'todo' as Status, updatedAt: nowIso() } : i),
    },
  };
}

export function deleteSprint(s: AppState, id: string): Result {
  const cur = s.sprints.find((x) => x.id === id);
  if (!cur) return err('El sprint no existe.');
  if (cur.state !== 'planned') return err('Solo se pueden eliminar sprints planificados.');
  return {
    ok: true,
    state: {
      ...s,
      sprints: s.sprints.filter((x) => x.id !== id),
      items: s.items.map((i) => (i.sprintId === id ? { ...i, sprintId: null } : i)),
    },
  };
}

/** Selección de actividades del backlog para un sprint (A08). */
export function assignToSprint(s: AppState, itemId: string, sprintId: string | null): Result {
  const cur = findItem(s, itemId);
  if (!cur) return err('La actividad no existe.');
  if (sprintId === null) {
    if (cur.status !== 'todo') return err('Solo se puede quitar del sprint una actividad en To Do.');
    return { ok: true, state: replaceItem(s, { ...cur, sprintId: null, updatedAt: nowIso() }), id: itemId };
  }
  const sp = s.sprints.find((x) => x.id === sprintId);
  if (!sp || sp.projectId !== cur.projectId) return err('El sprint no pertenece al proyecto de la actividad.');
  if (sp.state === 'closed') return err('No se pueden agregar actividades a un sprint cerrado.');
  if (cur.status === 'done') return err('Una actividad terminada no puede asignarse a un sprint.');
  if (cur.priority === 'wont') return err("Las actividades Won't Have están fuera de alcance y no entran a un sprint.");
  if (cur.storyPoints === null) return err('Estima la actividad (story points) antes de asignarla a un sprint.');
  return { ok: true, state: replaceItem(s, { ...cur, sprintId, updatedAt: nowIso() }), id: itemId };
}

export { validateStoryPoints };

import type { AppState, Priority, SprintState, Status } from './types';
import { PRIORITIES, STATUSES, STORY_POINT_SCALE } from './types';
import { isValidDate } from './dates';
import { migrate } from './storage';

export const EXPORT_APP = 'agile-project-hub';
export const EXPORT_FORMAT = 1;

export interface ExportFile {
  app: typeof EXPORT_APP;
  formatVersion: number;
  exportedAt: string;
  scope: 'all' | 'project';
  data: AppState;
}

export function buildExport(state: AppState, projectId?: string): ExportFile {
  const data: AppState = projectId
    ? {
        version: 2,
        projects: state.projects.filter((p) => p.id === projectId),
        items: state.items.filter((i) => i.projectId === projectId),
        sprints: state.sprints.filter((s) => s.projectId === projectId),
      }
    : state;
  return { app: EXPORT_APP, formatVersion: EXPORT_FORMAT, exportedAt: new Date().toISOString(), scope: projectId ? 'project' : 'all', data };
}

export type ImportCheck = { ok: true; file: ExportFile } | { ok: false; errors: string[] };

const isStr = (x: unknown): x is string => typeof x === 'string';
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Valida estructura, tipos, valores permitidos y consistencia referencial antes de importar. No modifica nada. */
export function validateImport(text: string, existing?: AppState): ImportCheck {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ['El archivo no es JSON válido.'] }; }
  const errors: string[] = [];
  const add = (m: string) => { if (errors.length < 25) errors.push(m); };
  if (!isObj(raw)) return { ok: false, errors: ['El contenido no es un objeto JSON.'] };
  if (raw.app !== EXPORT_APP) return { ok: false, errors: ['El archivo no fue exportado por Agile Project Hub (campo "app" incorrecto).'] };
  if (raw.formatVersion !== EXPORT_FORMAT) return { ok: false, errors: [`Versión de formato no soportada: ${String(raw.formatVersion)}.`] };
  if (raw.scope !== 'all' && raw.scope !== 'project') add('El campo "scope" debe ser "all" o "project".');
  if (!isObj(raw.data)) return { ok: false, errors: [...errors, 'Falta el bloque "data".'] };
  const d = migrate(raw.data) as Record<string, unknown>;
  if (d.version !== 2) add('El bloque "data" tiene una versión de esquema no soportada.');
  if (!Array.isArray(d.projects) || !Array.isArray(d.items) || !Array.isArray(d.sprints))
    return { ok: false, errors: [...errors, '"projects", "items" y "sprints" deben ser listas.'] };

  const projectIds = new Set<string>();
  const sprintMap = new Map<string, Record<string, unknown>>();
  const itemIds = new Set<string>();
  const dodByProject = new Map<string, Set<string>>();

  d.projects.forEach((p, k) => {
    const w = `Proyecto #${k + 1}`;
    if (!isObj(p)) return add(`${w}: no es un objeto.`);
    if (!isStr(p.id) || !p.id) add(`${w}: id inválido.`);
    else if (projectIds.has(p.id)) add(`${w}: id duplicado.`);
    else projectIds.add(p.id);
    if (!isStr(p.name) || !p.name.trim()) add(`${w}: nombre vacío.`);
    if (!isStr(p.productGoal) || !p.productGoal.trim()) add(`${w}: Product Goal vacío.`);
    if (!Number.isInteger(p.wipLimit) || (p.wipLimit as number) < 1 || (p.wipLimit as number) > 20) add(`${w}: límite WIP inválido (1–20).`);
    const ids = new Set<string>();
    if (!Array.isArray(p.dod)) add(`${w}: "dod" debe ser una lista.`);
    else (p.dod as unknown[]).forEach((c) => {
      if (!isObj(c) || !isStr(c.id) || !isStr(c.text) || !c.text.trim()) add(`${w}: criterio de DoD inválido.`);
      else ids.add(c.id);
    });
    if (isStr(p.id)) dodByProject.set(p.id, ids);
  });
  const names = (d.projects as { name?: unknown }[]).filter((p) => isStr(p?.name)).map((p) => (p.name as string).trim().toLowerCase());
  if (new Set(names).size !== names.length) add('Hay nombres de proyecto duplicados en el archivo.');

  d.sprints.forEach((s, k) => {
    const w = `Sprint #${k + 1}`;
    if (!isObj(s)) return add(`${w}: no es un objeto.`);
    if (!isStr(s.id) || !s.id) add(`${w}: id inválido.`);
    else if (sprintMap.has(s.id)) add(`${w}: id duplicado.`);
    else sprintMap.set(s.id, s);
    if (!isStr(s.projectId) || !projectIds.has(s.projectId)) add(`${w}: referencia a un proyecto inexistente.`);
    if (!isStr(s.name) || !s.name.trim()) add(`${w}: nombre vacío.`);
    if (!isStr(s.goal) || !s.goal.trim()) add(`${w}: Sprint Goal vacío.`);
    if (!isValidDate(s.startDate) || !isValidDate(s.endDate)) add(`${w}: fechas inválidas.`);
    else if ((s.endDate as string) < (s.startDate as string)) add(`${w}: la fecha de fin es anterior al inicio.`);
    if (!(['planned', 'active', 'closed'] as SprintState[]).includes(s.state as SprintState)) add(`${w}: estado inválido.`);
  });
  const activePerProject = new Map<string, number>();
  for (const s of sprintMap.values()) if (s.state === 'active' && isStr(s.projectId)) activePerProject.set(s.projectId, (activePerProject.get(s.projectId) ?? 0) + 1);
  for (const [pid, c] of activePerProject) if (c > 1) add(`El proyecto ${pid} tiene más de un sprint activo.`);

  const inProgress = new Map<string, number>();
  d.items.forEach((i, k) => {
    const w = `Actividad #${k + 1}`;
    if (!isObj(i)) return add(`${w}: no es un objeto.`);
    if (!isStr(i.id) || !i.id) add(`${w}: id inválido.`);
    else if (itemIds.has(i.id)) add(`${w}: id duplicado.`);
    else itemIds.add(i.id);
    if (!isStr(i.projectId) || !projectIds.has(i.projectId)) add(`${w}: referencia a un proyecto inexistente.`);
    if (!isStr(i.title) || !i.title.trim()) add(`${w}: título vacío.`);
    if (!PRIORITIES.includes(i.priority as Priority)) add(`${w}: prioridad MoSCoW inválida.`);
    if (!STATUSES.includes(i.status as Status)) add(`${w}: estado inválido.`);
    if (i.storyPoints !== null && !(STORY_POINT_SCALE as readonly unknown[]).includes(i.storyPoints)) add(`${w}: story points fuera de la escala.`);
    if (i.dueDate !== null && !isValidDate(i.dueDate)) add(`${w}: fecha compromiso inválida.`);
    if (i.status !== 'todo' && i.storyPoints === null) add(`${w}: en curso o terminada sin estimación.`);
    if (i.priority === 'wont' && i.status !== 'todo') add(`${w}: Won't Have no puede estar en curso ni terminada.`);
    if (i.sprintId !== null) {
      const sp = isStr(i.sprintId) ? sprintMap.get(i.sprintId) : undefined;
      if (!sp) add(`${w}: referencia a un sprint inexistente.`);
      else {
        if (sp.projectId !== i.projectId) add(`${w}: su sprint pertenece a otro proyecto.`);
        if (isStr(i.dueDate) && isValidDate(i.dueDate) && isValidDate(sp.startDate) && isValidDate(sp.endDate)
          && (i.dueDate < sp.startDate || i.dueDate > sp.endDate)) add(`${w}: la fecha compromiso está fuera de su sprint.`);
      }
    }
    const dod = isStr(i.projectId) ? dodByProject.get(i.projectId) : undefined;
    if (!Array.isArray(i.dodChecked) || (i.dodChecked as unknown[]).some((c) => !isStr(c) || (dod && !dod.has(c)))) add(`${w}: criterios de DoD marcados inválidos.`);
    if (!Array.isArray(i.pointsHistory) || !Array.isArray(i.history) || !Array.isArray(i.dodEvidence)) add(`${w}: historiales inválidos.`);
    if (i.status === 'inprogress' && isStr(i.projectId)) inProgress.set(i.projectId, (inProgress.get(i.projectId) ?? 0) + 1);
  });
  (d.projects as { id?: unknown; wipLimit?: unknown }[]).forEach((p) => {
    if (isStr(p?.id) && typeof p.wipLimit === 'number' && (inProgress.get(p.id) ?? 0) > p.wipLimit)
      add(`El proyecto ${p.id} excede su límite WIP en el archivo.`);
  });

  if (existing && raw.scope === 'project') {
    const other = existing.projects.filter((p) => !projectIds.has(p.id));
    for (const p of d.projects as { name?: unknown }[]) {
      if (isStr(p?.name) && other.some((o) => o.name.trim().toLowerCase() === (p.name as string).trim().toLowerCase()))
        add(`Ya existe otro proyecto llamado «${p.name}».`);
    }
    const otherItems = new Set(existing.items.filter((i) => !projectIds.has(i.projectId)).map((i) => i.id));
    const otherSprints = new Set(existing.sprints.filter((s) => !projectIds.has(s.projectId)).map((s) => s.id));
    if ([...itemIds].some((x) => otherItems.has(x)) || [...sprintMap.keys()].some((x) => otherSprints.has(x)))
      add('Algunos identificadores del archivo chocan con los de otros proyectos existentes.');
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, file: { ...(raw as unknown as ExportFile), data: d as unknown as AppState } };
}

export interface ImportSummary { projects: number; items: number; sprints: number; replacesAll: boolean; replacing: string[] }

export function summarizeImport(file: ExportFile, existing: AppState): ImportSummary {
  const d = file.data;
  return {
    projects: d.projects.length, items: d.items.length, sprints: d.sprints.length,
    replacesAll: file.scope === 'all',
    replacing: file.scope === 'all'
      ? existing.projects.map((p) => p.name)
      : d.projects.filter((p) => existing.projects.some((e) => e.id === p.id)).map((p) => p.name),
  };
}

/** Aplica una importación ya validada. scope "all" reemplaza todo; "project" reemplaza/agrega solo esos proyectos. */
export function applyImport(existing: AppState, file: ExportFile): AppState {
  const d = file.data;
  if (file.scope === 'all') return { version: 2, projects: d.projects, items: d.items, sprints: d.sprints };
  const ids = new Set(d.projects.map((p) => p.id));
  return {
    version: 2,
    projects: [...existing.projects.filter((p) => !ids.has(p.id)), ...d.projects],
    items: [...existing.items.filter((i) => !ids.has(i.projectId)), ...d.items],
    sprints: [...existing.sprints.filter((s) => !ids.has(s.projectId)), ...d.sprints],
  };
}

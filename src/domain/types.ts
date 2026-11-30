export type Priority = 'must' | 'should' | 'could' | 'wont';
export type Status = 'todo' | 'inprogress' | 'done';
export type SprintState = 'planned' | 'active' | 'closed';

export const PRIORITIES: Priority[] = ['must', 'should', 'could', 'wont'];
export const STATUSES: Status[] = ['todo', 'inprogress', 'done'];
/** Escala Fibonacci habitual para story points (valores válidos de estimación). */
export const STORY_POINT_SCALE = [1, 2, 3, 5, 8, 13, 21] as const;

export const PRIORITY_LABEL: Record<Priority, string> = {
  must: 'Must Have',
  should: 'Should Have',
  could: 'Could Have',
  wont: "Won't Have",
};
export const STATUS_LABEL: Record<Status, string> = {
  todo: 'To Do',
  inprogress: 'In Progress',
  done: 'Done',
};

export interface DodItem { id: string; text: string }

export interface Project {
  id: string;
  name: string;
  description: string;
  productGoal: string;
  wipLimit: number;
  dod: DodItem[];
  createdAt: string;
}

export interface PointsChange {
  at: string; // ISO
  from: number | null;
  to: number | null;
  reason: string;
}

export type ChangeField = 'status' | 'priority' | 'sprint';
/** V1.1: historial de cambios de estado, prioridad y asignación a sprint. */
export interface ChangeEntry {
  at: string; // ISO
  field: ChangeField;
  from: string | null;
  to: string | null;
  note: string;
}

export interface DodEvidenceCriterion { id: string; text: string; checked: boolean }
/** V1.1: evidencia de los criterios de DoD vigentes en un momento dado (cierre o revisión). */
export interface DodEvidence {
  at: string;
  kind: 'closed' | 'review-compliant' | 'review-reopened';
  criteria: DodEvidenceCriterion[];
  note: string;
}
/** V1.1: una actividad Done afectada por un cambio de DoD queda pendiente de revisión explícita. */
export interface DodReview { since: string; needsCheck: string[]; summary: string }

export interface BacklogItem {
  id: string;
  projectId: string;
  title: string;
  description: string;
  priority: Priority;
  status: Status;
  storyPoints: number | null;
  sprintId: string | null;
  dueDate: string | null; // YYYY-MM-DD
  dodChecked: string[]; // ids de DodItem cumplidos
  pointsHistory: PointsChange[];
  history: ChangeEntry[];
  dodEvidence: DodEvidence[];
  dodReview: DodReview | null;
  createdAt: string;
  updatedAt: string;
}

export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  state: SprintState;
  closedAt: string | null; // ISO, registrado por la app al cerrar (V1.1)
}

export interface AppState {
  version: 2;
  projects: Project[];
  items: BacklogItem[];
  sprints: Sprint[];
}

export type Errors = Record<string, string>; // clave de campo -> mensaje; '_' = error general
export type Result = { ok: true; state: AppState; id?: string } | { ok: false; errors: Errors };

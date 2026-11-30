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
}

export interface AppState {
  version: 1;
  projects: Project[];
  items: BacklogItem[];
  sprints: Sprint[];
}

export type Errors = Record<string, string>; // clave de campo -> mensaje; '_' = error general
export type Result = { ok: true; state: AppState; id?: string } | { ok: false; errors: Errors };

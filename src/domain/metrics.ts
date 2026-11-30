import type { BacklogItem, Priority, Sprint } from './types';
import { PRIORITIES } from './types';
import { diffDays } from './dates';

export interface SprintTiming {
  phase: 'upcoming' | 'running' | 'ended';
  totalDays: number;
  daysToStart: number; // >0 si aún no inicia
  daysRemaining: number; // días restantes (0 = termina hoy) cuando está en curso
  daysOverdue: number; // días transcurridos después de endDate
}

/** A04: días restantes del sprint y días de atraso, calculados contra `today`. */
export function sprintTiming(s: Pick<Sprint, 'startDate' | 'endDate'>, today: string): SprintTiming {
  const totalDays = diffDays(s.startDate, s.endDate) + 1;
  if (today < s.startDate) {
    return { phase: 'upcoming', totalDays, daysToStart: diffDays(today, s.startDate), daysRemaining: totalDays, daysOverdue: 0 };
  }
  if (today > s.endDate) {
    return { phase: 'ended', totalDays, daysToStart: 0, daysRemaining: 0, daysOverdue: diffDays(s.endDate, today) };
  }
  return { phase: 'running', totalDays, daysToStart: 0, daysRemaining: diffDays(today, s.endDate), daysOverdue: 0 };
}

/** Fecha límite efectiva: la fecha compromiso de la actividad, o el fin de su sprint. */
export function itemDeadline(item: BacklogItem, sprints: Sprint[]): string | null {
  if (item.dueDate) return item.dueDate;
  const sp = sprints.find((s) => s.id === item.sprintId);
  return sp ? sp.endDate : null;
}

/** A04: días de atraso de una actividad abierta (0 si está al día, cerrada o sin fecha límite). */
export function itemDaysOverdue(item: BacklogItem, sprints: Sprint[], today: string): number {
  if (item.status === 'done') return 0;
  const dl = itemDeadline(item, sprints);
  if (!dl || today <= dl) return 0;
  return diffDays(dl, today);
}

export function itemDaysRemaining(item: BacklogItem, sprints: Sprint[], today: string): number | null {
  if (item.status === 'done') return null;
  const dl = itemDeadline(item, sprints);
  if (!dl) return null;
  return Math.max(0, diffDays(today, dl));
}

export interface ProjectMetrics {
  totalItems: number; // en alcance (excluye Won't Have)
  todo: number;
  inProgress: number;
  done: number;
  pending: number; // todo + inprogress
  wontCount: number;
  pointsTotal: number;
  pointsDone: number;
  pointsPending: number;
  unestimated: number;
  pctPoints: number;
  pctItems: number;
  overdue: number;
  byPriority: Record<Priority, { count: number; points: number; done: number }>;
}

const pct = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 100));

export function projectMetrics(items: BacklogItem[], sprints: Sprint[], today: string): ProjectMetrics {
  const scope = items.filter((i) => i.priority !== 'wont');
  const pts = (i: BacklogItem) => i.storyPoints ?? 0;
  const done = scope.filter((i) => i.status === 'done');
  const pointsTotal = scope.reduce((a, i) => a + pts(i), 0);
  const pointsDone = done.reduce((a, i) => a + pts(i), 0);
  const byPriority = {} as ProjectMetrics['byPriority'];
  for (const p of PRIORITIES) {
    const set = items.filter((i) => i.priority === p);
    byPriority[p] = {
      count: set.length,
      points: set.reduce((a, i) => a + pts(i), 0),
      done: set.filter((i) => i.status === 'done').length,
    };
  }
  return {
    totalItems: scope.length,
    todo: scope.filter((i) => i.status === 'todo').length,
    inProgress: scope.filter((i) => i.status === 'inprogress').length,
    done: done.length,
    pending: scope.length - done.length,
    wontCount: items.length - scope.length,
    pointsTotal,
    pointsDone,
    pointsPending: pointsTotal - pointsDone,
    unestimated: scope.filter((i) => i.storyPoints === null).length,
    pctPoints: pct(pointsDone, pointsTotal),
    pctItems: pct(done.length, scope.length),
    overdue: scope.filter((i) => itemDaysOverdue(i, sprints, today) > 0).length,
    byPriority,
  };
}

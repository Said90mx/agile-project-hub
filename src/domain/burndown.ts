import type { BacklogItem, Sprint } from './types';
import { addDays, diffDays, isoToLocalDate } from './dates';

export interface BurndownPoint { date: string; remaining: number | null; ideal: number }
export type Burndown =
  | { ok: true; committed: number; points: BurndownPoint[] }
  | { ok: false; reason: string };

/**
 * Burndown calculado SOLO con el historial que la app registra (asignaciones a sprint, cambios de estado y
 * reestimaciones, todos con marca de tiempo). Si algún dato necesario no existe, no se dibuja nada.
 * Comprometido = puntos de las actividades que estaban en el sprint al cierre del día de inicio.
 * Restante(d) = suma de story points vigentes al final del día d de las actividades que estaban en el sprint y no estaban Done.
 */
export function computeBurndown(sprint: Sprint, allItems: BacklogItem[], today: string): Burndown {
  if (sprint.state === 'planned' || today < sprint.startDate)
    return { ok: false, reason: 'El sprint aún no inicia: no hay datos para graficar.' };

  const joins = (i: BacklogItem) => i.history.filter((h) => h.field === 'sprint' && (h.to === sprint.id || h.from === sprint.id));
  const related = allItems.filter((i) => joins(i).length > 0);
  const missing = allItems.filter((i) => i.sprintId === sprint.id && !i.history.some((h) => h.field === 'sprint' && h.to === sprint.id));
  if (related.length === 0 && missing.length === 0)
    return { ok: false, reason: 'No hay actividades con historial registrado en este sprint.' };
  if (missing.length > 0)
    return {
      ok: false,
      reason: `${missing.length} actividad(es) del sprint no tienen historial de asignación registrado por la aplicación (se asignaron antes de la V1.1 o son datos de demostración). No se grafica para no presentar datos inventados.`,
    };

  const lastDay = sprint.state === 'closed' && sprint.closedAt
    ? (isoToLocalDate(sprint.closedAt) < sprint.endDate ? isoToLocalDate(sprint.closedAt) : sprint.endDate)
    : (today < sprint.endDate ? today : sprint.endDate);
  const n = diffDays(sprint.startDate, sprint.endDate);

  const remainingAt = (d: string, countDone = false): number => {
    let sum = 0;
    for (const i of related) {
      const upto = <T extends { at: string }>(arr: T[]): T[] => arr.filter((h) => isoToLocalDate(h.at) <= d);
      const sp = upto(joins(i)).slice(-1)[0];
      if (!sp || sp.to !== sprint.id) continue;
      const st = upto(i.history.filter((h) => h.field === 'status')).slice(-1)[0];
      if (!countDone && st?.to === 'done') continue;
      const pts = upto(i.pointsHistory).slice(-1)[0];
      sum += pts?.to ?? 0;
    }
    return sum;
  };

  const committed = remainingAt(sprint.startDate, true); // alcance comprometido al cierre del día de inicio
  const points: BurndownPoint[] = [];
  for (let k = 0; k <= n; k++) {
    const d = addDays(sprint.startDate, k);
    points.push({ date: d, remaining: d <= lastDay ? remainingAt(d) : null, ideal: n === 0 ? committed : Math.round(committed * (1 - k / n) * 10) / 10 });
  }
  return { ok: true, committed, points };
}

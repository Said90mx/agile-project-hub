import type { BacklogItem, Project, Sprint } from '../domain/types';
import { PRIORITIES, PRIORITY_LABEL } from '../domain/types';
import { itemDaysOverdue, projectMetrics, sprintTiming } from '../domain/metrics';
import { formatDate } from '../domain/dates';
import { PriorityBadge, ProgressBar } from '../components/ui';
import { Burndown } from '../components/Burndown';

export function timingText(s: Sprint, today: string): string {
  const t = sprintTiming(s, today);
  if (s.state === 'closed') return 'Sprint cerrado';
  if (t.phase === 'upcoming') return `Inicia en ${t.daysToStart} día${t.daysToStart === 1 ? '' : 's'}`;
  if (t.phase === 'ended') return `Venció hace ${t.daysOverdue} día${t.daysOverdue === 1 ? '' : 's'}`;
  if (t.daysRemaining === 0) return 'Termina hoy';
  return `Quedan ${t.daysRemaining} día${t.daysRemaining === 1 ? '' : 's'}`;
}

export function Dashboard({ project, items, sprints, today, openItem }: {
  project: Project; items: BacklogItem[]; sprints: Sprint[]; today: string; openItem: (id: string) => void;
}) {
  const m = projectMetrics(items, sprints, today);
  const active = sprints.find((s) => s.state === 'active');
  const activeItems = active ? items.filter((i) => i.sprintId === active.id) : [];
  const ap = activeItems.reduce((a, i) => a + (i.storyPoints ?? 0), 0);
  const apDone = activeItems.filter((i) => i.status === 'done').reduce((a, i) => a + (i.storyPoints ?? 0), 0);
  const apPct = ap === 0 ? 0 : Math.round((apDone / ap) * 100);
  const overdue = items.filter((i) => itemDaysOverdue(i, sprints, today) > 0)
    .sort((a, b) => itemDaysOverdue(b, sprints, today) - itemDaysOverdue(a, sprints, today));
  const reviewPending = items.filter((i) => i.dodReview && i.status === 'done');
  const maxPrio = Math.max(1, ...PRIORITIES.map((p) => m.byPriority[p].count));

  return (
    <div className="stack">
      <section className="card hero">
        <div>
          <p className="eyebrow">Product Goal</p>
          <p className="goal">{project.productGoal}</p>
        </div>
        <div className="hero-progress">
          <strong className="big" data-testid="pct-progress">{m.pctPoints}%</strong>
          <span className="muted">de avance (story points)</span>
          <ProgressBar value={m.pctPoints} label="Avance del proyecto" />
        </div>
      </section>

      <section className="kpis" aria-label="Indicadores">
        <div className="kpi"><span className="kpi-label">Completadas</span><strong data-testid="kpi-done">{m.done}</strong><small>de {m.totalItems} en alcance</small></div>
        <div className="kpi"><span className="kpi-label">Pendientes</span><strong data-testid="kpi-pending">{m.pending}</strong><small>{m.inProgress} en curso · {m.todo} por hacer</small></div>
        <div className="kpi"><span className="kpi-label">Story points</span><strong data-testid="kpi-points">{m.pointsDone}/{m.pointsTotal}</strong><small>{m.pointsPending} pendientes{m.unestimated ? ` · ${m.unestimated} sin estimar` : ''}</small></div>
        <div className={'kpi' + (m.overdue ? ' warn' : '')}><span className="kpi-label">Atrasadas</span><strong data-testid="kpi-overdue">{m.overdue}</strong><small>actividades abiertas vencidas</small></div>
      </section>

      <div className="two-col">
        <section className="card">
          <h3>Sprint activo</h3>
          {active ? (
            <>
              <p className="sprint-title">{active.name}</p>
              <p className="muted">{active.goal}</p>
              <p className="days" data-testid="sprint-days">{timingText(active, today)}</p>
              <p className="muted small">{formatDate(active.startDate)} → {formatDate(active.endDate)}</p>
              <p className="small">{apDone}/{ap} story points terminados ({apPct}%)</p>
              <ProgressBar value={apPct} label="Avance del sprint" />
            </>
          ) : <p className="muted">No hay un sprint activo. Planifica e inicia uno en la sección Sprints.</p>}
        </section>

        <section className="card">
          <h3>Priorización MoSCoW</h3>
          <ul className="bars">
            {PRIORITIES.map((p) => (
              <li key={p}>
                <span className="bar-label">{PRIORITY_LABEL[p]}</span>
                <span className="bar-track"><span className={'bar-fill prio-bg-' + p} style={{ width: `${(m.byPriority[p].count / maxPrio) * 100}%` }} /></span>
                <span className="bar-val">{m.byPriority[p].count} · {m.byPriority[p].points} pts</span>
              </li>
            ))}
          </ul>
          {m.wontCount > 0 && <p className="muted small">Won't Have queda fuera del cálculo de avance.</p>}
        </section>
      </div>

      {active && (
        <section className="card" aria-label="Burndown del sprint activo">
          <h3>Burndown · {active.name}</h3>
          <Burndown sprint={active} items={items} today={today} />
        </section>
      )}

      {reviewPending.length > 0 && (
        <section className="card review-card" aria-label="Actividades con revisión de DoD pendiente">
          <h3>⚠ Revisión de DoD pendiente ({reviewPending.length})</h3>
          <p className="muted small">La DoD cambió después de cerrar estas actividades. Siguen en Done hasta que alguien las revise explícitamente.</p>
          <ul className="list">{reviewPending.map((i) => <li key={i.id}><button className="link" onClick={() => openItem(i.id)}>{i.title}</button></li>)}</ul>
        </section>
      )}

      <section className="card">
        <h3>Actividades atrasadas</h3>
        {overdue.length === 0 ? <p className="muted">Ninguna actividad abierta está vencida. 🎉</p> : (
          <ul className="list">
            {overdue.map((i) => (
              <li key={i.id}>
                <button className="link" onClick={() => openItem(i.id)}>{i.title}</button>
                <PriorityBadge p={i.priority} />
                <span className="badge late">{itemDaysOverdue(i, sprints, today)} día(s) de atraso</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

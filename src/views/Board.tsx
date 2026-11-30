import { useState } from 'react';
import type { AppState, BacklogItem, Project, Result, Sprint, Status } from '../domain/types';
import { STATUS_LABEL, STATUSES } from '../domain/types';
import { itemDaysOverdue } from '../domain/metrics';
import { moveItem } from '../domain/ops';
import { PriorityBadge } from '../components/ui';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

export function Board({ project, items, sprints, today, act, openItem }: {
  project: Project; items: BacklogItem[]; sprints: Sprint[]; today: string; act: Act; openItem: (id: string) => void;
}) {
  const active = sprints.find((s) => s.state === 'active');
  const [scope, setScope] = useState<string>(active?.id ?? 'all');
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Status | null>(null);

  const validScope = scope === 'all' || sprints.some((s) => s.id === scope) ? scope : 'all';
  const visible = items.filter((i) => i.priority !== 'wont' && (validScope === 'all' ? true : i.sprintId === validScope));
  const inProgressTotal = items.filter((i) => i.status === 'inprogress').length;

  const move = (id: string, to: Status) => act((s) => moveItem(s, id, to), 'Actividad movida a ' + STATUS_LABEL[to] + '.');

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="inline-label" htmlFor="board-scope">Mostrar</label>
        <select id="board-scope" value={validScope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Todo el proyecto</option>
          {sprints.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state === 'active' ? ' (activo)' : ''}</option>)}
        </select>
        <span className="muted small push">Arrastra las tarjetas o usa los botones ◀ ▶. Límite WIP: <strong>{project.wipLimit}</strong></span>
      </div>
      <div className="board">
        {STATUSES.map((st, idx) => {
          const col = visible.filter((i) => i.status === st);
          const wipFull = st === 'inprogress' && inProgressTotal >= project.wipLimit;
          return (
            <section key={st} className={'column' + (over === st ? ' over' : '')} aria-label={STATUS_LABEL[st]}
              onDragOver={(e) => { e.preventDefault(); setOver(st); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); if (dragId) move(dragId, st); setDragId(null); }}>
              <header className="column-head">
                <h3>{STATUS_LABEL[st]}</h3>
                <span className={'count' + (wipFull ? ' wip-full' : '')} data-testid={`count-${st}`}>
                  {st === 'inprogress' ? `${inProgressTotal} / ${project.wipLimit}` : col.length}
                </span>
              </header>
              <div className="cards">
                {col.length === 0 && <p className="muted small empty-col">Sin actividades</p>}
                {col.map((i) => {
                  const od = itemDaysOverdue(i, sprints, today);
                  return (
                    <article key={i.id} className="task" draggable onDragStart={() => setDragId(i.id)} onDragEnd={() => { setDragId(null); setOver(null); }} data-testid="task">
                      <button className="link task-title" onClick={() => openItem(i.id)}>{i.title}</button>
                      <div className="task-meta">
                        <PriorityBadge p={i.priority} />
                        <span className="sp" title="Story points">{i.storyPoints ?? '?'} pts</span>
                        {project.dod.length > 0 && <span className="muted small" title="Definition of Done">DoD {i.dodChecked.length}/{project.dod.length}</span>}
                        {od > 0 && <span className="badge late">{od} d de atraso</span>}
                        {i.dodReview && <span className="badge review" title="La DoD cambió tras cerrarla">Revisar DoD</span>}
                      </div>
                      <div className="task-actions">
                        <button className="icon-btn" disabled={idx === 0} aria-label={`Mover «${i.title}» a ${STATUS_LABEL[STATUSES[idx - 1] ?? 'todo']}`} onClick={() => move(i.id, STATUSES[idx - 1])}>◀</button>
                        <button className="icon-btn" disabled={idx === STATUSES.length - 1} aria-label={`Mover «${i.title}» a ${STATUS_LABEL[STATUSES[idx + 1] ?? 'done']}`} onClick={() => move(i.id, STATUSES[idx + 1])}>▶</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

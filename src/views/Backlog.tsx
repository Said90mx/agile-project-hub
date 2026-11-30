import { useMemo, useState } from 'react';
import type { AppState, BacklogItem, Priority, Project, Result, Sprint, Status } from '../domain/types';
import { PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STATUSES } from '../domain/types';
import { itemDaysOverdue } from '../domain/metrics';
import { formatDate } from '../domain/dates';
import { assignToSprint } from '../domain/ops';
import { PriorityBadge } from '../components/ui';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

export function Backlog({ items, sprints, today, act, openItem, newItem }: {
  project: Project; items: BacklogItem[]; sprints: Sprint[]; today: string; act: Act;
  openItem: (id: string) => void; newItem: () => void;
}) {
  const [q, setQ] = useState('');
  const [prio, setPrio] = useState<Priority | ''>('');
  const [status, setStatus] = useState<Status | ''>('');

  const rows = useMemo(() => {
    const order = (i: BacklogItem) => PRIORITIES.indexOf(i.priority);
    return items
      .filter((i) => (!q || i.title.toLowerCase().includes(q.toLowerCase())) && (!prio || i.priority === prio) && (!status || i.status === status))
      .sort((a, b) => order(a) - order(b) || a.createdAt.localeCompare(b.createdAt));
  }, [items, q, prio, status]);

  const selectable = sprints.filter((s) => s.state !== 'closed');

  return (
    <div className="stack">
      <div className="toolbar">
        <input aria-label="Buscar actividad" placeholder="Buscar por título…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filtrar por prioridad" value={prio} onChange={(e) => setPrio(e.target.value as Priority | '')}>
          <option value="">Todas las prioridades</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
        <select aria-label="Filtrar por estado" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
          <option value="">Todos los estados</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <button className="btn primary push" onClick={newItem}>+ Nueva actividad</button>
      </div>

      {rows.length === 0 ? (
        <div className="card empty"><p>{items.length === 0 ? 'El Product Backlog está vacío. Crea la primera actividad.' : 'Ninguna actividad coincide con los filtros.'}</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table" aria-label="Product Backlog">
            <thead>
              <tr><th>Prioridad</th><th>Actividad</th><th>SP</th><th>Estado</th><th>Sprint</th><th>Fecha</th></tr>
            </thead>
            <tbody>
              {rows.map((i) => {
                const od = itemDaysOverdue(i, sprints, today);
                return (
                  <tr key={i.id} className={i.priority === 'wont' ? 'dim' : ''}>
                    <td data-label="Prioridad"><PriorityBadge p={i.priority} /></td>
                    <td data-label="Actividad"><button className="link" onClick={() => openItem(i.id)}>{i.title}</button>{i.dodReview && <span className="badge review" title="La DoD cambió tras cerrarla">Revisar DoD</span>}</td>
                    <td data-label="SP">{i.storyPoints ?? <span className="muted">—</span>}</td>
                    <td data-label="Estado"><span className={'status st-' + i.status}>{STATUS_LABEL[i.status]}</span></td>
                    <td data-label="Sprint">
                      <select aria-label={`Sprint de ${i.title}`} value={i.sprintId ?? ''}
                        onChange={(e) => act((s) => assignToSprint(s, i.id, e.target.value || null), e.target.value ? 'Actividad asignada al sprint.' : 'Actividad devuelta al backlog.')}>
                        <option value="">Sin sprint</option>
                        {selectable.concat(sprints.filter((s) => s.state === 'closed' && s.id === i.sprintId)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </td>
                    <td data-label="Fecha">
                      {i.dueDate ? formatDate(i.dueDate) : <span className="muted">—</span>}
                      {od > 0 && <span className="badge late">{od} d de atraso</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

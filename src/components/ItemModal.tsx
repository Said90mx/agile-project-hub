import { useState } from 'react';
import { Field, Modal, PriorityBadge } from './ui';
import {
  PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STORY_POINT_SCALE, type BacklogItem, type Errors, type Priority, type Project, type Result,
} from '../domain/types';
import { createItem, toggleDod, updateItem } from '../domain/ops';
import type { AppState } from '../domain/types';
import { formatDate } from '../domain/dates';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

export function ItemModal({ project, item, act, onClose, onDelete }: {
  project: Project; item: BacklogItem | null; act: Act; onClose: () => void; onDelete?: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [priority, setPriority] = useState<Priority>(item?.priority ?? 'should');
  const [points, setPoints] = useState<string>(item?.storyPoints?.toString() ?? '');
  const [due, setDue] = useState(item?.dueDate ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const sp = points === '' ? null : Number(points);
  const pointsChanged = item ? item.storyPoints !== sp : false;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { title, description, priority, storyPoints: sp, dueDate: due === '' ? null : due };
    const r = item
      ? act((s) => updateItem(s, item.id, input, reason), 'Actividad actualizada.')
      : act((s) => createItem(s, project.id, input), 'Actividad creada en el Product Backlog.');
    if (r.ok) onClose(); else setErrors(r.errors);
  };

  return (
    <Modal title={item ? 'Editar actividad' : 'Nueva actividad del backlog'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        <Field label="Título *" htmlFor="it-title" error={errors.title}>
          <input id="it-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Como planeador, quiero…" />
        </Field>
        <Field label="Descripción" htmlFor="it-desc" error={errors.description}>
          <textarea id="it-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid-3">
          <Field label="Prioridad MoSCoW *" htmlFor="it-prio" error={errors.priority}>
            <select id="it-prio" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </Field>
          <Field label="Story points" htmlFor="it-sp" error={errors.storyPoints}>
            <select id="it-sp" value={points} onChange={(e) => setPoints(e.target.value)}>
              <option value="">Sin estimar</option>
              {STORY_POINT_SCALE.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="Fecha compromiso" htmlFor="it-due" error={errors.dueDate}>
            <input id="it-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        {pointsChanged && (
          <Field label="Motivo del cambio de estimación" htmlFor="it-reason" hint="Queda registrado en el historial de estimaciones.">
            <input id="it-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
        {errors._ && <p className="form-error" role="alert">{errors._}</p>}
        <div className="actions">
          {item && onDelete && <button type="button" className="btn danger ghost left" onClick={onDelete}>Eliminar</button>}
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary">{item ? 'Guardar cambios' : 'Crear actividad'}</button>
        </div>
      </form>

      {item && (
        <>
          <section className="subsection">
            <h3>Definition of Done <span className="muted">({item.dodChecked.length}/{project.dod.length})</span></h3>
            {project.dod.length === 0 ? <p className="muted">El proyecto no define criterios de DoD.</p> : (
              <ul className="checklist">
                {project.dod.map((d) => (
                  <li key={d.id}>
                    <label>
                      <input type="checkbox" checked={item.dodChecked.includes(d.id)}
                        onChange={() => act((s) => toggleDod(s, item.id, d.id))} />
                      {d.text}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted small">Estado actual: <strong>{STATUS_LABEL[item.status]}</strong> · <PriorityBadge p={item.priority} /></p>
          </section>
          <section className="subsection">
            <h3>Historial de estimaciones</h3>
            {item.pointsHistory.length === 0 ? <p className="muted">Sin estimaciones registradas.</p> : (
              <table className="mini-table">
                <thead><tr><th>Fecha</th><th>Cambio</th><th>Motivo</th></tr></thead>
                <tbody>
                  {[...item.pointsHistory].reverse().map((h, k) => (
                    <tr key={k}>
                      <td>{formatDate(h.at.slice(0, 10))}</td>
                      <td>{h.from ?? 'sin estimar'} → <strong>{h.to ?? 'sin estimar'}</strong></td>
                      <td>{h.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </Modal>
  );
}

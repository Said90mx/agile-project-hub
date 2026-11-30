import { useState } from 'react';
import { Field, Modal, PriorityBadge } from './ui';
import {
  PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STORY_POINT_SCALE,
  type BacklogItem, type Errors, type Priority, type Project, type Result, type Sprint, type AppState,
} from '../domain/types';
import { createItem, reviewDod, toggleDod, updateItem } from '../domain/ops';
import { formatDate, formatDateTime } from '../domain/dates';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

const FIELD_LABEL = { status: 'Estado', priority: 'Prioridad', sprint: 'Sprint' } as const;
const show = (field: 'status' | 'priority' | 'sprint', v: string | null) =>
  v === null ? '—' : field === 'status' ? STATUS_LABEL[v as keyof typeof STATUS_LABEL] ?? v : field === 'priority' ? PRIORITY_LABEL[v as Priority] ?? v : v;

function DodReviewPanel({ project, item, act }: { project: Project; item: BacklogItem; act: Act }) {
  const review = item.dodReview!;
  const pending = project.dod.filter((d) => review.needsCheck.includes(d.id));
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const run = (outcome: 'compliant' | 'reopen') => {
    const r = act((s) => reviewDod(s, item.id, { outcome, checkedIds: checked, note }),
      outcome === 'compliant' ? 'Revisión de DoD registrada: la actividad sigue en Done.' : 'Actividad reabierta (To Do) tras la revisión de DoD.');
    setErrors(r.ok ? {} : r.errors);
  };
  return (
    <section className="review-panel" aria-label="Revisión de Definition of Done">
      <h3>⚠ Revisión de DoD pendiente</h3>
      <p className="small">La DoD cambió después de que esta actividad se terminó ({review.summary}). <strong>No se reabrió automáticamente.</strong> Confirma explícitamente cada criterio pendiente o reabre la actividad.</p>
      {pending.length === 0 && <p className="muted small">Los criterios afectados ya no existen en la DoD vigente; puedes registrar la revisión directamente.</p>}
      <ul className="checklist">
        {pending.map((d) => (
          <li key={d.id}>
            <label>
              <input type="checkbox" checked={checked.includes(d.id)}
                onChange={(e) => setChecked(e.target.checked ? [...checked, d.id] : checked.filter((x) => x !== d.id))} />
              Confirmo que se cumple: {d.text}
            </label>
          </li>
        ))}
      </ul>
      <Field label="Nota de la revisión *" htmlFor="rv-note" error={errors.note}>
        <input id="rv-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qué se verificó y con quién" />
      </Field>
      {errors._ && <p className="form-error" role="alert">{errors._}</p>}
      <div className="actions start">
        <button type="button" className="btn primary" onClick={() => run('compliant')}>Confirmar cumplimiento</button>
        <button type="button" className="btn danger ghost" onClick={() => run('reopen')}>Reabrir actividad (a To Do)</button>
      </div>
    </section>
  );
}

export function ItemModal({ project, item, sprints, act, onClose, onDelete }: {
  project: Project; item: BacklogItem | null; sprints: Sprint[]; act: Act; onClose: () => void; onDelete?: () => void;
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
  const sprint = sprints.find((s) => s.id === item?.sprintId);
  const isDone = item?.status === 'done';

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
          <Field label="Fecha compromiso" htmlFor="it-due" error={errors.dueDate}
            hint={sprint ? `Debe estar dentro de «${sprint.name}»: ${formatDate(sprint.startDate)} → ${formatDate(sprint.endDate)}.` : undefined}>
            <input id="it-due" type="date" value={due} min={sprint?.startDate} max={sprint?.endDate} onChange={(e) => setDue(e.target.value)} />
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
          {item.dodReview && <DodReviewPanel key={item.dodReview.since} project={project} item={item} act={act} />}
          <section className="subsection">
            <h3>Definition of Done <span className="muted">({item.dodChecked.length}/{project.dod.length})</span></h3>
            {project.dod.length === 0 ? <p className="muted">El proyecto no define criterios de DoD.</p> : (
              <ul className="checklist">
                {project.dod.map((d) => (
                  <li key={d.id}>
                    <label>
                      <input type="checkbox" checked={item.dodChecked.includes(d.id)} disabled={isDone}
                        onChange={() => act((s) => toggleDod(s, item.id, d.id))} />
                      {d.text}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {isDone && <p className="muted small">La actividad está en Done: los criterios no se editan aquí. Si la DoD cambia, se pedirá una revisión explícita.</p>}
            <p className="muted small">Estado actual: <strong>{STATUS_LABEL[item.status]}</strong> · <PriorityBadge p={item.priority} /></p>
          </section>

          <section className="subsection">
            <h3>Evidencia de DoD al cierre y revisiones</h3>
            {item.dodEvidence.length === 0 ? <p className="muted">Sin evidencia registrada{isDone ? ' (cerrada antes de la V1.1 o es un dato de demostración).' : '.'}</p> : (
              <ul className="evidence">
                {item.dodEvidence.map((ev, k) => (
                  <li key={k}>
                    <details>
                      <summary>{{ closed: 'Cierre', 'review-compliant': 'Revisión: cumple', 'review-reopened': 'Revisión: reabierta' }[ev.kind]} · {formatDateTime(ev.at)}</summary>
                      <p className="small">{ev.note}</p>
                      <ul className="checklist small">
                        {ev.criteria.map((c) => <li key={c.id}>{c.checked ? '☑' : '☐'} {c.text}</li>)}
                        {ev.criteria.length === 0 && <li className="muted">El proyecto no tenía criterios.</li>}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="subsection">
            <h3>Historial de estimaciones</h3>
            {item.pointsHistory.length === 0 ? <p className="muted">Sin estimaciones registradas.</p> : (
              <table className="mini-table" aria-label="Historial de estimaciones">
                <thead><tr><th>Fecha</th><th>Cambio</th><th>Motivo</th></tr></thead>
                <tbody>
                  {[...item.pointsHistory].reverse().map((h, k) => (
                    <tr key={k}>
                      <td>{formatDateTime(h.at)}</td>
                      <td>{h.from ?? 'sin estimar'} → <strong>{h.to ?? 'sin estimar'}</strong></td>
                      <td>{h.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="subsection">
            <h3>Historial de cambios</h3>
            {item.history.length === 0 ? <p className="muted">Sin cambios registrados (la actividad es anterior a la V1.1 o es un dato de demostración; los nuevos cambios sí se registran).</p> : (
              <table className="mini-table" aria-label="Historial de cambios">
                <thead><tr><th>Fecha</th><th>Campo</th><th>Cambio</th></tr></thead>
                <tbody>
                  {[...item.history].reverse().map((h, k) => (
                    <tr key={k}>
                      <td>{formatDateTime(h.at)}</td>
                      <td>{FIELD_LABEL[h.field]}</td>
                      <td>{h.field === 'sprint' ? h.note : <>{show(h.field, h.from)} → <strong>{show(h.field, h.to)}</strong>{h.note ? <span className="muted small"> · {h.note}</span> : null}</>}</td>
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

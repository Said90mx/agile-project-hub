import { useState } from 'react';
import type { AppState, BacklogItem, Errors, Project, Result, Sprint } from '../domain/types';
import { STATUS_LABEL } from '../domain/types';
import { addDays, formatDate } from '../domain/dates';
import { assignToSprint, closeSprint, createSprint, deleteSprint, sprintPendingItems, startSprint, updateSprint } from '../domain/ops';
import { Confirm, Field, Modal, PriorityBadge, ProgressBar } from '../components/ui';
import { timingText } from './Dashboard';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

function SprintModal({ project, sprint, today, sprints, act, onClose }: {
  project: Project; sprint: Sprint | null; today: string; sprints: Sprint[]; act: Act; onClose: () => void;
}) {
  const last = sprints.reduce((m, s) => (s.endDate > m ? s.endDate : m), '');
  const defStart = last && last >= today ? addDays(last, 1) : today;
  const [name, setName] = useState(sprint?.name ?? `Sprint ${sprints.length + 1}`);
  const [goal, setGoal] = useState(sprint?.goal ?? '');
  const [start, setStart] = useState(sprint?.startDate ?? defStart);
  const [end, setEnd] = useState(sprint?.endDate ?? addDays(defStart, 13));
  const [errors, setErrors] = useState<Errors>({});
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { name, goal, startDate: start, endDate: end };
    const r = sprint ? act((s) => updateSprint(s, sprint.id, input), 'Sprint actualizado.') : act((s) => createSprint(s, project.id, input), 'Sprint creado.');
    if (r.ok) onClose(); else setErrors(r.errors);
  };
  return (
    <Modal title={sprint ? 'Editar sprint' : 'Nuevo sprint'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field label="Nombre *" htmlFor="sp-name" error={errors.name}><input id="sp-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Sprint Goal *" htmlFor="sp-goal" error={errors.goal}><input id="sp-goal" value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <div className="grid-2">
          <Field label="Inicio *" htmlFor="sp-start" error={errors.startDate}><input id="sp-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Fin *" htmlFor="sp-end" error={errors.endDate}><input id="sp-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        {errors._ && <p className="form-error" role="alert">{errors._}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary">{sprint ? 'Guardar' : 'Crear sprint'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function Sprints({ project, items, sprints, today, act, openItem }: {
  project: Project; items: BacklogItem[]; sprints: Sprint[]; today: string; act: Act; openItem: (id: string) => void;
}) {
  const [edit, setEdit] = useState<Sprint | 'new' | null>(null);
  const [del, setDel] = useState<Sprint | null>(null);
  const [closing, setClosing] = useState<Sprint | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...sprints].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const candidates = items.filter((i) => !i.sprintId && i.status !== 'done' && i.priority !== 'wont');

  return (
    <div className="stack">
      <div className="toolbar">
        <p className="muted push-none">Planifica sprints de hasta 31 días, define su objetivo y selecciona actividades del Product Backlog.</p>
        <button className="btn primary push" onClick={() => setEdit('new')}>+ Nuevo sprint</button>
      </div>
      {sorted.length === 0 && <div className="card empty"><p>Aún no hay sprints. Crea el primero para planificar el trabajo.</p></div>}
      {sorted.map((s) => {
        const its = items.filter((i) => i.sprintId === s.id);
        const pts = its.reduce((a, i) => a + (i.storyPoints ?? 0), 0);
        const done = its.filter((i) => i.status === 'done').reduce((a, i) => a + (i.storyPoints ?? 0), 0);
        const pct = pts === 0 ? 0 : Math.round((done / pts) * 100);
        const isOpen = open === s.id;
        return (
          <section key={s.id} className="card sprint" aria-label={s.name}>
            <header className="sprint-head">
              <div>
                <h3>{s.name} <span className={'state state-' + s.state}>{{ planned: 'Planificado', active: 'Activo', closed: 'Cerrado' }[s.state]}</span></h3>
                <p className="muted">{s.goal}</p>
              </div>
              <div className="sprint-days">
                <strong>{timingText(s, today)}</strong>
                <span className="muted small">{formatDate(s.startDate)} → {formatDate(s.endDate)}</span>
              </div>
            </header>
            <p className="small">{its.length} actividad(es) · {done}/{pts} story points ({pct}%)</p>
            <ProgressBar value={pct} label={`Avance de ${s.name}`} />
            <div className="actions start">
              {s.state === 'planned' && <button className="btn primary" onClick={() => act((st) => startSprint(st, s.id), 'Sprint iniciado.')}>Iniciar sprint</button>}
              {s.state === 'active' && <button className="btn" onClick={() => setClosing(s)}>Cerrar sprint</button>}
              {s.state !== 'closed' && <button className="btn" onClick={() => setEdit(s)}>Editar</button>}
              {s.state === 'planned' && <button className="btn danger ghost" onClick={() => setDel(s)}>Eliminar</button>}
              <button className="btn ghost" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>{isOpen ? 'Ocultar actividades' : 'Ver / seleccionar actividades'}</button>
            </div>
            {isOpen && (
              <div className="sprint-items">
                <h4>Sprint Backlog</h4>
                {its.length === 0 ? <p className="muted">Sin actividades seleccionadas.</p> : (
                  <ul className="list">
                    {its.map((i) => (
                      <li key={i.id}>
                        <button className="link" onClick={() => openItem(i.id)}>{i.title}</button>
                        <PriorityBadge p={i.priority} /><span className="sp">{i.storyPoints} pts</span>
                        <span className={'status st-' + i.status}>{STATUS_LABEL[i.status]}</span>
                        {s.state !== 'closed' && i.status === 'todo' && (
                          <button className="btn small" aria-label={`Quitar «${i.title}» del sprint`} onClick={() => act((st) => assignToSprint(st, i.id, null))}>Quitar</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {s.state !== 'closed' && (
                  <>
                    <h4>Disponibles en el Product Backlog</h4>
                    {candidates.length === 0 ? <p className="muted">No quedan actividades disponibles.</p> : (
                      <ul className="list">
                        {candidates.map((i) => (
                          <li key={i.id}>
                            <span>{i.title}</span><PriorityBadge p={i.priority} />
                            <span className="sp">{i.storyPoints === null ? 'sin estimar' : `${i.storyPoints} pts`}</span>
                            <button className="btn small" aria-label={`Agregar «${i.title}» a ${s.name}`} onClick={() => act((st) => assignToSprint(st, i.id, s.id), 'Actividad agregada al sprint.')}>Agregar</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
      {edit && <SprintModal project={project} sprint={edit === 'new' ? null : edit} today={today} sprints={sprints.filter((x) => edit === 'new' || x.id !== edit.id)} act={act} onClose={() => setEdit(null)} />}
      {closing && (() => {
        const pend = sprintPendingItems({ version: 2, projects: [], items, sprints }, closing.id);
        return (
          <Confirm title={`Cerrar ${closing.name}`} tone="primary" confirmLabel={pend.length ? 'Cerrar y devolver al backlog' : 'Cerrar sprint'}
            message={pend.length
              ? `Hay ${pend.length} actividad(es) sin terminar. Al cerrar el sprint regresarán al Product Backlog en estado To Do. Revisa la lista y confirma.`
              : 'Todas las actividades del sprint están terminadas. ¿Cerrar el sprint?'}
            onCancel={() => setClosing(null)}
            onConfirm={() => { act((st) => closeSprint(st, closing.id, true), pend.length ? 'Sprint cerrado. Las actividades pendientes regresaron al Product Backlog.' : 'Sprint cerrado.'); setClosing(null); }}>
            {pend.length > 0 && (
              <ul className="list pending-list" aria-label="Actividades pendientes que regresan al backlog">
                {pend.map((i) => (
                  <li key={i.id}><span>{i.title}</span><PriorityBadge p={i.priority} /><span className="sp">{i.storyPoints} pts</span><span className={'status st-' + i.status}>{STATUS_LABEL[i.status]}</span></li>
                ))}
              </ul>
            )}
          </Confirm>
        );
      })()}
      {del && <Confirm title="Eliminar sprint" message={`¿Eliminar «${del.name}»? Sus actividades regresarán al Product Backlog.`} confirmLabel="Eliminar"
        onCancel={() => setDel(null)} onConfirm={() => { act((st) => deleteSprint(st, del.id), 'Sprint eliminado.'); setDel(null); }} />}
    </div>
  );
}

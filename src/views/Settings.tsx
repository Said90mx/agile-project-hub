import { useState } from 'react';
import type { AppState, DodItem, Errors, Project, Result } from '../domain/types';
import { deleteProject, uid, updateProject } from '../domain/ops';
import { Confirm, Field } from '../components/ui';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

export function Settings({ project, act, onDeleted }: { project: Project; act: Act; onDeleted: () => void }) {
  const [name, setName] = useState(project.name);
  const [goal, setGoal] = useState(project.productGoal);
  const [description, setDescription] = useState(project.description);
  const [wip, setWip] = useState(String(project.wipLimit));
  const [dod, setDod] = useState<DodItem[]>(project.dod);
  const [errors, setErrors] = useState<Errors>({});
  const [confirm, setConfirm] = useState(false);
  const [delError, setDelError] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const r = act((s) => updateProject(s, project.id, {
      name, description, productGoal: goal, wipLimit: wip.trim() === '' ? NaN : Number(wip), dod,
    }), 'Proyecto actualizado.');
    setErrors(r.ok ? {} : r.errors);
  };

  const remove = () => {
    setConfirm(false);
    const r = act((s) => deleteProject(s, project.id), 'Proyecto eliminado.');
    if (r.ok) onDeleted(); else setDelError(r.errors._ ?? 'No se pudo eliminar.');
  };

  return (
    <div className="stack">
      <form className="card" onSubmit={save} noValidate>
        <h3>Datos del proyecto</h3>
        <Field label="Nombre *" htmlFor="st-name" error={errors.name}><input id="st-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Product Goal *" htmlFor="st-goal" error={errors.productGoal}><input id="st-goal" value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <Field label="Descripción" htmlFor="st-desc" error={errors.description}><textarea id="st-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Límite WIP en In Progress *" htmlFor="st-wip" error={errors.wipLimit} hint="Máximo de actividades simultáneas en la columna In Progress.">
          <input id="st-wip" type="number" min={1} max={20} value={wip} onChange={(e) => setWip(e.target.value)} />
        </Field>
        <h3>Definition of Done</h3>
        <p className="muted small">Una actividad solo puede pasar a Done si cumple todos estos criterios.</p>
        {errors.dod && <p className="form-error" role="alert">{errors.dod}</p>}
        <ul className="dod-edit">
          {dod.map((d, k) => (
            <li key={d.id}>
              <input aria-label={`Criterio ${k + 1}`} value={d.text} onChange={(e) => setDod(dod.map((x) => (x.id === d.id ? { ...x, text: e.target.value } : x)))} />
              <button type="button" className="icon-btn" aria-label={`Quitar criterio ${k + 1}`} onClick={() => setDod(dod.filter((x) => x.id !== d.id))}>✕</button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => setDod([...dod, { id: uid(), text: '' }])}>+ Agregar criterio</button>
        {errors._ && <p className="form-error" role="alert">{errors._}</p>}
        <div className="actions"><button className="btn primary" type="submit">Guardar configuración</button></div>
      </form>

      <section className="card danger-zone">
        <h3>Zona de riesgo</h3>
        <p className="muted">Solo se pueden eliminar proyectos que no tengan actividades asociadas.</p>
        {delError && <p className="form-error" role="alert">{delError}</p>}
        <button className="btn danger" onClick={() => { setDelError(''); setConfirm(true); }}>Eliminar proyecto</button>
      </section>
      {confirm && <Confirm title="Eliminar proyecto" message={`¿Eliminar «${project.name}»? Esta acción no se puede deshacer.`} confirmLabel="Eliminar proyecto" onCancel={() => setConfirm(false)} onConfirm={remove} />}
    </div>
  );
}

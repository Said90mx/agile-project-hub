import { useState } from 'react';
import { Field, Modal } from './ui';
import type { AppState, Errors, Result } from '../domain/types';
import { createProject } from '../domain/ops';

type Act = (fn: (s: AppState) => Result, okMsg?: string) => Result;

export function ProjectModal({ act, onClose, onCreated }: { act: Act; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [description, setDescription] = useState('');
  const [wip, setWip] = useState('3');
  const [dod, setDod] = useState('Criterios de aceptación verificados\nPruebas realizadas');
  const [errors, setErrors] = useState<Errors>({});

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = wip.trim() === '' ? NaN : Number(wip);
    const r = act((s) => createProject(s, {
      name, description, productGoal: goal, wipLimit: w, dod: dod.split('\n'),
    }), 'Proyecto creado.');
    if (r.ok) { if (r.id) onCreated(r.id); onClose(); } else setErrors(r.errors);
  };

  return (
    <Modal title="Nuevo proyecto" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field label="Nombre del proyecto *" htmlFor="pr-name" error={errors.name}>
          <input id="pr-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Product Goal *" htmlFor="pr-goal" error={errors.productGoal} hint="El objetivo de largo plazo que orienta el backlog.">
          <input id="pr-goal" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </Field>
        <Field label="Descripción" htmlFor="pr-desc" error={errors.description}>
          <textarea id="pr-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Límite WIP (In Progress) *" htmlFor="pr-wip" error={errors.wipLimit}>
          <input id="pr-wip" type="number" min={1} max={20} value={wip} onChange={(e) => setWip(e.target.value)} />
        </Field>
        <Field label="Definition of Done (un criterio por línea)" htmlFor="pr-dod">
          <textarea id="pr-dod" rows={3} value={dod} onChange={(e) => setDod(e.target.value)} />
        </Field>
        {errors._ && <p className="form-error" role="alert">{errors._}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary">Crear proyecto</button>
        </div>
      </form>
    </Modal>
  );
}

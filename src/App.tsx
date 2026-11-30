import { useCallback, useEffect, useState } from 'react';
import type { AppState, Result } from './domain/types';
import { loadState, saveState } from './domain/storage';
import { buildSeed } from './domain/seed';
import { todayStr, formatDate } from './domain/dates';
import { Confirm } from './components/ui';
import { ItemModal } from './components/ItemModal';
import { ProjectModal } from './components/ProjectModal';
import { deleteItem } from './domain/ops';
import { Dashboard } from './views/Dashboard';
import { Backlog } from './views/Backlog';
import { Board } from './views/Board';
import { Sprints } from './views/Sprints';
import { Settings } from './views/Settings';

type Tab = 'dashboard' | 'backlog' | 'board' | 'sprints' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Panel' },
  { id: 'backlog', label: 'Product Backlog' },
  { id: 'board', label: 'Tablero' },
  { id: 'sprints', label: 'Sprints' },
  { id: 'settings', label: 'Proyecto' },
];
const UI_KEY = 'agile-project-hub:ui';

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState() ?? buildSeed(todayStr()));
  const [projectId, setProjectId] = useState<string>(() => {
    try { return localStorage.getItem(UI_KEY) ?? ''; } catch { return ''; }
  });
  const [tab, setTab] = useState<Tab>('dashboard');
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [itemModal, setItemModal] = useState<string | 'new' | null>(null);
  const [delItem, setDelItem] = useState<string | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [resetAsk, setResetAsk] = useState(false);
  const [saveOk, setSaveOk] = useState(true);

  useEffect(() => { setSaveOk(saveState(state)); }, [state]);
  const project = state.projects.find((p) => p.id === projectId) ?? state.projects[0];
  useEffect(() => {
    try { if (project) localStorage.setItem(UI_KEY, project.id); } catch { /* sin almacenamiento */ }
  }, [project]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const act = useCallback((fn: (s: AppState) => Result, okMsg?: string): Result => {
    const r = fn(state);
    if (r.ok) {
      if (r.state !== state) setState(r.state);
      if (okMsg) setToast({ kind: 'ok', text: okMsg });
    } else if (r.errors._) {
      setToast({ kind: 'error', text: r.errors._ });
    }
    return r;
  }, [state]);

  const today = todayStr();
  const items = project ? state.items.filter((i) => i.projectId === project.id) : [];
  const sprints = project ? state.sprints.filter((s) => s.projectId === project.id) : [];
  const editing = typeof itemModal === 'string' && itemModal !== 'new' ? state.items.find((i) => i.id === itemModal) ?? null : null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="logo" aria-hidden>✓</span><div><strong>Agile Project Hub</strong><small>Gestión ágil de proyectos</small></div></div>
        <div className="project-switch">
          {state.projects.length > 0 && (
            <>
              <label htmlFor="project-select" className="sr-only">Proyecto</label>
              <select id="project-select" value={project?.id} onChange={(e) => { setProjectId(e.target.value); setTab('dashboard'); }}>
                {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </>
          )}
          <button className="btn primary" onClick={() => setNewProject(true)}>+ Nuevo proyecto</button>
        </div>
      </header>

      {!saveOk && <div className="banner" role="alert">No se pudo guardar en el navegador (almacenamiento local no disponible). Los cambios se perderán al recargar.</div>}

      {!project ? (
        <main className="content"><div className="card empty">
          <h2>Bienvenido a Agile Project Hub</h2>
          <p>No hay proyectos. Crea uno nuevo o restablece los datos de demostración.</p>
          <div className="actions"><button className="btn primary" onClick={() => setNewProject(true)}>Crear proyecto</button>
            <button className="btn" onClick={() => setState(buildSeed(todayStr()))}>Cargar demo</button></div>
        </div></main>
      ) : (
        <>
          <nav className="tabs" aria-label="Secciones">
            {TABS.map((t) => (
              <button key={t.id} className={'tab' + (tab === t.id ? ' active' : '')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </nav>
          <main className="content">
            <div className="page-head">
              <h1>{project.name}</h1>
              <p className="muted">{project.description} <span className="small">· Hoy: {formatDate(today)}</span></p>
            </div>
            {tab === 'dashboard' && <Dashboard project={project} items={items} sprints={sprints} today={today} openItem={setItemModal} />}
            {tab === 'backlog' && <Backlog project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} newItem={() => setItemModal('new')} />}
            {tab === 'board' && <Board key={project.id} project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} />}
            {tab === 'sprints' && <Sprints key={project.id} project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} />}
            {tab === 'settings' && <Settings key={project.id} project={project} act={act} onDeleted={() => { setProjectId(''); setTab('dashboard'); }} />}
          </main>
        </>
      )}

      <footer className="footer">
        <span>Datos ficticios de demostración · se guardan solo en este navegador (localStorage).</span>
        <button className="link" onClick={() => setResetAsk(true)}>Restablecer datos de demostración</button>
      </footer>

      {toast && <div className={'toast ' + toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>{toast.text}</div>}
      {project && itemModal && (itemModal === 'new' || editing) && (
        <ItemModal key={itemModal} project={project} item={editing} act={act} onClose={() => setItemModal(null)} onDelete={editing ? () => setDelItem(editing.id) : undefined} />
      )}
      {delItem && <Confirm title="Eliminar actividad" message="¿Eliminar esta actividad del Product Backlog? No se puede deshacer." confirmLabel="Eliminar"
        onCancel={() => setDelItem(null)} onConfirm={() => { act((s) => deleteItem(s, delItem), 'Actividad eliminada.'); setDelItem(null); setItemModal(null); }} />}
      {newProject && <ProjectModal act={act} onClose={() => setNewProject(false)} onCreated={(id) => { setProjectId(id); setTab('dashboard'); }} />}
      {resetAsk && <Confirm title="Restablecer demostración" message="Se reemplazarán todos los datos actuales por los de demostración." confirmLabel="Restablecer"
        onCancel={() => setResetAsk(false)} onConfirm={() => { setState(buildSeed(todayStr())); setProjectId(''); setResetAsk(false); setToast({ kind: 'ok', text: 'Datos de demostración restablecidos.' }); }} />}
    </div>
  );
}

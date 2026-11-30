import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppState, Result } from './domain/types';
import { loadState, saveState } from './domain/storage';
import { buildSeed } from './domain/seed';
import { todayStr, formatDate } from './domain/dates';
import { Confirm, Modal } from './components/ui';
import { applyImport, buildExport, summarizeImport, validateImport, type ExportFile } from './domain/exchange';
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
  // V1.3: aviso al salir de Ajustes con cambios sin guardar
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState<{ go: () => void } | null>(null);
  const [saveOk, setSaveOk] = useState(true);
  const [importErrors, setImportErrors] = useState<{ name: string; errors: string[] } | null>(null);
  const [importPending, setImportPending] = useState<{ file: ExportFile; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
    } else if (r.errors._ && !r.errors.dodImpact) { // dodImpact abre su propio diálogo de confirmación
      setToast({ kind: 'error', text: r.errors._ });
    }
    return r;
  }, [state]);

  const download = (file: ExportFile, name: string) => {
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const stamp = () => todayStr();
  const exportAll = () => { download(buildExport(state), `agile-project-hub_todo_${stamp()}.json`); setToast({ kind: 'ok', text: 'Exportación completa generada.' }); };
  const exportProject = () => {
    if (!project) return;
    const slug = project.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'proyecto';
    download(buildExport(state, project.id), `agile-project-hub_${slug}_${stamp()}.json`);
    setToast({ kind: 'ok', text: `Proyecto «${project.name}» exportado.` });
  };
  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    let text = '';
    try { text = await f.text(); } catch { setImportErrors({ name: f.name, errors: ['No se pudo leer el archivo.'] }); return; }
    const check = validateImport(text, state);
    if (!check.ok) setImportErrors({ name: f.name, errors: check.errors });
    else setImportPending({ file: check.file, name: f.name });
  };
  const confirmImport = () => {
    if (!importPending) return;
    const next = applyImport(state, importPending.file);
    setState(next);
    setProjectId(importPending.file.data.projects[0]?.id ?? '');
    setTab('dashboard');
    setImportPending(null);
    setToast({ kind: 'ok', text: 'Importación aplicada.' });
  };

  useEffect(() => { if (tab !== 'settings') setSettingsDirty(false); }, [tab]);
  useEffect(() => {
    if (!(tab === 'settings' && settingsDirty)) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [tab, settingsDirty]);
  const guard = (go: () => void) => { if (tab === 'settings' && settingsDirty) setLeaveAsk({ go }); else go(); };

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
              <select id="project-select" value={project?.id} onChange={(e) => { const v = e.target.value; guard(() => { setProjectId(v); setTab('dashboard'); }); }}>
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
              <button key={t.id} className={'tab' + (tab === t.id ? ' active' : '')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => guard(() => setTab(t.id))}>{t.label}</button>
            ))}
          </nav>
          <main className="content" id="main" tabIndex={-1}>
            <div className="page-head">
              <h1>{project.name}</h1>
              <p className="muted">{project.description} <span className="small">· Hoy: {formatDate(today)}</span></p>
            </div>
            {tab === 'dashboard' && <Dashboard project={project} items={items} sprints={sprints} today={today} openItem={setItemModal} />}
            {tab === 'backlog' && <Backlog project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} newItem={() => setItemModal('new')} />}
            {tab === 'board' && <Board key={project.id} project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} />}
            {tab === 'sprints' && <Sprints key={project.id} project={project} items={items} sprints={sprints} today={today} act={act} openItem={setItemModal} />}
            {tab === 'settings' && <Settings key={project.id} project={project} state={state} act={act} onDeleted={() => { setProjectId(''); setTab('dashboard'); }} onReset={() => setResetAsk(true)} onDirtyChange={setSettingsDirty} />}
          </main>
        </>
      )}

      <footer className="footer">
        <span>Datos ficticios de demostración · se guardan solo en este navegador (localStorage).</span>
        <span className="footer-actions">
          <button className="link" onClick={exportAll}>Exportar todo (JSON)</button>
          <button className="link" onClick={exportProject} disabled={!project}>Exportar proyecto (JSON)</button>
          <button className="link" onClick={() => fileRef.current?.click()}>Importar JSON…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Archivo JSON a importar" tabIndex={-1} onChange={onPickFile} />
          <button className="link" onClick={() => setResetAsk(true)}>Restaurar datos de demostración</button>
        </span>
      </footer>

      {toast && createPortal(<div className={'toast ' + toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>{toast.text}</div>, document.body)}
      {importErrors && (
        <Modal title="No se puede importar el archivo" onClose={() => setImportErrors(null)}>
          <p>«{importErrors.name}» no pasó la validación. <strong>No se modificó ningún dato.</strong></p>
          <ul className="small import-errors" aria-label="Errores de validación">{importErrors.errors.map((e, k) => <li key={k}>{e}</li>)}</ul>
          <div className="actions"><button className="btn primary" onClick={() => setImportErrors(null)} data-autofocus>Entendido</button></div>
        </Modal>
      )}
      {importPending && (() => {
        const sum = summarizeImport(importPending.file, state);
        return (
          <Confirm title="Confirmar importación" tone="primary" confirmLabel="Importar y reemplazar" onCancel={() => setImportPending(null)} onConfirm={confirmImport}
            message={sum.replacesAll
              ? `El archivo «${importPending.name}» es válido. Se REEMPLAZARÁN todos los datos actuales (${state.projects.length} proyecto(s), ${state.items.length} actividad(es)) por ${sum.projects} proyecto(s), ${sum.items} actividad(es) y ${sum.sprints} sprint(s).`
              : `El archivo «${importPending.name}» es válido (${sum.projects} proyecto(s), ${sum.items} actividad(es), ${sum.sprints} sprint(s)). ${sum.replacing.length ? `Reemplazará el contenido actual de: ${sum.replacing.map((n) => `«${n}»`).join(', ')}.` : 'Se agregará como proyecto nuevo.'}`}>
            <p className="muted small">Esta acción no se puede deshacer; considera exportar primero.</p>
          </Confirm>
        );
      })()}
      {project && itemModal && (itemModal === 'new' || editing) && (
        <ItemModal key={itemModal} project={project} item={editing} sprints={sprints} act={act} onClose={() => setItemModal(null)} onDelete={editing ? () => setDelItem(editing.id) : undefined} />
      )}
      {delItem && <Confirm title="Eliminar actividad" message="¿Eliminar esta actividad del Product Backlog? No se puede deshacer." confirmLabel="Eliminar"
        onCancel={() => setDelItem(null)} onConfirm={() => { act((s) => deleteItem(s, delItem), 'Actividad eliminada.'); setDelItem(null); setItemModal(null); }} />}
      {newProject && <ProjectModal act={act} onClose={() => setNewProject(false)} onCreated={(id) => { setProjectId(id); setTab('dashboard'); }} />}
      {leaveAsk && (
        <Confirm title="Cambios sin guardar" tone="primary" confirmLabel="Descartar cambios y salir"
          message="Tienes cambios sin guardar en la configuración del proyecto. Si sales ahora, se perderán."
          onCancel={() => setLeaveAsk(null)} onConfirm={() => { const g = leaveAsk.go; setLeaveAsk(null); setSettingsDirty(false); g(); }} />
      )}
      {resetAsk && (
        <Confirm title="Restaurar datos de demostración" confirmLabel="Restaurar datos de demostración"
          message="Se reemplazarán TODOS los datos actuales por los datos ficticios de demostración. Esta acción no se puede deshacer."
          onCancel={() => setResetAsk(false)}
          onConfirm={() => { setState(buildSeed(todayStr())); setProjectId(''); setTab('dashboard'); setResetAsk(false); setToast({ kind: 'ok', text: 'Datos de demostración restaurados.' }); }}>
          <p className="small" data-testid="reset-counts">Datos que se perderán: {state.projects.length} proyecto(s), {state.items.length} actividad(es), {state.sprints.length} sprint(s). Si quieres conservarlos, exporta antes un JSON.</p>
        </Confirm>
      )}
    </div>
  );
}

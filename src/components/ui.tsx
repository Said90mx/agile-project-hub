import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PRIORITY_LABEL, type Priority } from '../domain/types';

/* ── Accesibilidad de modales (V1.1): trampa de foco, Escape solo en el modal superior, restauración del foco,
      fondo inerte y etiquetado con aria-labelledby. Los modales apilados (p. ej. confirmaciones) se manejan con una pila. ── */
const modalStack: symbol[] = [];
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function setBackgroundInert(on: boolean) {
  const root = document.getElementById('root');
  if (!root) return;
  if (on) { root.setAttribute('inert', ''); root.setAttribute('aria-hidden', 'true'); }
  else { root.removeAttribute('inert'); root.removeAttribute('aria-hidden'); }
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const me = Symbol('modal');
    const opener = document.activeElement as HTMLElement | null;
    modalStack.push(me);
    setBackgroundInert(true);
    const el = ref.current!;
    const lowerModals = () => Array.from(document.querySelectorAll<HTMLElement>('.overlay')).filter((o) => o !== el.parentElement);
    // Los modales inferiores quedan inertes mientras exista uno superior.
    lowerModals().forEach((o) => { o.setAttribute('inert', ''); o.setAttribute('aria-hidden', 'true'); });
    const first = el.querySelector<HTMLElement>('.modal-body input,.modal-body select,.modal-body textarea') ??
      el.querySelector<HTMLElement>('[data-autofocus]') ?? el;
    first.focus();

    const onKey = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== me) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (items.length === 0) { e.preventDefault(); el.focus(); return; }
      const a = items[0], z = items[items.length - 1], cur = document.activeElement;
      if (e.shiftKey && (cur === a || cur === el)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && cur === z) { e.preventDefault(); a.focus(); }
      else if (!el.contains(cur)) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const idx = modalStack.indexOf(me);
      if (idx >= 0) modalStack.splice(idx, 1);
      if (modalStack.length === 0) setBackgroundInert(false);
      else {
        const overlays = Array.from(document.querySelectorAll<HTMLElement>('.overlay'));
        const top = overlays[overlays.length - 1];
        top?.removeAttribute('inert'); top?.removeAttribute('aria-hidden');
      }
      // Restaura el foco al elemento que abrió el modal; si ya no existe, al contenido principal.
      queueMicrotask(() => {
        const act = document.activeElement; if (act && act !== document.body && act.closest('.modal')) return; // el foco ya está en otro modal (p. ej. reinicio de StrictMode)
        if (opener && document.contains(opener) && !opener.closest('[inert]')) opener.focus();
        else document.getElementById('main')?.focus();
      });
    };
  }, []);

  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, error, children, hint, htmlFor }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className={'field' + (error ? ' has-error' : '')}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <small className="hint">{hint}</small>}
      {error && <small className="error" role="alert" id={htmlFor + '-err'}>{error}</small>}
    </div>
  );
}

export function PriorityBadge({ p }: { p: Priority }) {
  return <span className={'badge prio-' + p}>{PRIORITY_LABEL[p]}</span>;
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="progress-fill" style={{ width: `${value}%` }} />
    </div>
  );
}

export function Confirm({ title, message, confirmLabel, onConfirm, onCancel, children, tone = 'danger' }: {
  title: string; message: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void;
  children?: ReactNode; tone?: 'danger' | 'primary';
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{message}</p>
      {children}
      <div className="actions">
        <button className="btn" onClick={onCancel} data-autofocus>Cancelar</button>
        <button className={'btn ' + tone} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

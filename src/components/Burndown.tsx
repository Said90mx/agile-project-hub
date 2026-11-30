import type { BacklogItem, Sprint } from '../domain/types';
import { computeBurndown } from '../domain/burndown';
import { formatDate } from '../domain/dates';

/** Burndown con datos reales del historial registrado por la app. Si faltan datos, explica por qué no se grafica. */
export function Burndown({ sprint, items, today }: { sprint: Sprint; items: BacklogItem[]; today: string }) {
  const b = computeBurndown(sprint, items, today);
  if (!b.ok) {
    return (
      <div className="burndown-empty" role="note">
        <strong>Burndown no disponible.</strong> <span className="muted">{b.reason}</span>
      </div>
    );
  }
  const W = 560, H = 240, L = 44, R = 16, T = 16, B = 44;
  const max = Math.max(1, b.committed, ...b.points.map((p) => p.remaining ?? 0));
  const n = Math.max(1, b.points.length - 1);
  const x = (k: number) => L + (k / n) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ideal = b.points.map((p, k) => `${x(k)},${y(p.ideal)}`).join(' ');
  const actualPts = b.points.map((p, k) => (p.remaining === null ? null : { k, v: p.remaining })).filter((p): p is { k: number; v: number } => p !== null);
  const actual = actualPts.map((p) => `${x(p.k)},${y(p.v)}`).join(' ');
  const last = actualPts[actualPts.length - 1];
  const label = `Burndown de ${sprint.name}: comprometidos ${b.committed} story points; restantes al ${formatDate(b.points[last.k].date)}: ${last.v}.`;
  const ticks = [0, Math.round(max / 2), max];
  return (
    <figure className="burndown">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="burndown-svg">
        {ticks.map((t) => (
          <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 6} y={y(t) + 4} textAnchor="end" className="axis">{t}</text></g>
        ))}
        <polyline points={ideal} className="line-ideal" fill="none" />
        <polyline points={actual} className="line-actual" fill="none" />
        {actualPts.map((p) => <circle key={p.k} cx={x(p.k)} cy={y(p.v)} r={3.5} className="dot-actual" />)}
        {b.points.map((p, k) => (k === 0 || k === n || k % Math.ceil(n / 6) === 0) && (
          <text key={p.date} x={x(k)} y={H - 22} textAnchor="middle" className="axis">{p.date.slice(5)}</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" className="axis">Fecha (MM-DD) · eje Y: story points restantes</text>
      </svg>
      <figcaption className="small">
        <span className="legend"><i className="swatch solid" /> Real (registrado)</span>
        <span className="legend"><i className="swatch dashed" /> Ideal (lineal)</span>
        <span className="muted"> · Comprometido: {b.committed} pts. Calculado con el historial de asignaciones, estados y estimaciones registrado por la app.</span>
      </figcaption>
      <details>
        <summary>Ver datos del burndown</summary>
        <table className="mini-table" aria-label="Datos del burndown">
          <thead><tr><th>Fecha</th><th>Restante real</th><th>Ideal</th></tr></thead>
          <tbody>{b.points.map((p) => <tr key={p.date}><td>{formatDate(p.date)}</td><td>{p.remaining ?? '—'}</td><td>{p.ideal}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

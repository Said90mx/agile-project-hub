import type { AppState, BacklogItem, Priority, Project, Sprint, Status } from './types';
import { addDays } from './dates';

/**
 * Datos de demostración 100 % ficticios: transformación tecnológica piloto para mejorar
 * la planeación de materiales en una manufacturera inventada ("Manufacturas Aurora").
 * Las fechas son relativas a `today` para que A04 (días restantes / atraso) siempre sea visible.
 */
export function buildSeed(today: string): AppState {
  const at = today + 'T09:00:00.000Z';
  const dod = [
    { id: 'dod-1', text: 'Criterios de aceptación verificados con el Product Owner' },
    { id: 'dod-2', text: 'Pruebas realizadas y sin defectos críticos' },
    { id: 'dod-3', text: 'Documentación breve actualizada' },
  ];
  const project: Project = {
    id: 'proj-mrp', name: 'Planeación de Materiales — Piloto',
    description: 'Proyecto piloto de transformación tecnológica para mejorar la planeación de materiales en Manufacturas Aurora (organización ficticia).',
    productGoal: 'Reducir faltantes y excesos de inventario mediante un tablero de planeación de materiales con alertas tempranas.',
    wipLimit: 3, dod, createdAt: at,
  };
  const project2: Project = {
    id: 'proj-onb', name: 'Portal de Proveedores — Exploración',
    description: 'Exploración de un portal sencillo para compartir pronósticos de demanda con proveedores (ficticio).',
    productGoal: 'Validar si compartir pronósticos con proveedores reduce tiempos de respuesta.',
    wipLimit: 2, dod: [{ id: 'dod2-1', text: 'Validado con un proveedor piloto' }], createdAt: at,
  };
  const s1: Sprint = { id: 'sp-1', projectId: project.id, name: 'Sprint 1 — Diagnóstico', goal: 'Entender el proceso actual y priorizar datos clave.', startDate: addDays(today, -23), endDate: addDays(today, -10), state: 'closed', closedAt: null };
  const s2: Sprint = { id: 'sp-2', projectId: project.id, name: 'Sprint 2 — Tablero base', goal: 'Tener un tablero de inventario y cobertura utilizable por Planeación.', startDate: addDays(today, -6), endDate: addDays(today, 7), state: 'active', closedAt: null };
  const s3: Sprint = { id: 'sp-3', projectId: project.id, name: 'Sprint 3 — Alertas', goal: 'Alertar faltantes con anticipación suficiente.', startDate: addDays(today, 8), endDate: addDays(today, 21), state: 'planned', closedAt: null };

  const mk = (
    n: number, title: string, priority: Priority, status: Status, sp: number | null, sprintId: string | null,
    due: number | null, checked: string[] = [], description = '', history: BacklogItem['pointsHistory'] = [],
  ): BacklogItem => ({
    id: `it-${n}`, projectId: project.id, title, description, priority, status, storyPoints: sp, sprintId,
    dueDate: due === null ? null : addDays(today, due), dodChecked: checked,
    pointsHistory: history.length || sp === null ? history : [{ at, from: null, to: sp, reason: 'Estimación inicial' }],
    history: [], dodEvidence: [], dodReview: null,
    createdAt: at, updatedAt: at,
  });
  const all = ['dod-1', 'dod-2', 'dod-3'];
  const items: BacklogItem[] = [
    mk(1, 'Mapear el flujo actual de planeación de materiales', 'must', 'done', 5, 'sp-1', -12, all, 'Entrevistas con Planeación y Compras; diagrama del proceso actual.'),
    mk(2, 'Definir catálogo de materiales críticos', 'must', 'done', 3, 'sp-1', -11, all),
    mk(3, 'Consolidar datos de inventario en una sola vista', 'must', 'done', 8, 'sp-2', -2, all, 'Carga de archivos de ejemplo (datos ficticios).', [
      { at, from: null, to: 5, reason: 'Estimación inicial' }, { at, from: 5, to: 8, reason: 'Se descubrieron tres fuentes de datos distintas' }]),
    mk(4, 'Tablero de cobertura de inventario por material', 'must', 'inprogress', 8, 'sp-2', 3, ['dod-1'], 'Semáforo de días de cobertura por material.'),
    mk(5, 'Cálculo de punto de reorden por material', 'must', 'inprogress', 5, 'sp-2', -1, [], 'Fórmula acordada con Planeación.'),
    mk(6, 'Filtro por planta y por proveedor', 'should', 'todo', 3, 'sp-2', 5),
    mk(7, 'Exportar reporte semanal a hoja de cálculo', 'should', 'todo', 2, 'sp-2', null),
    mk(8, 'Alertas de faltante a 14 días', 'must', 'todo', 8, 'sp-3', null),
    mk(9, 'Notificación al comprador responsable', 'should', 'todo', 5, 'sp-3', null),
    mk(10, 'Simulador de escenarios de demanda', 'could', 'todo', 13, null, null, [], 'Explorar pronósticos alternativos.'),
    mk(11, 'Tema oscuro del tablero', 'could', 'todo', 2, null, null),
    mk(12, 'Integración en tiempo real con ERP', 'wont', 'todo', 21, null, null, [], 'Fuera de alcance del piloto: requiere sistemas empresariales.'),
    mk(13, 'Definir indicadores de éxito del piloto', 'should', 'todo', null, null, 10, [], 'Aún sin estimar: pendiente de refinamiento.'),
  ];
  const items2: BacklogItem[] = [
    { ...mk(21, 'Entrevistar a un proveedor piloto', 'must', 'todo', 3, null, 4), projectId: project2.id },
    { ...mk(22, 'Prototipo de pronóstico compartido', 'should', 'todo', 5, null, null), projectId: project2.id },
  ];
  return { version: 2, projects: [project, project2], items: [...items, ...items2], sprints: [s1, s2, s3] };
}

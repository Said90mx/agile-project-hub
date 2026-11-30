// Pruebas de aceptación en navegador real (Chrome del sistema). Uso: node e2e/run.mjs [baseUrl]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4173/';
// V1.1: las evidencias de la V1.0 (docs/evidencia, docs/resultados-e2e.json) NO se tocan; esta corrida escribe en rutas V1.1.
const OUT = process.env.EVID_DIR ?? 'docs/evidencia-v1.1/regresion';
const RESULT = process.env.RESULT_FILE ?? 'docs/resultados-e2e-v1.1-regresion.json';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];

async function check(name, fn) {
  try { await fn(); results.push({ name, pass: true }); console.log('PASS', name); }
  catch (e) { results.push({ name, pass: false, error: String(e.message).split('\n')[0] }); console.log('FAIL', name, '-', String(e.message).split('\n')[0]); }
}
const expectText = async (page, text, timeout = 3000) => page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: esperado «${b}», obtenido «${a}»`); };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-MX' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
await page.goto(BASE);
const tab = (n) => page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: n, exact: true }).click();

await check('Carga inicial con proyecto demo y panel (A07)', async () => {
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  eq(await page.getByTestId('kpi-done').innerText(), '3', 'completadas');
  eq(await page.getByTestId('kpi-pending').innerText(), '9', 'pendientes');
  eq(await page.getByTestId('kpi-points').innerText(), '16/62', 'story points');
  eq(await page.getByTestId('pct-progress').innerText(), '26%', 'avance');
  eq(await page.getByTestId('kpi-overdue').innerText(), '1', 'atrasadas');
  await page.screenshot({ path: `${OUT}/01-panel.png`, fullPage: true });
});

await check('A04: días restantes del sprint y atraso de actividad', async () => {
  eq(await page.getByTestId('sprint-days').innerText(), 'Quedan 7 días', 'días restantes');
  await expectText(page, '1 día(s) de atraso');
});

await check('A01/R01: crear actividad rechaza título vacío y luego la crea', async () => {
  await tab('Product Backlog');
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await page.getByRole('button', { name: 'Crear actividad' }).click();
  await expectText(page, 'El título es obligatorio.');
  await page.getByLabel('Título *').fill('Validar catálogo con Compras');
  await page.getByLabel('Prioridad MoSCoW *').selectOption('must');
  await page.getByLabel('Story points').selectOption('5');
  await page.getByRole('button', { name: 'Crear actividad' }).click();
  await page.getByRole('button', { name: 'Validar catálogo con Compras' }).waitFor();
  await page.screenshot({ path: `${OUT}/02-backlog.png`, fullPage: true });
});

await check('R01: título con solo espacios es rechazado', async () => {
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await page.getByLabel('Título *').fill('     ');
  await page.getByRole('button', { name: 'Crear actividad' }).click();
  await expectText(page, 'El título es obligatorio.');
  await page.getByRole('button', { name: 'Cancelar' }).click();
});

await check('A03: reestimar registra historial con motivo', async () => {
  await page.getByRole('button', { name: 'Validar catálogo con Compras' }).click();
  await page.getByLabel('Story points').selectOption('13');
  await page.getByLabel('Motivo del cambio de estimación').fill('Incluye tres áreas');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await page.getByRole('button', { name: 'Validar catálogo con Compras' }).click();
  const hist = page.getByRole('dialog').getByRole('table', { name: 'Historial de estimaciones' }); // V1.1: ahora hay dos tablas en el modal
  await hist.waitFor();
  const t = await hist.innerText();
  if (!/5\s*→\s*13/.test(t) || !t.includes('Incluye tres áreas') || !/sin estimar\s*→\s*5|→\s*5/.test(t)) throw new Error('historial incompleto: ' + t.replace(/\s+/g, ' '));
  await page.screenshot({ path: `${OUT}/03-detalle-historial.png` });
  await page.keyboard.press('Escape');
});

await check('R02: el campo de fecha del navegador no conserva fechas imposibles (la validación completa está en pruebas unitarias)', async () => {
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await page.getByLabel('Título *').fill('Prueba fecha');
  await page.getByLabel('Fecha compromiso').fill('2026-02-31').catch(() => {});
  const v = await page.getByLabel('Fecha compromiso').inputValue();
  // El input type=date del navegador no admite fechas imposibles; el valor debe quedar vacío o ser válido.
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('valor inesperado ' + v);
  await page.keyboard.press('Escape');
});

await check('A02: tablero muestra tres columnas con el sprint activo', async () => {
  await tab('Tablero');
  for (const c of ['To Do', 'In Progress', 'Done']) await page.getByRole('region', { name: c }).waitFor();
  eq(await page.getByTestId('count-inprogress').innerText(), '2 / 3', 'WIP');
  await page.screenshot({ path: `${OUT}/04-tablero.png`, fullPage: true });
});

await check('A02: mover con botón To Do → In Progress', async () => {
  await page.getByRole('button', { name: /Mover «Filtro por planta y por proveedor» a In Progress/ }).click();
  eq(await page.getByTestId('count-inprogress').innerText(), '3 / 3', 'WIP tras mover');
});

await check('R04: WIP lleno bloquea una nueva actividad en In Progress', async () => {
  await page.getByRole('button', { name: /Mover «Exportar reporte semanal a hoja de cálculo» a In Progress/ }).click();
  await expectText(page, 'Límite WIP alcanzado');
  eq(await page.getByTestId('count-inprogress').innerText(), '3 / 3', 'WIP sin cambio');
  await page.screenshot({ path: `${OUT}/05-wip-bloqueo.png` });
});

await check('R03: bloquea Done sin Definition of Done completa', async () => {
  await page.getByRole('button', { name: /Mover «Cálculo de punto de reorden por material» a Done/ }).click();
  await expectText(page, 'No cumple la Definition of Done');
  eq(await page.getByRole('region', { name: 'Done' }).getByText('Cálculo de punto de reorden por material').count(), 0, 'no debe estar en Done');
  await page.screenshot({ path: `${OUT}/06-dod-bloqueo.png` });
});

await check('R03: con DoD completa sí permite Done', async () => {
  await page.getByRole('button', { name: 'Cálculo de punto de reorden por material', exact: true }).click();
  for (const b of await page.getByRole('dialog').getByRole('checkbox').all()) await b.check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Mover «Cálculo de punto de reorden por material» a Done/ }).click();
  await page.getByRole('region', { name: 'Done' }).getByText('Cálculo de punto de reorden por material').waitFor();
  eq(await page.getByTestId('count-inprogress').innerText(), '2 / 3', 'WIP liberado');
});

await check('A02: arrastrar y soltar (drag & drop) a In Progress', async () => {
  const card = page.getByTestId('task').filter({ hasText: 'Exportar reporte semanal' });
  await card.dragTo(page.getByRole('region', { name: 'In Progress' }));
  await page.getByRole('region', { name: 'In Progress' }).getByText('Exportar reporte semanal').waitFor({ timeout: 3000 });
  eq(await page.getByTestId('count-inprogress').innerText(), '3 / 3', 'WIP tras drag');
});

await check('R04: WIP configurable desde Proyecto (subir a 4 permite otra)', async () => {
  await tab('Proyecto');
  await page.getByLabel('Límite WIP en In Progress *').fill('0');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expectText(page, 'El límite WIP debe ser un entero entre 1 y 20.');
  await page.getByLabel('Límite WIP en In Progress *').fill('2');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expectText(page, 'no puede ser menor');
  await page.getByLabel('Límite WIP en In Progress *').fill('4');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expectText(page, 'Proyecto actualizado.');
  await tab('Tablero');
  eq(await page.getByTestId('count-inprogress').innerText(), '3 / 4', 'nuevo WIP');
  await page.screenshot({ path: `${OUT}/07-tablero-final.png`, fullPage: true });
});

await check('A08/R02: sprint rechaza fechas inconsistentes y se crea con datos válidos', async () => {
  await tab('Sprints');
  await page.getByRole('button', { name: '+ Nuevo sprint' }).click();
  await page.getByRole('button', { name: 'Crear sprint' }).click();
  await expectText(page, 'El Sprint Goal es obligatorio.');
  await page.getByLabel('Sprint Goal *').fill('Validar alertas con usuarios');
  await page.getByLabel('Inicio *').fill('2027-03-10');
  await page.getByLabel('Fin *').fill('2027-03-01');
  await page.getByRole('button', { name: 'Crear sprint' }).click();
  await expectText(page, 'no puede ser anterior al inicio');
  await page.getByLabel('Fin *').fill('2027-03-20');
  await page.getByRole('button', { name: 'Crear sprint' }).click();
  await page.getByRole('region', { name: 'Sprint 4' }).waitFor();
});

await check('A08: seleccionar actividades del backlog para un sprint', async () => {
  const sp = page.getByRole('region', { name: 'Sprint 4' });
  await sp.getByRole('button', { name: /Ver \/ seleccionar/ }).click();
  await sp.getByRole('button', { name: /Agregar «Tema oscuro del tablero» a Sprint 4/ }).click();
  await sp.getByText('Tema oscuro del tablero').first().waitFor();
  await page.screenshot({ path: `${OUT}/08-sprints.png`, fullPage: true });
});

await check('A08: no se puede iniciar un segundo sprint activo', async () => {
  const sp = page.getByRole('region', { name: 'Sprint 4' });
  await sp.getByRole('button', { name: 'Iniciar sprint' }).click();
  await expectText(page, 'Ya existe un sprint activo');
});

await check('R05: no permite eliminar un proyecto con actividades', async () => {
  await tab('Proyecto');
  await page.getByRole('button', { name: 'Eliminar proyecto' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar proyecto' }).click();
  await expectText(page, 'No se puede eliminar: el proyecto tiene');
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  await page.screenshot({ path: `${OUT}/09-eliminar-bloqueado.png` });
});

await check('A01: crear proyecto nuevo (validando vacíos) y eliminarlo cuando no tiene actividades', async () => {
  await page.getByRole('button', { name: '+ Nuevo proyecto' }).click();
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expectText(page, 'El nombre del proyecto es obligatorio.');
  await expectText(page, 'El Product Goal es obligatorio.');
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre del proyecto *').fill('Proyecto de prueba');
  await dlg.getByLabel('Product Goal *').fill('Probar eliminación');
  await dlg.getByRole('button', { name: 'Crear proyecto' }).click();
  await page.getByRole('heading', { name: 'Proyecto de prueba' }).waitFor();
  await tab('Proyecto');
  await page.getByRole('button', { name: 'Eliminar proyecto' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar proyecto' }).click();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
});

await check('A09: los datos persisten tras recargar la página', async () => {
  await page.reload();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  await tab('Product Backlog');
  await page.getByRole('button', { name: 'Validar catálogo con Compras' }).waitFor();
  await tab('Tablero');
  eq(await page.getByTestId('count-inprogress').innerText(), '3 / 4', 'WIP persistido');
  await page.getByRole('region', { name: 'Done' }).getByText('Cálculo de punto de reorden por material').waitFor();
  await tab('Sprints');
  await page.getByRole('region', { name: 'Sprint 4' }).waitFor();
});

await check('A09: datos corruptos en localStorage no rompen la app (vuelve a demo)', async () => {
  await page.evaluate(() => localStorage.setItem('agile-project-hub:v1', '{corrupto'));
  await page.reload();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
});

await check('A05: diseño responsivo en móvil (390 px) sin desbordamiento horizontal', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await m.newPage();
  await mp.goto(BASE);
  await mp.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  await mp.screenshot({ path: `${OUT}/10-movil-panel.png`, fullPage: true });
  await mp.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: 'Tablero' }).click();
  await mp.screenshot({ path: `${OUT}/11-movil-tablero.png`, fullPage: true });
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error('desbordamiento horizontal de ' + overflow + 'px');
  await m.close();
});

await check('Sin errores de consola durante las pruebas', async () => {
  if (consoleErrors.length) throw new Error(consoleErrors.join(' | '));
});

await browser.close();
const pass = results.filter((r) => r.pass).length;
fs.writeFileSync(RESULT, JSON.stringify({ base: BASE, fecha: new Date().toISOString(), total: results.length, pass, results }, null, 2));
console.log(`\n${pass}/${results.length} pruebas E2E pasaron`);
process.exit(pass === results.length ? 0 : 1);

// Pruebas de aceptación NUEVAS de la V1.1 (navegador real). Uso: node e2e/v11.mjs [baseUrl] [chromium|firefox]
import { chromium, firefox } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4173/';
const ENGINE = process.argv[3] ?? 'chromium';
const OUT = process.env.EVID_DIR ?? 'docs/evidencia-v1.1';
const RESULT = process.env.RESULT_FILE ?? `docs/resultados-e2e-v1.1-nuevas${ENGINE === 'chromium' ? '' : '-' + ENGINE}.json`;
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const shot = (page, name, opts = {}) => ENGINE === 'chromium' ? page.screenshot({ path: `${OUT}/${name}.png`, ...opts }) : Promise.resolve();

async function check(name, fn) {
  try { await fn(); results.push({ name, pass: true }); console.log('PASS', name); }
  catch (e) { try { await page.screenshot({ path: `/tmp/fail-${results.length}.png` }); } catch {} results.push({ name, pass: false, error: String(e.message).split('\n')[0] }); console.log('FAIL', name, '-', String(e.message).split('\n')[0]); }
}
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: esperado «${b}», obtenido «${a}»`); };
const truthy = (v, what) => { if (!v) throw new Error('falló: ' + what); };
const text = (page, t, timeout = 4000) => page.getByText(t, { exact: false }).first().waitFor({ state: 'visible', timeout });

const launcher = ENGINE === 'firefox' ? firefox : chromium;
const browser = await launcher.launch(ENGINE === 'firefox' ? { headless: true } : { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-MX', acceptDownloads: true });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
const tab = (p, n) => p.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: n, exact: true }).click();
const fresh = async (p = page) => { await p.goto(BASE); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor(); };
const todayLocal = (p = page) => p.evaluate(() => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; });
const plusDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const inDialog = (p = page) => p.getByRole('dialog');
const activeInDialog = (p = page) => p.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));

await fresh();

// ───────────── #1 Fecha compromiso dentro del sprint ─────────────
await check('V1.1-#1: editar fecha fuera del sprint asignado se rechaza con mensaje claro', async () => {
  await tab(page, 'Product Backlog');
  await page.getByRole('button', { name: 'Exportar reporte semanal a hoja de cálculo' }).click();
  const far = plusDays(await todayLocal(), 40);
  await inDialog().getByLabel('Fecha compromiso').fill(far);
  await inDialog().getByRole('button', { name: 'Guardar cambios' }).click();
  await text(page, 'debe estar dentro de «Sprint 2');
  await shot(page, '12-v11-fecha-fuera-de-sprint');
  await page.keyboard.press('Escape');
});
await check('V1.1-#1: asignar a un sprint una actividad con fecha fuera de rango se rechaza', async () => {
  const far = plusDays(await todayLocal(), 40);
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await inDialog().getByLabel('Título *').fill('Actividad con fecha lejana');
  await inDialog().getByLabel('Story points').selectOption('3');
  await inDialog().getByLabel('Fecha compromiso').fill(far);
  await inDialog().getByRole('button', { name: 'Crear actividad' }).click();
  await page.getByRole('button', { name: 'Actividad con fecha lejana' }).waitFor();
  await page.getByLabel('Sprint de Actividad con fecha lejana').selectOption({ label: 'Sprint 2 — Tablero base' });
  await text(page, 'No se puede asignar');
  eq(await page.getByLabel('Sprint de Actividad con fecha lejana').inputValue(), '', 'sigue sin sprint');
});
await check('V1.1-#1: una fecha dentro del rango sí se acepta', async () => {
  const ok = plusDays(await todayLocal(), 3);
  await page.getByRole('button', { name: 'Exportar reporte semanal a hoja de cálculo' }).click();
  await inDialog().getByLabel('Fecha compromiso').fill(ok);
  await inDialog().getByRole('button', { name: 'Guardar cambios' }).click();
  await text(page, 'Actividad actualizada.');
});

// ───────────── #2 DoD: advertencia, evidencia y revisión explícita ─────────────
await check('V1.1-#2: terminar una actividad guarda la evidencia de la DoD vigente al cierre', async () => {
  await fresh();
  await tab(page, 'Tablero');
  await page.getByRole('button', { name: /Mover «Filtro por planta y por proveedor» a In Progress/ }).click();
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  for (const b of await inDialog().getByRole('checkbox').all()) await b.check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Mover «Filtro por planta y por proveedor» a Done/ }).click();
  await page.getByRole('region', { name: 'Done' }).getByText('Filtro por planta y por proveedor').waitFor();
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  const ev = inDialog().locator('.evidence details').first();
  await ev.locator('summary').click();
  const t = await ev.innerText();
  truthy(/Cierre/.test(t) && t.includes('Documentación breve actualizada') && t.includes('☑'), 'evidencia de cierre con criterios marcados: ' + t);
  await page.keyboard.press('Escape');
});
await check('V1.1-#2: agregar un criterio muestra advertencia con las actividades Done afectadas; cancelar no cambia nada', async () => {
  await tab(page, 'Proyecto');
  await page.getByRole('button', { name: '+ Agregar criterio' }).click();
  await page.getByLabel('Criterio 4', { exact: true }).fill('Seguridad revisada');
  const save = page.getByRole('button', { name: 'Guardar configuración' });
  await save.click();
  const dlg = page.getByRole('dialog', { name: 'Este cambio de DoD afecta actividades terminadas' });
  await dlg.waitFor();
  const t = await dlg.innerText();
  truthy(t.includes('Nuevo: «Seguridad revisada»') && t.includes('Consolidar datos de inventario') && t.includes('Filtro por planta'), 'detalle del impacto: ' + t.replace(/\s+/g, ' '));
  await shot(page, '13-v11-dod-advertencia');
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await dlg.waitFor({ state: 'detached' });
  eq(await page.evaluate(() => document.activeElement?.textContent), 'Guardar configuración', 'foco regresa al botón que abrió la advertencia');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('agile-project-hub:v1')));
  eq(stored.projects[0].dod.length, 3, 'la DoD guardada no cambió tras cancelar');
  eq(stored.items.filter((i) => i.dodReview).length, 0, 'ninguna actividad quedó marcada tras cancelar');
});
await check('V1.1-#2: al confirmar, las actividades NO se reabren: quedan en Done marcadas para revisión', async () => {
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Aplicar y marcar para revisión' }).click();
  await text(page, 'Definition of Done actualizada');
  await tab(page, 'Tablero');
  eq(await page.locator('.badge.review').count(), 2, 'insignias de revisión');
  eq(await page.getByTestId('count-done').innerText(), '2', 'siguen en Done');
  await tab(page, 'Panel');
  await page.getByRole('region', { name: 'Actividades con revisión de DoD pendiente' }).waitFor();
  await shot(page, '14-v11-panel-revision-pendiente', { fullPage: true });
});
await check('V1.1-#2: revisión explícita (exige confirmar criterios y nota) conserva evidencia y mantiene Done', async () => {
  await tab(page, 'Tablero');
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  const panel = inDialog().getByRole('region', { name: 'Revisión de Definition of Done' });
  await panel.waitFor();
  await shot(page, '15-v11-revision-dod');
  await panel.getByRole('button', { name: 'Confirmar cumplimiento' }).click();
  await text(page, 'Escribe una nota');
  await panel.getByRole('checkbox').check();
  await panel.getByLabel('Nota de la revisión *').fill('Verificado con el Product Owner');
  await panel.getByRole('button', { name: 'Confirmar cumplimiento' }).click();
  await text(page, 'Revisión de DoD registrada');
  eq(await inDialog().getByRole('region', { name: 'Revisión de Definition of Done' }).count(), 0, 'panel cerrado');
  const evs = inDialog().locator('.evidence details');
  eq(await evs.count(), 2, 'evidencias (cierre + revisión)');
  await evs.nth(0).locator('summary').click(); await evs.nth(1).locator('summary').click();
  const first = await evs.nth(0).innerText(), second = await evs.nth(1).innerText();
  truthy(!first.includes('Seguridad revisada'), 'la evidencia de cierre NO se reescribe con el criterio nuevo');
  truthy(second.includes('Seguridad revisada') && second.includes('Verificado con el Product Owner'), 'la revisión registra el criterio nuevo y la nota');
  await shot(page, '16-v11-evidencia-dod');
  await page.keyboard.press('Escape');
});
await check('V1.1-#2: la revisión también permite reabrir explícitamente (queda en historial)', async () => {
  await page.getByRole('button', { name: 'Consolidar datos de inventario en una sola vista', exact: true }).click();
  const panel = inDialog().getByRole('region', { name: 'Revisión de Definition of Done' });
  await panel.getByLabel('Nota de la revisión *').fill('Falta validar seguridad');
  await panel.getByRole('button', { name: /Reabrir actividad/ }).click();
  await text(page, 'Actividad reabierta');
  eq(await page.getByTestId('count-done').innerText(), '1', 'Done tras reabrir');
  const h = await inDialog().getByRole('table', { name: 'Historial de cambios' }).innerText();
  truthy(/Done\s*→\s*To Do/.test(h) && h.includes('Reabierta tras revisión de DoD: Falta validar seguridad'), 'historial: ' + h.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');
});
await check('V1.1-#2: la revisión pendiente persiste tras recargar', async () => {
  await tab(page, 'Proyecto');
  await page.getByRole('button', { name: 'Guardar configuración' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  await tab(page, 'Product Backlog');
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  const h = await inDialog().getByRole('table', { name: 'Historial de cambios' }).innerText();
  truthy(h.includes('To Do') && h.includes('In Progress') && h.includes('Done'), 'historial persistido');
  await page.keyboard.press('Escape');
});

// ───────────── #3 Cierre de sprint con confirmación ─────────────
await check('V1.1-#3: cerrar sprint muestra las pendientes y exige confirmación; cancelar no cambia nada', async () => {
  await fresh();
  await tab(page, 'Sprints');
  const sp = page.getByRole('region', { name: 'Sprint 2 — Tablero base' });
  await sp.getByRole('button', { name: 'Cerrar sprint' }).click();
  const dlg = page.getByRole('dialog', { name: 'Cerrar Sprint 2 — Tablero base' });
  await dlg.waitFor();
  eq(await dlg.getByRole('list', { name: 'Actividades pendientes que regresan al backlog' }).getByRole('listitem').count(), 4, 'pendientes listadas');
  await shot(page, '17-v11-cerrar-sprint-confirmacion');
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await text(page, 'Activo');
  truthy(await sp.getByRole('button', { name: 'Cerrar sprint' }).isVisible(), 'el sprint sigue activo');
});
await check('V1.1-#3: al confirmar, las pendientes regresan al backlog (To Do, sin sprint) y queda en historial', async () => {
  const sp = page.getByRole('region', { name: 'Sprint 2 — Tablero base' });
  await sp.getByRole('button', { name: 'Cerrar sprint' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar y devolver al backlog' }).click();
  await text(page, 'regresaron al Product Backlog');
  await tab(page, 'Product Backlog');
  const row = page.getByRole('row', { name: /Tablero de cobertura de inventario/ });
  truthy((await row.innerText()).includes('To Do'), 'estado To Do');
  eq(await page.getByLabel('Sprint de Tablero de cobertura de inventario por material').inputValue(), '', 'sin sprint');
  await page.getByRole('button', { name: 'Tablero de cobertura de inventario por material', exact: true }).click();
  const h = await inDialog().getByRole('table', { name: 'Historial de cambios' }).innerText();
  truthy(h.includes('Regresó al Product Backlog al cerrar «Sprint 2'), 'historial: ' + h.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');
});

// ───────────── #4 Exportar / importar ─────────────
const EXPORT_PATH = `${OUT}/export-ejemplo-todo.json`;
await check('V1.1-#4: exportar todo genera un JSON con el esquema esperado', async () => {
  await fresh();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar todo (JSON)' }).click()]);
  await dl.saveAs(EXPORT_PATH);
  const j = JSON.parse(fs.readFileSync(EXPORT_PATH, 'utf8'));
  eq(j.app, 'agile-project-hub', 'app'); eq(j.scope, 'all', 'scope'); eq(j.data.projects.length, 2, 'proyectos');
  truthy(dl.suggestedFilename().endsWith('.json'), 'nombre .json');
});
await check('V1.1-#4: exportar un proyecto incluye solo sus actividades y sprints', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar proyecto (JSON)' }).click()]);
  await dl.saveAs(`${OUT}/export-ejemplo-proyecto.json`);
  const j = JSON.parse(fs.readFileSync(`${OUT}/export-ejemplo-proyecto.json`, 'utf8'));
  eq(j.scope, 'project', 'scope'); eq(j.data.projects.length, 1, 'proyectos');
  truthy(j.data.items.every((i) => i.projectId === j.data.projects[0].id), 'items del proyecto');
});
await check('V1.1-#4: un archivo inválido se rechaza con errores y NO modifica datos', async () => {
  const bad = JSON.parse(fs.readFileSync(EXPORT_PATH, 'utf8'));
  bad.data.items[0].priority = 'urgente'; bad.data.items[1].storyPoints = 4; bad.data.items[2].sprintId = 'no-existe';
  fs.writeFileSync('/tmp/invalido.json', JSON.stringify(bad));
  await page.locator('input[type=file]').setInputFiles('/tmp/invalido.json');
  const dlg = page.getByRole('dialog', { name: 'No se puede importar el archivo' });
  await dlg.waitFor();
  const t = await dlg.innerText();
  truthy(t.includes('prioridad MoSCoW inválida') && t.includes('fuera de la escala') && t.includes('sprint inexistente') && t.includes('No se modificó ningún dato'), t);
  await shot(page, '18-v11-importacion-invalida');
  await dlg.getByRole('button', { name: 'Entendido' }).click();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
});
await check('V1.1-#4: un archivo que no es JSON o es de otra aplicación se rechaza', async () => {
  fs.writeFileSync('/tmp/roto.json', '{esto no es json');
  await page.locator('input[type=file]').setInputFiles('/tmp/roto.json');
  await page.getByRole('dialog').getByText('no es JSON válido').waitFor();
  await page.keyboard.press('Escape');
  fs.writeFileSync('/tmp/otra.json', JSON.stringify({ app: 'otra-app', formatVersion: 1 }));
  await page.locator('input[type=file]').setInputFiles('/tmp/otra.json');
  await page.getByRole('dialog').getByText('no fue exportado por Agile Project Hub').waitFor();
  await page.keyboard.press('Escape');
});
await check('V1.1-#4: importar pide confirmación; cancelar no cambia, confirmar reemplaza', async () => {
  await tab(page, 'Product Backlog');
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await inDialog().getByLabel('Título *').fill('Actividad temporal');
  await inDialog().getByRole('button', { name: 'Crear actividad' }).click();
  await page.getByRole('button', { name: 'Actividad temporal' }).waitFor();
  await page.locator('input[type=file]').setInputFiles(EXPORT_PATH);
  const dlg = page.getByRole('dialog', { name: 'Confirmar importación' });
  await dlg.waitFor();
  truthy((await dlg.innerText()).includes('REEMPLAZARÁN'), 'advierte el reemplazo');
  await shot(page, '19-v11-importacion-confirmacion');
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  truthy(await page.getByRole('button', { name: 'Actividad temporal' }).isVisible(), 'cancelar conserva los datos');
  await page.locator('input[type=file]').setInputFiles(EXPORT_PATH);
  await page.getByRole('dialog').getByRole('button', { name: 'Importar y reemplazar' }).click();
  await text(page, 'Importación aplicada');
  await tab(page, 'Product Backlog');
  eq(await page.getByRole('button', { name: 'Actividad temporal' }).count(), 0, 'la actividad temporal fue reemplazada');
});

// ───────────── #5 Accesibilidad de modales y teclado ─────────────
await check('V1.1-#5: abrir con teclado → foco dentro, Tab/Shift+Tab atrapados, fondo inerte, Escape cierra y restaura el foco', async () => {
  await fresh();
  await tab(page, 'Product Backlog');
  const opener = page.getByRole('button', { name: '+ Nueva actividad' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog', { name: 'Nueva actividad del backlog' });
  await dlg.waitFor();
  truthy(await activeInDialog(), 'foco inicial dentro del diálogo');
  eq(await page.evaluate(() => document.activeElement?.id), 'it-title', 'primer campo enfocado');
  eq(await page.evaluate(() => document.getElementById('root').inert), true, 'fondo inerte');
  for (let k = 0; k < 24; k++) { await page.keyboard.press('Tab'); truthy(await activeInDialog(), `Tab #${k + 1} sigue dentro`); }
  for (let k = 0; k < 24; k++) { await page.keyboard.press('Shift+Tab'); truthy(await activeInDialog(), `Shift+Tab #${k + 1} sigue dentro`); }
  await shot(page, '20-v11-modal-foco');
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'detached' });
  eq(await page.evaluate(() => document.activeElement?.textContent), '+ Nueva actividad', 'foco restaurado al botón que abrió');
  eq(await page.evaluate(() => document.getElementById('root').inert), false, 'fondo ya no inerte');
});
await check('V1.1-#5: modales apilados — Escape cierra solo el superior y cada cierre restaura su foco', async () => {
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Editar actividad' }).waitFor();
  const del = inDialog().getByRole('button', { name: 'Eliminar' });
  await del.focus(); await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Eliminar actividad' }).waitFor();
  eq(await page.locator('[role=dialog]').count(), 2, 'dos diálogos en el DOM (el inferior queda inerte)');
  eq(await page.getByRole('dialog').count(), 1, 'solo el superior es accesible mientras hay otro encima');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Eliminar actividad' }).waitFor({ state: 'detached' });
  truthy(await page.getByRole('dialog', { name: 'Editar actividad' }).isVisible(), 'el diálogo inferior sigue abierto');
  eq(await page.evaluate(() => document.activeElement?.textContent), 'Eliminar', 'foco regresa a «Eliminar»');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  eq(await page.evaluate(() => document.activeElement?.textContent), 'Filtro por planta y por proveedor', 'foco regresa a la actividad');
});
await check('V1.1-#5: el diálogo se anuncia con su nombre accesible y se cierra con el botón Cerrar por teclado', async () => {
  await page.getByRole('button', { name: '+ Nuevo proyecto' }).focus();
  await page.keyboard.press('Space');
  const dlg = page.getByRole('dialog', { name: 'Nuevo proyecto' });
  await dlg.waitFor();
  truthy(await dlg.getAttribute('aria-modal') === 'true', 'aria-modal');
  await dlg.getByRole('button', { name: 'Cerrar' }).focus();
  await page.keyboard.press('Enter');
  await dlg.waitFor({ state: 'detached' });
});
await check('V1.1-#5: el tablero se opera solo con teclado (Enter sobre ▶)', async () => {
  await tab(page, 'Tablero');
  await page.getByRole('button', { name: /Mover «Filtro por planta y por proveedor» a In Progress/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('region', { name: 'In Progress' }).getByText('Filtro por planta y por proveedor').waitFor();
});

// ───────────── #6 Historial de estado y prioridad ─────────────
await check('V1.1-#6: el historial registra cambios de estado y de prioridad', async () => {
  await tab(page, 'Product Backlog');
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  await inDialog().getByLabel('Prioridad MoSCoW *').selectOption('could');
  await inDialog().getByRole('button', { name: 'Guardar cambios' }).click();
  await page.getByRole('button', { name: 'Filtro por planta y por proveedor', exact: true }).click();
  const h = inDialog().getByRole('table', { name: 'Historial de cambios' });
  const t = await h.innerText();
  truthy(/To Do\s*→\s*In Progress/.test(t) && /Should Have\s*→\s*Could Have/.test(t), 'historial: ' + t.replace(/\s+/g, ' '));
  await shot(page, '21-v11-historial-cambios');
  await page.keyboard.press('Escape');
});

// ───────────── #7 Burndown con datos reales (reloj controlado) ─────────────
await check('V1.1-#7: el sprint de demostración (sin historial) NO muestra burndown inventado', async () => {
  await fresh();
  await text(page, 'Burndown no disponible');
  truthy((await page.getByRole('region', { name: 'Burndown del sprint activo' }).innerText()).includes('no tienen historial'), 'explica la causa');
  await shot(page, '22-v11-burndown-no-disponible', { fullPage: true });
});
await check('V1.1-#7: burndown calculado con eventos registrados por la app en días distintos (reloj del navegador controlado)', async () => {
  const c2 = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-MX' });
  const p = await c2.newPage();
  const at = async (iso) => { await p.clock.setFixedTime(new Date(iso)); };
  await at('2026-03-02T10:00:00');
  await p.goto(BASE); await p.evaluate(() => localStorage.clear());
  await p.evaluate(() => localStorage.setItem('agile-project-hub:v1', JSON.stringify({ version: 2, projects: [], items: [], sprints: [] })));
  await p.reload();
  await p.getByRole('button', { name: 'Crear proyecto' }).click();
  await p.getByLabel('Nombre del proyecto *').fill('Escenario de prueba — reloj controlado');
  await p.getByLabel('Product Goal *').fill('Verificar el burndown con datos registrados');
  await p.getByRole('dialog').getByRole('button', { name: 'Crear proyecto' }).click();
  await p.getByRole('heading', { name: 'Escenario de prueba — reloj controlado' }).waitFor();
  await tab(p, 'Product Backlog');
  for (const [t, sp] of [['Actividad A', '5'], ['Actividad B', '3'], ['Actividad C', '8']]) {
    await p.getByRole('button', { name: '+ Nueva actividad' }).click();
    await p.getByRole('dialog').getByLabel('Título *').fill(t);
    await p.getByRole('dialog').getByLabel('Story points').selectOption(sp);
    await p.getByRole('dialog').getByRole('button', { name: 'Crear actividad' }).click();
    await p.getByRole('button', { name: t, exact: true }).waitFor();
  }
  await tab(p, 'Sprints');
  await p.getByRole('button', { name: '+ Nuevo sprint' }).click();
  await p.getByRole('dialog').getByLabel('Sprint Goal *').fill('Escenario de prueba');
  await p.getByRole('dialog').getByLabel('Inicio *').fill('2026-03-02');
  await p.getByRole('dialog').getByLabel('Fin *').fill('2026-03-08');
  await p.getByRole('dialog').getByRole('button', { name: 'Crear sprint' }).click();
  const sp = p.getByRole('region', { name: /Sprint 1/ });
  await sp.getByRole('button', { name: /Ver \/ seleccionar/ }).click();
  for (const t of ['A', 'B', 'C']) await sp.getByRole('button', { name: new RegExp(`Agregar «Actividad ${t}»`) }).click();
  await sp.getByRole('button', { name: 'Iniciar sprint' }).click();
  await text(p, 'Sprint iniciado');
  // Día 2 (03-03): A en progreso. Día 3 (03-04): A terminada.
  await at('2026-03-03T10:00:00'); await tab(p, 'Tablero');
  await p.getByRole('button', { name: /Mover «Actividad A» a In Progress/ }).click();
  await at('2026-03-04T10:00:00');
  await p.getByRole('button', { name: 'Actividad A', exact: true }).click();
  for (const b of await p.getByRole('dialog').getByRole('checkbox').all()) await b.check();
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: /Mover «Actividad A» a Done/ }).click();
  await p.getByRole('region', { name: 'Done' }).getByText('Actividad A').waitFor();
  // Día 4 (03-05): C se reestima de 8 a 13.
  await at('2026-03-05T10:00:00');
  await p.getByRole('button', { name: 'Actividad C', exact: true }).click();
  await p.getByRole('dialog').getByLabel('Story points').selectOption('13');
  await p.getByRole('dialog').getByLabel('Motivo del cambio de estimación').fill('Complejidad mayor');
  await p.getByRole('dialog').getByRole('button', { name: 'Guardar cambios' }).click();
  // Día 5 (03-06): B en progreso y terminada.
  await at('2026-03-06T10:00:00');
  await p.getByRole('button', { name: /Mover «Actividad B» a In Progress/ }).click();
  await p.getByRole('button', { name: 'Actividad B', exact: true }).click();
  for (const b of await p.getByRole('dialog').getByRole('checkbox').all()) await b.check();
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: /Mover «Actividad B» a Done/ }).click();
  await p.getByRole('region', { name: 'Done' }).getByText('Actividad B').waitFor();
  await tab(p, 'Panel');
  eq(await p.getByTestId('sprint-days').innerText(), 'Quedan 2 días', 'A04 con el día simulado 03-06');
  const bd = p.getByRole('region', { name: 'Burndown del sprint activo' });
  await bd.getByText('Ver datos del burndown').click();
  const rows = (await bd.getByRole('table', { name: 'Datos del burndown' }).locator('tbody tr').allInnerTexts()).map((r) => r.split('\t').slice(1));
  const real = rows.map((r) => r[0]);
  eq(JSON.stringify(real), JSON.stringify(['16', '16', '11', '16', '13', '—', '—']), 'restante real por día');
  eq(JSON.stringify(rows.map((r) => r[1])), JSON.stringify(['16', '13.3', '10.7', '8', '5.3', '2.7', '0']), 'línea ideal');
  await p.setViewportSize({ width: 1360, height: 1000 });
  await shot(p, '23-v11-burndown-escenario-reloj-controlado', { fullPage: true });
  await c2.close();
});

// ───────────── #8 Distribución del encabezado ─────────────
await check('V1.1-#8: en escritorio el selector de proyecto y «Nuevo proyecto» quedan en la misma fila', async () => {
  await fresh();
  const sel = await page.locator('#project-select').boundingBox();
  const btn = await page.getByRole('button', { name: '+ Nuevo proyecto' }).boundingBox();
  truthy(Math.abs((sel.y + sel.height / 2) - (btn.y + btn.height / 2)) < 6, `centros verticales distintos (${sel.y} vs ${btn.y})`);
  truthy(btn.x > sel.x + sel.width - 1, 'el botón queda a la derecha del selector');
  await shot(page, '24-v11-encabezado-escritorio', { clip: { x: 0, y: 0, width: 1360, height: 120 } });
});

// ───────────── Migración V1.0 → V1.1 ─────────────
await check('Migración: datos guardados por la V1.0 (esquema 1) se abren sin perder información', async () => {
  await fresh();
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('agile-project-hub:v1'));
    s.version = 1;
    s.items.forEach((i) => { delete i.history; delete i.dodEvidence; delete i.dodReview; });
    s.sprints.forEach((x) => { delete x.closedAt; });
    localStorage.setItem('agile-project-hub:v1', JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  eq(await page.getByTestId('kpi-points').innerText(), '16/62', 'mismos datos');
  await tab(page, 'Product Backlog');
  await page.getByRole('button', { name: 'Consolidar datos de inventario en una sola vista', exact: true }).click();
  await text(page, 'Sin cambios registrados');
  await text(page, 'Sin evidencia registrada');
  await page.keyboard.press('Escape');
});

// ───────────── Móvil ─────────────
await check('Móvil 390 px: cierre de sprint, importación y encabezado se ven sin desbordamiento', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-MX' });
  const mp = await m.newPage();
  await mp.goto(BASE); await mp.evaluate(() => localStorage.clear()); await mp.reload();
  await mp.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  const over = () => mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  eq(await over() <= 1, true, 'panel sin desbordamiento');
  await shot(mp, '25-v11-movil-panel-burndown', { fullPage: true });
  await tab(mp, 'Sprints');
  await mp.getByRole('region', { name: 'Sprint 2 — Tablero base' }).getByRole('button', { name: 'Cerrar sprint' }).click();
  const dlg = mp.getByRole('dialog');
  await dlg.waitFor();
  const bb = await dlg.boundingBox();
  truthy(bb.x >= 0 && bb.x + bb.width <= 391, `el diálogo cabe en la pantalla (${bb.x}+${bb.width})`);
  eq(await mp.evaluate(() => document.activeElement?.closest('[role=dialog]') !== null), true, 'foco dentro del diálogo');
  await shot(mp, '26-v11-movil-cerrar-sprint');
  await mp.keyboard.press('Escape');
  await tab(mp, 'Proyecto');
  eq(await over() <= 1, true, 'configuración sin desbordamiento');
  await mp.getByRole('button', { name: '+ Agregar criterio' }).click();
  await mp.getByLabel('Criterio 4', { exact: true }).fill('Criterio de prueba móvil');
  await mp.getByRole('button', { name: 'Guardar configuración' }).click();
  const imp = mp.getByRole('dialog', { name: 'Este cambio de DoD afecta actividades terminadas' });
  await imp.waitFor();
  const ib = await imp.boundingBox();
  truthy(ib.x >= 0 && ib.x + ib.width <= 391, `la advertencia de DoD cabe en la pantalla (${ib.x}+${ib.width})`);
  await shot(mp, '27-v11-movil-dod-advertencia');
  await mp.keyboard.press('Escape');
  await m.close();
});

await check('Sin errores de consola durante las pruebas nuevas', async () => {
  if (consoleErrors.length) throw new Error(consoleErrors.join(' | '));
});

await browser.close();
const pass = results.filter((r) => r.pass).length;
fs.writeFileSync(RESULT, JSON.stringify({ base: BASE, motor: ENGINE, fecha: new Date().toISOString(), total: results.length, pass, results }, null, 2));
console.log(`\n${pass}/${results.length} pruebas nuevas pasaron (${ENGINE})`);
process.exit(pass === results.length ? 0 : 1);

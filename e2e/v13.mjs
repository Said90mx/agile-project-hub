// Pruebas específicas V1.3: aviso al salir de Ajustes con cambios sin guardar. Uso: node e2e/v13.mjs [baseUrl]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.env.EVID_DIR ?? 'docs/evidencia-v1.3';
const RESULT = process.env.RESULT_FILE ?? 'docs/resultados-e2e-v1.3.json';
fs.mkdirSync(OUT, { recursive: true });
const results = [], errs = [];
async function check(name, fn) { try { await fn(); results.push({ name, pass: true }); console.log('PASS', name); } catch (e) { results.push({ name, pass: false, error: String(e.message).split('\n')[0] }); console.log('FAIL', name, '-', String(e.message).split('\n')[0]); } }
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: esperado «${b}», obtenido «${a}»`); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-MX' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(e.message));
const tab = (n, p = page) => p.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: n, exact: true }).click();
const dlg = (p = page) => p.getByRole('dialog', { name: 'Cambios sin guardar' });
const stored = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('agile-project-hub:v1')));
const NAME = 'Planeación de Materiales — Piloto';
await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload();
await page.getByRole('heading', { name: NAME }).waitFor();

await check('V1.3: sin cambios, salir de Ajustes NO muestra advertencia', async () => {
  await tab('Proyecto'); await tab('Panel');
  eq(await dlg().count(), 0, 'sin diálogo');
  eq(await page.getByRole('button', { name: 'Panel', exact: true }).getAttribute('aria-current'), 'page', 'navegó');
});
await check('V1.3: con cambios, aparece el aviso al cambiar de pestaña y «Seguir editando» conserva lo escrito', async () => {
  await tab('Proyecto');
  await page.getByLabel('Nombre *').fill('Nombre editado sin guardar');
  await page.getByTestId('dirty-hint').waitFor();
  await tab('Panel');
  await dlg().waitFor();
  await page.screenshot({ path: `${OUT}/30-v13-aviso-cambios-sin-guardar.png` });
  await dlg().getByRole('button', { name: 'Cancelar' }).click();
  await dlg().waitFor({ state: 'hidden' });
  eq(await page.getByLabel('Nombre *').inputValue(), 'Nombre editado sin guardar', 'edición conservada');
  eq(await page.getByRole('button', { name: 'Proyecto', exact: true }).getAttribute('aria-current'), 'page', 'sigue en Ajustes');
});
await check('V1.3: Escape cancela el aviso y devuelve el foco (accesibilidad por teclado)', async () => {
  await tab('Panel'); await dlg().waitFor();
  eq(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), true, 'foco dentro');
  await page.keyboard.press('Escape'); await dlg().waitFor({ state: 'hidden' });
  eq(await page.getByLabel('Nombre *').inputValue(), 'Nombre editado sin guardar', 'edición conservada');
  eq(await page.evaluate(() => document.activeElement?.textContent), 'Panel', 'foco restaurado en la pestaña que lo abrió');
});
await check('V1.3: el selector de proyecto también advierte; no cambia de proyecto hasta confirmar', async () => {
  await page.getByLabel('Proyecto', { exact: true }).selectOption({ index: 1 });
  await dlg().waitFor();
  eq(await page.getByLabel('Proyecto', { exact: true }).inputValue(), 'proj-mrp', 'el selector no cambió');
  await dlg().getByRole('button', { name: 'Cancelar' }).click();
});
await check('V1.3: «Descartar cambios y salir» sale y NO guarda la edición', async () => {
  await tab('Panel'); await dlg().waitFor();
  await dlg().getByRole('button', { name: 'Descartar cambios y salir' }).click();
  await page.getByRole('button', { name: 'Panel', exact: true }).waitFor();
  eq(await page.getByRole('button', { name: 'Panel', exact: true }).getAttribute('aria-current'), 'page', 'navegó al Panel');
  eq((await stored()).projects[0].name, NAME, 'nombre sin cambios en almacenamiento');
  await tab('Proyecto');
  eq(await page.getByLabel('Nombre *').inputValue(), NAME, 'al volver, se ve el valor original');
});
await check('V1.3: revertir la edición a mano limpia la marca de cambios (sin aviso)', async () => {
  await page.getByLabel('Nombre *').fill('X');
  await page.getByTestId('dirty-hint').waitFor();
  await page.getByLabel('Nombre *').fill(NAME);
  eq(await page.getByTestId('dirty-hint').count(), 0, 'sin marca');
  await tab('Panel'); eq(await dlg().count(), 0, 'sin aviso');
});
await check('V1.3: tras Guardar configuración ya no hay aviso y el cambio persiste', async () => {
  await tab('Proyecto');
  await page.getByLabel('Límite WIP en In Progress *').fill('4');
  await page.getByTestId('dirty-hint').waitFor();
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await page.getByText('Proyecto actualizado.').first().waitFor();
  eq(await page.getByTestId('dirty-hint').count(), 0, 'sin marca tras guardar');
  await tab('Panel'); eq(await dlg().count(), 0, 'sin aviso tras guardar');
  eq((await stored()).projects[0].wipLimit, 4, 'WIP persistido');
});
await check('V1.3: cambios en criterios de DoD (agregar criterio) también cuentan como cambios sin guardar', async () => {
  await tab('Proyecto');
  await page.getByRole('button', { name: '+ Agregar criterio' }).click();
  await page.getByTestId('dirty-hint').waitFor();
  await tab('Panel'); await dlg().waitFor();
  await dlg().getByRole('button', { name: 'Descartar cambios y salir' }).click();
});
await check('V1.3: al recargar/cerrar con cambios sin guardar el navegador pide confirmación (beforeunload)', async () => {
  const p2 = await ctx.newPage(); await p2.goto(BASE); await p2.getByRole('heading', { name: NAME }).waitFor();
  await tab('Proyecto', p2); await p2.getByLabel('Nombre *').fill('Cambio pendiente');
  await p2.getByTestId('dirty-hint').waitFor();
  let kind = null; p2.on('dialog', async (d) => { kind = d.type(); await d.dismiss(); });
  await p2.close({ runBeforeUnload: true }); await new Promise((r) => setTimeout(r, 500));
  eq(kind, 'beforeunload', 'se disparó el aviso nativo');
});
await check('V1.3: móvil 390 px — el aviso cabe en pantalla', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-MX', isMobile: true, hasTouch: true });
  const mp = await m.newPage(); await mp.goto(BASE); await mp.getByRole('heading', { name: NAME }).waitFor();
  await tab('Proyecto', mp); await mp.getByLabel('Nombre *').fill('Edición móvil'); await tab('Panel', mp);
  await dlg(mp).waitFor(); const b = await dlg(mp).boundingBox();
  if (!(b.x >= 0 && b.x + b.width <= 391)) throw new Error(`desborda: ${b.x}+${b.width}`);
  await mp.screenshot({ path: `${OUT}/31-v13-movil-aviso-cambios-sin-guardar.png` }); await m.close();
});
await check('Sin errores de consola en pruebas V1.3', async () => { if (errs.length) throw new Error(errs.join(' | ')); });
await browser.close();
const pass = results.filter((r) => r.pass).length;
fs.writeFileSync(RESULT, JSON.stringify({ base: BASE, motor: 'chromium', fecha: new Date().toISOString(), total: results.length, pass, results }, null, 2));
console.log(`\n${pass}/${results.length} pruebas V1.3 pasaron`);
process.exit(pass === results.length ? 0 : 1);

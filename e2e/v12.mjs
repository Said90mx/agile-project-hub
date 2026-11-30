// Pruebas específicas V1.2: restaurar datos de demostración. Uso: node e2e/v12.mjs [baseUrl]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.env.EVID_DIR ?? 'docs/evidencia-v1.2';
const RESULT = process.env.RESULT_FILE ?? 'docs/resultados-e2e-v1.2.json';
fs.mkdirSync(OUT, { recursive: true });
const results = [], errs = [];
async function check(name, fn) { try { await fn(); results.push({ name, pass: true }); console.log('PASS', name); } catch (e) { results.push({ name, pass: false, error: String(e.message).split('\n')[0] }); console.log('FAIL', name, '-', String(e.message).split('\n')[0]); } }
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: esperado «${b}», obtenido «${a}»`); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-MX' })).newPage();
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(e.message));
const tab = (n) => page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: n, exact: true }).click();
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('agile-project-hub:v1')));
await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload();
await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
const baseItems = (await stored()).items.length;

await check('V1.2: Ajustes muestra el botón visible «Restaurar datos de demostración»', async () => {
  await tab('Proyecto');
  await page.getByRole('button', { name: 'Restaurar datos de demostración' }).first().waitFor();
});
await check('V1.2: tras modificar datos, el botón pide confirmación y Cancelar NO cambia nada', async () => {
  await tab('Product Backlog');
  await page.getByRole('button', { name: '+ Nueva actividad' }).click();
  await page.getByRole('dialog').getByLabel('Título *').fill('Actividad temporal de prueba');
  await page.getByRole('dialog').getByRole('button', { name: 'Crear actividad' }).click();
  await page.getByRole('button', { name: 'Actividad temporal de prueba' }).waitFor();
  eq((await stored()).items.length, baseItems + 1, 'actividad creada');
  await tab('Proyecto');
  await page.getByRole('button', { name: 'Restaurar datos de demostración' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Restaurar datos de demostración' });
  await dlg.waitFor();
  const t = await dlg.getByTestId('reset-counts').innerText();
  if (!t.includes(`${baseItems + 1} actividad(es)`)) throw new Error('el aviso no muestra el conteo real: ' + t);
  await page.screenshot({ path: `${OUT}/28-v12-restaurar-demo-confirmacion.png` });
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await dlg.waitFor({ state: 'hidden' });
  eq((await stored()).items.length, baseItems + 1, 'sin cambios tras cancelar');
});
await check('V1.2: accesible con teclado (Enter abre, foco dentro, Escape cancela y devuelve el foco al botón)', async () => {
  const btn = page.getByRole('button', { name: 'Restaurar datos de demostración' }).first();
  await btn.focus(); await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog', { name: 'Restaurar datos de demostración' });
  await dlg.waitFor();
  eq(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), true, 'foco dentro del diálogo');
  await page.keyboard.press('Escape'); await dlg.waitFor({ state: 'hidden' });
  eq(await page.evaluate(() => document.activeElement?.textContent), 'Restaurar datos de demostración', 'foco restaurado');
  eq((await stored()).items.length, baseItems + 1, 'Escape no cambia datos');
});
await check('V1.2: Confirmar restaura los datos ficticios, vuelve al Panel y avisa', async () => {
  await page.getByRole('button', { name: 'Restaurar datos de demostración' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar datos de demostración' }).click();
  await page.getByText('Datos de demostración restaurados.').first().waitFor({ timeout: 4000 });
  await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  const s = await stored();
  eq(s.items.length, baseItems, 'actividades de demo');
  eq(s.items.some((i) => i.title === 'Actividad temporal de prueba'), false, 'la actividad temporal desapareció');
  eq(await page.getByRole('button', { name: 'Panel', exact: true }).getAttribute('aria-current'), 'page', 'vuelve al Panel');
  await page.screenshot({ path: `${OUT}/29-v12-datos-restaurados.png` });
});
await check('V1.2: la restauración persiste tras recargar', async () => {
  await page.reload(); await page.getByRole('heading', { name: 'Planeación de Materiales — Piloto' }).waitFor();
  eq((await stored()).items.length, baseItems, 'persistencia');
  eq(await page.getByText('Actividad temporal de prueba').count(), 0, 'sin rastro de la actividad');
});
await check('V1.2: también restaura cuando se eliminó un proyecto y quedaron datos distintos', async () => {
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('agile-project-hub:v1')); s.projects = s.projects.slice(0, 1); s.items = s.items.filter((i) => i.projectId === s.projects[0].id); localStorage.setItem('agile-project-hub:v1', JSON.stringify(s)); });
  await page.reload(); await tab('Proyecto');
  await page.getByRole('button', { name: 'Restaurar datos de demostración' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar datos de demostración' }).click();
  await page.getByText('Datos de demostración restaurados.').first().waitFor();
  eq((await stored()).projects.length, 2, 'dos proyectos de demo');
});
await check('Sin errores de consola en pruebas V1.2', async () => { if (errs.length) throw new Error(errs.join(' | ')); });
await browser.close();
const pass = results.filter((r) => r.pass).length;
fs.writeFileSync(RESULT, JSON.stringify({ base: BASE, motor: 'chromium', fecha: new Date().toISOString(), total: results.length, pass, results }, null, 2));
console.log(`\n${pass}/${results.length} pruebas V1.2 pasaron`);
process.exit(pass === results.length ? 0 : 1);

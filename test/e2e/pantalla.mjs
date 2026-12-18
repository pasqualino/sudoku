// Prueba la app en un Chrome real, como la usaría una persona, y saca capturas.
// Uso: node test/e2e/pantalla.mjs http://localhost:8123/ carpeta-capturas
// Necesita playwright-core y Google Chrome instalados.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const URL = process.argv[2] || 'http://localhost:8123/';
const OUT = process.argv[3] || '/tmp/capturas';
const digits = (s) => [...s].map(Number);
const G = digits('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const S = digits('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
let n = 0;
const ok = (name) => console.log(`ok ${++n} - ${name}`);

async function page(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(URL);
  return p;
}
const st = (p) => p.evaluate(() => window.sudoku.state);
const visible = (p, sel) => p.locator(sel).isVisible();

try {
  // ------------------------------------------------ Inicio y partida nueva
  const p = await page();
  assert.ok(await visible(p, '#home'));
  assert.ok(!(await visible(p, '#btn-continue')), 'sin partida no hay "Continuar"');
  await p.screenshot({ path: `${OUT}/1-inicio.png` });
  ok('inicio sin partida');

  await p.click('#home [data-new="EASY"]');
  await p.waitForSelector('#game:not([hidden])');
  let s = await st(p);
  assert.equal(s.game.level, 'EASY');
  assert.equal(s.game.givens.filter(Boolean).length, 36);
  ok('partida nueva fácil');

  // Casilla y número
  const empty = s.game.values.findIndex((v) => v === 0);
  await p.locator('#board .cell').nth(empty).click();
  await p.click(`[data-n="${s.game.solution[empty]}"]`);
  s = await st(p);
  assert.equal(s.game.values[empty], s.game.solution[empty]);
  assert.ok(await p.locator('#btn-undo').isEnabled());
  await p.click('#btn-undo');
  assert.equal((await st(p)).game.values[empty], 0);
  ok('poner y deshacer');

  // Lápiz
  await p.click('#btn-pencil');
  await p.click('[data-n="2"]');
  await p.click('[data-n="7"]');
  s = await st(p);
  assert.equal(s.game.notes[empty], (1 << 2) | (1 << 7));
  assert.equal(await p.locator('#board .cell').nth(empty).locator('.notes span').nth(6).textContent(), '7');
  await p.click('#btn-pencil');
  ok('notas con lápiz');

  // Número primero
  await p.click('#btn-erase');
  await p.evaluate(() => window.sudoku.update({ selected: null }));
  await p.click('[data-n="5"]');
  assert.equal((await st(p)).activeNumber, 5);
  assert.match(await p.textContent('#message'), /Elegiste el 5/);
  await p.click('[data-n="5"]');
  assert.equal((await st(p)).activeNumber, null);
  ok('número primero');

  // Pista explicada
  await p.click('#btn-hint');
  s = await st(p);
  assert.ok(s.pendingHint);
  assert.match(await p.textContent('#hint-label'), /Poner el \d/);
  assert.equal(await p.textContent('#message'), s.pendingHint.reason);
  await p.screenshot({ path: `${OUT}/3-pista.png` });
  await p.click('#btn-hint');
  s = await st(p);
  assert.equal(s.game.values[s.selected], s.game.solution[s.selected]);
  assert.equal(await p.textContent('#hint-label'), 'Pista (2)');
  ok('pista explicada y colocada');

  // Repetido en rojo
  const row0 = s.game.values.slice(0, 9);
  const freeInRow = row0.findIndex((v) => v === 0);
  const dup = row0.find((v) => v !== 0);
  if (freeInRow >= 0) {
    await p.locator('#board .cell').nth(freeInRow).click();
    await p.click(`[data-n="${dup}"]`);
    await p.waitForTimeout(500);
    assert.ok(await p.locator('#board .cell').nth(freeInRow).evaluate((e) => e.classList.contains('error-text')));
    assert.match(await p.textContent('#message'), /repetido/);
    await p.screenshot({ path: `${OUT}/2-juego-error.png` });
    await p.click('#btn-erase');
    ok('repetidos en rojo');
  }

  // Ajustes: letra más grande, se guarda
  await p.click('#btn-settings');
  assert.ok(await visible(p, '#dlg-settings'));
  await p.click('[data-setting="largeText"]');
  assert.ok(await p.evaluate(() => document.documentElement.classList.contains('large-text')));
  await p.screenshot({ path: `${OUT}/5-ajustes.png` });
  await p.click('#dlg-settings [data-close]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/6-letra-grande.png` });
  ok('ajustes y letra grande');

  // Nueva partida: empezar de nuevo este tablero
  await p.click('#btn-new');
  assert.ok(await visible(p, '#dlg-new'));
  await p.click('#btn-restart');
  s = await st(p);
  assert.deepEqual(s.game.values, s.game.givens);
  assert.equal(s.game.hintsLeft, 3);
  ok('empezar de nuevo este tablero');

  // Se guarda sola: recargar y continuar
  await p.locator('#board .cell').nth(empty).click();
  await p.click(`[data-n="${s.game.solution[empty]}"]`);
  await p.reload();
  assert.ok(await visible(p, '#btn-continue'));
  assert.match(await p.textContent('#continue-sub'), /Nivel Fácil/);
  await p.click('#btn-continue');
  s = await st(p);
  assert.equal(s.game.values[empty], s.game.solution[empty]);
  assert.ok(s.settings.largeText, 'el ajuste se guardó');
  ok('la partida y los ajustes se guardan solos');

  // Botón atrás de Android: vuelve al inicio
  await p.goBack();
  await p.waitForSelector('#home:not([hidden])');
  ok('atrás vuelve al inicio');

  // ------------------------------------------------ Terminar y Mis logros
  await p.evaluate(({ G, S }) => {
    const values = S.slice(); values[2] = 0;
    localStorage.setItem('sudoku.partida', JSON.stringify({ level: 'MEDIUM', givens: G, solution: S, values, notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] }));
    localStorage.setItem('sudoku.logros', JSON.stringify({ EASY: 8, MEDIUM: 3, HARD: 2 }));
    window.sudoku.updateSettings({ largeText: false });
  }, { G, S });
  await p.reload();
  assert.match(await p.textContent('#logros-count'), /13 resueltos/);
  await p.click('#btn-continue');
  await p.locator('#board .cell').nth(2).click();
  await p.click('[data-n="4"]');
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/7-festejo.png` });
  await p.waitForSelector('#dlg-solved:not([hidden])', { timeout: 4000 });
  assert.equal(await p.textContent('#solved-count'), '4 sudokus medios resueltos');
  assert.equal(await p.textContent('#solved-total'), '14 en total');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/8-terminado.png` });
  ok('al terminar suma el logro y lo muestra');

  await p.click('#btn-solved-home');
  await p.waitForSelector('#home:not([hidden])');
  assert.ok(!(await visible(p, '#btn-continue')), 'la partida terminada no se puede continuar');
  assert.match(await p.textContent('#logros-count'), /14 resueltos/);
  await p.click('#btn-logros');
  assert.equal(await p.textContent('#total-number'), '14');
  assert.equal(await p.textContent('[data-count="MEDIUM"]'), '4');
  await p.screenshot({ path: `${OUT}/9-mis-logros.png` });
  await p.click('#btn-logros-back');
  await p.waitForSelector('#home:not([hidden])');
  await p.screenshot({ path: `${OUT}/4-inicio-con-logros.png` });
  ok('mis logros');

  // ------------------------------------------------ Sin internet
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); // ahora la página la controla el service worker
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.context().setOffline(true);
  await p.reload();
  assert.ok(await visible(p, '#home'));
  await p.click('#home [data-new="HARD"]');
  await p.waitForSelector('#game:not([hidden])');
  s = await st(p);
  assert.equal(s.game.level, 'HARD');
  await p.context().setOffline(false);
  ok('funciona sin internet');

  // ------------------------------------------------ Vertical y oscuro
  const v = await page({ viewport: { width: 800, height: 1280 }, colorScheme: 'dark' });
  await v.click('#home [data-new="MEDIUM"]');
  await v.waitForSelector('#game:not([hidden])');
  const e2 = (await st(v)).game.values.findIndex((x) => x === 0);
  await v.locator('#board .cell').nth(e2).click();
  await v.screenshot({ path: `${OUT}/10-vertical-oscuro.png` });
  const box = await v.locator('#controls').boundingBox();
  assert.ok(box.y + box.height <= 1280, 'los controles entran en la pantalla');
  ok('vertical y modo oscuro');

  // Teléfono chico: nada se sale de la pantalla
  const ph = await page({ viewport: { width: 1024, height: 600 } });
  await ph.click('#home [data-new="EASY"]');
  await ph.waitForSelector('#game:not([hidden])');
  const cb = await ph.locator('#controls').boundingBox();
  const bb = await ph.locator('#board').boundingBox();
  assert.ok(cb.y + cb.height <= 600 && bb.y + bb.height <= 600 && cb.x + cb.width <= 1024);
  await ph.screenshot({ path: `${OUT}/11-tablet-chica.png` });
  ok('tablet chica (1024x600)');

  assert.deepEqual(errors, [], 'sin errores en la consola');
  ok('sin errores en la consola');
  console.log(`# pass ${n}`);
} finally {
  await browser.close();
}

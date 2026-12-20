// Tests de la copia de seguridad del lado de la app (sin internet: fetch de mentira).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Backup, codeFromHash, formatCode, newCode, normalizeCode, rescueLink } from '../js/respaldo.js';
import { Game, MemoryStorage } from '../js/game.js';
import worker from '../worker/src/index.js';

test('el código tiene 8 caracteres fáciles de leer', () => {
  for (let i = 0; i < 200; i++) {
    const c = newCode();
    assert.match(c, /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
  }
  assert.equal(formatCode('KM7R2XPD'), 'KM7R-2XPD');
});

test('entiende el código como lo escriba la persona', () => {
  assert.equal(normalizeCode('km7r-2xpd'), 'KM7R2XPD');
  assert.equal(normalizeCode(' KM7R 2XPD '), 'KM7R2XPD');
  assert.equal(normalizeCode('KM7R-2XP'), null);
  assert.equal(normalizeCode('KM7R-2XP0'), null);
});

test('link de rescate', () => {
  assert.equal(rescueLink('KM7R2XPD', 'https://pasqualino.github.io/sudoku/#x'), 'https://pasqualino.github.io/sudoku/#r=KM7R2XPD');
  assert.equal(codeFromHash('#r=KM7R2XPD'), 'KM7R2XPD');
  assert.equal(codeFromHash('#r=km7r-2xpd'), 'KM7R2XPD');
  assert.equal(codeFromHash('#otra'), null);
});

test('el código se guarda y no cambia al volver a abrir', () => {
  const s = new MemoryStorage();
  const a = new Backup(s, { url: 'https://w' });
  const b = new Backup(s, { url: 'https://w' });
  assert.equal(a.code, b.code);
});

// Conecta la app con el Worker de verdad, con un KV en memoria.
function fakeNet() {
  const map = new Map();
  const env = { ALLOWED_ORIGINS: 'https://pasqualino.github.io', RESPALDO: { get: async (k) => map.get(k) ?? null, put: async (k, v) => { map.set(k, v); } } };
  let online = true;
  const fetchFn = async (url, init = {}) => {
    if (!online) throw new TypeError('Failed to fetch');
    return worker.fetch(new Request(url, { ...init, headers: { ...(init.headers || {}), origin: 'https://pasqualino.github.io' } }), env);
  };
  return { map, fetchFn, setOnline: (v) => { online = v; } };
}

test('sin internet queda pendiente y después se guarda', async () => {
  const net = fakeNet();
  const bk = new Backup(new MemoryStorage(), { url: 'https://w', fetchFn: net.fetchFn });
  net.setOnline(false);
  assert.equal(await bk.upload({ EASY: 1, MEDIUM: 0, HARD: 0 }, {}), false);
  assert.equal(bk.state.pending, true);
  net.setOnline(true);
  assert.equal(await bk.upload({ EASY: 1, MEDIUM: 0, HARD: 0 }, {}), true);
  assert.equal(bk.state.pending, false);
  assert.ok(net.map.has(bk.code));
});

test('se borra todo y se recupera con el código', async () => {
  const net = fakeNet();
  const s1 = new MemoryStorage();
  const g1 = new Game(s1);
  g1.restoreBackup({ logros: { EASY: 5, MEDIUM: 2, HARD: 1 }, ajustes: { largeText: true } });
  const bk1 = new Backup(s1, { url: 'https://w', fetchFn: net.fetchFn });
  await bk1.upload(g1.state.logros, g1.state.settings);
  const code = bk1.code;

  // Tablet "borrada": almacenamiento nuevo, código nuevo.
  const s2 = new MemoryStorage();
  const g2 = new Game(s2);
  g2.restoreBackup({ logros: { EASY: 0, MEDIUM: 3, HARD: 0 } }); // jugó un poco después del borrado
  const bk2 = new Backup(s2, { url: 'https://w', fetchFn: net.fetchFn });
  assert.notEqual(bk2.code, code);
  assert.deepEqual(await bk2.download('ZZZZ2222'), { ok: false, reason: 'notfound' });
  assert.deepEqual(await bk2.download('abc'), { ok: false, reason: 'invalid' });
  const r = await bk2.download(formatCode(code).toLowerCase());
  assert.ok(r.ok);
  g2.restoreBackup(r.data);
  bk2.adopt(r.code);
  assert.deepEqual(g2.state.logros, { EASY: 5, MEDIUM: 3, HARD: 1 }, 'se queda con el mayor de cada nivel');
  assert.equal(g2.state.settings.largeText, true);
  assert.equal(bk2.code, code, 'sigue usando el mismo código');
  assert.deepEqual(JSON.parse(s2.getItem('sudoku.logros')), { EASY: 5, MEDIUM: 3, HARD: 1 });
});

// Tests de la copia de seguridad invisible (sin internet: fetch de mentira contra el Worker real).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Backup, codeFromHash, newCode, normalizeCode } from '../js/respaldo.js';
import { Game, MemoryStorage } from '../js/game.js';
import worker from '../worker/src/index.js';

const CODE = 'KM7R2XPDH3QW';

test('códigos de 12 caracteres sin letras confusas', () => {
  for (let i = 0; i < 200; i++) assert.match(newCode(), /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{12}$/);
  assert.equal(normalizeCode('km7r-2xpd-h3qw'), CODE);
  assert.equal(normalizeCode('KM7R2XPD'), null);
  assert.equal(codeFromHash(`#r=${CODE}`), CODE);
  assert.equal(codeFromHash('#otra'), null);
});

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

function tablet(net) {
  const s = new MemoryStorage();
  const game = new Game(s);
  const bk = new Backup(s, game, { url: 'https://w', fetchFn: net.fetchFn });
  game.subscribe(() => bk.changed());
  return { s, game, bk };
}
const solve = (game, l, n) => game.restoreBackup({ logros: { ...game.state.logros, [l]: game.state.logros[l] + n } });
const saved = (net) => JSON.parse(net.map.get(CODE)).logros;

test('sin link de rescate no manda nada', async () => {
  const net = fakeNet();
  const t = tablet(net);
  solve(t.game, 'EASY', 1);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(t.bk.active, false);
  assert.equal(net.map.size, 0);
});

test('con el link guarda solo después de cada logro', async () => {
  const net = fakeNet();
  const t = tablet(net);
  solve(t.game, 'EASY', 2);
  await t.bk.link(CODE);
  assert.deepEqual(saved(net), { EASY: 2, MEDIUM: 0, HARD: 0 });
  solve(t.game, 'HARD', 1);
  await t.bk.sync();
  assert.deepEqual(saved(net), { EASY: 2, MEDIUM: 0, HARD: 1 });
});

test('se borra todo y el mismo link lo recupera, sumando lo jugado después', async () => {
  const net = fakeNet();
  const a = tablet(net);
  solve(a.game, 'EASY', 5); solve(a.game, 'MEDIUM', 2);
  await a.bk.link(CODE);

  const b = tablet(net); // tablet borrada
  solve(b.game, 'MEDIUM', 3); // jugó un poco antes de abrir el link
  await b.bk.link(CODE);
  assert.deepEqual(b.game.state.logros, { EASY: 5, MEDIUM: 3, HARD: 0 });
  assert.deepEqual(saved(net), { EASY: 5, MEDIUM: 3, HARD: 0 });
});

test('si el link se abre sin internet no pisa la copia con ceros', async () => {
  const net = fakeNet();
  const a = tablet(net);
  solve(a.game, 'EASY', 4);
  await a.bk.link(CODE);

  const b = tablet(net);
  net.setOnline(false);
  await b.bk.link(CODE);
  solve(b.game, 'HARD', 1);
  await b.bk.sync();
  assert.deepEqual(saved(net), { EASY: 4, MEDIUM: 0, HARD: 0 }, 'la copia sigue intacta');
  net.setOnline(true);
  await b.bk.sync();
  assert.deepEqual(b.game.state.logros, { EASY: 4, MEDIUM: 0, HARD: 1 });
  assert.deepEqual(saved(net), { EASY: 4, MEDIUM: 0, HARD: 1 });
});

test('si la app se cierra con algo pendiente, lo manda al volver a abrir', async () => {
  const net = fakeNet();
  const a = tablet(net);
  await a.bk.link(CODE);
  net.setOnline(false);
  solve(a.game, 'EASY', 1);
  await a.bk.sync();
  net.setOnline(true);
  const again = new Backup(a.s, new Game(a.s), { url: 'https://w', fetchFn: net.fetchFn });
  assert.equal(again.state.pending, true);
  await again.sync();
  assert.deepEqual(saved(net), { EASY: 1, MEDIUM: 0, HARD: 0 });
});

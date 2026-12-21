// Tests del Worker sin Cloudflare: KV y límites de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const ORIGIN = 'https://pasqualino.github.io';
function envWith({ limit = Infinity } = {}) {
  const map = new Map();
  let count = 0;
  const limiter = { limit: async () => ({ success: ++count <= limit }) };
  return {
    map,
    ALLOWED_ORIGINS: ORIGIN,
    RESPALDO: { get: async (k) => map.get(k) ?? null, put: async (k, v) => { map.set(k, v); } },
    LIMITE_LEER: limiter,
    LIMITE_GUARDAR: limiter,
  };
}
const call = (env, method, path, { body, origin = ORIGIN } = {}) =>
  worker.fetch(new Request(`https://w.example${path}`, { method, body, headers: origin ? { origin } : {} }), env);
const backup = { v: 1, logros: { EASY: 3, MEDIUM: 1, HARD: 0 }, ajustes: { largeText: true } };

test('guarda y devuelve una copia', async () => {
  const env = envWith();
  let r = await call(env, 'PUT', '/v1/KM7R2XPDH3QW', { body: JSON.stringify(backup) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  r = await call(env, 'GET', '/v1/KM7R2XPDH3QW');
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(data.logros, backup.logros);
  assert.equal(data.ajustes.largeText, true);
});

test('código sin copia da 204 y código mal formado 404', async () => {
  const env = envWith();
  assert.equal((await call(env, 'GET', '/v1/KM7R2XPDH3QW')).status, 204);
  assert.equal((await call(env, 'GET', '/v1/km7r2xpdh3qw')).status, 404);
  assert.equal((await call(env, 'GET', '/v1/KM7R2XPDH3Q0')).status, 404);
  assert.equal((await call(env, 'GET', '/v1/KM7R2XPDH3QWX')).status, 404);
});

test('rechaza otras páginas web', async () => {
  const env = envWith();
  const r = await call(env, 'PUT', '/v1/KM7R2XPDH3QW', { body: JSON.stringify(backup), origin: 'https://malo.example' });
  assert.equal(r.status, 403);
  assert.equal(env.map.size, 0);
});

test('responde el preflight del navegador', async () => {
  const r = await call(envWith(), 'OPTIONS', '/v1/KM7R2XPDH3QW');
  assert.equal(r.status, 204);
  assert.match(r.headers.get('access-control-allow-methods'), /PUT/);
});

test('solo acepta datos con la forma esperada y chicos', async () => {
  const env = envWith();
  const put = (b) => call(env, 'PUT', '/v1/KM7R2XPDH3QW', { body: b });
  assert.equal((await put('no es json')).status, 400);
  assert.equal((await put(JSON.stringify({ v: 1, logros: { EASY: -1, MEDIUM: 0, HARD: 0 } }))).status, 400);
  assert.equal((await put(JSON.stringify({ v: 1, logros: { EASY: 1, MEDIUM: 0 } }))).status, 400);
  assert.equal((await put('x'.repeat(3000))).status, 413);
  await put(JSON.stringify({ ...backup, extra: 'basura', ajustes: { largeText: true, '<b>': true, sound: 'sí' } }));
  const saved = JSON.parse(env.map.get('KM7R2XPDH3QW'));
  assert.equal(saved.extra, undefined);
  assert.deepEqual(saved.ajustes, { largeText: true });
});

test('corta a quien pide demasiado', async () => {
  const env = envWith({ limit: 2 });
  await call(env, 'GET', '/v1/KM7R2XPDH3QW');
  await call(env, 'GET', '/v1/KM7R2XPDH3QW');
  const r = await call(env, 'GET', '/v1/KM7R2XPDH3QW');
  assert.equal(r.status, 429);
});

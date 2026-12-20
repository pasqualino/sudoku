// Controles para que la versión publicada funcione sin internet y se actualice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { VERSION } from '../js/version.js';

const root = new URL('..', import.meta.url).pathname;
const sw = readFileSync(root + 'sw.js', 'utf8');

test('el service worker y la app dicen la misma versión', () => {
  assert.equal(sw.match(/const VERSION = '([^']+)'/)[1], VERSION);
});

test('todos los archivos que se guardan para usar sin internet existen', () => {
  const files = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');
  assert.ok(files.length >= 10);
  for (const f of files) assert.ok(existsSync(root + f), f);
});

test('el manifiesto tiene íconos para instalar en Android', () => {
  const m = JSON.parse(readFileSync(root + 'manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  assert.ok(m.icons.some((i) => i.sizes === '192x192'));
  for (const i of m.icons) assert.ok(existsSync(root + i.src), i.src);
});

test('si lo guardado se borró, el service worker pide a internet (no deja la página en blanco)', () => {
  assert.match(sw, /fetch\(req\)\.catch/);
  assert.match(sw, /hit \|\| fetch\(req\)/);
});

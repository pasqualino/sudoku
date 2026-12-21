// Worker de Cloudflare que guarda la copia de seguridad de Mis logros.
//   GET  /v1/CODIGO  → la copia guardada (204 si todavía no hay)
//   PUT  /v1/CODIGO  → guarda la copia (JSON chico)
// No hay cuentas: el código (12 letras/números al azar, ~59 bits) es la llave.
// Límites: solo desde la página del sudoku, tamaño chico y pocos pedidos por minuto.

const CODE = /^\/v1\/([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{12})$/;
const MAX_BYTES = 2048;
const LEVELS = ['EASY', 'MEDIUM', 'HARD'];

export function allowedOrigin(origin, env) {
  const list = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}

function reply(body, status, origin, extra = {}) {
  const headers = {
    'cache-control': 'no-store',
    vary: 'Origin',
    ...(body !== null ? { 'content-type': 'application/json' } : {}),
    ...(origin ? {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, PUT, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400',
    } : {}),
    ...extra,
  };
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}

/** Deja pasar solo una copia con la forma esperada (y nada más). */
export function clean(data) {
  if (!data || typeof data !== 'object' || data.v !== 1 || !data.logros || typeof data.logros !== 'object') return null;
  const logros = {};
  for (const l of LEVELS) {
    const n = data.logros[l];
    if (!Number.isInteger(n) || n < 0 || n > 1e6) return null;
    logros[l] = n;
  }
  const ajustes = {};
  if (data.ajustes && typeof data.ajustes === 'object') {
    for (const [k, v] of Object.entries(data.ajustes)) {
      if (/^[a-zA-Z]{1,30}$/.test(k) && typeof v === 'boolean') ajustes[k] = v;
    }
  }
  return { v: 1, logros, ajustes };
}

async function limited(limiter, key) {
  if (!limiter) return false;
  try { return !(await limiter.limit({ key })).success; } catch { return false; }
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request.headers.get('origin') || '', env);
    const url = new URL(request.url);

    if (url.pathname === '/' && request.method === 'GET') return reply({ ok: true, servicio: 'sudoku-respaldo' }, 200, origin);
    // Desde un navegador, solo la página del sudoku.
    if (request.headers.get('origin') && !origin) return reply({ error: 'origen no permitido' }, 403, null);
    if (request.method === 'OPTIONS') return reply(null, 204, origin);

    const m = CODE.exec(url.pathname);
    if (!m) return reply({ error: 'no encontrado' }, 404, origin);
    const code = m[1];
    const ip = request.headers.get('cf-connecting-ip') || 'sin-ip';

    if (request.method === 'GET') {
      if (await limited(env.LIMITE_LEER, ip)) return reply({ error: 'demasiados pedidos' }, 429, origin, { 'retry-after': '60' });
      const saved = await env.RESPALDO.get(code);
      return saved ? reply(JSON.parse(saved), 200, origin) : reply(null, 204, origin); // todavía no hay copia
    }

    if (request.method === 'PUT') {
      if (await limited(env.LIMITE_GUARDAR, ip)) return reply({ error: 'demasiados pedidos' }, 429, origin, { 'retry-after': '60' });
      const text = await request.text();
      if (text.length > MAX_BYTES) return reply({ error: 'muy grande' }, 413, origin);
      let data = null;
      try { data = clean(JSON.parse(text)); } catch { /* inválido */ }
      if (!data) return reply({ error: 'formato inválido' }, 400, origin);
      await env.RESPALDO.put(code, JSON.stringify({ ...data, guardado: new Date().toISOString() }));
      return reply({ ok: true }, 200, origin);
    }

    return reply({ error: 'método no permitido' }, 405, origin, { allow: 'GET, PUT, OPTIONS' });
  },
};

// Copia de seguridad de Mis logros (y los ajustes) en internet.
// Cada tablet inventa un código propio la primera vez (por ejemplo KM7R-2XPD).
// Después de cada sudoku resuelto se manda la copia al Worker de Cloudflare.
// Si se borran los datos, se recupera escribiendo el código o abriendo el
// "link de rescate" (…/sudoku/#r=KM7R2XPD).

// Dirección del Worker (carpeta worker/). Vacía = sin copia de seguridad.
export const BACKUP_URL = '';

const KEY = 'sudoku.respaldo';
// Sin 0/O, 1/I/L para que no se confundan al leerlo o escribirlo.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LEN = 8;

export function newCode(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let code = '';
  while (code.length < CODE_LEN) {
    for (const b of rand(16)) {
      if (b < 248 && code.length < CODE_LEN) code += ALPHABET[b % 31]; // 248 = 8*31: sin sesgo
    }
  }
  return code;
}

/** Lo que escribió la persona → código limpio, o null si no es válido. */
export function normalizeCode(text) {
  const c = String(text || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return c.length === CODE_LEN && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

export const formatCode = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;

/** Código que viene en el link de rescate (#r=XXXX), o null. */
export function codeFromHash(hash) {
  const m = /^#r=([0-9A-Za-z-]+)$/.exec(hash || '');
  return m ? normalizeCode(m[1]) : null;
}

export function rescueLink(code, base) {
  return `${base.split('#')[0]}#r=${code}`;
}

export class Backup {
  constructor(storage, { url = BACKUP_URL, fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
    this.storage = storage;
    this.url = url.replace(/\/$/, '');
    this.fetch = fetchFn;
    this.now = now;
    let saved = null;
    try { saved = JSON.parse(storage.getItem(KEY)); } catch { /* nada */ }
    this.state = saved && normalizeCode(saved.code) ? saved : { code: newCode(), pending: true, last: 0 };
    this.persist();
  }

  get enabled() { return !!this.url; }
  get code() { return this.state.code; }

  persist() { this.storage.setItem(KEY, JSON.stringify(this.state)); }

  /** Manda la copia. Si no hay internet queda pendiente y se reintenta después. */
  async upload(logros, ajustes) {
    if (!this.enabled) return false;
    try {
      const res = await this.fetch(`${this.url}/v1/${this.code}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ v: 1, logros, ajustes }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.state = { ...this.state, pending: false, last: this.now() };
      this.persist();
      return true;
    } catch {
      this.state = { ...this.state, pending: true };
      this.persist();
      return false;
    }
  }

  /** Trae la copia de un código. Devuelve { ok, data } o { ok:false, reason: 'notfound'|'offline'|'invalid' }. */
  async download(code) {
    const c = normalizeCode(code);
    if (!c) return { ok: false, reason: 'invalid' };
    if (!this.enabled) return { ok: false, reason: 'offline' };
    try {
      const res = await this.fetch(`${this.url}/v1/${c}`);
      if (res.status === 404) return { ok: false, reason: 'notfound' };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, code: c, data: await res.json() };
    } catch {
      return { ok: false, reason: 'offline' };
    }
  }

  /** A partir de ahora esta tablet usa ese código (el que se recuperó). */
  adopt(code) {
    this.state = { code: normalizeCode(code), pending: true, last: 0 };
    this.persist();
  }
}

// Copia de seguridad de Mis logros (y los ajustes) en internet, invisible
// para quien juega: no hay botones ni avisos.
// Se activa abriendo una vez el "link de rescate" (…/sudoku/#r=CODIGO) en la
// tablet. Desde ahí, después de cada sudoku resuelto se manda la copia al
// Worker de Cloudflare. Si se borran los datos, se abre el mismo link y
// vuelve todo (se queda con el mayor de cada nivel).

// Dirección del Worker (carpeta worker/). Vacía = sin copia de seguridad.
export const BACKUP_URL = '';

const KEY = 'sudoku.respaldo';
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LEN = 12; // ~59 bits: imposible de adivinar

/** Código nuevo para un link de rescate (se usa para armarlo, no en la tablet). */
export function newCode(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let code = '';
  while (code.length < CODE_LEN) {
    for (const b of rand(32)) if (b < 248 && code.length < CODE_LEN) code += ALPHABET[b % 31]; // 248 = 8*31: sin sesgo
  }
  return code;
}

export function normalizeCode(text) {
  const c = String(text || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return c.length === CODE_LEN && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

/** Código que viene en el link de rescate (#r=XXXX), o null. */
export function codeFromHash(hash) {
  const m = /^#r=([0-9A-Za-z-]+)$/.exec(hash || '');
  return m ? normalizeCode(m[1]) : null;
}

export class Backup {
  /** game: algo con state.logros, state.settings y restoreBackup(data). */
  constructor(storage, game, { url = BACKUP_URL, fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
    this.storage = storage;
    this.game = game;
    this.url = url.replace(/\/$/, '');
    this.fetch = fetchFn;
    this.now = now;
    this.running = null;
    let saved = null;
    try { saved = JSON.parse(storage.getItem(KEY)); } catch { /* nada */ }
    this.state = saved && normalizeCode(saved.code) ? saved : null;
  }

  get active() { return !!this.url && !!this.state; }
  get code() { return this.state?.code ?? null; }

  persist() { this.storage.setItem(KEY, JSON.stringify(this.state)); }

  /** Se abrió el link de rescate: esta tablet usa ese código y trae lo que haya guardado. */
  link(code) {
    const c = normalizeCode(code);
    if (!c || !this.url) return Promise.resolve(false);
    this.state = { last: 0, ...(c === this.code ? this.state : {}), code: c, needsMerge: true, pending: true };
    this.persist();
    return this.sync();
  }

  /** Hay algo nuevo para guardar: lo manda. */
  changed() {
    if (!this.active) return Promise.resolve(false);
    this.state = { ...this.state, pending: true };
    this.persist();
    return this.sync();
  }

  /** Primero trae y junta lo guardado (si hace falta), después manda la copia. Sin internet queda pendiente. */
  sync() {
    if (!this.active) return Promise.resolve(false);
    if (this.running) return this.running.then(() => (this.state.pending ? this.sync() : true));
    this.running = this.#sync().finally(() => { this.running = null; });
    return this.running;
  }

  async #sync() {
    const endpoint = `${this.url}/v1/${this.code}`;
    try {
      if (this.state.needsMerge) {
        const res = await this.fetch(endpoint);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (res.status === 200) this.game.restoreBackup(await res.json()); // 204: todavía no hay copia
        this.state = { ...this.state, needsMerge: false, pending: true };
        this.persist();
      }
      if (!this.state.pending) return true;
      const { logros, settings } = this.game.state;
      const res = await this.fetch(endpoint, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ v: 1, logros, ajustes: settings }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.state = { ...this.state, pending: false, last: this.now() };
      this.persist();
      return true;
    } catch {
      return false; // queda pendiente; se reintenta al volver internet o al abrir la app
    }
  }
}

// Estado de la partida y acciones del jugador, sin nada de pantalla.
// Es la misma lógica que tenía la app de Android (GameViewModel).

import { DIFFICULTIES, LEVELS, PEERS, findHint, generate } from './sudoku.js';

export const MAX_HINTS = 3;
const MAX_HISTORY = 500;
const KEY_GAME = 'sudoku.partida';
const KEY_SETTINGS = 'sudoku.ajustes';
const KEY_LOGROS = 'sudoku.logros';

export const DEFAULT_SETTINGS = {
  showErrors: true,
  highlight: true,
  autoClearNotes: true,
  largeText: false,
  sound: true,
  vibration: true,
};

// ------------------------------------------------------------------ Tablero

export function newGameState(level, random) {
  const { givens, solution } = generate(level, random);
  return { level, givens, solution, values: givens.slice(), notes: new Array(81).fill(0), hintsLeft: MAX_HINTS, hinted: [] };
}

export const isGiven = (g, i) => g.givens[i] !== 0;
export const isLocked = (g, i) => isGiven(g, i) || g.hinted.includes(i);
export const isComplete = (g) => g.values.every((v, i) => v === g.solution[i]);
export const hasNote = (g, i, n) => (g.notes[i] & (1 << n)) !== 0;

/** Un número es error solo si está repetido en su fila, columna o cuadro. */
export function isConflict(g, i) {
  const v = g.values[i];
  return v !== 0 && PEERS[i].some((p) => g.values[p] === v);
}

/** Un número está "terminado" cuando ya aparece 9 veces sin repetirse. */
export function isNumberDone(g, n) {
  const cells = [];
  g.values.forEach((v, i) => { if (v === n) cells.push(i); });
  return cells.length >= 9 && !cells.some((i) => isConflict(g, i));
}

function validGame(g) {
  const digits = (a) => Array.isArray(a) && a.length === 81 && a.every((v) => Number.isInteger(v) && v >= 0 && v <= 9);
  return g && DIFFICULTIES[g.level] && digits(g.givens) && digits(g.solution) && digits(g.values) &&
    Array.isArray(g.notes) && g.notes.length === 81 && g.notes.every(Number.isInteger) &&
    Number.isInteger(g.hintsLeft) && Array.isArray(g.hinted);
}

// ------------------------------------------------------------------ Controlador

/** Guarda en localStorage (o en lo que se le pase, para los tests). */
function readJson(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}

export class Game {
  constructor(storage, { random } = {}) {
    this.storage = storage;
    this.random = random;
    this.history = [];
    this.listeners = new Set();

    const saved = readJson(storage, KEY_GAME);
    const game = validGame(saved) && !isComplete(saved) ? saved : null;
    const logros = readJson(storage, KEY_LOGROS) || {};
    this.state = {
      screen: 'HOME', // HOME | GAME | LOGROS
      game,
      selected: null,
      pencilMode: false,
      activeNumber: null, // número elegido primero: cada casilla que se toque lo recibe
      pendingHint: null, // pista explicada que espera el segundo toque
      generating: false,
      canUndo: false,
      settings: { ...DEFAULT_SETTINGS, ...(readJson(storage, KEY_SETTINGS) || {}) },
      logros: Object.fromEntries(LEVELS.map((l) => [l, Number.isInteger(logros[l]) ? logros[l] : 0])),
      // Se completa al terminar un tablero, para mostrar el cartel y el festejo.
      justSolved: false,
    };
  }

  get canContinue() { return this.state.game != null && !isComplete(this.state.game); }
  get totalSolved() { return LEVELS.reduce((a, l) => a + this.state.logros[l], 0); }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  update(patch) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  continueGame() { if (this.canContinue) this.update({ screen: 'GAME' }); }

  goHome() { this.update({ screen: 'HOME', pencilMode: false, activeNumber: null, pendingHint: null, justSolved: false }); }

  openLogros() { this.update({ screen: 'LOGROS', justSolved: false }); }

  /** Crea un tablero nuevo. Se genera fuera del toque para que la pantalla muestre "Preparando…". */
  newGame(level) {
    this.update({ generating: true, screen: 'GAME', justSolved: false });
    return new Promise((resolve) => {
      setTimeout(() => {
        const game = newGameState(level, this.random);
        this.history = [];
        this.update({ game, selected: null, generating: false, canUndo: false, pencilMode: false, activeNumber: null, pendingHint: null });
        this.save();
        resolve();
      }, 30);
    });
  }

  /** Toque en una casilla. Con un número elegido lo coloca; si no, la selecciona. */
  select(index) {
    this.cancelHint();
    const active = this.state.activeNumber;
    this.update({ selected: index });
    if (active != null) {
      this.place(active, index);
      this.releaseIfDone();
    }
  }

  /** Toque en un número del teclado. */
  pressNumber(n) {
    this.cancelHint();
    const s = this.state;
    const game = s.game;
    if (!game) return;
    if (s.activeNumber != null) this.update({ activeNumber: s.activeNumber === n ? null : n });
    else if (s.selected != null && !isLocked(game, s.selected)) this.place(n, s.selected);
    else this.update({ activeNumber: n, selected: null });
  }

  releaseIfDone() {
    const s = this.state;
    if (s.activeNumber != null && !s.pencilMode && s.game && isNumberDone(s.game, s.activeNumber)) this.update({ activeNumber: null });
  }

  togglePencil() { this.update({ pencilMode: !this.state.pencilMode, pendingHint: null }); }

  cancelHint() { if (this.state.pendingHint) this.update({ pendingHint: null }); }

  /** Vuelve el tablero actual al principio: solo quedan los números dados. */
  restart() {
    const game = this.state.game;
    if (!game) return;
    this.history = [];
    this.update({
      game: { ...game, values: game.givens.slice(), notes: new Array(81).fill(0), hintsLeft: MAX_HINTS, hinted: [] },
      selected: null, canUndo: false, pencilMode: false, activeNumber: null, pendingHint: null,
    });
    this.save();
  }

  place(n, index) {
    const s = this.state;
    const game = s.game;
    if (!game || isLocked(game, index) || isComplete(game)) return;
    if (s.pencilMode) {
      if (game.values[index] !== 0) return;
      const notes = game.notes.slice();
      notes[index] ^= 1 << n;
      this.commit(game, { ...game, notes });
    } else {
      if (game.values[index] === n) return;
      const values = game.values.slice(); values[index] = n;
      const notes = game.notes.slice(); notes[index] = 0;
      if (s.settings.autoClearNotes) clearPeerNotes(notes, index, n);
      this.commit(game, { ...game, values, notes });
    }
  }

  erase() {
    this.cancelHint();
    const { game, selected } = this.state;
    if (!game || selected == null || isLocked(game, selected)) return;
    if (game.values[selected] === 0 && game.notes[selected] === 0) return;
    const values = game.values.slice(); values[selected] = 0;
    const notes = game.notes.slice(); notes[selected] = 0;
    this.commit(game, { ...game, values, notes });
  }

  /** Primer toque: muestra dónde va un número y por qué (gasta una pista). Segundo toque: lo coloca. */
  hint() {
    const s = this.state;
    const game = s.game;
    if (!game || isComplete(game)) return;
    const pending = s.pendingHint;
    if (!pending) {
      if (game.hintsLeft <= 0) return;
      const sel = s.selected != null && !isLocked(game, s.selected) ? s.selected : null;
      const h = findHint(game, sel);
      if (!h) return;
      this.update({
        game: { ...game, hintsLeft: game.hintsLeft - 1 },
        pendingHint: h, selected: h.index, activeNumber: null, pencilMode: false,
      });
      this.save();
      return;
    }
    const { index, value } = pending;
    const values = game.values.slice(); values[index] = value;
    const notes = game.notes.slice(); notes[index] = 0;
    if (s.settings.autoClearNotes) clearPeerNotes(notes, index, value);
    this.history = []; // las pistas no se deshacen
    this.setGame({ ...game, values, notes, hinted: [...game.hinted, index] }, { selected: index, canUndo: false, pendingHint: null });
  }

  undo() {
    this.cancelHint();
    const game = this.state.game;
    const last = this.history.pop();
    if (!game || !last) return;
    this.update({ game: { ...game, values: last.values, notes: last.notes }, canUndo: this.history.length > 0 });
    this.save();
  }

  updateSettings(patch) {
    const settings = { ...this.state.settings, ...patch };
    this.storage.setItem(KEY_SETTINGS, JSON.stringify(settings));
    this.update({ settings });
  }

  commit(before, after) {
    this.history.push({ values: before.values, notes: before.notes });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.setGame(after, { canUndo: true });
  }

  /** Cambia el tablero; si con eso quedó resuelto, suma el logro (una sola vez por tablero). */
  setGame(game, extra) {
    const solvedNow = isComplete(game) && !game.counted;
    const patch = { ...extra, game };
    if (solvedNow) {
      game = { ...game, counted: true };
      patch.game = game;
      const logros = { ...this.state.logros, [game.level]: this.state.logros[game.level] + 1 };
      this.storage.setItem(KEY_LOGROS, JSON.stringify(logros));
      Object.assign(patch, { logros, justSolved: true, activeNumber: null, pencilMode: false });
    }
    this.update(patch);
    this.save();
  }

  /** Junta los logros de una copia de seguridad con los de acá (se queda con el mayor de cada nivel). */
  restoreBackup({ logros = {}, ajustes } = {}) {
    const merged = Object.fromEntries(LEVELS.map((l) => {
      const r = Number.isInteger(logros[l]) && logros[l] >= 0 ? logros[l] : 0;
      return [l, Math.max(this.state.logros[l], r)];
    }));
    this.storage.setItem(KEY_LOGROS, JSON.stringify(merged));
    const patch = { logros: merged };
    if (ajustes && typeof ajustes === 'object') {
      const settings = { ...this.state.settings };
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof ajustes[k] === 'boolean') settings[k] = ajustes[k];
      this.storage.setItem(KEY_SETTINGS, JSON.stringify(settings));
      patch.settings = settings;
    }
    this.update(patch);
  }

  save() {
    const game = this.state.game;
    if (!game || isComplete(game)) this.storage.removeItem(KEY_GAME);
    else this.storage.setItem(KEY_GAME, JSON.stringify(game));
  }
}

function clearPeerNotes(notes, index, n) {
  const mask = ~(1 << n);
  for (const p of PEERS[index]) notes[p] &= mask;
}

/** Almacenamiento en memoria con la misma forma que localStorage (tests). */
export class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

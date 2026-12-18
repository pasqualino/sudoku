// Tests de la lógica del juego (sin pantalla). Se corren con: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, accepts, countSolutions, findHint, generate, logicSolve, seededRandom } from '../js/sudoku.js';
import { Game, MemoryStorage, hasNote, isComplete, isConflict, isLocked, newGameState } from '../js/game.js';

const digits = (s) => [...s].map(Number);
const G = digits('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const S = digits('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

function gameWith(storage = new MemoryStorage(), game = { level: 'MEDIUM', givens: G, solution: S, values: G.slice(), notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] }) {
  if (game) storage.setItem('sudoku.partida', JSON.stringify(game));
  const g = new Game(storage);
  g.continueGame();
  return g;
}
const cur = (g) => g.state.game;

// ---------------------------------------------------------------- Generador

test('el clásico fácil se resuelve solo con singles', () => {
  const r = logicSolve(G);
  assert.equal(r.solved, true);
  assert.equal(r.maxLevel, 1);
});

test('los tableros generados tienen solución única y respetan su nivel', () => {
  const random = seededRandom(42);
  for (const level of LEVELS) {
    for (let k = 0; k < 8; k++) {
      const p = generate(level, random);
      const clues = p.givens.filter(Boolean).length;
      assert.equal(countSolutions(p.givens.slice(), 2), 1);
      p.givens.forEach((v, i) => { if (v) assert.equal(v, p.solution[i]); });
      assert.ok(accepts(level, logicSolve(p.givens), clues), `${level} no aceptado`);
    }
  }
});

test('las pistas son siempre correctas y casi siempre explicadas', () => {
  for (let k = 0; k < 6; k++) {
    let game = newGameState(LEVELS[k % 3], seededRandom(100 + k));
    while (!isComplete(game)) {
      const h = findHint(game, null);
      assert.equal(h.value, game.solution[h.index]);
      assert.ok(h.reason.length > 10);
      const values = game.values.slice(); values[h.index] = h.value;
      game = { ...game, values };
    }
  }
});

// ---------------------------------------------------------------- Juego

test('sin partida guardada arranca en el inicio', () => {
  const g = new Game(new MemoryStorage());
  assert.equal(g.state.screen, 'HOME');
  assert.equal(g.canContinue, false);
  g.continueGame();
  assert.equal(g.state.screen, 'HOME');
});

test('poner, borrar y deshacer', () => {
  const g = gameWith();
  g.select(2); g.pressNumber(4);
  assert.equal(cur(g).values[2], 4);
  assert.equal(g.state.canUndo, true);
  g.pressNumber(1);
  assert.equal(cur(g).values[2], 1);
  g.erase();
  assert.equal(cur(g).values[2], 0);
  g.undo(); assert.equal(cur(g).values[2], 1);
  g.undo(); assert.equal(cur(g).values[2], 4);
  g.undo(); assert.equal(cur(g).values[2], 0);
  assert.equal(g.state.canUndo, false);
});

test('los números dados no se pueden cambiar', () => {
  const g = gameWith();
  g.select(0); g.pressNumber(9);
  assert.equal(cur(g).values[0], 5);
  g.erase();
  assert.equal(cur(g).values[0], 5);
});

test('rojo solo para números repetidos', () => {
  const g = gameWith();
  g.select(2); g.pressNumber(1); // no es la solución (4) pero no se repite
  assert.equal(isConflict(cur(g), 2), false);
  g.pressNumber(5); // el 5 ya está en la fila
  assert.equal(isConflict(cur(g), 2), true);
  assert.equal(isConflict(cur(g), 0), true);
});

test('lápiz y notas que se borran solas', () => {
  const g = gameWith();
  g.togglePencil();
  g.select(2); g.pressNumber(4); g.pressNumber(2);
  assert.ok(hasNote(cur(g), 2, 4) && hasNote(cur(g), 2, 2));
  g.pressNumber(2);
  assert.equal(hasNote(cur(g), 2, 2), false);
  g.select(11); g.pressNumber(4);
  g.togglePencil();
  g.select(2); g.pressNumber(4);
  assert.equal(cur(g).notes[2], 0);
  assert.equal(hasNote(cur(g), 11, 4), false, 'la nota del vecino se borra');
  g.undo();
  assert.ok(hasNote(cur(g), 11, 4) && hasNote(cur(g), 2, 4), 'deshacer recupera las notas');
});

test('se puede apagar el borrado automático de notas', () => {
  const g = gameWith();
  g.updateSettings({ autoClearNotes: false });
  g.togglePencil(); g.select(11); g.pressNumber(4); g.togglePencil();
  g.select(2); g.pressNumber(4);
  assert.ok(hasNote(cur(g), 11, 4));
});

test('modo número primero', () => {
  const g = gameWith();
  g.select(0); g.select(0);
  assert.equal(g.state.selected, 0);
  g.pressNumber(4); // con una casilla dada elegida, el número queda elegido
  assert.equal(g.state.activeNumber, 4);
  g.select(2); g.select(0); g.select(21);
  assert.equal(cur(g).values[2], 4);
  assert.equal(cur(g).values[0], 5, 'los dados no cambian');
  assert.equal(cur(g).values[21], 4);
  g.pressNumber(7);
  assert.equal(g.state.activeNumber, 7);
  g.pressNumber(7);
  assert.equal(g.state.activeNumber, null);
  g.select(3); g.pressNumber(6);
  assert.equal(cur(g).values[3], 6, 'vuelve al modo normal');
});

test('número primero se suelta cuando ese número está completo', () => {
  const values = S.slice(); values[2] = 0; values[40] = 0;
  const g = gameWith(new MemoryStorage(), { level: 'MEDIUM', givens: G, solution: S, values, notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] });
  g.pressNumber(4);
  g.select(2);
  assert.equal(cur(g).values[2], 4);
  assert.equal(g.state.activeNumber, null);
});

test('la pista explica y con el segundo toque coloca', () => {
  const g = gameWith();
  g.hint();
  const h = g.state.pendingHint;
  assert.ok(h);
  assert.equal(cur(g).hintsLeft, 2);
  assert.equal(cur(g).values[h.index], 0);
  assert.equal(h.value, S[h.index]);
  assert.ok(h.reason.trim());
  g.hint();
  assert.equal(cur(g).values[h.index], S[h.index]);
  assert.equal(g.state.pendingHint, null);
  assert.ok(isLocked(cur(g), h.index));
  assert.equal(g.state.canUndo, false, 'las pistas no se deshacen');
});

test('otra acción cancela la pista pendiente', () => {
  const g = gameWith();
  g.hint();
  const h = g.state.pendingHint;
  g.select((h.index + 1) % 81);
  assert.equal(g.state.pendingHint, null);
  assert.equal(cur(g).values[h.index], 0);
  assert.equal(cur(g).hintsLeft, 2);
});

test('las pistas se acaban', () => {
  const g = gameWith();
  for (let k = 0; k < 3; k++) { g.hint(); g.hint(); }
  assert.equal(cur(g).hintsLeft, 0);
  g.hint();
  assert.equal(g.state.pendingHint, null);
});

test('la pista corrige una casilla equivocada', () => {
  const g = gameWith();
  g.select(2); g.pressNumber(9);
  g.hint();
  const h = g.state.pendingHint;
  assert.equal(h.value, S[h.index]);
  g.hint();
  assert.equal(cur(g).values[h.index], S[h.index]);
});

test('empezar de nuevo el mismo tablero', () => {
  const g = gameWith();
  g.select(2); g.pressNumber(4);
  g.hint(); g.hint();
  g.restart();
  assert.deepEqual(cur(g).values, G);
  assert.equal(cur(g).hintsLeft, 3);
  assert.deepEqual(cur(g).hinted, []);
  assert.equal(g.state.canUndo, false);
  g.select(2); g.pressNumber(4);
  assert.equal(cur(g).values[2], 4, 'se puede escribir donde hubo pista');
});

test('la partida se guarda sola y se puede continuar', () => {
  const storage = new MemoryStorage();
  const g = gameWith(storage);
  g.select(2); g.pressNumber(4);
  g.togglePencil(); g.select(3); g.pressNumber(6); g.togglePencil();
  g.hint(); g.hint();
  const saved = cur(g);
  const g2 = new Game(storage);
  assert.equal(g2.canContinue, true);
  assert.equal(g2.state.screen, 'HOME');
  assert.deepEqual(g2.state.game, saved);
});

test('los ajustes se guardan', () => {
  const storage = new MemoryStorage();
  const g = gameWith(storage);
  const st = { showErrors: false, highlight: false, autoClearNotes: false, largeText: true, sound: false, vibration: false };
  g.updateSettings(st);
  assert.deepEqual(new Game(storage).state.settings, st);
});

test('al terminar se borra la partida guardada', () => {
  const storage = new MemoryStorage();
  const values = S.slice(); values[2] = 0;
  const g = gameWith(storage, { level: 'EASY', givens: G, solution: S, values, notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] });
  g.select(2); g.pressNumber(4);
  assert.ok(isComplete(cur(g)));
  g.pressNumber(1);
  assert.equal(cur(g).values[2], 4);
  assert.equal(storage.getItem('sudoku.partida'), null);
  assert.equal(new Game(storage).canContinue, false);
});

test('partida nueva de cada nivel', async () => {
  for (const level of LEVELS) {
    const storage = new MemoryStorage();
    const g = new Game(storage);
    await g.newGame(level);
    assert.equal(g.state.generating, false);
    assert.equal(g.state.screen, 'GAME');
    assert.equal(cur(g).level, level);
    assert.equal(cur(g).hintsLeft, 3);
    assert.ok(storage.getItem('sudoku.partida'));
  }
});

test('una partida guardada rota se ignora', () => {
  const storage = new MemoryStorage();
  storage.setItem('sudoku.partida', 'basura|||');
  assert.equal(new Game(storage).canContinue, false);
  storage.setItem('sudoku.partida', JSON.stringify({ level: 'EASY', givens: [1] }));
  assert.equal(new Game(storage).canContinue, false);
});

// ---------------------------------------------------------------- Mis logros

test('mis logros cuenta cada sudoku resuelto por nivel, una sola vez', () => {
  const storage = new MemoryStorage();
  const values = S.slice(); values[2] = 0; values[3] = 0;
  const g = gameWith(storage, { level: 'HARD', givens: G, solution: S, values, notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] });
  assert.equal(g.totalSolved, 0);
  g.select(2); g.pressNumber(4);
  assert.equal(g.state.logros.HARD, 0, 'todavía falta una');
  g.select(3); g.pressNumber(6);
  assert.equal(g.state.logros.HARD, 1);
  assert.equal(g.state.justSolved, true);
  g.pressNumber(6); g.undo(); g.select(3); g.pressNumber(6);
  assert.equal(g.state.logros.HARD, 1, 'no se cuenta dos veces');
  const g2 = new Game(storage);
  assert.deepEqual(g2.state.logros, { EASY: 0, MEDIUM: 0, HARD: 1 });
  assert.equal(g2.totalSolved, 1);
});

test('terminar con una pista también cuenta', () => {
  const values = S.slice(); values[2] = 0;
  const g = gameWith(new MemoryStorage(), { level: 'EASY', givens: G, solution: S, values, notes: new Array(81).fill(0), hintsLeft: 3, hinted: [] });
  g.hint(); g.hint();
  assert.ok(isComplete(cur(g)));
  assert.equal(g.state.logros.EASY, 1);
});

// Generador, resolutor "humano" y pistas del sudoku.
// Los tableros son arrays de 81 números, fila por fila (0 = vacía).
// La dificultad se mide por las técnicas lógicas que hacen falta para
// resolverlo, no solo por la cantidad de números visibles. Todos los
// tableros tienen solución única y se resuelven sin adivinar.

export const DIFFICULTIES = {
  EASY: { id: 'EASY', label: 'Fácil', subtitle: 'Para arrancar', maxTechnique: 1, minClues: 36 },
  MEDIUM: { id: 'MEDIUM', label: 'Medio', subtitle: 'Un desafío', maxTechnique: 2, minClues: 28 },
  HARD: { id: 'HARD', label: 'Difícil', subtitle: 'Para expertos', maxTechnique: 3, minClues: 22 },
};
export const LEVELS = ['EASY', 'MEDIUM', 'HARD'];

const ALL = 0x3fe; // bits 1..9

export function popcount(m) {
  let c = 0;
  while (m) { m &= m - 1; c++; }
  return c;
}
const lowBit = (m) => 31 - Math.clz32(m & -m);

export const PEERS = Array.from({ length: 81 }, (_, index) => {
  const row = Math.floor(index / 9), col = index % 9;
  const br = Math.floor(row / 3) * 3, bc = Math.floor(col / 3) * 3;
  const out = [];
  for (let i = 0; i < 81; i++) {
    if (i === index) continue;
    const r = Math.floor(i / 9), c = i % 9;
    if (r === row || c === col || (Math.floor(r / 3) * 3 === br && Math.floor(c / 3) * 3 === bc)) out.push(i);
  }
  return out;
});

/** Las 27 unidades: 9 filas, 9 columnas y 9 cuadros. */
export const UNITS = (() => {
  const u = [];
  for (let r = 0; r < 9; r++) u.push(Array.from({ length: 9 }, (_, k) => r * 9 + k));
  for (let c = 0; c < 9; c++) u.push(Array.from({ length: 9 }, (_, k) => k * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = Math.floor(b / 3) * 3, c0 = (b % 3) * 3;
    u.push(Array.from({ length: 9 }, (_, k) => (r0 + Math.floor(k / 3)) * 9 + c0 + (k % 3)));
  }
  return u;
})();

export function isAllowed(board, index, value) {
  for (const p of PEERS[index]) if (board[p] === value) return false;
  return true;
}

function shuffled(items, random) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Generador pseudoaleatorio con semilla (para los tests). */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Casilla vacía con menos candidatos; null si está lleno, -1 si hay un callejón sin salida. */
function bestEmptyCell(board) {
  let best = null, bestCount = 10;
  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) continue;
    let count = 0;
    for (let v = 1; v <= 9; v++) if (isAllowed(board, i, v)) count++;
    if (count === 0) return -1;
    if (count < bestCount) {
      best = i; bestCount = count;
      if (count === 1) break;
    }
  }
  return best;
}

/** Cuenta soluciones hasta `limit` (para comprobar unicidad sin recorrer todo). */
export function countSolutions(board, limit = 2) {
  const index = bestEmptyCell(board);
  if (index === null) return 1;
  if (index < 0) return 0;
  let count = 0;
  for (let v = 1; v <= 9; v++) {
    if (!isAllowed(board, index, v)) continue;
    board[index] = v;
    count += countSolutions(board, limit - count);
    board[index] = 0;
    if (count >= limit) return count;
  }
  return count;
}

function fillRandom(board, random) {
  const index = board.indexOf(0);
  if (index === -1) return true;
  for (const v of shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random)) {
    if (!isAllowed(board, index, v)) continue;
    board[index] = v;
    if (fillRandom(board, random)) return true;
    board[index] = 0;
  }
  return false;
}

// ------------------------------------------------------------------ Resolutor lógico
//
// Niveles de técnica:
//  1. Único candidato (naked single) y único lugar (hidden single).
//  2. Candidatos bloqueados (pointing / claiming), pares desnudos y pares ocultos.
//  3. Tríos desnudos y X-Wing.
// Si no alcanza con eso, `solved` es false: ese tablero exigiría adivinar.

const BOXES = UNITS.slice(18, 27);
const LINES = UNITS.slice(0, 18);
const INTERSECTIONS = [];
for (const box of BOXES) for (const line of LINES) {
  const inter = box.filter((i) => line.includes(i));
  if (inter.length) INTERSECTIONS.push([box, line, inter]);
}

export function logicSolve(givens) {
  const values = givens.slice();
  const cand = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (values[i] !== 0) continue;
    let mask = ALL;
    for (const p of PEERS[i]) if (values[p] !== 0) mask &= ~(1 << values[p]);
    cand[i] = mask;
  }
  const steps = [0, 0, 0, 0];
  let maxLevel = 0;
  while (values.includes(0)) {
    for (let i = 0; i < 81; i++) {
      if (values[i] === 0 && cand[i] === 0) return { solved: false, maxLevel, steps };
    }
    let level;
    if (placeSingle(values, cand)) level = 1;
    else if (lockedCandidates(cand) || nakedSubset(cand, 2) || hiddenPair(cand)) level = 2;
    else if (nakedSubset(cand, 3) || xWing(cand)) level = 3;
    else return { solved: false, maxLevel, steps };
    steps[level]++;
    if (level > maxLevel) maxLevel = level;
  }
  return { solved: true, maxLevel, steps };
}

function place(values, cand, i, v) {
  values[i] = v;
  cand[i] = 0;
  const bit = ~(1 << v);
  for (const p of PEERS[i]) cand[p] &= bit;
}

function placeSingle(values, cand) {
  for (let i = 0; i < 81; i++) {
    const m = cand[i];
    if (values[i] === 0 && m !== 0 && (m & (m - 1)) === 0) {
      place(values, cand, i, lowBit(m));
      return true;
    }
  }
  for (const unit of UNITS) {
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v;
      let spot = -1, count = 0;
      for (const i of unit) if (cand[i] & bit) { spot = i; count++; }
      if (count === 1) { place(values, cand, spot, v); return true; }
    }
  }
  return false;
}

function lockedCandidates(cand) {
  for (const [box, line, inter] of INTERSECTIONS) {
    if (eliminateLocked(cand, box, line, inter)) return true;
    if (eliminateLocked(cand, line, box, inter)) return true;
  }
  return false;
}

/** Si en `from` el valor solo aparece en el cruce con `other`, se quita del resto de `other`. */
function eliminateLocked(cand, from, other, inter) {
  for (let v = 1; v <= 9; v++) {
    const bit = 1 << v;
    const spots = from.filter((i) => cand[i] & bit);
    if (spots.length < 2 || !spots.every((i) => inter.includes(i))) continue;
    let changed = false;
    for (const i of other) {
      if (!inter.includes(i) && cand[i] & bit) { cand[i] &= ~bit; changed = true; }
    }
    if (changed) return true;
  }
  return false;
}

function* combinations(items, k, start = 0) {
  if (k === 0) { yield []; return; }
  for (let i = start; i < items.length; i++) {
    for (const rest of combinations(items, k - 1, i + 1)) yield [items[i], ...rest];
  }
}

function nakedSubset(cand, size) {
  for (const unit of UNITS) {
    const cells = unit.filter((i) => cand[i] !== 0 && popcount(cand[i]) <= size);
    for (const combo of combinations(cells, size)) {
      let union = 0;
      for (const i of combo) union |= cand[i];
      if (popcount(union) !== size) continue;
      let changed = false;
      for (const i of unit) {
        if (!combo.includes(i) && cand[i] & union) { cand[i] &= ~union; changed = true; }
      }
      if (changed) return true;
    }
  }
  return false;
}

function hiddenPair(cand) {
  for (const unit of UNITS) {
    const places = new Array(10).fill(0);
    for (let v = 1; v <= 9; v++) {
      unit.forEach((i, k) => { if (cand[i] & (1 << v)) places[v] |= 1 << k; });
    }
    for (let a = 1; a <= 8; a++) for (let b = a + 1; b <= 9; b++) {
      if (popcount(places[a]) !== 2 || places[a] !== places[b]) continue;
      const keep = (1 << a) | (1 << b);
      let changed = false;
      for (let k = 0; k < 9; k++) {
        if (!(places[a] & (1 << k))) continue;
        const i = unit[k];
        if (cand[i] & ~keep) { cand[i] &= keep; changed = true; }
      }
      if (changed) return true;
    }
  }
  return false;
}

function xWing(cand) {
  for (let v = 1; v <= 9; v++) {
    const bit = 1 << v;
    for (const byRow of [true, false]) {
      const cell = (line, k) => (byRow ? line * 9 + k : k * 9 + line);
      const masks = Array.from({ length: 9 }, (_, line) => {
        let m = 0;
        for (let k = 0; k < 9; k++) if (cand[cell(line, k)] & bit) m |= 1 << k;
        return m;
      });
      for (let a = 0; a < 8; a++) {
        if (popcount(masks[a]) !== 2) continue;
        for (let b = a + 1; b < 9; b++) {
          if (masks[b] !== masks[a]) continue;
          let changed = false;
          for (let k = 0; k < 9; k++) {
            if (!(masks[a] & (1 << k))) continue;
            for (let line = 0; line < 9; line++) {
              if (line === a || line === b) continue;
              const i = cell(line, k);
              if (cand[i] & bit) { cand[i] &= ~bit; changed = true; }
            }
          }
          if (changed) return true;
        }
      }
    }
  }
  return false;
}

// ------------------------------------------------------------------ Generador

/** ¿Un tablero resuelto con `result` y `clues` números visibles corresponde a este nivel? */
export function accepts(level, result, clues) {
  if (!result.solved) return false;
  if (level === 'EASY') return result.maxLevel <= 1;
  if (level === 'MEDIUM') return result.maxLevel === 2;
  return result.maxLevel === 3 || (result.maxLevel === 2 && result.steps[2] >= 3 && clues <= 25);
}

/**
 * Parte de una solución completa al azar y quita números en orden aleatorio.
 * Cada quita se mantiene solo si el tablero sigue teniendo solución única y
 * se puede resolver con las técnicas permitidas para el nivel.
 */
function carve(level, random) {
  const d = DIFFICULTIES[level];
  const solution = new Array(81).fill(0);
  fillRandom(solution, random);
  const puzzle = solution.slice();
  let filled = 81;
  for (const index of shuffled([...Array(81).keys()], random)) {
    if (filled <= d.minClues) break;
    const backup = puzzle[index];
    puzzle[index] = 0;
    let ok = countSolutions(puzzle.slice(), 2) === 1;
    if (ok) {
      const r = logicSolve(puzzle);
      ok = r.solved && r.maxLevel <= d.maxTechnique;
    }
    if (ok) filled--; else puzzle[index] = backup;
  }
  return { givens: puzzle, solution };
}

export function generate(level, random = Math.random, maxAttempts = 60) {
  let fallback = null;
  for (let n = 0; n < maxAttempts; n++) {
    const candidate = carve(level, random);
    const clues = candidate.givens.filter((v) => v !== 0).length;
    if (accepts(level, logicSolve(candidate.givens), clues)) return candidate;
    if (!fallback) fallback = candidate;
  }
  // Muy improbable: devolvemos un tablero válido aunque quede un nivel más fácil.
  return fallback;
}

// ------------------------------------------------------------------ Pistas

/**
 * Busca la casilla más fácil de deducir con el tablero actual y explica por qué.
 * Los números puestos que no coinciden con la solución se ignoran, para no
 * razonar sobre errores. Si la casilla elegida se puede deducir, se prefiere esa.
 * Devuelve { index, value, reason, area: [índices a resaltar] } o null.
 */
export function findHint(game, selected) {
  const board = game.values.map((v, i) => (v === game.solution[i] ? v : 0));
  if (!board.includes(0)) {
    const i = game.values.findIndex((v, k) => v !== game.solution[k]);
    if (i < 0) return null;
    return { index: i, value: game.solution[i], reason: `En esta casilla va el ${game.solution[i]}.`, area: [] };
  }
  const cand = board.map((v, i) => {
    if (v !== 0) return 0;
    let m = ALL;
    for (const p of PEERS[i]) if (board[p] !== 0) m &= ~(1 << board[p]);
    return m;
  });

  const hidden = [];
  UNITS.forEach((unit, u) => {
    for (let v = 1; v <= 9; v++) {
      const spots = unit.filter((i) => cand[i] & (1 << v));
      if (spots.length === 1 && !unit.some((i) => board[i] === v)) {
        const where = u < 9 ? 'esta fila' : u < 18 ? 'esta columna' : 'este cuadro';
        hidden.push({
          index: spots[0], value: v, box: u >= 18,
          reason: `En ${where} el ${v} solo entra en esta casilla: en las demás ya choca con otro ${v}.`,
          area: unit.slice(),
        });
      }
    }
  });
  const naked = [];
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0 && popcount(cand[i]) === 1) {
      const v = lowBit(cand[i]);
      naked.push({
        index: i, value: v,
        reason: `Acá solo puede ir el ${v}: los otros números ya están en su fila, columna o cuadro.`,
        area: [i, ...PEERS[i]],
      });
    }
  }

  // Primero casillas vacías (no las que tienen un número equivocado) y explicaciones por cuadro.
  const stable = (arr, key) => arr.map((x, k) => [x, k]).sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1]).map((p) => p[0]);
  const all = stable([...stable(hidden, (h) => (h.box ? 0 : 1)), ...naked], (h) => (game.values[h.index] === 0 ? 0 : 1));
  const pick = all.find((h) => h.index === selected) ?? all[0];
  if (pick) {
    const { box, ...hint } = pick;
    const wrong = game.values[hint.index];
    return wrong !== 0 ? { ...hint, reason: `Acá no va el ${wrong}. ${hint.reason}` } : hint;
  }

  // Hace falta una técnica avanzada: se da el número sin explicación detallada.
  const i = selected != null && board[selected] === 0 ? selected : board.indexOf(0);
  return {
    index: i, value: game.solution[i], area: [],
    reason: `Este paso es difícil de ver (hace falta comparar varias casillas a la vez). Acá va el ${game.solution[i]}.`,
  };
}

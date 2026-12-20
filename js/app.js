// Pantallas del sudoku: inicio, juego, mis logros y diálogos.
import { DIFFICULTIES, LEVELS } from './sudoku.js';
import { Game, MemoryStorage, hasNote, isComplete, isConflict, isGiven, isNumberDone } from './game.js';
import { Feedback, unlockAudio } from './feedback.js';
import { VERSION } from './version.js';
import { Backup, codeFromHash, formatCode, rescueLink } from './respaldo.js';

const $ = (id) => document.getElementById(id);
const icon = (name, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const WAVE_MS = 1300;

function storage() {
  try {
    const k = '__prueba__';
    localStorage.setItem(k, k);
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return new MemoryStorage(); // modo privado o sin espacio: se juega igual, sin guardar
  }
}

const store = storage();
const game = new Game(store);
const backup = new Backup(store);
window.sudoku = game; // para los tests de pantalla
window.sudokuBackup = backup;
// Pedimos que el navegador no borre los datos guardados (progreso y logros).
navigator.storage?.persist?.().catch(() => {});

// ------------------------------------------------------------------ Textos

const plural = (n, one, many) => (n === 1 ? one : many);
const levelAdj = (level, n) => {
  const one = { EASY: 'fácil', MEDIUM: 'medio', HARD: 'difícil' }[level];
  const many = { EASY: 'fáciles', MEDIUM: 'medios', HARD: 'difíciles' }[level];
  return plural(n, one, many);
};

// ------------------------------------------------------------------ Botones de nivel

function levelCards() {
  $('home-levels').innerHTML = LEVELS.map((l) => {
    const d = DIFFICULTIES[l];
    return `<button class="level-card" type="button" data-level="${l}" data-new="${l}">${icon(l)}<span class="lv-name">${d.label}</span><span class="lv-sub">${d.subtitle}</span></button>`;
  }).join('');
  for (const box of document.querySelectorAll('[data-levels]')) {
    box.innerHTML = LEVELS.map((l) => `<button class="level-btn" type="button" data-level="${l}" data-new="${l}">${icon(l)}${DIFFICULTIES[l].label}</button>`).join('');
  }
  $('logros-levels').innerHTML = LEVELS.map((l) => {
    const d = DIFFICULTIES[l];
    return `<div class="logro-row" data-level="${l}">${icon(l)}<div class="lr-text"><span class="lr-name">${d.label}</span><span class="lr-sub">${d.subtitle}</span></div><div class="lr-count"><span class="lr-n" data-count="${l}">0</span><span class="lr-unit" data-unit="${l}">resueltos</span></div></div>`;
  }).join('');
}

// ------------------------------------------------------------------ Tablero

const cells = [];
let ring;

function buildBoard() {
  const board = $('board');
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cell';
    b.setAttribute('role', 'gridcell');
    b.style.left = `calc(var(--cell) * ${c})`;
    b.style.top = `calc(var(--cell) * ${r})`;
    b.style.setProperty('--wave-delay', `${Math.round(((r + c) / 16) * 0.9 / 1.6 * WAVE_MS)}ms`);
    b.addEventListener('click', () => game.select(i));
    board.appendChild(b);
    cells.push({ el: b, key: '' });
  }
  // Líneas: finas entre casillas, gruesas entre cuadros y en el borde.
  const thin = [1, 2, 4, 5, 7, 8].map((k) => `M${k * 100} 0V900M0 ${k * 100}H900`).join('');
  const thick = [3, 6].map((k) => `M${k * 100} 0V900M0 ${k * 100}H900`).join('');
  board.insertAdjacentHTML('beforeend', `
    <svg class="board-lines" viewBox="0 0 900 900" preserveAspectRatio="none" aria-hidden="true">
      <path d="${thin}" stroke="var(--line)" stroke-width="1.4" vector-effect="non-scaling-stroke" fill="none"/>
      <path d="${thick}" stroke="var(--thick)" stroke-width="5" fill="none"/>
      <rect x="2.5" y="2.5" width="895" height="895" rx="5" stroke="var(--thick)" stroke-width="5" fill="none"/>
    </svg>`);
  ring = document.createElement('div');
  ring.className = 'ring';
  board.appendChild(ring);
}

const related = (a, b) => {
  const ra = Math.floor(a / 9), ca = a % 9, rb = Math.floor(b / 9), cb = b % 9;
  return ra === rb || ca === cb || (Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3));
};

let prev = { boardId: null, values: null, complete: false };

function renderBoard(s) {
  const g = s.game;
  const st = s.settings;
  const hint = s.pendingHint;
  const sel = s.selected;
  const selectedValue = hint?.value ?? s.activeNumber ?? (sel != null ? g.values[sel] : 0);
  const area = new Set(hint?.area ?? []);

  const boardId = g.givens.join('') + g.solution.join('');
  const sameBoard = prev.boardId === boardId;
  const changed = sameBoard ? g.values.map((v, i) => (v !== 0 && v !== prev.values[i] ? i : -1)).filter((i) => i >= 0) : [];

  for (let i = 0; i < 81; i++) {
    const v = g.values[i];
    const conflict = st.showErrors && isConflict(g, i);
    let bg = '';
    if (hint) {
      if (i === hint.index) bg = 'bg-hint';
      else if (area.has(i)) bg = 'bg-hint-area';
      else if (v === hint.value) bg = 'bg-same';
    } else if (i === sel) bg = 'bg-selected';
    else if (conflict) bg = 'bg-error';
    else if (st.highlight && selectedValue && v === selectedValue) bg = 'bg-same';
    else if (st.highlight && sel != null && related(i, sel)) bg = 'bg-related';

    const cls = ['cell', bg, isGiven(g, i) ? 'given' : '', v && conflict ? 'error-text' : ''].filter(Boolean).join(' ');
    const c = cells[i];
    if (c.el.className !== cls) c.el.className = cls;

    let content, key;
    if (v) {
      key = `v${v}`;
      content = `<span class="num">${v}</span>`;
    } else if (g.notes[i]) {
      const spans = [];
      for (let n = 1; n <= 9; n++) {
        const on = hasNote(g, i, n);
        const strong = on && st.highlight && n === selectedValue;
        spans.push(`<span${strong ? ' class="strong"' : ''}>${on ? n : ''}</span>`);
      }
      key = `n${g.notes[i]}:${st.highlight ? selectedValue : 0}`;
      content = `<span class="notes">${spans.join('')}</span>`;
    } else {
      key = '';
      content = '';
    }
    if (c.key !== key) { c.el.innerHTML = content; c.key = key; }

    const r = Math.floor(i / 9) + 1, col = (i % 9) + 1;
    const label = `Fila ${r}, columna ${col}: ${v ? v + (isGiven(g, i) ? ', dado' : '') : 'vacía'}`;
    if (c.el.getAttribute('aria-label') !== label) c.el.setAttribute('aria-label', label);
  }

  // Número recién puesto: aparece con un leve agrandado.
  for (const i of changed) {
    const num = cells[i].el.querySelector('.num');
    if (num) { num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); }
  }

  // El recuadro de la casilla elegida se desliza suavemente.
  ring.hidden = sel == null;
  if (sel != null) {
    ring.style.transform = `translate(calc(var(--cell) * ${sel % 9}), calc(var(--cell) * ${Math.floor(sel / 9)}))`;
    ring.classList.toggle('hint', !!hint);
  }

  // Sonido y vibración al poner un número (no al abrir una partida ni al deshacer).
  const complete = isComplete(g);
  if (changed.length === 1) {
    if (complete) Feedback.solved(st);
    else if (st.showErrors && isConflict(g, changed[0])) Feedback.conflict(st);
    else Feedback.placed(st);
  }
  // Festejo: una ola de color cruza el tablero.
  if (complete && sameBoard && !prev.complete && !reducedMotion.matches) {
    const board = $('board');
    board.classList.remove('wave'); void board.offsetWidth; board.classList.add('wave');
    setTimeout(() => board.classList.remove('wave'), WAVE_MS + 300);
  }
  prev = { boardId, values: g.values.slice(), complete };
}

// ------------------------------------------------------------------ Teclado y acciones

function buildKeys() {
  $('keys').innerHTML = Array.from({ length: 9 }, (_, k) => `<button class="key" type="button" data-n="${k + 1}">${k + 1}</button>`).join('');
}

function renderControls(s) {
  const g = s.game;
  $('btn-undo').disabled = !s.canUndo;
  const pencil = $('btn-pencil');
  pencil.classList.toggle('on', s.pencilMode);
  pencil.setAttribute('aria-pressed', String(s.pencilMode));
  $('pencil-label').textContent = s.pencilMode ? 'Lápiz: sí' : 'Lápiz: no';
  const h = s.pendingHint;
  $('hint-label').textContent = h ? `Poner el ${h.value}` : `Pista (${g.hintsLeft})`;
  $('btn-hint').disabled = !h && g.hintsLeft <= 0;

  const keys = $('keys');
  keys.classList.toggle('pencil', s.pencilMode);
  for (const k of keys.children) {
    const n = Number(k.dataset.n);
    const done = isNumberDone(g, n);
    const active = n === s.activeNumber;
    k.classList.toggle('done', done);
    k.classList.toggle('active', active);
    k.disabled = done && !active;
    k.setAttribute('aria-pressed', String(active));
  }

  const sel = s.selected;
  const a = s.activeNumber;
  let msg, color = 'var(--muted)', strong = false;
  if (h) { msg = h.reason; color = 'var(--hint-fg)'; strong = true; }
  else if (a != null) { msg = `Elegiste el ${a}: tocá las casillas donde va. Tocá el ${a} otra vez para soltarlo.`; color = 'var(--accent)'; strong = true; }
  else if (sel != null && s.settings.showErrors && isConflict(g, sel)) { msg = `El ${g.values[sel]} está repetido en la fila, columna o cuadro.`; color = 'var(--error)'; strong = true; }
  else if (s.pencilMode) { msg = 'Lápiz encendido: los números se anotan chiquitos.'; color = 'var(--accent)'; strong = true; }
  else if (sel != null && isGiven(g, sel)) msg = 'Ese número ya viene dado. Tocá una casilla vacía, o un número para ponerlo en varias.';
  else if (sel == null) msg = 'Tocá una casilla y un número, en cualquier orden.';
  else msg = 'Tocá una casilla y después un número.';
  const m = $('message');
  m.textContent = msg;
  m.style.color = color;
  m.classList.toggle('strong', strong);
}

// ------------------------------------------------------------------ Medidas de la pantalla

function layout() {
  const app = $('app');
  const cs = getComputedStyle(app);
  const W = app.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = app.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const landscape = W > H;
  const headerH = 92, side = 28;
  const gap = landscape ? 40 : 36;
  const availH = H - headerH - side;
  let board, panel = 0, content;
  if (landscape) {
    board = Math.min(availH, W * 0.56);
    panel = Math.min(460, W - board - gap - side * 2);
    content = board + gap + panel;
  } else {
    // Debajo del tablero van los botones (76), el teclado (108), el mensaje (56) y dos espacios de 20.
    board = Math.min(W - side * 2, availH * 0.64, availH - 76 - 108 - 56 - 40 - gap);
    content = board;
  }
  board = Math.floor(board / 9) * 9; // casillas de medida exacta: líneas nítidas
  const root = document.documentElement.style;
  root.setProperty('--board-size', `${board}px`);
  root.setProperty('--panel', `${Math.floor(panel)}px`);
  root.setProperty('--hpad', `${Math.max(16, Math.floor((W - content) / 2))}px`);
  root.setProperty('--gap', `${gap}px`);
  const g = $('game');
  g.classList.toggle('landscape', landscape);
  g.classList.toggle('portrait', !landscape);
}

// ------------------------------------------------------------------ Diálogos

let openDialog = null;

function showDialog(id) {
  closeDialog();
  openDialog = $(id);
  openDialog.hidden = false;
  openDialog.querySelector('button')?.focus({ preventScroll: true });
}

function closeDialog() {
  if (openDialog) openDialog.hidden = true;
  openDialog = null;
}

const SETTINGS = [
  ['showErrors', 'Marcar en rojo los números repetidos'],
  ['highlight', 'Resaltar fila, columna y números iguales'],
  ['autoClearNotes', 'Borrar las notas solas al poner un número'],
  ['largeText', 'Letra más grande'],
  ['sound', 'Sonido suave'],
  ['vibration', 'Vibración'],
];

function buildSettings() {
  $('settings-list').innerHTML = SETTINGS.map(([k, label]) =>
    `<button class="setting" type="button" role="switch" data-setting="${k}" aria-checked="false"><span class="label">${label}</span><span class="switch" aria-hidden="true"></span></button>`).join('');
  $('version').textContent = `Versión ${VERSION}`;
}

function renderSettings(st) {
  for (const b of document.querySelectorAll('[data-setting]')) b.setAttribute('aria-checked', String(!!st[b.dataset.setting]));
  document.documentElement.classList.toggle('large-text', !!st.largeText);
}

let solvedTimer = null;

function renderSolved(s) {
  const want = s.screen === 'GAME' && s.justSolved && s.game && isComplete(s.game) && !s.generating;
  if (!want) {
    clearTimeout(solvedTimer); solvedTimer = null;
    if (openDialog === $('dlg-solved')) closeDialog();
    return;
  }
  if (solvedTimer || openDialog === $('dlg-solved')) return;
  const lv = s.game.level;
  const n = s.logros[lv];
  const total = game.totalSolved;
  $('solved-count').textContent = `${n} ${plural(n, 'sudoku', 'sudokus')} ${levelAdj(lv, n)} ${plural(n, 'resuelto', 'resueltos')}`;
  $('solved-total').textContent = `${total} en total`;
  $('solved-text').textContent = `Resolviste un sudoku ${levelAdj(lv, 1)}. ¿Jugamos otro?`;
  // El cartel espera a que termine el festejo del tablero.
  solvedTimer = setTimeout(() => { solvedTimer = null; showDialog('dlg-solved'); }, reducedMotion.matches ? 0 : WAVE_MS + 200);
}

// ------------------------------------------------------------------ Pantallas

function render(s) {
  const screen = s.screen === 'GAME' && (s.generating || !s.game) ? 'loading' : { HOME: 'home', GAME: 'game', LOGROS: 'logros' }[s.screen];
  for (const id of ['home', 'loading', 'game', 'logros']) $(id).hidden = id !== screen;
  renderSettings(s.settings);

  if (screen === 'home') {
    const can = game.canContinue;
    $('btn-continue').hidden = !can;
    if (can) $('continue-sub').textContent = `Nivel ${DIFFICULTIES[s.game.level].label}, sin terminar`;
    const p = $('home-prompt');
    p.textContent = can ? 'O empezar una nueva:' : 'Elegí un nivel para empezar:';
    p.classList.toggle('after', can);
    const total = game.totalSolved;
    $('logros-count').textContent = total ? `· ${total} ${plural(total, 'resuelto', 'resueltos')}` : '';
  }
  if (screen === 'logros') {
    const total = game.totalSolved;
    $('total-number').textContent = total;
    $('total-label').textContent = plural(total, 'sudoku resuelto', 'sudokus resueltos');
    for (const l of LEVELS) {
      document.querySelector(`[data-count="${l}"]`).textContent = s.logros[l];
      document.querySelector(`[data-unit="${l}"]`).textContent = plural(s.logros[l], 'resuelto', 'resueltos');
    }
  }
  if (screen === 'game') {
    const g = s.game;
    $('level-pill').dataset.level = g.level;
    $('level-pill-icon').setAttribute('href', `#i-${g.level}`);
    $('level-pill-text').textContent = DIFFICULTIES[g.level].label;
    renderBoard(s);
    renderControls(s);
  }
  renderSolved(s);
}

// ------------------------------------------------------------------ Botón "atrás" de Android

// Entrar a una pantalla agrega un paso al historial, así "atrás" vuelve al inicio en vez de cerrar la app.
function enter(fn) {
  fn();
  if (!history.state?.inner) history.pushState({ inner: true }, '');
}

function backToHome() {
  closeDialog();
  if (history.state?.inner) history.back(); // el evento popstate lleva al inicio
  else game.goHome();
}

addEventListener('popstate', () => {
  if (openDialog && openDialog !== $('dlg-solved')) {
    closeDialog();
    history.pushState({ inner: true }, '');
    return;
  }
  closeDialog();
  game.goHome();
});

// ------------------------------------------------------------------ Eventos

function wire() {
  document.addEventListener('pointerdown', unlockAudio, { capture: true });

  document.addEventListener('click', (e) => {
    const nl = e.target.closest('[data-new]');
    if (nl) {
      closeDialog();
      enter(() => game.newGame(nl.dataset.new));
      return;
    }
    if (e.target.closest('[data-close]')) { closeDialog(); return; }
    const set = e.target.closest('[data-setting]');
    if (set) {
      const k = set.dataset.setting;
      game.updateSettings({ [k]: !game.state.settings[k] });
      if (k === 'largeText') layout();
      return;
    }
    const key = e.target.closest('[data-n]');
    if (key) game.pressNumber(Number(key.dataset.n));
  });

  $('btn-continue').addEventListener('click', () => enter(() => game.continueGame()));
  $('btn-logros').addEventListener('click', () => enter(() => game.openLogros()));
  $('btn-logros-back').addEventListener('click', backToHome);
  $('btn-solved-home').addEventListener('click', backToHome);
  $('btn-settings').addEventListener('click', () => showDialog('dlg-settings'));
  $('btn-new').addEventListener('click', () => showDialog('dlg-new'));
  $('btn-restart').addEventListener('click', () => { closeDialog(); game.restart(); });
  $('btn-undo').addEventListener('click', () => game.undo());
  $('btn-erase').addEventListener('click', () => game.erase());
  $('btn-pencil').addEventListener('click', () => game.togglePencil());
  $('btn-hint').addEventListener('click', () => game.hint());

  // Tocar fuera de un diálogo lo cierra (menos el de "¡Muy bien!").
  for (const o of document.querySelectorAll('.overlay')) {
    o.addEventListener('click', (e) => { if (e.target === o && o.id !== 'dlg-solved') closeDialog(); });
  }

  // Teclado físico (por si se usa con teclado): números, borrar y flechas.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openDialog && openDialog.id !== 'dlg-solved') { closeDialog(); return; }
    const s = game.state;
    if (openDialog || s.screen !== 'GAME' || !s.game || s.generating) return;
    if (/^[1-9]$/.test(e.key)) game.pressNumber(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete') game.erase();
    else if (e.key.startsWith('Arrow') && !e.target.closest?.('.key, .action')) {
      const sel = s.selected ?? 40;
      const d = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const next = sel + d;
      if (next >= 0 && next < 81 && (Math.abs(d) === 9 || Math.floor(next / 9) === Math.floor(sel / 9))) {
        e.preventDefault();
        game.select(next);
      }
    }
  });

  addEventListener('resize', layout);
}

// ------------------------------------------------------------------ Instalar y actualizar

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('btn-install').hidden = false;
});
addEventListener('appinstalled', () => { $('btn-install').hidden = true; installPrompt = null; });

function wireInstall() {
  $('btn-install').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    $('btn-install').hidden = true;
  });
}

/**
 * Funciona sin internet y se actualiza sola: el service worker guarda todo en el
 * dispositivo. Cuando hay una versión nueva, se baja en segundo plano y la app se
 * recarga en un momento tranquilo (en el inicio, o al volver a abrirla).
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let pendingReload = false;
  const reloadIfCalm = () => {
    if (pendingReload && (game.state.screen === 'HOME' || document.visibilityState === 'hidden')) location.reload();
  };
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch(() => {});
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { pendingReload = true; reloadIfCalm(); });
    game.subscribe(reloadIfCalm);
    document.addEventListener('visibilitychange', reloadIfCalm);
  }
}

// ------------------------------------------------------------------ Arranque

// ------------------------------------------------------------------ Copia de seguridad

const backupData = () => ({ logros: game.state.logros, ajustes: game.state.settings });

function renderBackup() {
  if (!backup.enabled) return;
  $('backup-code').textContent = formatCode(backup.code);
  const { pending, last } = backup.state;
  const st = $('backup-status');
  st.classList.toggle('ok', !pending && !!last);
  st.textContent = pending ? 'Se va a guardar cuando haya internet.'
    : last ? `✓ Copia guardada ${whenText(last)}.` : '';
}

function whenText(t) {
  const d = new Date(t);
  const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === new Date().toDateString() ? `hoy a las ${hm}` : `el ${d.toLocaleDateString('es-AR')} a las ${hm}`;
}

async function syncBackup() {
  if (!backup.enabled) return;
  await backup.upload(game.state.logros, game.state.settings);
  renderBackup();
}

async function restoreFrom(code) {
  const r = await backup.download(code);
  if (!r.ok) return r.reason;
  game.restoreBackup(r.data);
  backup.adopt(r.code);
  await syncBackup();
  const total = LEVELS.reduce((a, l) => a + game.state.logros[l], 0);
  $('restored-main').textContent = `${total} ${plural(total, 'sudoku resuelto', 'sudokus resueltos')}`;
  showDialog('dlg-restored');
  return null;
}

const RESTORE_ERRORS = {
  invalid: 'Ese código no está completo. Son 8 letras y números, por ejemplo KM7R-2XPD.',
  notfound: 'No encontramos una copia con ese código. Revisalo y probá de nuevo.',
  offline: 'No hay conexión a internet. Probá de nuevo en un rato.',
};

function wireBackup() {
  if (!backup.enabled) return;
  $('btn-settings-backup').hidden = false;
  $('btn-logros-backup').hidden = false;
  const open = () => { renderBackup(); showDialog('dlg-backup'); };
  $('btn-settings-backup').addEventListener('click', open);
  $('btn-logros-backup').addEventListener('click', open);

  $('btn-backup-share').addEventListener('click', async () => {
    const url = rescueLink(backup.code, location.href);
    const text = `Link de rescate del Sudoku (código ${formatCode(backup.code)}). Si se borran Mis logros, abrilo en la tablet:`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Sudoku: link de rescate', text, url }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      $('backup-status').textContent = 'Link copiado. Pegalo en un mensaje para guardarlo.';
    } catch {
      $('backup-status').textContent = url;
    }
  });

  $('btn-backup-restore').addEventListener('click', () => {
    $('restore-input').value = '';
    $('restore-msg').textContent = '';
    showDialog('dlg-restore');
    $('restore-input').focus();
  });
  const go = async () => {
    const btn = $('btn-restore-go');
    if (btn.disabled) return;
    btn.disabled = true;
    $('restore-msg').textContent = '';
    const err = await restoreFrom($('restore-input').value);
    btn.disabled = false;
    if (err) $('restore-msg').textContent = RESTORE_ERRORS[err];
  };
  $('btn-restore-go').addEventListener('click', go);
  $('restore-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });

  // Después de cada sudoku resuelto (o cambio de ajustes) se guarda la copia.
  let lastSent = JSON.stringify(backupData());
  game.subscribe(() => {
    const now = JSON.stringify(backupData());
    if (now !== lastSent) { lastSent = now; syncBackup(); }
  });
  window.addEventListener('online', () => { if (backup.state.pending) syncBackup(); });
  if (backup.state.pending) syncBackup();

  // Link de rescate: …/sudoku/#r=CODIGO
  const code = codeFromHash(location.hash);
  if (code) {
    history.replaceState(null, '', location.pathname + location.search);
    restoreFrom(code).then((err) => {
      if (!err) return;
      $('restore-input').value = formatCode(code);
      $('restore-msg').textContent = RESTORE_ERRORS[err];
      showDialog('dlg-restore');
    });
  }
}

levelCards();
buildBoard();
buildKeys();
buildSettings();
wire();
wireInstall();
wireBackup();
layout();
game.subscribe(render);
render(game.state);
registerServiceWorker();

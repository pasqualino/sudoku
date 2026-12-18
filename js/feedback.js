// Sonidos suaves generados en el momento (sin archivos) y vibración corta.

let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** El navegador solo deja sonar audio después de un toque: se prepara con el primero. */
export function unlockAudio() { audio(); }

/** Notas seno con ataque y caída suaves, a volumen bajo. */
function play(notes) {
  const a = audio();
  if (!a) return;
  let t = a.currentTime + 0.01;
  for (const [freq, dur] of notes) {
    const gain = a.createGain();
    gain.connect(a.destination);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    for (const [mult, level] of [[1, 1], [2, 0.2]]) {
      const osc = a.createOscillator();
      const g = a.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      g.gain.value = level;
      osc.connect(g).connect(gain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    t += dur;
  }
}

function vibrate(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

export const Feedback = {
  placed({ sound, vibration }) {
    if (vibration) vibrate(12);
    if (sound) play([[660, 0.14]]);
  },
  conflict({ sound, vibration }) {
    if (vibration) vibrate([30, 60, 30]);
    if (sound) play([[392, 0.12], [330, 0.18]]);
  },
  solved({ sound, vibration }) {
    if (vibration) vibrate(60);
    if (sound) play([[523.25, 0.18], [659.25, 0.18], [783.99, 0.18], [1046.5, 0.45]]);
  },
};

let ctx = null;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/**
 * Мягкий тон с огибающей.
 * @param {number} freq
 * @param {number} duration сек
 * @param {number} startAt  смещение от now, сек
 * @param {number} peak     громкость 0..1
 */
function tone(freq, duration, startAt = 0, peak = 0.18) {
  const c = ensureCtx();
  if (!c) return;
  const t0 = c.currentTime + startAt;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;

  const attack = 0.02;
  const release = Math.min(0.25, duration / 2);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + attack);
  gain.gain.setValueAtTime(peak, t0 + duration - release);
  gain.gain.linearRampToValueAtTime(0, t0 + duration);

  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

export function playStart() {
  tone(528, 0.25, 0, 0.16);
}

export function playInterval() {
  tone(440, 0.18, 0, 0.14);
}

export function playFinish() {
  // три тона подряд — «поющий колокольчик»
  tone(396, 0.35, 0,    0.18);
  tone(528, 0.35, 0.32, 0.16);
  tone(396, 0.55, 0.64, 0.18);
}

export function vibrate(pattern) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch {}
  }
}

export function primeAudio() {
  // вызывается по первому жесту, чтобы разблокировать контекст на iOS
  ensureCtx();
}

let ctx = null;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/**
 * Гонг: несколько расстроенных синусоид + низкая подложка,
 * экспоненциальное затухание. Звучит «живее», чем чистый тон.
 */
function gong(freq, duration = 2.4, peak = 0.22) {
  const c = ensureCtx();
  if (!c) return;
  const t0 = c.currentTime + 0.01;

  // партиалы: основной тон + обертоны с небольшим расстройством
  const partials = [
    { mult: 1.0,  gain: 1.0,  detune: 0 },
    { mult: 1.5,  gain: 0.35, detune: 4 },
    { mult: 2.0,  gain: 0.18, detune: -3 },
    { mult: 2.76, gain: 0.10, detune: 6 },
    { mult: 0.5,  gain: 0.25, detune: 0 },
  ];

  const master = c.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(peak, t0 + 0.04);
  master.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  master.connect(c.destination);

  partials.forEach(({ mult, gain, detune }) => {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * mult;
    osc.detune.value = detune;

    const g = c.createGain();
    g.gain.value = gain;

    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.1);
  });

  // мягкий «шлепок» атаки — короткий шумовой всплеск через фильтр
  const noiseDur = 0.06;
  const bufferSize = Math.floor(c.sampleRate * noiseDur);
  const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  }
  const noise = c.createBufferSource();
  noise.buffer = buffer;

  const noiseFilter = c.createBiquadFilter();
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.value = freq * 2;
  noiseFilter.Q.value = 0.8;

  const noiseGain = c.createGain();
  noiseGain.gain.setValueAtTime(peak * 0.35, t0);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, t0 + noiseDur);

  noise.connect(noiseFilter).connect(noiseGain).connect(c.destination);
  noise.start(t0);
  noise.stop(t0 + noiseDur);
}

export function playStart() {
  // один мягкий гонг
  gong(432, 2.0, 0.18);
}

export function playInterval() {
  // короткий тихий сигнал
  gong(528, 1.0, 0.10);
}

export function playFinish() {
  // три удара с разной высотой — «поющий колокольчик»
  gong(396, 2.4, 0.18);
  setTimeout(() => gong(528, 2.2, 0.15), 420);
  setTimeout(() => gong(396, 2.8, 0.18), 860);
}

export function vibrate(pattern) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch {}
  }
}

export function primeAudio() {
  ensureCtx();
}

import { t } from './i18n.js';
import { MeditationTimer } from './timer.js';
import { getSettings, setSetting } from './storage.js';
import {
  showScreen, renderPresets, fmtClock, onClearHistory, PRESETS,
} from './ui.js';

const VERSION = 'v1.0.4'; // ← синхронизировать с CACHE_VERSION в sw.js

let settings = null;
let selectedMinutes = 10;

const els = {
  presets: document.getElementById('presets'),
  customMin: document.getElementById('custom-min'),
  startBtn: document.getElementById('start-btn'),
  clock: document.getElementById('session-clock'),
  sessionLabel: document.getElementById('session-label'),
  pauseBtn: document.getElementById('pause-btn'),
  stopBtn: document.getElementById('stop-btn'),
  updateBanner: document.getElementById('update-banner'),
  updateBtn: document.getElementById('update-btn'),
  updateDismiss: document.getElementById('update-dismiss'),
  checkUpdateBtn: document.getElementById('check-update-btn'),
  appVersion: document.getElementById('app-version'),
  iosNote: document.getElementById('ios-note'),
};

/* ---------- Тема ---------- */

function applyTheme(mode) {
  const html = document.documentElement;
  if (mode === 'system') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', mode);
}

/* ---------- Таймер ---------- */

let updatePending = false;

const timer = new MeditationTimer({
  onTick: ({ remaining }) => {
    els.clock.textContent = fmtClock(remaining);
  },
  onFinish: () => {
    document.body.classList.remove('session-active');
    showScreen('timer');
    if (updatePending) offerUpdate();
  },
  onStateChange: (state) => {
    if (state === 'running' || state === 'paused') {
      document.body.classList.add('session-active');
      showScreen('session');
      els.sessionLabel.textContent = state === 'paused' ? t.sessionLabelPaused : t.sessionLabel;
      els.pauseBtn.textContent = state === 'paused' ? t.resume : t.pause;
    }
  },
});

/* ---------- Запуск сессии ---------- */

function startSession() {
  const custom = Number(els.customMin.value);
  const minutes = custom > 0 ? custom : selectedMinutes;
  if (!minutes || minutes < 1) return;

  setSetting('lastDuration', minutes).catch(() => {});
  els.clock.textContent = fmtClock(minutes * 60_000);
  timer.setSettings(settings);
  timer.start(minutes);
}

function pauseOrResume() {
  if (timer.state === 'running') timer.pause();
  else if (timer.state === 'paused') timer.resume();
}

function stopSession() {
  timer.stop(true);
}

/* ---------- Настройки ---------- */

function bindSettings() {
  const sSound = document.getElementById('set-sound');
  const sVib = document.getElementById('set-vibration');
  const sInt = document.getElementById('set-interval');
  const sTheme = document.getElementById('set-theme');

  sSound.checked = settings.sound;
  sVib.checked = settings.vibration;
  sInt.value = String(settings.interval);
  sTheme.value = settings.theme;

  sSound.addEventListener('change', () => {
    settings.sound = sSound.checked;
    setSetting('sound', settings.sound);
    timer.setSettings(settings);
  });
  sVib.addEventListener('change', () => {
    settings.vibration = sVib.checked;
    setSetting('vibration', settings.vibration);
    timer.setSettings(settings);
  });
  sInt.addEventListener('change', () => {
    settings.interval = Number(sInt.value);
    setSetting('interval', settings.interval);
    timer.setSettings(settings);
  });
  sTheme.addEventListener('change', () => {
    settings.theme = sTheme.value;
    setSetting('theme', settings.theme);
    applyTheme(settings.theme);
  });
}

/* ---------- Обновления SW ---------- */

let swRegistration = null;
let updateDismissed = false;
let reloading = false;

function isSessionActive() {
  return timer.state === 'running' || timer.state === 'paused';
}

function offerUpdate() {
  if (updateDismissed || reloading) return;
  if (isSessionActive()) {
    updatePending = true;
    return;
  }
  updatePending = false;
  els.updateBanner.hidden = false;
}

function applyUpdate() {
  if (!swRegistration) return;

  // скрываем баннер немедленно, чтобы не висел
  els.updateBanner.hidden = true;
  updateDismissed = true;

  // страховка: если controllerchange не придёт — перезагрузимся сами
  const fallback = setTimeout(() => {
    if (!reloading) {
      reloading = true;
      window.location.reload();
    }
  }, 3000);

  const doReload = () => {
    clearTimeout(fallback);
    if (!reloading) {
      reloading = true;
      window.location.reload();
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', doReload, { once: true });

  const waiting = swRegistration.waiting;
  const installing = swRegistration.installing;
  const target = waiting || installing;

  if (!target) {
    swRegistration.update().catch(() => {});
    return;
  }

  if (target.state === 'installing') {
    target.addEventListener('statechange', () => {
      if (target.state === 'installed') {
        target.postMessage({ type: 'SKIP_WAITING' });
      }
    });
    return;
  }

  target.postMessage({ type: 'SKIP_WAITING' });
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  // подписываемся ДО register(), чтобы не пропустить controllerchange
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    swRegistration = reg;

    // показываем баннер ТОЛЬКО если есть ожидающий SW,
    // отличный от текущего контроллера
    if (reg.waiting && reg.waiting !== navigator.serviceWorker.controller) {
      offerUpdate();
    }

    reg.addEventListener('updatefound', () => {
      const newSW = reg.installing;
      if (!newSW) return;
      newSW.addEventListener('statechange', () => {
        if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
          offerUpdate();
        }
      });
    });

    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('SW register failed', e));

  els.updateBtn.addEventListener('click', applyUpdate);
  els.updateDismiss.addEventListener('click', () => {
    updateDismissed = true;
    els.updateBanner.hidden = true;
  });

  els.checkUpdateBtn.addEventListener('click', async () => {
    if (!swRegistration) return;
    try {
      await swRegistration.update();
      if (!swRegistration.waiting && !swRegistration.installing) {
        alert(t.upToDate);
      } else {
        updateDismissed = false;
        offerUpdate();
      }
    } catch {
      alert('Не удалось проверить обновления');
    }
  });
}

/* ---------- Отключение зума ---------- */

function disableZoomGestures() {
  // iOS Safari: блокируем pinch-zoom через gesture-события
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  });

  // Android/desktop: блокируем ctrl+wheel zoom
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  // Двойной тап — на всякий случай, помимо touch-action
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}

/* ---------- Инициализация ---------- */

async function init() {
  els.appVersion.textContent = `Версия ${VERSION}`;

  try {
    settings = await getSettings();
  } catch {
    settings = { sound: true, vibration: true, interval: 0, theme: 'system', lastDuration: 10 };
  }

  applyTheme(settings.theme);
  selectedMinutes = settings.lastDuration || 10;

  renderPresets(els.presets, selectedMinutes, (min) => {
    selectedMinutes = min;
    els.customMin.value = '';
  });

  if (!PRESETS.includes(selectedMinutes)) {
    els.customMin.value = selectedMinutes;
  }

  els.customMin.addEventListener('input', () => {
    if (els.customMin.value) {
      els.presets.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
    }
  });

  bindSettings();
  timer.setSettings(settings);

  els.startBtn.addEventListener('click', startSession);
  els.pauseBtn.addEventListener('click', pauseOrResume);
  els.stopBtn.addEventListener('click', stopSession);

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => showScreen(tab.dataset.nav));
  });

  document.getElementById('clear-history-btn').addEventListener('click', onClearHistory);

  window.addEventListener('beforeunload', (e) => {
    if (isSessionActive()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone;
  if (isIOS && !isStandalone) els.iosNote.hidden = false;

  disableZoomGestures();
  setupServiceWorker();
  showScreen('timer');
}

init();

import { t } from './i18n.js';
import { VERSION } from './version.js';
import { MeditationTimer } from './timer.js';
import { getSettings, setSetting } from './storage.js';
import {
  showScreen, renderPresets, fmtClock, onClearHistory, PRESETS,
} from './ui.js';

let settings = null;
let selectedMinutes = 10;
let swRegistration = null;

const els = {
  presets: document.getElementById('presets'),
  customMin: document.getElementById('custom-min'),
  startBtn: document.getElementById('start-btn'),
  clock: document.getElementById('session-clock'),
  sessionLabel: document.getElementById('session-label'),
  pauseBtn: document.getElementById('pause-btn'),
  stopBtn: document.getElementById('stop-btn'),
  appVersion: document.getElementById('app-version'),
  iosNote: document.getElementById('ios-note'),
  updateBanner: document.getElementById('update-banner'),
  updateText: document.getElementById('update-text'),
  updateBtn: document.getElementById('update-btn'),
  checkUpdateBtn: document.getElementById('check-update-btn'),
};

/* ---------- Тема ---------- */

function applyTheme(mode) {
  const html = document.documentElement;
  if (mode === 'system') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', mode);
}

/* ---------- Таймер ---------- */

const timer = new MeditationTimer({
  onTick: ({ remaining }) => {
    els.clock.textContent = fmtClock(remaining);
  },
  onFinish: () => {
    document.body.classList.remove('session-active');
    showScreen('timer');
  },
  onStateChange: (state) => {
    if (state === 'running' || state === 'paused') {
      document.body.classList.add('session-active');
      showScreen('session');
      els.sessionLabel.textContent = state === 'paused' ? t.sessionLabelPaused : t.sessionLabel;
      els.pauseBtn.textContent = state === 'paused' ? t.resume : t.pause;
    } else {
      document.body.classList.remove('session-active');
    }
  },
});

function isSessionActive() {
  return timer.state === 'running' || timer.state === 'paused';
}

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

/* ---------- Отключение зума ---------- */

function disableZoomGestures() {
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  });

  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}

/* ---------- Service Worker и обновления ---------- */

function showUpdateBanner() {
  els.updateBanner.hidden = false;
}

function hideUpdateBanner() {
  els.updateBanner.hidden = true;
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    swRegistration = reg;

    // Если уже ждёт новый SW — показать баннер
    if (reg.waiting) showUpdateBanner();

    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner();
        }
      });
    });
  }).catch((e) => console.warn('SW register failed', e));

  els.updateBtn.addEventListener('click', () => {
    const waiting = swRegistration && swRegistration.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    hideUpdateBanner();
  });
}

async function checkForUpdates() {
  if (!swRegistration) {
    els.checkUpdateBtn.textContent = t.updateFailed;
    setTimeout(() => { els.checkUpdateBtn.textContent = t.checkUpdate; }, 2000);
    return;
  }

  els.checkUpdateBtn.disabled = true;
  els.checkUpdateBtn.textContent = t.checkingUpdate;

  try {
    await swRegistration.update();
    // даём время на updatefound
    await new Promise((r) => setTimeout(r, 600));

    if (swRegistration.waiting) {
      showUpdateBanner();
      els.checkUpdateBtn.textContent = t.updateAvailable;
    } else {
      els.checkUpdateBtn.textContent = t.upToDate;
    }
  } catch {
    els.checkUpdateBtn.textContent = t.updateFailed;
  }

  setTimeout(() => {
    els.checkUpdateBtn.disabled = false;
    els.checkUpdateBtn.textContent = t.checkUpdate;
  }, 2500);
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
    } else {
      // вернуть подсветку пресета, если поле очистили
      els.presets.querySelectorAll('.preset-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.min) === selectedMinutes);
      });
    }
  });

  bindSettings();
  timer.setSettings(settings);

  els.startBtn.addEventListener('click', startSession);
  els.pauseBtn.addEventListener('click', pauseOrResume);
  els.stopBtn.addEventListener('click', stopSession);
  els.checkUpdateBtn.addEventListener('click', checkForUpdates);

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

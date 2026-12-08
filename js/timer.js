import { playStart, playInterval, playFinish, vibrate, primeAudio } from './audio.js';
import { addSession } from './storage.js';

/**
 * Логика сессии. Время считается по timestamp, setInterval — только для UI.
 */
export class MeditationTimer {
  constructor({ onTick, onFinish, onStateChange } = {}) {
    this.onTick = onTick || (() => {});
    this.onFinish = onFinish || (() => {});
    this.onStateChange = onStateChange || (() => {});

    this.plannedMs = 0;
    this.startedAt = 0;
    this.pausedAt = 0;
    this.pausedTotal = 0;
    this.state = 'idle'; // idle | running | paused | finished
    this.intervalMs = 0;
    this.lastIntervalFired = 0;
    this.tickHandle = null;
    this.settings = { sound: true, vibration: true, interval: 0 };
    this.wakeLock = null;
  }

  setSettings(s) { this.settings = { ...this.settings, ...s }; }

  start(minutes) {
    primeAudio();
    this.plannedMs = Math.round(minutes * 60_000);
    this.startedAt = Date.now();
    this.pausedAt = 0;
    this.pausedTotal = 0;
    this.lastIntervalFired = 0;
    this.intervalMs = (this.settings.interval || 0) * 60_000;
    this.state = 'running';

    if (this.settings.sound) playStart();
    if (this.settings.vibration) vibrate([200]);

    this._requestWakeLock();
    this._startTick();
    this.onStateChange(this.state);
    this._tick();
  }

  pause() {
    if (this.state !== 'running') return;
    this.pausedAt = Date.now();
    this.state = 'paused';
    this._stopTick();
    this.onStateChange(this.state);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.pausedTotal += Date.now() - this.pausedAt;
    this.pausedAt = 0;
    this.state = 'running';
    this._startTick();
    this.onStateChange(this.state);
    this._tick();
  }

  async stop(manual = true) {
    if (this.state !== 'running' && this.state !== 'paused') return;

    const { elapsed, completed } = this._computeElapsed();
    const wasCompleted = completed && !manual;

    this.state = 'idle';
    this._stopTick();
    this._releaseWakeLock();

    if (wasCompleted) {
      if (this.settings.sound) playFinish();
      if (this.settings.vibration) vibrate([200, 100, 200]);
    }

    // сохраняем, только если реально что-то прошло
    if (elapsed >= 1000) {
      try {
        await addSession({
          startedAt: this.startedAt,
          plannedMs: this.plannedMs,
          actualMs: elapsed,
          completed: wasCompleted,
        });
      } catch (e) {
        console.warn('Не удалось сохранить сессию', e);
      }
    }

    this.onStateChange(this.state);
    this.onFinish({ elapsed, completed: wasCompleted });
  }

  /* ---------- internal ---------- */

  _startTick() {
    this._stopTick();
    this.tickHandle = setInterval(() => this._tick(), 250);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  _stopTick() {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    document.removeEventListener('visibilitychange', this._onVisibility);
  }

  _onVisibility = () => {
    if (!document.hidden && this.state === 'running') {
      this._tick();
      this._requestWakeLock();
    }
  };

  _computeElapsed() {
    if (this.state === 'idle') return { elapsed: 0, remaining: 0, completed: false };
    const now = this.state === 'paused' ? this.pausedAt : Date.now();
    const elapsed = now - this.startedAt - this.pausedTotal;
    const remaining = Math.max(0, this.plannedMs - elapsed);
    return { elapsed, remaining, completed: remaining === 0 };
  }

  _tick() {
    const { elapsed, remaining, completed } = this._computeElapsed();

    if (completed) {
      this.stop(false);
      return;
    }

    // интервальный сигнал
    if (this.intervalMs > 0) {
      const intervalsPassed = Math.floor(elapsed / this.intervalMs);
      if (intervalsPassed > this.lastIntervalFired) {
        this.lastIntervalFired = intervalsPassed;
        if (this.settings.sound) playInterval();
        if (this.settings.vibration) vibrate([120]);
      }
    }

    this.onTick({ remaining, elapsed });
  }

  async _requestWakeLock() {
    if (!('wakeLock' in navigator) || this.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => { this.wakeLock = null; });
    } catch {}
  }

  _releaseWakeLock() {
    if (this.wakeLock) {
      try { this.wakeLock.release(); } catch {}
      this.wakeLock = null;
    }
  }
}

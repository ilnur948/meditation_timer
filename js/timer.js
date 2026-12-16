import { playStart, playInterval, playFinish, vibrate, primeAudio } from './audio.js';
import { addSession } from './storage.js';

export class MeditationTimer {
  constructor({ onTick, onFinish, onStateChange } = {}) {
    this.onTick = onTick || (() => {});
    this.onFinish = onFinish || (() => {});
    this.onStateChange = onStateChange || (() => {});

    this.plannedMs = 0;
    this.startedAt = 0;
    this.pausedAt = 0;
    this.pausedTotal = 0;
    this.state = 'idle';
    this.intervalMs = 0;
    this.lastIntervalFired = 0;
    this.tickHandle = null;
    this.settings = { sound: true, vibration: true, interval: 0 };
    this.wakeLock = null;
    this._stopping = false;
  }

  setSettings(s) { this.settings = { ...this.settings, ...s }; }

  start(minutes) {
    primeAudio();
    this._stopping = false;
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
    this._releaseWakeLock();
    this.onStateChange(this.state);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.pausedTotal += Date.now() - this.pausedAt;
    this.pausedAt = 0;
    this.state = 'running';
    this._requestWakeLock();
    this._startTick();
    this.onStateChange(this.state);
    this._tick();
  }

  async stop(manual = true) {
    if (this._stopping) return;
    if (this.state !== 'running' && this.state !== 'paused') return;
    this._stopping = true;

    const { elapsed, completed } = this._computeElapsed();
    const wasCompleted = completed && !manual;

    this.state = 'idle';
    this._stopTick();
    this._releaseWakeLock();

    if (wasCompleted) {
      if (this.settings.sound) playFinish();
      if (this.settings.vibration) vibrate([200, 100, 200]);
    }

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
    this._stopping = false;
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
      this.stop(false).catch(() => {});
      return;
    }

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

import { t } from './i18n.js';
import { computeStats, buildHeatmap } from './stats.js';
import { getAllSessions, deleteSession, clearSessions } from './storage.js';

/* ---------- Утилиты ---------- */

export function fmtClock(ms) {
  // ceil, чтобы таймер не «съедал» секунду на старте
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtDuration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} мин`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleString('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

/* ---------- Навигация ---------- */

export function showScreen(name) {
  document.querySelectorAll('.screen').forEach((el) => {
    el.hidden = el.dataset.screen !== name;
  });
  document.querySelectorAll('.tab').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === name);
  });

  if (name === 'history') renderHistory();
  if (name === 'stats') renderStats();
}

/* ---------- Пресеты длительности ---------- */

export const PRESETS = [3, 5, 10, 15, 20, 30];

export function renderPresets(container, current, onSelect) {
  container.innerHTML = '';
  PRESETS.forEach((min) => {
    const btn = document.createElement('button');
    btn.className = 'preset-btn' + (min === current ? ' active' : '');
    btn.textContent = `${min}`;
    btn.dataset.min = min;
    btn.addEventListener('click', () => {
      container.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      onSelect(min);
    });
    container.appendChild(btn);
  });
}

/* ---------- История ---------- */

export async function renderHistory() {
  const list = document.getElementById('history-list');
  const clearBtn = document.getElementById('clear-history-btn');
  list.innerHTML = '';
  let sessions;
  try {
    sessions = await getAllSessions();
  } catch {
    list.innerHTML = `<div class="history-empty">История недоступна</div>`;
    clearBtn.hidden = true;
    return;
  }

  if (sessions.length === 0) {
    list.innerHTML = `<div class="history-empty">${t.historyEmpty}</div>`;
    clearBtn.hidden = true;
    return;
  }

  clearBtn.hidden = false;
  sessions.slice().reverse().forEach((s) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const left = document.createElement('div');
    left.innerHTML = `
      <div>${fmtDuration(s.actualMs)}</div>
      <div class="meta">${fmtDate(s.startedAt)} · ${
        s.completed
          ? t.completed
          : `<span class="status-interrupted">${t.interrupted}</span>`
      }</div>`;
    const del = document.createElement('button');
    del.className = 'btn-icon';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'Удалить');
    del.addEventListener('click', async () => {
      await deleteSession(s.id);
      renderHistory();
    });
    item.append(left, del);
    list.appendChild(item);
  });
}

export async function onClearHistory() {
  if (!confirm(t.confirmClearAll)) return;
  await clearSessions();
  renderHistory();
}

/* ---------- Статистика ---------- */

export async function renderStats() {
  const cardsEl = document.getElementById('stat-cards');
  const heatEl = document.getElementById('heatmap');

  const { totalMinutes, totalSessions, streak, perDay } = await computeStats();

  cardsEl.innerHTML = `
    <div class="stat-card"><div class="value">${totalMinutes}</div><div class="label">${t.statMinutes}</div></div>
    <div class="stat-card"><div class="value">${totalSessions}</div><div class="label">${t.statSessions}</div></div>
    <div class="stat-card"><div class="value">${streak}</div><div class="label">${t.statStreak}</div></div>
  `;

  const cells = buildHeatmap(perDay);
  heatEl.innerHTML = '';
  for (const c of cells) {
    const el = document.createElement('div');
    el.className = 'cell';
    if (!c.future) el.dataset.level = c.level;
    el.title = `${c.key}: ${c.minutes} мин`;
    heatEl.appendChild(el);
  }
}

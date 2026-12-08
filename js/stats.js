import { getAllSessions } from './storage.js';

function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/**
 * Возвращает:
 *  totalMinutes   — суммарно минут (completed + interrupted)
 *  totalSessions  — количество сессий
 *  streak         — дней подряд (включая сегодня или вчера)
 *  perDay         — Map<'YYYY-MM-DD', minutes>
 */
export async function computeStats() {
  const sessions = await getAllSessions();
  const perDay = new Map();
  let totalMs = 0;

  for (const s of sessions) {
    totalMs += s.actualMs || 0;
    const key = dayKey(s.startedAt);
    perDay.set(key, (perDay.get(key) || 0) + Math.round((s.actualMs || 0) / 60000));
  }

  const totalMinutes = Math.round(totalMs / 60000);
  const totalSessions = sessions.length;
  const streak = computeStreak(perDay);

  return { totalMinutes, totalSessions, streak, perDay };
}

function computeStreak(perDay) {
  if (perDay.size === 0) return 0;

  const today = startOfDay(new Date());
  const todayKey = dayKey(today);
  const yesterdayKey = dayKey(new Date(today.getTime() - 86400000));

  // streak считается, если есть сегодня или вчера
  let cursor;
  if (perDay.has(todayKey)) cursor = today;
  else if (perDay.has(yesterdayKey)) cursor = new Date(today.getTime() - 86400000);
  else return 0;

  let streak = 0;
  while (true) {
    const key = dayKey(cursor);
    if ((perDay.get(key) || 0) > 0) {
      streak++;
      cursor = new Date(cursor.getTime() - 86400000);
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Матрица для хитмапа: 12 недель × 7 дней, последний элемент — сегодня.
 * Возвращает массив ячеек { date, key, minutes, level } (level 0..3).
 * Порядок: по столбцам (недели), внутри столбца — дни (пн..вс).
 */
export function buildHeatmap(perDay, weeks = 12) {
  const today = startOfDay(new Date());
  // сдвигаем к воскресенью текущей недели (пн=0 ... вс=6)
  const dow = (today.getDay() + 6) % 7; // 0=пн
  const endOfWeek = new Date(today.getTime() + (6 - dow) * 86400000);
  const start = new Date(endOfWeek.getTime() - (weeks * 7 - 1) * 86400000);

  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const key = dayKey(d);
    const minutes = perDay.get(key) || 0;
    let level = 0;
    if (minutes > 0 && minutes < 10) level = 1;
    else if (minutes >= 10 && minutes < 25) level = 2;
    else if (minutes >= 25) level = 3;
    cells.push({ date: d, key, minutes, level, future: d > today });
  }
  return cells;
}

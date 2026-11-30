const TZ = 'Europe/Moscow';

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const DEFAULT_SUBJECTS = [
  'Матан',
  'Программирование',
  'Английский',
  'Информатика',
  'Литургика',
  'Другое',
];

const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

const MONTHS_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'май', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

const MONTHS_NOM = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

const WEEKDAYS = [
  'воскресенье', 'понедельник', 'вторник', 'среда',
  'четверг', 'пятница', 'суббота',
];

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export const RING_RADIUS = 46;

export function defaultSettings() {
  return {
    dailyGoalMinutes: 25,
    timerMinutes: 25,
    subjects: [...DEFAULT_SUBJECTS],
  };
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function plural(n, one, few, many) {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function partsInZone(date, timeZone, options) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    ...options,
  });
  const parts = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  if (parts.hour === '24') parts.hour = '00';
  return parts;
}

export function moscowDate(date = new Date()) {
  const parts = partsInZone(date, TZ, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatMoscowClock(date = new Date()) {
  const parts = partsInZone(date, TZ, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${parts.hour}:${parts.minute}`;
}

function zoneOffsetMs(date, timeZone) {
  const parts = partsInZone(date, timeZone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

/** Wall-clock time in Moscow as a Date. */
export function moscowDateTime(dateStr, timeStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute, second] = timeStr.split(':').map(Number);
  let utc = Date.UTC(year, month - 1, day, hour, minute, second || 0);
  for (let i = 0; i < 3; i += 1) {
    const offset = zoneOffsetMs(new Date(utc), TZ);
    utc = Date.UTC(year, month - 1, day, hour, minute, second || 0) - offset;
  }
  return new Date(utc);
}

export function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function addDays(dateStr, amount) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfWeek(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  return addDays(dateStr, delta);
}

export function startOfMonth(dateStr) {
  return `${dateStr.slice(0, 7)}-01`;
}

export function weekdayName(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function dayMonth(dateStr) {
  const month = Number(dateStr.slice(5, 7));
  const day = Number(dateStr.slice(8, 10));
  return `${day} ${MONTHS[month - 1]}`;
}

export function monthTitle(dateStr) {
  const year = dateStr.slice(0, 4);
  const month = Number(dateStr.slice(5, 7));
  const name = MONTHS_NOM[month - 1];
  return name.charAt(0).toUpperCase() + name.slice(1) + ' ' + year;
}

export function formatRange(start, end) {
  if (start === end) return dayMonth(start);
  const y1 = start.slice(0, 4);
  const m1 = Number(start.slice(5, 7));
  const d1 = Number(start.slice(8, 10));
  const y2 = end.slice(0, 4);
  const m2 = Number(end.slice(5, 7));
  const d2 = Number(end.slice(8, 10));
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${MONTHS[m1 - 1]}`;
  if (y1 === y2) return `${d1} ${MONTHS_SHORT[m1 - 1]} — ${d2} ${MONTHS_SHORT[m2 - 1]}`;
  return `${d1} ${MONTHS_SHORT[m1 - 1]} ${y1} — ${d2} ${MONTHS_SHORT[m2 - 1]} ${y2}`;
}

export function formatDayHeading(dateStr, today) {
  if (dateStr === today) return 'Сегодня';
  if (dateStr === addDays(today, -1)) return 'Вчера';
  const [year, month, day] = dateStr.split('-').map(Number);
  const weekday = WEEKDAYS_SHORT[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const main = `${day} ${MONTHS[month - 1]}`;
  if (today.slice(0, 4) !== String(year)) return `${weekday}, ${main} ${year}`;
  return `${weekday}, ${main}`;
}

export function formatMinutes(seconds) {
  const mins = Math.max(0, Math.round(seconds / 60));
  if (seconds > 0 && mins === 0) return '< 1 мин';
  return `${mins} ${plural(mins, 'минута', 'минуты', 'минут')}`;
}

export function formatClock(remainingSeconds) {
  const total = Math.max(0, Math.ceil(remainingSeconds - 1e-6));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function shownMinutes(todaySeconds, goalSeconds) {
  const mins = Math.round(todaySeconds / 60);
  const goal = Math.round(goalSeconds / 60);
  if (goal > 0 && todaySeconds < goalSeconds) return Math.min(mins, goal - 1);
  return mins;
}

export function goalPhrase(todaySeconds, goalSeconds, hasAny) {
  if (goalSeconds > 0 && todaySeconds >= goalSeconds) return 'На сегодня хватит.';
  if (todaySeconds <= 0 && !hasAny) return 'Одна сессия — уже день.';
  if (todaySeconds <= 0) return 'Сегодня ещё тихо.';
  const left = Math.max(1, Math.ceil((goalSeconds - todaySeconds) / 60));
  return `Ещё ${left} ${plural(left, 'минута', 'минуты', 'минут')} до цели.`;
}

export function streakLabel(days) {
  return `${plural(days, 'день', 'дня', 'дней')} подряд`;
}

export function elapsedSeconds(timer, now = Date.now()) {
  if (!timer) return 0;
  let extra = 0;
  if (timer.runningSince != null) {
    extra = Math.max(0, (now - timer.runningSince) / 1000);
  }
  return Math.min(timer.plannedSeconds, timer.elapsedBefore + extra);
}

export function remainingSeconds(timer, now = Date.now()) {
  if (!timer) return 0;
  return Math.max(0, timer.plannedSeconds - elapsedSeconds(timer, now));
}

export function finishedAt(timer) {
  const remain = timer.plannedSeconds - timer.elapsedBefore;
  return timer.runningSince + remain * 1000;
}

export function daySeconds(sessions, date) {
  return sessions.reduce((sum, session) => sum + (session.date === date ? session.seconds : 0), 0);
}

export function secondsByDay(sessions) {
  const map = new Map();
  for (const session of sessions) {
    map.set(session.date, (map.get(session.date) || 0) + session.seconds);
  }
  return map;
}

export function computeStreak(sessions, goalSeconds, today) {
  const byDay = secondsByDay(sessions);
  let cursor = (byDay.get(today) || 0) >= goalSeconds ? today : addDays(today, -1);
  let count = 0;
  while ((byDay.get(cursor) || 0) >= goalSeconds) {
    count += 1;
    cursor = addDays(cursor, -1);
    if (count > 5000) break;
  }
  return count;
}

export function sumBySubject(sessions, from, to) {
  const map = new Map();
  let total = 0;
  let count = 0;
  for (const session of sessions) {
    if (from && session.date < from) continue;
    if (to && session.date > to) continue;
    map.set(session.subject, (map.get(session.subject) || 0) + session.seconds);
    total += session.seconds;
    count += 1;
  }
  const rows = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
  return { rows, total, count };
}

export function heatLevel(seconds, goalSeconds) {
  if (seconds <= 0 || goalSeconds <= 0) return seconds > 0 ? 1 : 0;
  const ratio = seconds / goalSeconds;
  if (ratio < 0.35) return 1;
  if (ratio < 1) return 2;
  if (ratio < 1.5) return 3;
  return 4;
}

export function buildHeatmap(today, sessions, goalSeconds, weeksBack = 20) {
  const byDay = secondsByDay(sessions);
  const endWeek = startOfWeek(today);
  const start = addDays(endWeek, -7 * (weeksBack - 1));
  const weeks = [];
  let cursor = start;
  while (cursor <= endWeek) {
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(cursor, i);
      const future = date > today;
      const seconds = future ? 0 : (byDay.get(date) || 0);
      days.push({
        date,
        seconds,
        future,
        today: date === today,
        level: future ? -1 : heatLevel(seconds, goalSeconds),
      });
    }
    const monthIndex = days.findIndex((day) => day.date.endsWith('-01'));
    const labelSource = monthIndex >= 0 ? days[monthIndex].date : (weeks.length === 0 ? cursor : null);
    const monthLabel = labelSource
      ? MONTHS_SHORT[Number(labelSource.slice(5, 7)) - 1]
      : '';
    weeks.push({ start: cursor, days, monthLabel });
    cursor = addDays(cursor, 7);
  }
  let last = -10;
  for (let i = 0; i < weeks.length; i += 1) {
    if (!weeks[i].monthLabel) continue;
    if (i - last < 2 && i !== 0) {
      weeks[i].monthLabel = '';
      continue;
    }
    last = i;
  }
  return weeks;
}

export function ringModel(todaySeconds, goalSeconds) {
  const c = 2 * Math.PI * RING_RADIUS;
  const ratio = goalSeconds <= 0 ? 0 : Math.min(1, todaySeconds / goalSeconds);
  return { c, ratio, offset: c * (1 - ratio) };
}

export function normalizeSettings(input) {
  const base = defaultSettings();
  const source = input && typeof input === 'object' ? input : {};
  const dailyGoalMinutes = clampInt(source.dailyGoalMinutes, 5, 240, base.dailyGoalMinutes);
  const timerMinutes = clampInt(source.timerMinutes, 5, 180, base.timerMinutes);
  const clean = [];
  const list = Array.isArray(source.subjects) ? source.subjects : [];
  for (const item of list) {
    const name = String(item ?? '').trim().slice(0, 40);
    if (!name || clean.includes(name)) continue;
    clean.push(name);
    if (clean.length >= 24) break;
  }
  return {
    dailyGoalMinutes,
    timerMinutes,
    subjects: clean.length ? clean : base.subjects,
  };
}

function clampInt(value, min, max, fallback) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return clamp(number, min, max);
}

export function normalizeTimer(input) {
  if (!input || typeof input !== 'object') return null;
  const plannedSeconds = clampInt(input.plannedSeconds, 60, 180 * 60, 25 * 60);
  const elapsedBefore = clamp(clampInt(input.elapsedBefore, 0, plannedSeconds, 0), 0, plannedSeconds);
  const runningSince = Number.isFinite(input.runningSince) ? input.runningSince : null;
  const startedAt = Number.isFinite(input.startedAt) ? input.startedAt : Date.now();
  const subject = String(input.subject || '').trim().slice(0, 40) || 'Другое';
  const note = String(input.note || '').slice(0, 140);
  return { subject, note, plannedSeconds, elapsedBefore, runningSince, startedAt };
}

export function normalizeSession(input) {
  if (!input || typeof input !== 'object') return null;
  const subject = String(input.subject || '').trim().slice(0, 40);
  const seconds = Math.round(Number(input.seconds));
  const date = isValidDate(input.date) ? input.date : null;
  if (!subject || !Number.isFinite(seconds) || seconds < 1 || !date) return null;
  const note = String(input.note || '').trim().slice(0, 140);
  const source = input.source === 'manual' ? 'manual' : 'timer';
  const end = parseTime(input.endedAt) || moscowDateTime(date, '12:00:00').getTime();
  const start = parseTime(input.startedAt) || end - seconds * 1000;
  const id = typeof input.id === 'string' && input.id.trim()
    ? input.id.trim().slice(0, 80)
    : uid();
  return {
    id,
    subject,
    note,
    seconds,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(end).toISOString(),
    date,
    source,
  };
}

function parseTime(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function parseBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('format');
  }
  if (data.version != null && Number(data.version) !== 1) {
    throw new Error('version');
  }
  if (!Array.isArray(data.sessions)) throw new Error('format');
  return {
    settings: normalizeSettings(data.settings || {}),
    sessions: data.sessions.map(normalizeSession).filter(Boolean).slice(-5000),
  };
}

export function makeSession({ subject, note, seconds, startedAt, endedAt, date, source }) {
  const endMs = typeof endedAt === 'number' ? endedAt : Date.parse(endedAt);
  const startMs = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt);
  const when = new Date(endMs);
  return {
    id: uid(),
    subject: String(subject || '').trim().slice(0, 40) || 'Другое',
    note: String(note || '').trim().slice(0, 140),
    seconds: Math.max(1, Math.round(seconds)),
    startedAt: new Date(startMs).toISOString(),
    endedAt: when.toISOString(),
    date: date && isValidDate(date) ? date : moscowDate(when),
    source: source === 'manual' ? 'manual' : 'timer',
  };
}

export function groupSessions(sessions, today) {
  const groups = new Map();
  const sorted = [...sessions].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.endedAt < b.endedAt ? 1 : -1;
  });
  for (const session of sorted) {
    if (!groups.has(session.date)) groups.set(session.date, []);
    groups.get(session.date).push(session);
  }
  return [...groups.entries()].map(([date, items]) => ({
    date,
    heading: formatDayHeading(date, today),
    total: items.reduce((sum, item) => sum + item.seconds, 0),
    items,
  }));
}

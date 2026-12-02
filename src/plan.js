import { isValidDate, plural } from './logic.js';

/*
 * Study plan: blocks (what to do on which day) and exams/credits (deadlines).
 * Formats are documented in PLAN_FORMAT.md.
 *
 * Stored plan: { title, blocks:[{id,date,time,minutes,subject,task,src}], exams:[{id,date,subject,kind,src}] }
 * Done marks live apart, in planDone: { [blockId]: 'YYYY-MM-DD' }, so merging a new plan never touches them.
 */

export const PLAN_LIMITS = { blocks: 1500, exams: 60 };
export const SOURCES = ['site', 'import'];

export function emptyPlan() {
  return { title: '', blocks: [], exams: [] };
}

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function hash(value) {
  let h = 5381;
  for (let i = 0; i < value.length; i += 1) h = ((h * 33) ^ value.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function normalizeTime(value) {
  const match = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(String(value ?? '').trim());
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeKind(value) {
  const raw = text(value, 24).toLowerCase().replace(/ё/g, 'е');
  if (!raw) return 'экзамен';
  if (raw.startsWith('зач') || raw === 'credit' || raw === 'test') return 'зачёт';
  if (raw.startsWith('экз') || raw === 'exam') return 'экзамен';
  if (raw.startsWith('колл')) return 'коллоквиум';
  return text(value, 24).toLowerCase();
}

export function isExamKind(value) {
  const raw = text(value, 24).toLowerCase().replace(/ё/g, 'е');
  return raw.startsWith('зач') || raw.startsWith('экз') || raw.startsWith('колл') || raw === 'exam' || raw === 'credit' || raw === 'test';
}

export function normalizeBlock(input, src = 'import') {
  if (!input || typeof input !== 'object') return null;
  const date = text(input.date, 10);
  const subject = text(input.subject, 40);
  if (!isValidDate(date) || !subject) return null;
  const task = text(input.task ?? input.title, 200);
  const time = normalizeTime(input.time);
  const minutesRaw = Math.round(Number(input.minutes));
  const minutes = Number.isFinite(minutesRaw) && minutesRaw > 0 ? Math.min(600, Math.max(5, minutesRaw)) : 30;
  const given = text(input.id, 80);
  const id = given || `b-${date}-${hash(`${subject}|${task}|${time}`)}`;
  return { id, date, time, minutes, subject, task, src: SOURCES.includes(src) ? src : 'import' };
}

export function normalizeExam(input, src = 'import') {
  if (!input || typeof input !== 'object') return null;
  const date = text(input.date, 10);
  const subject = text(input.subject, 60);
  if (!isValidDate(date) || !subject) return null;
  const given = text(input.id, 80);
  const kind = normalizeKind(input.kind);
  return {
    id: given || `e-${date}-${hash(subject)}`,
    date,
    subject,
    kind,
    src: SOURCES.includes(src) ? src : 'import',
  };
}

function uniqueIds(items) {
  const seen = new Set();
  return items.map((item) => {
    let id = item.id;
    let n = 2;
    while (seen.has(id)) {
      id = `${item.id}-${n}`;
      n += 1;
    }
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

function byDateTime(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const ta = a.time || '99:99';
  const tb = b.time || '99:99';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return 0;
}

/** Validate an incoming plan document (JSON already parsed). Throws Error('format' | 'version' | 'empty'). */
export function normalizePlan(data) {
  let doc = data;
  if (Array.isArray(doc)) doc = { blocks: doc };
  if (!doc || typeof doc !== 'object') throw new Error('format');
  if (doc.version != null && Number(doc.version) !== 1) throw new Error('version');
  if (!Array.isArray(doc.blocks) && !Array.isArray(doc.exams)) throw new Error('format');
  let skipped = 0;
  let blocks = null;
  let exams = null;
  if (Array.isArray(doc.blocks)) {
    const list = doc.blocks.slice(0, PLAN_LIMITS.blocks).map((item) => normalizeBlock(item));
    skipped += list.filter((item) => !item).length;
    blocks = uniqueIds(list.filter(Boolean));
  }
  if (Array.isArray(doc.exams)) {
    const list = doc.exams.slice(0, PLAN_LIMITS.exams).map((item) => normalizeExam(item));
    skipped += list.filter((item) => !item).length;
    exams = uniqueIds(list.filter(Boolean));
  }
  return {
    title: text(doc.title, 80),
    mode: doc.mode === 'merge' ? 'merge' : 'replace',
    blocks,
    exams,
    skipped,
  };
}

/** Restore the plan kept in localStorage / a backup. */
export function loadPlan(input) {
  if (!input || typeof input !== 'object') return emptyPlan();
  const blocks = Array.isArray(input.blocks)
    ? uniqueIds(input.blocks.slice(0, PLAN_LIMITS.blocks).map((b) => normalizeBlock(b, b?.src)).filter(Boolean))
    : [];
  const exams = Array.isArray(input.exams)
    ? uniqueIds(input.exams.slice(0, PLAN_LIMITS.exams).map((e) => normalizeExam(e, e?.src)).filter(Boolean))
    : [];
  return { title: text(input.title, 80), blocks: blocks.sort(byDateTime), exams: exams.sort(byDateTime) };
}

export function loadPlanDone(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [id, date] of Object.entries(input).slice(0, 5000)) {
    if (isValidDate(date)) out[id.slice(0, 90)] = date;
  }
  return out;
}

/**
 * Merge an incoming plan into the stored one. Pure: returns a new plan.
 * - blocks with the same id are updated;
 * - in "replace" mode (default) not-done blocks of the same source that are missing from the incoming plan are dropped;
 * - done blocks are never dropped, done marks are not touched here.
 * Parts of the document that are absent (no "blocks" / no "exams" key) leave that part as it was.
 */
export function mergePlan(plan, planDone, incoming, source) {
  const src = SOURCES.includes(source) ? source : 'import';
  let blocks = plan.blocks;
  if (incoming.blocks) {
    const ids = new Set(incoming.blocks.map((b) => b.id));
    const kept = plan.blocks.filter((b) => {
      if (ids.has(b.id)) return false;
      if (incoming.mode === 'merge' || b.src !== src) return true;
      return Boolean(planDone[b.id]);
    });
    blocks = [...kept, ...incoming.blocks.map((b) => ({ ...b, src }))].sort(byDateTime);
  }
  let exams = plan.exams;
  if (incoming.exams) {
    const ids = new Set(incoming.exams.map((e) => e.id));
    const kept = plan.exams.filter((e) => {
      if (ids.has(e.id)) return false;
      return incoming.mode === 'merge' || e.src !== src;
    });
    exams = [...kept, ...incoming.exams.map((e) => ({ ...e, src }))].sort(byDateTime);
  }
  return { title: incoming.title || plan.title, blocks, exams };
}

export function samePlan(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/* ---------- CSV ---------- */

export function parseCsv(input) {
  const source = String(input ?? '').replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  const delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const ALIASES = {
  id: ['id', 'ид'],
  date: ['date', 'дата', 'день'],
  time: ['time', 'время', 'время_начала', 'начало'],
  minutes: ['minutes', 'мин', 'минут', 'минуты', 'длительность', 'длительность_мин', 'duration'],
  subject: ['subject', 'предмет'],
  task: ['task', 'блок', 'задача', 'тема', 'описание', 'что делать'],
  kind: ['kind', 'тип'],
};

/** CSV text (see PLAN_FORMAT.md) to a plain plan document. Rows whose kind is зачёт/экзамен become exams. */
export function csvToDoc(csv) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error('format');
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, '_'));
  const col = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const idx = header.findIndex((h) => names.map((n) => n.replace(/\s+/g, '_').replace(/ё/g, 'е')).includes(h));
    if (idx >= 0) col[key] = idx;
  }
  if (col.date == null || col.subject == null) throw new Error('format');
  const get = (r, key) => (col[key] == null ? '' : (r[col[key]] ?? '').trim());
  const blocks = [];
  const exams = [];
  for (const r of rows.slice(1)) {
    const kind = get(r, 'kind');
    if (kind && isExamKind(kind)) {
      exams.push({ id: get(r, 'id'), date: get(r, 'date'), subject: get(r, 'subject'), kind });
    } else {
      blocks.push({
        id: get(r, 'id'),
        date: get(r, 'date'),
        time: get(r, 'time'),
        minutes: get(r, 'minutes'),
        subject: get(r, 'subject'),
        task: get(r, 'task'),
      });
    }
  }
  return { version: 1, blocks, exams: exams.length ? exams : undefined };
}

/** Pasted text, JSON, CSV or a whole import link, to a normalized plan. */
export function parsePlanText(input) {
  let value = String(input ?? '').trim();
  const at = value.indexOf('#plan=');
  if (at >= 0) value = decodePlanPayload(value.slice(at + 6));
  if (!value) throw new Error('format');
  if (value[0] === '{' || value[0] === '[') {
    let data;
    try {
      data = JSON.parse(value);
    } catch {
      throw new Error('format');
    }
    return normalizePlan(data);
  }
  return normalizePlan(csvToDoc(value));
}

/* ---------- import link ---------- */

export function decodePlanPayload(payload) {
  const clean = String(payload || '').trim().replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodePlanPayload(textValue) {
  const bytes = new TextEncoder().encode(textValue);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** '#plan=...' to the JSON text, or null when the hash is not a plan link. */
export function planFromHash(hash) {
  const match = /^#plan=(.+)$/.exec(String(hash || ''));
  if (!match) return null;
  return decodePlanPayload(match[1]);
}

/* ---------- view helpers ---------- */

export function daysBetween(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function countdownLabel(days) {
  if (days < 0) return 'прошло';
  if (days === 0) return 'сегодня';
  if (days === 1) return 'завтра';
  return `через ${days} ${plural(days, 'день', 'дня', 'дней')}`;
}

export function groupByDate(blocks) {
  const groups = [];
  for (const block of blocks) {
    const last = groups[groups.length - 1];
    if (last && last.date === block.date) last.items.push(block);
    else groups.push({ date: block.date, items: [block] });
  }
  return groups;
}

export function planProgress(blocks, planDone) {
  const done = blocks.filter((b) => planDone[b.id]);
  return {
    total: blocks.length,
    done: done.length,
    minutesTotal: blocks.reduce((s, b) => s + b.minutes, 0),
    minutesDone: done.reduce((s, b) => s + b.minutes, 0),
  };
}

export function upcomingExams(exams, today) {
  return exams.filter((e) => e.date >= today).sort(byDateTime);
}

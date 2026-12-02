import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  countdownLabel,
  csvToDoc,
  daysBetween,
  decodePlanPayload,
  emptyPlan,
  encodePlanPayload,
  mergePlan,
  normalizePlan,
  parseCsv,
  parsePlanText,
  planFromHash,
} from '../src/plan.js';

const doc = {
  version: 1,
  exams: [{ date: '2026-12-14', subject: 'Дискретка', kind: 'экзамен' }],
  blocks: [
    { id: 'a', date: '2026-12-03', time: '11:00', minutes: 30, subject: 'ОРГ', task: 'теория' },
    { id: 'b', date: '2026-12-03', time: '9:30', minutes: 40, subject: 'Логика', task: 'задачи' },
    { id: 'c', date: '2026-12-02', minutes: 25, subject: 'ОРГ', task: 'обзор' },
    { date: 'нет', subject: 'x' },
  ],
};

test('plan is validated, sorted by day and time', () => {
  const plan = normalizePlan(doc);
  assert.equal(plan.blocks.length, 3);
  assert.equal(plan.skipped, 1);
  assert.equal(plan.blocks.find((b) => b.id === 'b').time, '09:30');
  assert.throws(() => normalizePlan({ version: 2, blocks: [] }), /version/);
  assert.throws(() => normalizePlan('x'), /format/);
  assert.throws(() => normalizePlan({}), /format/);
});

test('merge updates by id, drops stale open blocks, keeps done ones', () => {
  let plan = mergePlan(emptyPlan(), {}, normalizePlan(doc), 'site');
  assert.deepEqual(plan.blocks.map((b) => b.id), ['c', 'b', 'a']);
  assert.equal(plan.exams.length, 1);
  const done = { a: '2026-12-03' };
  const next = normalizePlan({
    version: 1,
    blocks: [{ id: 'b', date: '2026-12-04', minutes: 45, subject: 'Логика', task: 'новое' }],
  });
  plan = mergePlan(plan, done, next, 'site');
  assert.deepEqual(plan.blocks.map((b) => b.id), ['a', 'b']);
  assert.equal(plan.blocks[1].date, '2026-12-04');
  assert.equal(plan.exams.length, 1, 'exams stay when the document has no exams key');
});

test('merge does not touch blocks from another source, merge mode keeps everything', () => {
  let plan = mergePlan(emptyPlan(), {}, normalizePlan(doc), 'site');
  plan = mergePlan(plan, {}, normalizePlan({ blocks: [{ id: 'z', date: '2026-12-05', subject: 'Матан' }] }), 'import');
  plan = mergePlan(plan, {}, normalizePlan({ blocks: [] }), 'site');
  assert.deepEqual(plan.blocks.map((b) => b.id), ['z']);
  plan = mergePlan(plan, {}, normalizePlan({ mode: 'merge', blocks: [{ id: 'y', date: '2026-12-06', subject: 'Матан' }] }), 'import');
  assert.deepEqual(plan.blocks.map((b) => b.id), ['z', 'y']);
});

test('csv with quotes, bom and russian header', () => {
  const rows = parseCsv('\uFEFFдата,предмет,блок\n2026-12-02,ОРГ,"обзор, список ""вопросов"""\n');
  assert.equal(rows[1][2], 'обзор, список "вопросов"');
  const plan = parsePlanText('дата;предмет;блок;длительность_мин;время_начала;тип\n2026-12-02;ОРГ;обзор;25;18:30;\n2026-12-07;ОРГ;;;;зачёт\n');
  assert.equal(plan.blocks[0].minutes, 25);
  assert.equal(plan.blocks[0].time, '18:30');
  assert.equal(plan.exams[0].kind, 'зачёт');
  assert.throws(() => csvToDoc('a,b\n1,2'), /format/);
});

test('import link round-trips utf-8', () => {
  const text = JSON.stringify(doc);
  const payload = encodePlanPayload(text);
  assert.match(payload, /^[A-Za-z0-9_-]+$/);
  assert.equal(decodePlanPayload(payload), text);
  assert.equal(planFromHash(`#plan=${payload}`), text);
  assert.equal(planFromHash('#other'), null);
  assert.equal(parsePlanText(`https://x.github.io/pomalu/#plan=${payload}`).blocks.length, 3);
});

test('countdown wording', () => {
  assert.equal(daysBetween('2026-12-02', '2026-12-14'), 12);
  assert.equal(countdownLabel(0), 'сегодня');
  assert.equal(countdownLabel(1), 'завтра');
  assert.equal(countdownLabel(2), 'через 2 дня');
  assert.equal(countdownLabel(5), 'через 5 дней');
  assert.equal(countdownLabel(21), 'через 21 день');
});

test('the published plan.json is valid', () => {
  const plan = normalizePlan(JSON.parse(readFileSync(new URL('../public/plan.json', import.meta.url), 'utf8')));
  assert.ok(plan.blocks.length > 0);
  assert.equal(plan.skipped, 0);
  assert.equal(new Set(plan.blocks.map((b) => b.id)).size, plan.blocks.length);
});

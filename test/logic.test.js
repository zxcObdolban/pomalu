import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  buildHeatmap,
  computeStreak,
  dayMonth,
  elapsedSeconds,
  finishedAt,
  formatClock,
  formatMinutes,
  goalPhrase,
  makeSession,
  moscowDate,
  moscowDateTime,
  parseBackup,
  plural,
  shownMinutes,
  startOfMonth,
  startOfWeek,
  sumBySubject,
} from '../src/logic.js';

test('plural follows Russian rules', () => {
  assert.equal(plural(1, 'минута', 'минуты', 'минут'), 'минута');
  assert.equal(plural(2, 'минута', 'минуты', 'минут'), 'минуты');
  assert.equal(plural(5, 'минута', 'минуты', 'минут'), 'минут');
  assert.equal(plural(11, 'день', 'дня', 'дней'), 'дней');
  assert.equal(plural(21, 'день', 'дня', 'дней'), 'день');
  assert.equal(plural(22, 'сессия', 'сессии', 'сессий'), 'сессии');
  assert.equal(plural(0, 'сессия', 'сессии', 'сессий'), 'сессий');
});

test('Moscow calendar date crosses midnight at 21:00 UTC', () => {
  assert.equal(moscowDate(new Date('2026-11-30T20:30:00Z')), '2026-11-30');
  assert.equal(moscowDate(new Date('2026-11-30T21:30:00Z')), '2026-12-01');
});

test('noon in Moscow is 09:00 UTC', () => {
  const noon = moscowDateTime('2026-11-30', '12:00:00');
  assert.equal(noon.toISOString(), '2026-11-30T09:00:00.000Z');
  assert.equal(moscowDate(noon), '2026-11-30');
});

test('weeks start on Monday', () => {
  assert.equal(startOfWeek('2026-11-30'), '2026-11-30');
  assert.equal(startOfWeek('2026-11-29'), '2026-11-23');
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30');
  assert.equal(startOfMonth('2026-11-30'), '2026-11-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('streak waits out today and stops at a gap', () => {
  const goal = 25 * 60;
  const today = '2026-11-30';
  const sessions = [
    session('2026-11-28', 25),
    session('2026-11-29', 25),
    session('2026-11-30', 10),
  ];
  assert.equal(computeStreak(sessions, goal, today), 2);
  sessions.push(session('2026-11-30', 15));
  assert.equal(computeStreak(sessions, goal, today), 3);
  const broken = [session('2026-11-28', 25), session('2026-11-30', 25)];
  assert.equal(computeStreak(broken, goal, today), 1);
  assert.equal(computeStreak([], goal, today), 0);
});

test('subject totals respect week and month windows', () => {
  const sessions = [
    session('2026-11-23', 25, 'Матан'),
    session('2026-11-30', 25, 'Матан'),
    session('2026-11-30', 15, 'Английский'),
    session('2026-10-31', 40, 'Матан'),
  ];
  const week = sumBySubject(sessions, '2026-11-30', '2026-11-30');
  assert.equal(week.total, 40 * 60);
  assert.deepEqual(week.rows.map(([name]) => name), ['Матан', 'Английский']);
  const month = sumBySubject(sessions, '2026-11-01', '2026-11-30');
  assert.equal(month.count, 3);
  const all = sumBySubject(sessions, null, null);
  assert.equal(all.total, 105 * 60);
});

test('heatmap starts on Monday and does not paint the future', () => {
  const weeks = buildHeatmap('2026-11-30', [session('2026-11-30', 25)], 25 * 60, 4);
  assert.equal(weeks.at(-1).start, '2026-11-30');
  assert.equal(weeks[0].days[0].date <= weeks[0].days[6].date, true);
  const monday = weeks[0].days[0].date;
  assert.equal(startOfWeek(monday), monday);
  const current = weeks.at(-1).days;
  assert.equal(current[0].today, true);
  assert.equal(current[0].level, 3);
  assert.equal(current[1].future, true);
  assert.equal(current[1].level, -1);
});

test('countdown and elapsed time stay honest', () => {
  assert.equal(formatClock(1500), '25:00');
  assert.equal(formatClock(1499), '24:59');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(3600), '1:00:00');
  assert.equal(formatMinutes(1500), '25 минут');
  assert.equal(formatMinutes(60), '1 минута');
  assert.equal(formatMinutes(120), '2 минуты');
  assert.equal(formatMinutes(20), '< 1 мин');
  const started = 1_000_000;
  const timer = {
    plannedSeconds: 1500,
    elapsedBefore: 0,
    runningSince: started,
  };
  assert.equal(elapsedSeconds(timer, started + 10_000), 10);
  assert.equal(elapsedSeconds(timer, started + 2_000_000), 1500);
  assert.equal(finishedAt(timer), started + 1_500_000);
  const paused = { plannedSeconds: 100, elapsedBefore: 40, runningSince: null };
  assert.equal(elapsedSeconds(paused, started + 999999), 40);
});

test('shown minutes do not claim the goal early', () => {
  assert.equal(shownMinutes(24.6 * 60, 25 * 60), 24);
  assert.equal(shownMinutes(25 * 60, 25 * 60), 25);
  assert.equal(shownMinutes(40 * 60, 25 * 60), 40);
  assert.equal(goalPhrase(0, 1500, false), 'Одна сессия — уже день.');
  assert.equal(goalPhrase(1500, 1500, true), 'На сегодня хватит.');
  assert.match(goalPhrase(10 * 60, 25 * 60, true), /^Ещё 15 минут/);
});

test('backup rejects a foreign file and keeps valid sessions', () => {
  assert.throws(() => parseBackup({ version: 2, sessions: [] }), /version/);
  assert.throws(() => parseBackup(null), /format/);
  const parsed = parseBackup({
    version: 1,
    settings: { dailyGoalMinutes: 40, timerMinutes: 50, subjects: ['Матан', 'Матан', '  '] },
    sessions: [
      { subject: 'Матан', seconds: 1500, date: '2026-11-30', note: ' пределы ', source: 'manual' },
      { subject: '', seconds: 10, date: '2026-11-30' },
    ],
  });
  assert.equal(parsed.settings.dailyGoalMinutes, 40);
  assert.equal(parsed.settings.timerMinutes, 50);
  assert.deepEqual(parsed.settings.subjects, ['Матан']);
  assert.equal(parsed.sessions.length, 1);
  assert.equal(parsed.sessions[0].note, 'пределы');
  assert.equal(parsed.sessions[0].date, '2026-11-30');
});

test('a made session is dated in Moscow', () => {
  const session = makeSession({
    subject: 'Литургика',
    note: '  часы ',
    seconds: 25 * 60,
    startedAt: Date.parse('2026-11-30T18:00:00Z'),
    endedAt: Date.parse('2026-11-30T18:25:00Z'),
    source: 'timer',
  });
  assert.equal(session.date, '2026-11-30');
  assert.equal(session.note, 'часы');
  assert.equal(dayMonth(session.date), '30 ноября');
});

function session(date, minutes, subject = 'Матан') {
  return {
    id: date + minutes + subject,
    subject,
    note: '',
    seconds: minutes * 60,
    startedAt: `${date}T06:00:00.000Z`,
    endedAt: `${date}T06:30:00.000Z`,
    date,
    source: 'timer',
  };
}

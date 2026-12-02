import {
  RING_RADIUS,
  buildHeatmap,
  computeStreak,
  dayMonth,
  daySeconds,
  elapsedSeconds,
  formatClock,
  formatDayHeading,
  formatMinutes,
  formatMoscowClock,
  formatRange,
  goalPhrase,
  groupSessions,
  monthTitle,
  plural,
  remainingSeconds,
  ringModel,
  shownMinutes,
  startOfMonth,
  startOfWeek,
  streakLabel,
  sumBySubject,
  weekdayName,
  moscowDate,
} from './logic.js';
import {
  countdownLabel,
  daysBetween,
  groupByDate,
  planProgress,
  upcomingExams,
} from './plan.js';

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function icon(name) {
  const paths = {
    today: '<circle cx="12" cy="12" r="7.25"/><path d="M12 8.5V12l2.4 1.6"/>',
    history: '<path d="M5 6.5h14M7 4.5v2M17 4.5v2M6 9.5h12v9.2a1.3 1.3 0 0 1-1.3 1.3H7.3A1.3 1.3 0 0 1 6 18.7V9.5z"/><path d="M9 13h2.2M12.8 13H15M9 16h2.2"/>',
    plan: '<path d="M10 7h9M10 12h9M10 17h9"/><path d="M4.6 7l1.1 1.1L7.6 6M4.6 12l1.1 1.1L7.6 11M4.6 17l1.1 1.1L7.6 16"/>',
    check: '<path d="M6 12.5l4 4 8-9"/>',
    stats: '<path d="M5 19V11M10 19V7M15 19v-5M20 19V5"/>',
    settings: '<path d="M4 8h10M18 8h2M4 16h2M10 16h10"/><circle cx="16" cy="8" r="2.2"/><circle cx="8" cy="16" r="2.2"/>',
    trash: '<path d="M5 7.5h14M9.5 7.5V5.8h5V7.5M8.2 7.5l.7 11h6.2l.7-11"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}

function selectedSubject(state) {
  if (state.timer) return state.timer.subject;
  if (state.settings.subjects.includes(state.draftSubject)) return state.draftSubject;
  return state.settings.subjects[0];
}

function noteValue(state) {
  return state.timer ? state.timer.note : state.draftNote;
}

function timerState(state) {
  if (!state.timer) return 'idle';
  return state.timer.runningSince != null ? 'running' : 'paused';
}

function liveToday(state, now) {
  const today = moscowDate(now);
  const saved = daySeconds(state.sessions, today);
  if (!state.timer) return saved;
  return saved + elapsedSeconds(state.timer, now);
}

function chips(subjects, selected, action) {
  return subjects.map((subject) => `
    <button type="button" class="chip${subject === selected ? ' on' : ''}" data-action="${action}" data-subject="${esc(subject)}" aria-pressed="${subject === selected}">
      ${esc(subject)}
    </button>
  `).join('');
}

function sessionRows(items) {
  if (!items.length) return '';
  return items.map((session) => `
    <article class="session">
      <div class="session-main">
        <div class="session-top">
          <h3>${esc(session.subject)}</h3>
          <span>${esc(formatMinutes(session.seconds))}</span>
        </div>
        ${session.note ? `<p class="session-note">${esc(session.note)}</p>` : ''}
        ${session.source === 'manual' ? '<p class="session-tag">вручную</p>' : ''}
      </div>
      <button type="button" class="icon-btn" data-action="ask-delete" data-id="${esc(session.id)}" aria-label="Удалить сессию ${esc(session.subject)}">
        ${icon('trash')}
      </button>
    </article>
  `).join('');
}

function renderToday(state, now) {
  const today = moscowDate(now);
  const goalSeconds = state.settings.dailyGoalMinutes * 60;
  const todaySeconds = liveToday(state, now);
  const ring = ringModel(todaySeconds, goalSeconds);
  const mins = shownMinutes(todaySeconds, goalSeconds);
  const phase = timerState(state);
  const streak = computeStreak(state.sessions, goalSeconds, today);
  const selected = selectedSubject(state);
  const clock = phase === 'idle'
    ? formatClock(state.settings.timerMinutes * 60)
    : formatClock(remainingSeconds(state.timer, now));
  const status = phase === 'running' ? 'идёт' : phase === 'paused' ? 'на паузе' : '\u00a0';
  const phrase = goalPhrase(todaySeconds, goalSeconds, state.sessions.length > 0);
  const todayItems = state.sessions
    .filter((session) => session.date === today)
    .sort((a, b) => (a.endedAt < b.endedAt ? 1 : -1));
  const actions = phase === 'idle'
    ? `<button type="button" class="btn primary" data-action="start">Начать</button>`
    : `
      <button type="button" class="btn primary" data-action="${phase === 'running' ? 'pause' : 'resume'}">${phase === 'running' ? 'Пауза' : 'Продолжить'}</button>
      <button type="button" class="btn ghost" data-action="finish">Завершить</button>
    `;
  const extra = phase === 'idle'
    ? `<button type="button" class="text-btn" data-action="open-manual">Записать вручную</button>`
    : `<button type="button" class="text-btn" data-action="ask-reset">Сбросить</button>`;

  return `
    <header class="hero">
      <div>
        <p class="eyebrow">${esc(weekdayName(today))}</p>
        <h1>${esc(dayMonth(today))}</h1>
      </div>
      <div class="streak${streak > 0 ? ' on' : ''}" aria-label="${streak} ${esc(streakLabel(streak))}">
        <p class="streak-num">${streak}</p>
        <p class="streak-label">${esc(streakLabel(streak))}</p>
      </div>
    </header>
    <section class="goal" aria-label="Цель на сегодня">
      <svg class="ring" viewBox="0 0 120 120" role="img" aria-label="${mins} из ${state.settings.dailyGoalMinutes} минут">
        <circle class="ring-track" cx="60" cy="60" r="${RING_RADIUS}"></circle>
        <circle id="ring-arc" class="ring-value" cx="60" cy="60" r="${RING_RADIUS}"
          stroke-dasharray="${ring.c.toFixed(3)}"
          stroke-dashoffset="${ring.offset.toFixed(3)}"
          style="opacity:${ring.ratio > 0 ? 1 : 0}"></circle>
      </svg>
      <div class="ring-copy">
        <p class="ring-num" id="ring-num">${mins}</p>
        <p class="ring-of" id="ring-of">из ${state.settings.dailyGoalMinutes} ${plural(state.settings.dailyGoalMinutes, 'минуты', 'минут', 'минут')}</p>
        <p class="ring-line" id="ring-line">${esc(phrase)}</p>
      </div>
    </section>
    <section class="panel">
      <div class="clock-row">
        ${phase === 'idle' ? `<button type="button" class="step" data-action="step-timer" data-delta="-5" aria-label="Меньше на 5 минут">−</button>` : '<span class="step-spacer"></span>'}
        <p class="clock ${phase}" id="clock" role="timer">${clock}</p>
        ${phase === 'idle' ? `<button type="button" class="step" data-action="step-timer" data-delta="5" aria-label="Больше на 5 минут">+</button>` : '<span class="step-spacer"></span>'}
      </div>
      <p class="timer-status ${phase}" id="timer-status">${status}</p>
      <div class="chips" role="listbox" aria-label="Предмет">
        ${chips(state.settings.subjects, selected, 'pick-subject')}
      </div>
      <input id="note" class="note" type="text" maxlength="140" enterkeyhint="done" autocomplete="off"
        placeholder="Что разбирал" value="${esc(noteValue(state))}">
      <div class="actions">${actions}</div>
      ${extra}
    </section>
    ${renderPlanPeek(state, today)}
    ${todayItems.length ? `
      <section class="today-list">
        <h2 class="day-head">Уже сегодня <span>${esc(formatMinutes(daySeconds(state.sessions, today)))}</span></h2>
        ${sessionRows(todayItems)}
      </section>
    ` : ''}
  `;
}


function renderPlanPeek(state, today) {
  const plan = state.plan;
  const blocks = plan.blocks.filter((b) => b.date === today);
  const exam = upcomingExams(plan.exams, today)[0];
  if (!blocks.length && !exam) return '';
  const done = blocks.filter((b) => state.planDone[b.id]).length;
  const minutes = blocks.filter((b) => !state.planDone[b.id]).reduce((s, b) => s + b.minutes, 0);
  const first = blocks.length
    ? (done === blocks.length
      ? `По плану на сегодня всё: ${done} из ${blocks.length}`
      : `По плану сегодня: ${done} из ${blocks.length}, осталось ${minutes} мин`)
    : 'На сегодня по плану ничего';
  const second = exam
    ? `${(exam.kind || 'экзамен').charAt(0).toUpperCase() + (exam.kind || 'экзамен').slice(1)} ${exam.subject}: ${countdownLabel(daysBetween(today, exam.date))}`
    : '';
  return `
    <button type="button" class="plan-peek" data-action="go" data-tab="plan">
      <span class="plan-peek-main">
        <span class="plan-peek-title">${esc(first)}</span>
        ${second ? `<span class="plan-peek-sub">${esc(second)}</span>` : ''}
      </span>
      <span class="plan-peek-go" aria-hidden="true">›</span>
    </button>
  `;
}

function planBlock(state, block, today, withDate) {
  const isDone = Boolean(state.planDone[block.id]);
  const when = [withDate ? dayMonth(block.date) : '', block.time].filter(Boolean).join(' ');
  return `
    <article class="blk${isDone ? ' done' : ''}">
      <button type="button" class="check${isDone ? ' on' : ''}" data-action="plan-toggle" data-id="${esc(block.id)}"
        role="checkbox" aria-checked="${isDone}" aria-label="${isDone ? 'Снять отметку' : 'Отметить сделанным'}: ${esc(block.subject)}">
        ${icon('check')}
      </button>
      <div class="blk-main">
        <div class="blk-top">
          <h3>${when ? `<span class="blk-time">${esc(when)}</span>` : ''}${esc(block.subject)}</h3>
          <span>${block.minutes} мин</span>
        </div>
        ${block.task ? `<p class="blk-task">${esc(block.task)}</p>` : ''}
      </div>
    </article>
  `;
}

function planDay(state, group, today, onlyOpen) {
  const items = onlyOpen ? group.items.filter((b) => !state.planDone[b.id]) : group.items;
  if (!items.length) return '';
  const isToday = group.date === today;
  const diff = daysBetween(today, group.date);
  const heading = isToday ? 'Сегодня' : diff === 1 ? 'Завтра' : formatDayHeading(group.date, today);
  const sub = isToday ? dayMonth(group.date) : diff === 1 ? formatDayHeading(group.date, today) : '';
  const total = group.items.reduce((s, b) => s + b.minutes, 0);
  const done = group.items.filter((b) => state.planDone[b.id]).length;
  return `
    <section class="plan-day${isToday ? ' today' : ''}">
      <h2 class="plan-day-head">
        <span>${esc(heading)}${sub ? ` <small>${esc(sub)}</small>` : ''}</span>
        <span class="plan-day-meta">${done}/${group.items.length} · ${total} мин</span>
      </h2>
      ${items.map((b) => planBlock(state, b, today, false)).join('')}
    </section>
  `;
}

function renderPlan(state, now) {
  const today = moscowDate(now);
  const plan = state.plan;
  if (!plan.blocks.length && !plan.exams.length) {
    return `
      <h1 class="screen-title">План</h1>
      <p class="empty">Плана пока нет. Он появится сам, когда его опубликуют, или его можно загрузить в настройках.</p>
      <div class="actions"><button type="button" class="btn ghost" data-action="open-plan-import">Загрузить план</button></div>
    `;
  }
  const exams = upcomingExams(plan.exams, today);
  const groups = groupByDate(plan.blocks);
  const past = groups.filter((g) => g.date < today);
  const upcoming = groups.filter((g) => g.date >= today);
  const overdue = past.filter((g) => g.items.some((b) => !state.planDone[b.id]));
  const progress = planProgress(plan.blocks, state.planDone);
  const shownExams = state.planAllExams ? exams : exams.slice(0, 4);
  const examHtml = exams.length ? `
    <p class="section-label">Ближайшие даты</p>
    <section class="exams">
      ${shownExams.map((e) => {
        const days = daysBetween(today, e.date);
        return `
          <div class="exam${days <= 3 ? ' soon' : ''}">
            <p class="exam-date">${Number(e.date.slice(8, 10))} ${esc(MONTHS_SHORT[Number(e.date.slice(5, 7)) - 1])}</p>
            <div class="exam-main">
              <p class="exam-name">${esc(e.subject)}</p>
              <p class="exam-kind">${esc(e.kind)}</p>
            </div>
            <p class="exam-left">${esc(countdownLabel(days))}</p>
          </div>
        `;
      }).join('')}
      ${exams.length > 4 ? `<button type="button" class="text-btn" data-action="plan-exams">${state.planAllExams ? 'Свернуть' : `Показать все (${exams.length})`}</button>` : ''}
    </section>
  ` : '';
  const pastHtml = state.planPast
    ? `<p class="section-label">Прошедшие дни</p>${past.map((g) => planDay(state, g, today, false)).join('')}`
    : (overdue.length
      ? `<p class="section-label">Не успел</p>${overdue.map((g) => planDay(state, g, today, true)).join('')}`
      : '');
  const pastToggle = past.length
    ? `<button type="button" class="text-btn" data-action="plan-past">${state.planPast ? 'Скрыть прошедшие дни' : `Показать прошедшие дни (${past.length})`}</button>`
    : '';
  const hasToday = upcoming.some((g) => g.date === today);
  return `
    <h1 class="screen-title">План</h1>
    ${plan.title ? `<p class="plan-title">${esc(plan.title)}</p>` : ''}
    <section class="plan-progress" aria-label="Прогресс плана">
      <p><b>${progress.done}</b> из ${progress.total} блоков <span>· ${progress.minutesDone} из ${progress.minutesTotal} мин</span></p>
      <div class="bar-track"><div class="bar-fill" style="width:${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%"></div></div>
    </section>
    ${examHtml}
    ${pastHtml}
    ${upcoming.length ? '<p class="section-label">По дням</p>' : ''}
    ${!hasToday && upcoming.length ? '<p class="plan-note">На сегодня блоков нет.</p>' : ''}
    ${upcoming.map((g) => planDay(state, g, today, false)).join('')}
    ${!upcoming.length ? '<p class="empty tight">Впереди блоков нет.</p>' : ''}
    ${pastToggle}
  `;
}

function cellLabel(day) {
  const pretty = dayMonth(day.date);
  if (day.future) return `${pretty}, ещё впереди`;
  if (day.seconds <= 0) return `${pretty}, нет сессий`;
  return `${pretty}, ${formatMinutes(day.seconds)}`;
}

function renderHistory(state, now) {
  const today = moscowDate(now);
  const weeks = buildHeatmap(today, state.sessions, state.settings.dailyGoalMinutes * 60, 22);
  const groups = groupSessions(state.sessions, today);
  const months = weeks.map((week) => `<span>${esc(week.monthLabel)}</span>`).join('');
  const columns = weeks.map((week) => `
    <div class="week">
      ${week.days.map((day) => `
        <div class="cell ${day.future ? 'future' : `lv-${day.level}`}${day.today ? ' today' : ''}" role="img" aria-label="${esc(cellLabel(day))}"></div>
      `).join('')}
    </div>
  `).join('');
  const days = WEEKDAYS.map((name, index) => `<span class="${index % 2 ? 'ghost' : ''}">${index % 2 ? '' : name}</span>`).join('');

  return `
    <h1 class="screen-title">История</h1>
    <section class="heat-card">
      <div class="heat-scroll" id="heat-scroll">
        <div class="heat">
          <div class="heat-months">${months}</div>
          <div class="heat-body">
            <div class="heat-dow">${days}</div>
            <div class="heat-grid">${columns}</div>
          </div>
        </div>
      </div>
      <div class="legend" aria-hidden="true">
        <span>меньше</span>
        <i class="cell lv-0"></i>
        <i class="cell lv-1"></i>
        <i class="cell lv-2"></i>
        <i class="cell lv-3"></i>
        <i class="cell lv-4"></i>
        <span>больше</span>
      </div>
      <p class="legend-note">Цвет — минуты относительно дневной цели.</p>
    </section>
    ${groups.length ? groups.map((group) => `
      <section>
        <h2 class="day-head">${esc(group.heading)} <span>${esc(formatMinutes(group.total))}</span></h2>
        ${sessionRows(group.items)}
      </section>
    `).join('') : '<p class="empty">Здесь появятся дни и сессии.</p>'}
  `;
}

function statBlock(title, help, summary) {
  const max = summary.rows.reduce((m, row) => Math.max(m, row[1]), 0);
  const bars = summary.rows.length
    ? summary.rows.map(([subject, seconds]) => {
      const width = max > 0 ? Math.max(6, Math.round((seconds / max) * 100)) : 0;
      return `
        <div class="bar-row">
          <span class="bar-name">${esc(subject)}</span>
          <span class="bar-min">${esc(formatMinutes(seconds))}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${width}%"></div></div>
        </div>
      `;
    }).join('')
    : '<p class="empty tight">Пока нет минут.</p>';
  const count = `${summary.count} ${plural(summary.count, 'сессия', 'сессии', 'сессий')}`;
  return `
    <section class="stat">
      <h2>${esc(title)}</h2>
      <p class="stat-total">${esc(formatMinutes(summary.total))}</p>
      <p class="stat-help">${esc(help)} · ${count}</p>
      ${bars}
    </section>
  `;
}

function renderStats(state, now) {
  const today = moscowDate(now);
  const weekStart = startOfWeek(today);
  const monthStart = startOfMonth(today);
  const week = sumBySubject(state.sessions, weekStart, today);
  const month = sumBySubject(state.sessions, monthStart, today);
  const all = sumBySubject(state.sessions, null, null);
  const first = state.sessions.map((session) => session.date).sort()[0];
  return `
    <h1 class="screen-title">Статистика</h1>
    ${statBlock('Всего', first ? `с ${dayMonth(first)}` : 'за всё время', all)}
    ${statBlock('Эта неделя', formatRange(weekStart, today), week)}
    ${statBlock('Этот месяц', monthTitle(today), month)}
  `;
}

function renderSettings(state, now, standalone) {
  const subjects = state.settings.subjects.map((name, index) => `
    <li class="subject">
      <input id="subject-${index}" data-field="subject" data-index="${index}" data-origin="${esc(name)}" value="${esc(name)}" maxlength="40" autocomplete="off" spellcheck="false" aria-label="Название предмета" enterkeyhint="done">
      <button type="button" class="icon-btn" data-action="remove-subject" data-index="${index}" aria-label="Удалить предмет ${esc(name)}">×</button>
    </li>
  `).join('');
  return `
    <h1 class="screen-title">Настройки</h1>
    ${standalone ? '' : `
      <div class="hint">
        Чтобы открывать как приложение, в Safari нажми «Поделиться», затем «На экран Домой».
      </div>
    `}
    <section class="set-card">
      <div class="set-block">
        <div class="set-row">
          <p class="set-label">Цель на день</p>
          <div class="stepper">
            <button type="button" data-action="step-goal" data-delta="-5" aria-label="Уменьшить цель">−</button>
            <span>${state.settings.dailyGoalMinutes}<small> мин</small></span>
            <button type="button" data-action="step-goal" data-delta="5" aria-label="Увеличить цель">+</button>
          </div>
        </div>
        <p class="set-help">Если набрать столько, день идёт в серию.</p>
      </div>
      <div class="set-block">
        <div class="set-row">
          <p class="set-label">Таймер</p>
          <div class="stepper">
            <button type="button" data-action="step-timer" data-delta="-5" aria-label="Короче на 5 минут">−</button>
            <span>${state.settings.timerMinutes}<small> мин</small></span>
            <button type="button" data-action="step-timer" data-delta="5" aria-label="Длиннее на 5 минут">+</button>
          </div>
        </div>
        <p class="set-help">Столько длится новая сессия.</p>
      </div>
    </section>
    <p class="section-label">Предметы</p>
    <section class="set-card">
      <ul class="subject-list">${subjects}</ul>
      <button type="button" class="add-btn" data-action="add-subject">Добавить предмет</button>
    </section>
    <p class="section-label">План</p>
    <section class="set-card links">
      <button type="button" class="set-link" data-action="open-plan-import">Загрузить план (JSON или CSV)</button>
      <button type="button" class="set-link" data-action="plan-sync">Обновить план с сайта</button>
      <button type="button" class="set-link danger" data-action="ask-clear-plan">Убрать план</button>
    </section>
    <p class="fine">${state.plan.blocks.length ? `Сейчас в плане ${state.plan.blocks.length} ${plural(state.plan.blocks.length, 'блок', 'блока', 'блоков')} и ${state.plan.exams.length} ${plural(state.plan.exams.length, 'дата', 'даты', 'дат')}. Отметки «сделано» новый план не трогает.` : 'План подтягивается с сайта сам. Отметки «сделано» он не трогает.'}</p>
    <p class="section-label">Данные</p>
    <section class="set-card links">
      <button type="button" class="set-link" data-action="export">Скачать JSON</button>
      <button type="button" class="set-link" data-action="pick-import">Загрузить JSON</button>
      <button type="button" class="set-link danger" data-action="ask-clear">Удалить все данные</button>
    </section>
    <p class="fine">Помалу хранит всё в этом браузере. День считается по Москве, сейчас ${esc(formatMoscowClock(now))}.</p>
  `;
}

export function renderMain(state, now, standalone) {
  if (state.tab === 'plan') return renderPlan(state, now);
  if (state.tab === 'history') return renderHistory(state, now);
  if (state.tab === 'stats') return renderStats(state, now);
  if (state.tab === 'settings') return renderSettings(state, now, standalone);
  return renderToday(state, now);
}

export function renderTabs(tab) {
  const items = [
    ['today', 'Сегодня', 'today'],
    ['plan', 'План', 'plan'],
    ['history', 'История', 'history'],
    ['stats', 'Статистика', 'stats'],
    ['settings', 'Настройки', 'settings'],
  ];
  return items.map(([id, label, glyph]) => `
    <button type="button" class="${tab === id ? 'on' : ''}" data-action="go" data-tab="${id}" aria-current="${tab === id ? 'page' : 'false'}">
      ${icon(glyph)}
      <span>${label}</span>
    </button>
  `).join('');
}

export function renderBanner(state, now) {
  if (!state.timer || state.tab === 'today') return '';
  const phase = timerState(state);
  const clock = formatClock(remainingSeconds(state.timer, now));
  return `
    <button type="button" class="banner-btn" data-action="go" data-tab="today">
      <span class="live-dot${phase === 'paused' ? ' off' : ''}"></span>
      <span class="banner-subject">${esc(state.timer.subject)}</span>
      <span id="banner-clock">${clock}</span>
      <span class="banner-phase">${phase === 'running' ? 'идёт' : 'пауза'}</span>
    </button>
  `;
}

function sheet(title, body, actions) {
  return `
    <div class="backdrop" data-action="close-overlay">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="grab"></div>
        <h2 id="sheet-title">${title}</h2>
        ${body}
        <div class="sheet-actions stack">${actions}</div>
      </div>
    </div>
  `;
}

export function renderOverlay(state, now) {
  const overlay = state.overlay;
  if (!overlay) return '';
  if (overlay.type === 'manual') {
    const today = moscowDate(now);
    return `
      <div class="backdrop" data-action="close-overlay">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
          <div class="grab"></div>
          <h2 id="sheet-title">Записать вручную</h2>
          <div class="field">
            <span class="field-label">Предмет</span>
            <div class="chips">${chips(state.settings.subjects, overlay.subject, 'pick-manual')}</div>
          </div>
          <div class="field">
            <span class="field-label">Минуты</span>
            <div class="stepper wide">
              <button type="button" data-action="manual-step" data-delta="-5" aria-label="Меньше на 5 минут">−</button>
              <input id="manual-minutes" inputmode="numeric" enterkeyhint="done" value="${esc(overlay.minutes)}" aria-label="Минуты">
              <button type="button" data-action="manual-step" data-delta="5" aria-label="Больше на 5 минут">+</button>
            </div>
          </div>
          <label class="field">
            <span class="field-label">День</span>
            <input id="manual-date" type="date" max="${today}" value="${esc(overlay.date)}">
          </label>
          <label class="field">
            <span class="field-label">Заметка</span>
            <input id="manual-note" type="text" maxlength="140" enterkeyhint="done" placeholder="Необязательно" value="${esc(overlay.note)}">
          </label>
          <div class="sheet-actions">
            <button type="button" class="btn primary" data-action="save-manual">Сохранить</button>
          </div>
        </div>
      </div>
    `;
  }
  if (overlay.type === 'plan-import') {
    return `
      <div class="backdrop" data-action="close-overlay">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
          <div class="grab"></div>
          <h2 id="sheet-title">Загрузить план</h2>
          <p class="sheet-copy">Вставь JSON или CSV. Отметки «сделано» и твои сессии не пропадут.</p>
          <textarea id="plan-text" class="plan-text" rows="8" spellcheck="false" autocomplete="off" autocapitalize="off"
            placeholder='{"version":1,"blocks":[…]}'>${esc(overlay.text || '')}</textarea>
          <div class="sheet-actions stack">
            <button type="button" class="btn primary" data-action="confirm-plan-import">Загрузить</button>
            <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
          </div>
        </div>
      </div>
    `;
  }
  if (overlay.type === 'clear-plan') {
    return sheet('Убрать план', '<p class="sheet-copy">Блоки и даты пропадут с телефона. Сессии останутся. Если план лежит на сайте, он подтянется снова.</p>', `
      <button type="button" class="btn danger-fill" data-action="confirm-clear-plan">Убрать</button>
      <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
    `);
  }
  if (overlay.type === 'delete') {
    const session = state.sessions.find((item) => item.id === overlay.id);
    const label = session
      ? `${esc(session.subject)}, ${esc(formatMinutes(session.seconds))}. Удалить?`
      : 'Удалить сессию?';
    return sheet('Удалить сессию', `<p class="sheet-copy">${label}</p>`, `
      <button type="button" class="btn danger-fill" data-action="confirm-delete">Удалить</button>
      <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
    `);
  }
  if (overlay.type === 'reset') {
    return sheet('Сбросить таймер', '<p class="sheet-copy">Это время не запишется.</p>', `
      <button type="button" class="btn danger-fill" data-action="confirm-reset">Сбросить</button>
      <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
    `);
  }
  if (overlay.type === 'import') {
    const count = overlay.backup.sessions.length;
    const word = plural(count, 'сессия', 'сессии', 'сессий');
    return sheet('Заменить данные', `<p class="sheet-copy">В файле ${count} ${word}. То, что сейчас на телефоне, пропадёт.</p>`, `
      <button type="button" class="btn primary" data-action="confirm-import">Заменить</button>
      <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
    `);
  }
  if (overlay.type === 'clear') {
    return sheet('Удалить всё', '<p class="sheet-copy">Сессии сотрутся, настройки вернутся. Вернуть будет нельзя.</p>', `
      <button type="button" class="btn danger-fill" data-action="confirm-clear">Удалить всё</button>
      <button type="button" class="btn ghost" data-action="close-overlay">Отмена</button>
    `);
  }
  return '';
}

export function clockParts(state, now) {
  const phase = timerState(state);
  const today = moscowDate(now);
  const goalSeconds = state.settings.dailyGoalMinutes * 60;
  const todaySeconds = liveToday(state, now);
  const ring = ringModel(todaySeconds, goalSeconds);
  return {
    phase,
    clock: phase === 'idle'
      ? formatClock(state.settings.timerMinutes * 60)
      : formatClock(remainingSeconds(state.timer, now)),
    banner: state.timer ? formatClock(remainingSeconds(state.timer, now)) : '',
    minutes: shownMinutes(todaySeconds, goalSeconds),
    phrase: goalPhrase(todaySeconds, goalSeconds, state.sessions.length > 0),
    ring,
    title: !state.timer
      ? 'Помалу'
      : phase === 'running'
        ? `${formatClock(remainingSeconds(state.timer, now))} · ${state.timer.subject}`
        : `Пауза · ${state.timer.subject}`,
    today,
  };
}

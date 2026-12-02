import { chime, primeAudio } from './audio.js';
import {
  clamp,
  daySeconds,
  elapsedSeconds,
  isValidDate,
  makeSession,
  moscowDate,
  moscowDateTime,
  parseBackup,
} from './logic.js';
import {
  loadPlan,
  loadPlanDone,
  mergePlan,
  normalizePlan,
  parsePlanText,
  planFromHash,
} from './plan.js';
import { exportPayload, freshState, loadState, saveState } from './store.js';
import { clockParts, renderBanner, renderMain, renderOverlay, renderTabs } from './views.js';

const MIN_SAVE_SECONDS = 5;

export function createApp(root) {
  const loaded = loadState();
  const state = {
    tab: 'today',
    ...loaded,
    overlay: null,
    planPast: false,
    planAllExams: false,
  };

  let tick = 0;
  let toastTimer = 0;
  let wakeLock = null;
  let paintedTab = null;
  let standalone = false;
  let lastPlanFetch = 0;

  function now() {
    return new Date();
  }

  function persist() {
    try {
      saveState(state);
    } catch {
      toast('Не удалось сохранить на устройстве');
    }
  }

  function selected() {
    if (state.timer) return state.timer.subject;
    if (state.settings.subjects.includes(state.draftSubject)) return state.draftSubject;
    return state.settings.subjects[0];
  }

  function toast(text) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function paint() {
    const main = document.getElementById('main');
    const keep = paintedTab === state.tab;
    const scrollTop = keep ? main.scrollTop : 0;
    main.innerHTML = renderMain(state, now(), standalone);
    main.scrollTop = scrollTop;
    paintedTab = state.tab;
    document.getElementById('tabs').innerHTML = renderTabs(state.tab);
    document.getElementById('banner').innerHTML = renderBanner(state, now());
    document.getElementById('overlay').innerHTML = renderOverlay(state, now());
    const heat = document.getElementById('heat-scroll');
    if (heat) heat.scrollLeft = heat.scrollWidth;
    document.querySelectorAll('.chips').forEach((row) => {
      const chip = row.querySelector('.chip.on');
      if (!chip) return;
      row.scrollLeft = Math.max(0, chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2);
    });
    syncClock();
    armTick();
  }

  function syncClock() {
    const parts = clockParts(state, now());
    const clock = document.getElementById('clock');
    if (clock) clock.textContent = parts.clock;
    const ringNum = document.getElementById('ring-num');
    if (ringNum) ringNum.textContent = String(parts.minutes);
    const line = document.getElementById('ring-line');
    if (line) line.textContent = parts.phrase;
    const arc = document.getElementById('ring-arc');
    if (arc) {
      arc.style.strokeDashoffset = parts.ring.offset.toFixed(3);
      arc.style.opacity = parts.ring.ratio > 0 ? '1' : '0';
    }
    const bannerClock = document.getElementById('banner-clock');
    if (bannerClock) bannerClock.textContent = parts.banner;
    document.title = parts.title;
  }

  function armTick() {
    clearInterval(tick);
    if (!state.timer?.runningSince) return;
    tick = setInterval(() => {
      if (maybeComplete()) return;
      syncClock();
    }, 250);
  }

  async function acquireWake() {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch {
      wakeLock = null;
    }
  }

  function releaseWake() {
    wakeLock?.release?.().catch(() => {});
    wakeLock = null;
  }

  function record(session, { auto = false } = {}) {
    const today = moscowDate(now());
    const goal = state.settings.dailyGoalMinutes * 60;
    const before = daySeconds(state.sessions, session.date);
    state.sessions.push(session);
    if (state.sessions.length > 5000) state.sessions = state.sessions.slice(-5000);
    const crossed = session.date === today && before < goal && before + session.seconds >= goal;
    persist();
    if (crossed) toast('Записал. На сегодня хватит.');
    else if (auto) toast('Время вышло — записал');
    else toast('Записал');
  }

  function stopTimer() {
    state.timer = null;
    state.draftNote = '';
    releaseWake();
  }

  function maybeComplete() {
    const timer = state.timer;
    if (!timer?.runningSince) return false;
    if (elapsedSeconds(timer, Date.now()) + 0.05 < timer.plannedSeconds) return false;
    const endedAt = timer.runningSince + (timer.plannedSeconds - timer.elapsedBefore) * 1000;
    const session = makeSession({
      subject: timer.subject,
      note: timer.note,
      seconds: timer.plannedSeconds,
      startedAt: timer.startedAt,
      endedAt,
      source: 'timer',
    });
    stopTimer();
    record(session, { auto: true });
    try { chime(); } catch { /* звук не обязателен */ }
    paint();
    return true;
  }


  /* ---------- план ---------- */

  function addPlanSubjects(incoming) {
    const names = new Set();
    for (const block of incoming.blocks || []) names.add(block.subject);
    const list = state.settings.subjects;
    const other = list.indexOf('Другое');
    for (const name of names) {
      if (list.includes(name) || list.length >= 24) continue;
      if (other >= 0) list.splice(list.indexOf('Другое'), 0, name);
      else list.push(name);
    }
  }

  /** Merge a plan into local data. Returns true when something changed. */
  function applyPlan(incoming, source) {
    const before = JSON.stringify([state.plan, state.settings.subjects]);
    state.plan = mergePlan(state.plan, state.planDone, incoming, source);
    addPlanSubjects(incoming);
    const changed = before !== JSON.stringify([state.plan, state.settings.subjects]);
    if (changed) persist();
    return changed;
  }

  async function syncSitePlan({ manual = false } = {}) {
    if (!manual && Date.now() - lastPlanFetch < 60000) return;
    lastPlanFetch = Date.now();
    try {
      const url = `${import.meta.env.BASE_URL}plan.json?t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('http');
      const incoming = normalizePlan(JSON.parse(await res.text()));
      const changed = applyPlan(incoming, 'site');
      if (changed) {
        if (!state.overlay) paint();
        toast('План обновился');
      } else if (manual) toast('План уже свежий');
    } catch {
      if (manual) toast('Не получилось загрузить план с сайта');
    }
  }

  function importPlanText(value, source) {
    try {
      const incoming = parsePlanText(value);
      const changed = applyPlan(incoming, source);
      const n = incoming.blocks ? incoming.blocks.length : 0;
      const e = incoming.exams ? incoming.exams.length : 0;
      toast(changed ? `План загружен: блоков ${n}, дат ${e}` : 'В плане ничего не изменилось');
      return true;
    } catch (error) {
      toast(error?.message === 'version' ? 'План из другой версии' : 'План не подошёл');
      return false;
    }
  }

  function importPlanFromHash() {
    const hash = window.location.hash;
    if (!hash.startsWith('#plan=')) return;
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch { /* не страшно */ }
    try {
      const json = planFromHash(hash);
      if (json) {
        importPlanText(json, 'import');
        state.tab = 'plan';
      }
    } catch {
      toast('Ссылка с планом не подошла');
    }
  }

  function togglePlanBlock(id) {
    const block = state.plan.blocks.find((b) => b.id === id);
    if (!block) return;
    const sessionId = `plan:${id}`.slice(0, 80);
    if (state.planDone[id]) {
      delete state.planDone[id];
      state.sessions = state.sessions.filter((s) => s.id !== sessionId);
      persist();
      toast('Отметку снял');
      paint();
      return;
    }
    const today = moscowDate(now());
    state.planDone[id] = today;
    const seconds = block.minutes * 60;
    const session = makeSession({
      subject: block.subject,
      note: block.task,
      seconds,
      startedAt: Date.now() - seconds * 1000,
      endedAt: Date.now(),
      date: today,
      source: 'manual',
    });
    session.id = sessionId;
    state.sessions = state.sessions.filter((s) => s.id !== sessionId);
    record(session);
    paint();
  }

  function startTimer() {
    if (state.timer) return;
    primeAudio();
    const subject = selected();
    state.timer = {
      subject,
      note: state.draftNote,
      plannedSeconds: state.settings.timerMinutes * 60,
      elapsedBefore: 0,
      runningSince: Date.now(),
      startedAt: Date.now(),
    };
    persist();
    acquireWake();
    paint();
  }

  function pauseTimer() {
    if (!state.timer?.runningSince) return;
    state.timer.elapsedBefore = elapsedSeconds(state.timer);
    state.timer.runningSince = null;
    releaseWake();
    persist();
    paint();
  }

  function resumeTimer() {
    if (!state.timer || state.timer.runningSince) return;
    primeAudio();
    state.timer.runningSince = Date.now();
    persist();
    acquireWake();
    paint();
  }

  function finishTimer() {
    const timer = state.timer;
    if (!timer) return;
    const seconds = Math.round(elapsedSeconds(timer));
    if (seconds < MIN_SAVE_SECONDS) {
      stopTimer();
      persist();
      toast('Слишком коротко, не стал сохранять');
      paint();
      return;
    }
    const session = makeSession({
      subject: timer.subject,
      note: timer.note,
      seconds,
      startedAt: timer.startedAt,
      endedAt: Date.now(),
      source: 'timer',
    });
    stopTimer();
    record(session);
    paint();
  }

  function discardTimer() {
    stopTimer();
    persist();
    state.overlay = null;
    paint();
  }

  function setNote(value) {
    const text = value.slice(0, 140);
    if (state.timer) state.timer.note = text;
    else state.draftNote = text;
    persist();
  }

  function uniqueSubjectName() {
    const base = 'Новый';
    if (!state.settings.subjects.includes(base)) return base;
    let index = 2;
    while (state.settings.subjects.includes(`${base} ${index}`)) index += 1;
    return `${base} ${index}`;
  }

  function downloadExport() {
    const payload = exportPayload(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pomalu-${moscowDate(now())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyImport(backup) {
    state.settings = backup.settings;
    state.sessions = backup.sessions;
    if (backup.plan) {
      state.plan = backup.plan;
      state.planDone = backup.planDone;
    }
    state.timer = null;
    state.draftSubject = backup.settings.subjects[0];
    state.draftNote = '';
    state.overlay = null;
    state.tab = 'today';
    releaseWake();
    persist();
    toast('Данные загружены');
    paint();
  }

  function clearAll() {
    const fresh = freshState();
    state.settings = fresh.settings;
    state.sessions = [];
    state.plan = fresh.plan;
    state.planDone = {};
    state.timer = null;
    state.draftSubject = fresh.draftSubject;
    state.draftNote = '';
    state.overlay = null;
    state.tab = 'today';
    releaseWake();
    persist();
    toast('Данные удалены');
    paint();
  }

  function onFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ''));
        const backup = parseBackup(data);
        backup.plan = data.plan ? loadPlan(data.plan) : null;
        backup.planDone = data.plan ? loadPlanDone(data.planDone) : null;
        state.overlay = { type: 'import', backup };
        paint();
      } catch (error) {
        toast(error?.message === 'version' ? 'Файл из другой версии' : 'Файл не подошёл');
      }
    };
    reader.onerror = () => toast('Файл не подошёл');
    reader.readAsText(file);
  }

  function saveManual() {
    const overlay = state.overlay;
    if (!overlay || overlay.type !== 'manual') return;
    const minutes = Math.round(Number(overlay.minutes));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      toast('Нужны минуты от 1 до 600');
      return;
    }
    const today = moscowDate(now());
    const date = isValidDate(overlay.date) && overlay.date <= today ? overlay.date : today;
    const seconds = minutes * 60;
    const endedAt = date === today ? Date.now() : moscowDateTime(date, '12:00:00').getTime();
    const session = makeSession({
      subject: overlay.subject,
      note: overlay.note,
      seconds,
      startedAt: endedAt - seconds * 1000,
      endedAt,
      date,
      source: 'manual',
    });
    state.draftSubject = overlay.subject;
    state.overlay = null;
    record(session);
    paint();
  }

  function onClick(event) {
    const el = event.target.closest('[data-action]');
    if (!el) return;
    if (el.dataset.action === 'close-overlay' && event.target.closest('.sheet')) return;
    const action = el.dataset.action;
    if (action === 'go') {
      state.tab = el.dataset.tab;
      paint();
      return;
    }
    if (action === 'pick-subject') {
      const name = el.dataset.subject;
      if (state.timer) state.timer.subject = name;
      else state.draftSubject = name;
      persist();
      paint();
      return;
    }
    if (action === 'pick-manual' && state.overlay?.type === 'manual') {
      state.overlay.subject = el.dataset.subject;
      paint();
      return;
    }
    if (action === 'step-timer') {
      state.settings.timerMinutes = clamp(state.settings.timerMinutes + Number(el.dataset.delta), 5, 180);
      persist();
      paint();
      return;
    }
    if (action === 'step-goal') {
      state.settings.dailyGoalMinutes = clamp(state.settings.dailyGoalMinutes + Number(el.dataset.delta), 5, 240);
      persist();
      paint();
      return;
    }
    if (action === 'start') return startTimer();
    if (action === 'pause') return pauseTimer();
    if (action === 'resume') return resumeTimer();
    if (action === 'finish') return finishTimer();
    if (action === 'ask-reset') {
      if (!state.timer) return;
      if (Math.round(elapsedSeconds(state.timer)) < MIN_SAVE_SECONDS) {
        discardTimer();
        return;
      }
      state.overlay = { type: 'reset' };
      paint();
      return;
    }
    if (action === 'confirm-reset') return discardTimer();
    if (action === 'open-manual') {
      const today = moscowDate(now());
      state.overlay = {
        type: 'manual',
        subject: selected(),
        minutes: state.settings.timerMinutes,
        note: '',
        date: today,
      };
      paint();
      const input = document.getElementById('manual-minutes');
      input?.focus();
      input?.select();
      return;
    }
    if (action === 'manual-step' && state.overlay?.type === 'manual') {
      const current = Math.round(Number(state.overlay.minutes)) || 0;
      state.overlay.minutes = clamp(current + Number(el.dataset.delta), 1, 600);
      paint();
      return;
    }
    if (action === 'save-manual') return saveManual();
    if (action === 'close-overlay') {
      state.overlay = null;
      paint();
      return;
    }
    if (action === 'ask-delete') {
      state.overlay = { type: 'delete', id: el.dataset.id };
      paint();
      return;
    }
    if (action === 'confirm-delete' && state.overlay?.type === 'delete') {
      state.sessions = state.sessions.filter((session) => session.id !== state.overlay.id);
      state.overlay = null;
      persist();
      toast('Удалил');
      paint();
      return;
    }
    if (action === 'add-subject') {
      if (state.settings.subjects.length >= 24) {
        toast('Слишком много предметов');
        return;
      }
      const name = uniqueSubjectName();
      state.settings.subjects.push(name);
      persist();
      paint();
      const input = document.getElementById(`subject-${state.settings.subjects.length - 1}`);
      input?.focus();
      input?.select();
      return;
    }
    if (action === 'remove-subject') {
      if (state.settings.subjects.length <= 1) {
        toast('Нужен хотя бы один предмет');
        return;
      }
      const index = Number(el.dataset.index);
      const [removed] = state.settings.subjects.splice(index, 1);
      if (state.draftSubject === removed) state.draftSubject = state.settings.subjects[0];
      persist();
      paint();
      return;
    }
    if (action === 'plan-toggle') return togglePlanBlock(el.dataset.id);
    if (action === 'plan-past') {
      state.planPast = !state.planPast;
      paint();
      return;
    }
    if (action === 'plan-exams') {
      state.planAllExams = !state.planAllExams;
      paint();
      return;
    }
    if (action === 'plan-sync') return syncSitePlan({ manual: true });
    if (action === 'open-plan-import') {
      state.overlay = { type: 'plan-import', text: '' };
      paint();
      document.getElementById('plan-text')?.focus();
      return;
    }
    if (action === 'confirm-plan-import' && state.overlay?.type === 'plan-import') {
      const value = document.getElementById('plan-text')?.value ?? state.overlay.text ?? '';
      if (importPlanText(value, 'import')) {
        state.overlay = null;
        state.tab = 'plan';
        paint();
      }
      return;
    }
    if (action === 'ask-clear-plan') {
      state.overlay = { type: 'clear-plan' };
      paint();
      return;
    }
    if (action === 'confirm-clear-plan') {
      state.plan = { title: '', blocks: [], exams: [] };
      state.overlay = null;
      persist();
      toast('План убран');
      paint();
      return;
    }
    if (action === 'export') return downloadExport();
    if (action === 'pick-import') {
      const input = document.getElementById('import-file');
      input.value = '';
      input.click();
      return;
    }
    if (action === 'confirm-import' && state.overlay?.type === 'import') {
      applyImport(state.overlay.backup);
      return;
    }
    if (action === 'ask-clear') {
      state.overlay = { type: 'clear' };
      paint();
      return;
    }
    if (action === 'confirm-clear') return clearAll();
  }

  function onInput(event) {
    const el = event.target;
    if (el.id === 'note') {
      setNote(el.value);
      return;
    }
    if (el.dataset.field === 'subject') {
      const index = Number(el.dataset.index);
      state.settings.subjects[index] = el.value.slice(0, 40);
      persist();
      return;
    }
    if (el.id === 'plan-text' && state.overlay?.type === 'plan-import') {
      state.overlay.text = el.value;
      return;
    }
    if (state.overlay?.type !== 'manual') return;
    if (el.id === 'manual-minutes') {
      state.overlay.minutes = el.value === '' ? '' : Number(el.value);
      return;
    }
    if (el.id === 'manual-note') state.overlay.note = el.value.slice(0, 140);
    if (el.id === 'manual-date') state.overlay.date = el.value;
  }

  function onBlur(event) {
    const el = event.target;
    if (el.dataset.field !== 'subject') return;
    const index = Number(el.dataset.index);
    const origin = el.dataset.origin || state.settings.subjects[index] || '';
    const value = el.value.trim().slice(0, 40);
    const duplicate = state.settings.subjects.some((name, i) => i !== index && name.trim() === value);
    if (!value || duplicate) {
      state.settings.subjects[index] = origin;
      el.value = origin;
      toast(duplicate ? 'Такой предмет уже есть' : 'Пустое имя не оставлю');
      persist();
      return;
    }
    if (state.draftSubject === origin) state.draftSubject = value;
    if (state.timer && state.timer.subject === origin) state.timer.subject = value;
    state.settings.subjects[index] = value;
    el.dataset.origin = value;
    el.value = value;
    persist();
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.overlay) {
      state.overlay = null;
      paint();
    }
  }

  function onVisibility() {
    if (document.visibilityState !== 'visible') return;
    syncSitePlan();
    if (maybeComplete()) return;
    syncClock();
    if (state.timer?.runningSince) acquireWake();
  }

  function start() {
    standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    root.innerHTML = `
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
      <main id="main" class="main"></main>
      <div id="banner" class="banner"></div>
      <nav id="tabs" class="tabs"></nav>
      <div id="overlay"></div>
      <input id="import-file" type="file" accept="application/json,.json" hidden>
    `;
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
    root.addEventListener('focusout', onBlur);
    document.getElementById('import-file').addEventListener('change', () => {
      const file = document.getElementById('import-file').files?.[0];
      if (file) onFile(file);
    });
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', (event) => {
      if (event.key && event.key !== 'pomalu.v1') return;
      const next = loadState();
      state.settings = next.settings;
      state.sessions = next.sessions;
      state.timer = next.timer;
      state.draftSubject = next.draftSubject;
      state.draftNote = next.draftNote;
      state.plan = next.plan;
      state.planDone = next.planDone;
      paint();
    });
    importPlanFromHash();
    window.addEventListener('hashchange', () => {
      importPlanFromHash();
      paint();
    });
    syncSitePlan();
    if (maybeComplete()) return;
    paint();
    if (state.timer?.runningSince) acquireWake();
  }

  return { start, state };
}

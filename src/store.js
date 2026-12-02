import { emptyPlan, loadPlan, loadPlanDone } from './plan.js';
import { defaultSettings, normalizeSession, normalizeSettings, normalizeTimer } from './logic.js';

const KEY = 'pomalu.v1';

export function loadState() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return freshState();
  const settings = normalizeSettings(raw.settings);
  let draftSubject = typeof raw.draftSubject === 'string' ? raw.draftSubject.trim() : '';
  if (!settings.subjects.includes(draftSubject)) draftSubject = settings.subjects[0];
  return {
    settings,
    sessions: Array.isArray(raw.sessions)
      ? raw.sessions.map(normalizeSession).filter(Boolean).slice(-5000)
      : [],
    timer: normalizeTimer(raw.timer),
    draftSubject,
    draftNote: typeof raw.draftNote === 'string' ? raw.draftNote.slice(0, 140) : '',
    plan: loadPlan(raw.plan),
    planDone: loadPlanDone(raw.planDone),
  };
}

export function freshState() {
  const settings = defaultSettings();
  return {
    settings,
    sessions: [],
    timer: null,
    draftSubject: settings.subjects[0],
    draftNote: '',
    plan: emptyPlan(),
    planDone: {},
  };
}

export function saveState(state) {
  const payload = {
    version: 1,
    settings: state.settings,
    sessions: state.sessions.slice(-5000),
    timer: state.timer,
    draftSubject: state.draftSubject,
    draftNote: state.draftNote,
    plan: state.plan,
    planDone: state.planDone,
  };
  localStorage.setItem(KEY, JSON.stringify(payload));
}

export function exportPayload(state, exportedAt = new Date().toISOString()) {
  return {
    app: 'pomalu',
    version: 1,
    exportedAt,
    settings: state.settings,
    sessions: state.sessions,
    plan: state.plan,
    planDone: state.planDone,
  };
}

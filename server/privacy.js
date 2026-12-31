'use strict';
// Privacy rules: which sessions are followed, which show presence only, and what reaches the browser.
const { matchProject, displayName } = require('./employees');

// Generic wording used when content must not be shown.
const GENERIC = {
  think: 'Started a task', plan: 'Planning', read: 'Reading code', web: 'Researching online', edit: 'Editing a file',
  run: 'Running a command', react: 'A command failed', ask: 'Needs your attention', done: 'Finished', idle: 'Idle'
};

// 'excluded': not followed at all. 'confidential': presence only, content is dropped on arrival. 'visible': normal.
function classify(cfg, s, employee) {
  const src = cfg.sources;
  if (src.excludeSessions.includes(s.key)) return 'excluded';
  const known = !!(s.cwd || s.project);
  if (known && src.include.length && !src.include.some(p => matchProject(p, s))) return 'excluded';
  if (known && src.exclude.some(p => matchProject(p, s))) return 'excluded';
  if (employee && employee.confidential) return 'confidential';
  if (known && src.confidential.some(p => matchProject(p, s))) return 'confidential';
  return 'visible';
}

// Applied when an event arrives for a confidential session: keep only the kind and time.
function stripContent(ev) {
  return { kind: ev.kind, ts: ev.ts, label: GENERIC[ev.kind] || 'Activity', progress: !!ev.progress };
}

// Applied to everything sent to the browser while privacy mode is on.
function redactLabel(kind, label, privacyOn) {
  return privacyOn ? (GENERIC[kind] || 'Activity') : label;
}

// Text for operating-system notifications: never includes prompts, commands or file names.
function notificationText(employee, request) {
  const who = employee ? displayName(employee) : 'An unassigned session';
  return {
    title: request.answerable ? `${who} needs your approval` : `${who} needs your attention`,
    body: 'Open Agent Office to review it.'
  };
}

module.exports = { GENERIC, classify, stripContent, redactLabel, notificationText };

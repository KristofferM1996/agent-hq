'use strict';
// Privacy rules: which sessions are followed, which show presence only, and what reaches the browser.
const { matchProject, displayName, resolveRule } = require('./employees');
const { base } = require('./parsers/util');

// Generic wording used when content must not be shown.
const GENERIC = {
  think: 'Started a task', plan: 'Planning', read: 'Reading code', web: 'Researching online', edit: 'Editing a file',
  run: 'Running a command', react: 'A command failed', ask: 'Needs your attention', done: 'Finished', idle: 'Idle'
};

// Every folder the session has worked in, as { cwd, project }. Its name alone if that is all we know.
function placesOf(s) {
  const out = [...(s.folders || [])].map(cwd => ({ cwd, project: base(cwd) }));
  if (s.cwd || s.project) out.push({ cwd: s.cwd, project: s.project });
  return out;
}
// Rules that hide something also match a folder name further up, so "client-x" covers C:\code\client-x\docs.
function hides(pattern, place) {
  if (matchProject(pattern, place)) return true;
  return !/[\\/]/.test(pattern) && String(place.cwd || '').split(/[\\/]+/).some(name => name && !/^[a-z]:$/i.test(name) && matchProject(pattern, { project: name }));
}

// 'excluded': not followed at all. 'confidential': presence only, content is dropped on arrival. 'visible': normal.
// 'unverified': the folder isn't known yet and there are project rules, so nothing is shown until they can be checked.
function classify(cfg, s, employee) {
  const src = cfg.sources, places = placesOf(s);
  if (src.excludeSessions.includes(s.key)) return 'excluded';
  if (places.some(p => src.exclude.some(x => hides(x, p)))) return 'excluded';
  if (places.length && src.include.length && !places.some(p => src.include.some(x => matchProject(x, p)))) return 'excluded';
  if (employee && employee.confidential) return 'confidential';
  // Work in a confidential agent's project stays confidential, also when the session started somewhere else.
  const own = resolveRule(cfg, s), conf = new Set(cfg.employees.filter(e => e.confidential).map(e => e.id));
  if (!(own && own.sessionId) && places.some(p => { const r = resolveRule(cfg, { provider: s.provider, ...p }); return r && conf.has(r.employeeId); })) return 'confidential';
  if (places.some(p => src.confidential.some(x => hides(x, p)))) return 'confidential';
  if (!places.length && hasProjectRules(cfg)) return 'unverified';
  return 'visible';
}
// Is there any rule that could hide a session once its folder is known?
function hasProjectRules(cfg) {
  const conf = new Set(cfg.employees.filter(e => e.confidential).map(e => e.id)), src = cfg.sources;
  return !!(src.include.length || src.exclude.length || src.confidential.length || cfg.assignments.some(r => r.project && conf.has(r.employeeId)));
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

module.exports = { GENERIC, classify, placesOf, stripContent, redactLabel, notificationText };

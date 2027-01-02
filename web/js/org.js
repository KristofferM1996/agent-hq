// Team model for Agent Office, shared by the browser and the Node connector.
// Agent registry: permanent identities, separate from providers, models and sessions.
// Sessions are linked to agents only by explicit assignment rules (a session, or a project).
// A rule that names only a provider is rejected: identity is never guessed from the AI provider.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HQOrg = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const PROVIDERS = { 'claude-code': 'Claude Code', 'codex': 'Codex', 'antigravity': 'Google Antigravity', 'chatgpt': 'ChatGPT', 'other': 'Other' };

const DESKS = 5;
const HAIR_STYLES = ['short', 'crop', 'bun', 'long'];
const ID_RE = /^[a-z][a-z0-9-]{0,19}$/;
// Settings and history saved before 2.1.3 used numbered IDs (letters, a dash, then digits). They are converted when read.
// They were written in capitals, which an ID made today never is, so an agent called dev-001 keeps its ID.
const OLD_ID_RE = /^[A-Z]{1,6}-(\d{3,5})$/;
const OLD_IDS = ['founder', 'chatgpt', 'claude-code', 'codex', 'antigravity'];
function cleanId(v) {
  const id = str(v, 20).trim(), old = OLD_ID_RE.exec(id);
  return old ? OLD_IDS[+old[1]] || 'employee-' + (+old[1]) : id.toLowerCase();
}
const HEX_RE = /^#[0-9a-f]{6}$/i;

// Until the user chooses names, each agent is called after the AI tool they use. Names are labels only:
// sessions are still linked to agents by assignment rules, never by provider.
const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  employees: [
    { id: 'founder', name: 'You', role: 'Reviews and approves', founder: true, provider: '', model: '', assignment: '', desk: null, confidential: false,
      appearance: { suit: '#2a2d33', tie: '#4fc1c6', hair: '#2b211c', hairStyle: 'short', skin: '#dcae8c', beard: false, glasses: false, skirt: false } },
    { id: 'chatgpt', name: 'ChatGPT', role: 'Advisor', provider: 'chatgpt', model: '', assignment: '', desk: 2, confidential: true,
      appearance: { suit: '#6b7283', tie: '#10a37f', hair: '#8f3f24', hairStyle: 'long', skin: '#f1d0b2', beard: false, glasses: false, skirt: false } },
    { id: 'claude-code', name: 'Claude Code', role: 'Software Engineer', provider: 'claude-code', model: '', assignment: '', desk: 0, confidential: false,
      appearance: { suit: '#4a3f38', tie: '#e07a52', hair: '#5a3a24', hairStyle: 'short', skin: '#e9b994', beard: true, glasses: false, skirt: false } },
    { id: 'codex', name: 'Codex', role: 'Quality & Reliability Engineer', provider: 'codex', model: '', assignment: '', desk: 1, confidential: false,
      appearance: { suit: '#16171b', tie: '#c9cfdb', hair: '#c9cbd2', hairStyle: 'crop', skin: '#c28a5e', beard: false, glasses: true, skirt: false } },
    { id: 'antigravity', name: 'Antigravity', role: 'Product Researcher', provider: 'antigravity', model: '', assignment: '', desk: 3, confidential: false,
      appearance: { suit: '#22346b', tie: '#79a2ff', hair: '#1b1718', hairStyle: 'bun', skin: '#8a5a3b', beard: false, glasses: false, skirt: true } }
  ],
  assignments: [],
  privacy: { mode: false, hideProjects: false },
  sources: { include: [], exclude: [], confidential: [], excludeSessions: [] },
  retentionDays: 7,
  decisionLogDays: 90,
  approveFromOffice: false
});

const clone = v => JSON.parse(JSON.stringify(v));
const displayName = e => (e && (e.name || '').trim()) || (e && e.role) || (e && e.id) || 'Unassigned';
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const list = (v, max = 50) => (Array.isArray(v) ? v : []).map(x => str(x, 300).trim()).filter(Boolean).slice(0, max);

// Fill gaps with defaults and trim values, so a hand-edited or old config still loads.
function normalize(input) {
  const c = input && typeof input === 'object' ? input : {};
  const out = clone(DEFAULT_CONFIG);
  if (Array.isArray(c.employees)) {
    out.employees = c.employees.filter(e => e && typeof e === 'object').map(e => {
      const a = e.appearance && typeof e.appearance === 'object' ? e.appearance : {};
      const d = DEFAULT_CONFIG.employees[1].appearance;
      return {
        id: cleanId(e.id), name: str(e.name, 40).trim(), role: str(e.role, 60).trim(),
        founder: !!e.founder, provider: str(e.provider, 30), model: str(e.model, 80).trim(), assignment: str(e.assignment, 200).trim(),
        desk: e.founder ? null : (Number.isInteger(e.desk) ? e.desk : null), confidential: !!e.confidential,
        appearance: {
          suit: HEX_RE.test(a.suit) ? a.suit : d.suit, tie: HEX_RE.test(a.tie) ? a.tie : d.tie, hair: HEX_RE.test(a.hair) ? a.hair : d.hair,
          hairStyle: HAIR_STYLES.includes(a.hairStyle) ? a.hairStyle : 'short', skin: HEX_RE.test(a.skin) ? a.skin : d.skin,
          beard: !!a.beard, glasses: !!a.glasses, skirt: !!a.skirt
        }
      };
    });
  }
  if (Array.isArray(c.assignments)) out.assignments = c.assignments.filter(r => r && typeof r === 'object').map(r => ({
    employeeId: cleanId(r.employeeId), sessionId: str(r.sessionId, 200).trim(), project: str(r.project, 300).trim(), provider: str(r.provider, 30).trim()
  }));
  if (c.privacy && typeof c.privacy === 'object') out.privacy = { mode: !!c.privacy.mode, hideProjects: !!c.privacy.hideProjects };
  if (c.sources && typeof c.sources === 'object') out.sources = { include: list(c.sources.include), exclude: list(c.sources.exclude), confidential: list(c.sources.confidential), excludeSessions: list(c.sources.excludeSessions, 500) };
  if (Number.isInteger(c.retentionDays)) out.retentionDays = c.retentionDays;
  if (Number.isInteger(c.decisionLogDays)) out.decisionLogDays = c.decisionLogDays;
  out.approveFromOffice = !!c.approveFromOffice;
  return out;
}

function validate(cfg) {
  const errors = [];
  const ids = new Set(), desks = new Map(), byId = new Map(cfg.employees.map(e => [e.id, e]));
  const who = e => displayName(e);
  let founders = 0;
  for (const e of cfg.employees) {
    if (!ID_RE.test(e.id)) errors.push(`"${e.id || '(empty)'}" is not a valid internal ID for ${who(e)}. Use lowercase letters, numbers and dashes, like employee-5.`);
    if (ids.has(e.id)) errors.push(`The internal ID ${e.id} is used twice (${who(byId.get(e.id))}).`);
    ids.add(e.id);
    if (!e.role && !e.name) errors.push(`The agent with internal ID ${e.id} needs a name or a role.`);
    if (e.provider && !PROVIDERS[e.provider]) errors.push(`${who(e)} has an unknown provider "${e.provider}".`);
    if (e.founder) { founders++; continue; }
    if (e.desk == null) continue;
    if (!(e.desk >= 0 && e.desk < DESKS)) errors.push(`${who(e)} has desk ${e.desk + 1}, but the office has desks 1 to ${DESKS}.`);
    else if (desks.has(e.desk)) errors.push(`Desk ${e.desk + 1} is given to both ${desks.get(e.desk)} and ${who(e)}.`);
    else desks.set(e.desk, who(e));
  }
  if (founders !== 1) errors.push('There must be exactly one person marked as you.');
  for (const r of cfg.assignments) {
    if (!r.employeeId && r.sessionId) continue;                 // "leave this session unassigned"
    if (!ids.has(r.employeeId)) errors.push(`An assignment rule points to "${r.employeeId}", who isn't in the agent list.`);
    if (!r.sessionId && !r.project) errors.push(`The assignment rule for ${byId.has(r.employeeId) ? who(byId.get(r.employeeId)) : r.employeeId} must name a session or a project. A provider alone isn't enough to identify an agent.`);
    if (r.provider && !PROVIDERS[r.provider]) errors.push(`An assignment rule has an unknown provider "${r.provider}".`);
  }
  if (!(cfg.retentionDays >= 1 && cfg.retentionDays <= 365)) errors.push('History retention must be between 1 and 365 days.');
  if (!(cfg.decisionLogDays >= 1 && cfg.decisionLogDays <= 3650)) errors.push('The decision log must be kept for 1 to 3650 days.');
  return errors;
}

// Project patterns: a folder name ("shop-api"), a path prefix ("C:\\code\\demo"), or either with * wildcards.
function normPath(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }
function matchProject(pattern, s) {
  const p = normPath(pattern).trim();
  if (!p) return false;
  const cwd = normPath(s.cwd), name = normPath(s.project);
  const re = p.includes('*') ? new RegExp('^' + p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$') : null;
  if (p.includes('/')) return re ? re.test(cwd) : (cwd === p || cwd.startsWith(p + '/'));
  return re ? re.test(name) : name === p;
}

// Session rules come first. A project rule is checked against the folder the session started in, then the others it has used.
// A session rule without an agent means "leave this one unassigned", even if a project rule matches.
function resolveRule(cfg, s) {
  const ok = r => (!r.provider || r.provider === s.provider);
  for (const r of cfg.assignments) if (r.sessionId && r.sessionId === s.sessionId && ok(r)) return r;
  const places = [{ cwd: s.cwd, project: s.project || s.appLabel }];
  for (const cwd of s.folders || []) if (cwd !== s.cwd) places.push({ cwd, project: normPath(cwd).split('/').pop() });
  for (const p of places) for (const r of cfg.assignments) if (!r.sessionId && r.project && ok(r) && matchProject(r.project, p)) return r;
  return null;
}
function resolveEmployee(cfg, s) { const r = resolveRule(cfg, s); return (r && r.employeeId) || null; }

// Change who a session, or its whole project, belongs to. Returns the new list of rules.
// employeeId '' leaves it with nobody. A project rule goes in just before the one it replaces, so it takes effect.
function assign(cfg, s, employeeId, scope) {
  const sameProvider = r => !r.provider || r.provider === s.provider;
  const next = { ...cfg, assignments: cfg.assignments.filter(r => !(r.sessionId === s.sessionId && sameProvider(r))) };
  const old = resolveRule(next, s);
  if (!employeeId) { if (old) next.assignments.push({ employeeId: '', sessionId: s.sessionId, provider: s.provider, project: '' }); return next.assignments; }
  if (scope !== 'project') { next.assignments.push({ employeeId, sessionId: s.sessionId, provider: s.provider, project: '' }); return next.assignments; }
  const rule = { employeeId, project: s.cwd || s.project, provider: s.provider, sessionId: '' };
  const at = old ? next.assignments.indexOf(old) : next.assignments.length;
  next.assignments.splice(at, 0, rule);
  return next.assignments.filter(r => r === rule || r.sessionId || r.provider !== rule.provider || normPath(r.project) !== normPath(rule.project));
}

return { cleanId, PROVIDERS, DESKS, HAIR_STYLES, DEFAULT_CONFIG, normalize, validate, resolveEmployee, resolveRule, assign, matchProject, displayName, clone };
});

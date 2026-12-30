'use strict';
// Multi-session store. Every session (one provider conversation) keeps its own activity, time, project,
// model, history, files and requests. Events from one session never change another session.
const { EventEmitter } = require('events');
const HQStatus = require('../web/js/status');
const { classify, stripContent } = require('./privacy');
const { resolveEmployee } = require('./employees');

const MAX_EVENTS = 80, MAX_FILES = 40;

class SessionStore extends EventEmitter {
  constructor({ getConfig, approvals, clock = Date.now, freshMs = 6 * 3600e3 }) {
    super();
    this.getConfig = getConfig; this.approvals = approvals; this.clock = clock; this.freshMs = freshMs;
    this.sessions = new Map();
  }
  static key(provider, sessionId) { return `${provider}:${sessionId}`; }

  ensure({ provider, sessionId, appLabel }) {
    const key = SessionStore.key(provider, sessionId);
    let s = this.sessions.get(key);
    if (!s) {
      s = {
        key, provider, sessionId: String(sessionId), appLabel: appLabel || '', cwd: '', project: appLabel || '', observedModel: '',
        employeeId: null, visibility: 'visible', kind: '', label: '', ts: 0, lastTs: 0, failure: false,
        task: '', command: '', events: [], files: new Map(), completions: 0, failures: 0, helpers: 0
      };
      this.sessions.set(key, s);
      this.resolve(s);
    }
    return s;
  }

  // Update what the logs tell us about the session (folder, model) and re-check agent and privacy.
  meta(s, { cwd, project, model }) {
    let changed = false;
    if (cwd && cwd !== s.cwd) { s.cwd = cwd; changed = true; }
    if (project && project !== s.project) { s.project = project; changed = true; }
    if (model && model !== s.observedModel) { s.observedModel = model; }
    if (changed) this.resolve(s);
  }

  resolve(s) {
    const cfg = this.getConfig();
    s.employeeId = resolveEmployee(cfg, s);
    const emp = cfg.employees.find(e => e.id === s.employeeId);
    const vis = classify(cfg, s, emp);
    if (vis !== s.visibility) {
      s.visibility = vis;
      if (vis !== 'visible') this._forget(s);   // drop anything collected before the rule applied
    }
  }
  _forget(s) {
    s.task = ''; s.command = ''; s.files.clear();
    s.events = s.events.map(e => ({ ts: e.ts, kind: e.kind, label: stripContent(e).label }));
    if (s.visibility === 'excluded') { s.events = []; s.label = ''; s.kind = ''; }
    else s.label = stripContent({ kind: s.kind }).label;
  }
  reassignAll() { for (const s of this.sessions.values()) this.resolve(s); this.emit('change'); }

  ingest(s, events, { catchUp = false } = {}) {
    if (s.visibility === 'excluded' || !events.length) return;
    let touched = false;
    for (const raw of events) {
      const ev = s.visibility === 'confidential' ? stripContent(raw) : raw;
      s.lastTs = Math.max(s.lastTs, ev.ts);
      if (ev.kind === 'progress') { this.approvals.progress(s.key, ev.ts); touched = true; continue; }
      if (ev.kind === 'sub-start' || ev.kind === 'sub-stop') {
        s.helpers = Math.max(0, s.helpers + (ev.kind === 'sub-start' ? 1 : -1));
        this._event(s, ev); touched = true;
        if (!catchUp) this.emit('helper', s, ev);
        continue;
      }
      if (ev.ts < s.ts) { this._event(s, ev); continue; }       // an older line: history only, never moves the state back
      s.kind = ev.kind; s.label = ev.label; s.ts = ev.ts;
      s.failure = ev.kind === 'react';
      if (ev.kind === 'react') s.failures++;
      if (ev.kind === 'done') { s.completions++; s.helpers = 0; }
      if (ev.kind === 'think') { if (ev.detail) s.task = ev.detail; this.approvals.progress(s.key, ev.ts); }
      if (ev.kind === 'done') this.approvals.progress(s.key, ev.ts);
      if (ev.kind === 'run' && ev.detail) s.command = ev.detail;
      if (ev.file && s.visibility === 'visible') { s.files.delete(ev.file); s.files.set(ev.file, { op: ev.op || 'read', ts: ev.ts }); if (s.files.size > MAX_FILES) s.files.delete(s.files.keys().next().value); }
      if (ev.kind === 'ask' && !catchUp) this.approvals.notice(s, s.employeeId, ev.label);
      this._event(s, ev);
      touched = true;
    }
    if (touched) this.emit('change', s);
  }
  _event(s, ev) {
    s.events.push({ ts: ev.ts, kind: ev.kind, label: ev.label });
    if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
  }

  // Activity reported directly by a provider hook (not from the log), e.g. a permission request.
  setActivity(s, kind, label, ts = this.clock()) {
    this.ingest(s, [{ kind, label, ts }]);
  }

  status(s, now = this.clock()) {
    return HQStatus.sessionStatus({ kind: s.kind, label: s.label, ts: s.ts, failure: s.failure, pending: this.approvals.openCount(s.key) }, now);
  }
  forEmployee(id) { return [...this.sessions.values()].filter(s => s.employeeId === id && s.visibility !== 'excluded'); }
  employeeStatus(id, now = this.clock()) { return HQStatus.combine(this.forEmployee(id).map(s => this.status(s, now))); }
  unassigned() { return [...this.sessions.values()].filter(s => !s.employeeId && s.visibility !== 'excluded'); }

  // Forget sessions that went quiet hours ago and have nothing open.
  prune(now = this.clock()) {
    let removed = 0;
    for (const [k, s] of this.sessions) if (now - Math.max(s.lastTs, s.ts) > this.freshMs && !this.approvals.openCount(k)) { this.sessions.delete(k); removed++; }
    if (removed) this.emit('change');
    return removed;
  }
  remove(key) { const ok = this.sessions.delete(key); if (ok) this.emit('change'); return ok; }
}

module.exports = { SessionStore };

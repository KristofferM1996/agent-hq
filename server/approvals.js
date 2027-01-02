'use strict';
// Your queue of requests that need attention.
// - "pending": Claude Code is waiting for an answer from Agent Office (only when approvals from the office are on)
// - "notified": the agent needs attention, but the answer is given in the provider's own window
// Final states: approved, denied (delivered to the provider's hook), expired, failed, answered-in-provider.
// Every decision must name the request, its session and a hash of the exact command, and is accepted once.
const crypto = require('crypto');
const { EventEmitter } = require('events');

const OPEN = new Set(['pending', 'notified']);

function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const commandHash = (tool, input) => crypto.createHash('sha256').update(String(tool) + '\n' + stable(input)).digest('hex');

class ApprovalQueue extends EventEmitter {
  constructor({ clock = Date.now, ttlMs = 100e3, keep = 200 } = {}) {
    super();
    this.clock = clock; this.ttlMs = ttlMs; this.keep = keep;
    this.items = new Map();      // id -> request (insertion order = age)
    this.waiters = new Map();    // id -> { res, timer }
  }
  _base(session, employeeId, extra) {
    const now = this.clock();
    return {
      id: crypto.randomBytes(16).toString('hex'), sessionKey: session.key, sessionId: session.sessionId, provider: session.provider,
      employeeId: employeeId || null, project: session.project || '', cwd: session.cwd || '', createdAt: now,
      decidedAt: null, deliveredAt: null, confirmedAt: null, closedAt: null, decision: null, note: '',
      // Confidentiality belongs to the request itself, so it still holds after the session is forgotten.
      confidential: !!session.visibility && session.visibility !== 'visible', revealed: false, cleared: false, ...extra
    };
  }
  _add(req) {
    this.items.set(req.id, req);
    while (this.items.size > this.keep) {
      const oldest = [...this.items.values()].find(r => !OPEN.has(r.state));
      if (!oldest) break;
      this.items.delete(oldest.id);
    }
    this.emit('new', req); this.emit('change', req);
    return req;
  }
  _close(req, state, note) {
    req.state = state; req.closedAt = this.clock(); if (note) req.note = note;
    const w = this.waiters.get(req.id);
    if (w) { clearTimeout(w.timer); this.waiters.delete(req.id); }
    this._clear(req);
    this.emit('change', req);
  }

  // The content of a confidential request is kept only while it is open.
  _clear(req) {
    if (!req.confidential || OPEN.has(req.state)) return;
    req.input = null; req.command = null; req.revealed = false; req.cleared = true;
  }

  // The session's agent or privacy changed: its requests follow.
  sync(sessionKey, { employeeId, visibility }) {
    if (visibility === 'excluded') return this.forget(sessionKey);
    for (const r of this.items.values()) {
      if (r.sessionKey !== sessionKey) continue;
      if (OPEN.has(r.state)) r.employeeId = employeeId || null;
      if (visibility !== 'visible' && !r.confidential) { r.confidential = true; r.revealed = false; this._clear(r); }
    }
  }
  // Remove everything about an excluded session. A hook that is waiting gets no decision, so the provider asks as usual.
  forget(sessionKey) {
    for (const r of [...this.items.values()]) {
      if (r.sessionKey !== sessionKey) continue;
      const w = this.waiters.get(r.id);
      r.state = 'expired';
      if (w) { clearTimeout(w.timer); this.waiters.delete(r.id); this._noDecision(w.res); }
      this.items.delete(r.id);
    }
    this.emit('change');
  }
  _noDecision(res) { if (res.writableEnded || res.destroyed) return; try { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); } catch { } }

  // A permission request from a provider hook. If res is given, the hook waits for an answer.
  request(session, employeeId, { tool, input, res }) {
    const answerable = !!res;
    const req = this._base(session, employeeId, {
      kind: 'approval', tool: String(tool || 'tool'), input: input === undefined ? null : input,
      command: input && typeof input.command === 'string' ? input.command : null,
      commandHash: commandHash(tool, input), answerable, state: answerable ? 'pending' : 'notified',
      expiresAt: answerable ? this.clock() + this.ttlMs : null, label: 'Wants to use ' + String(tool || 'a tool')
    });
    if (answerable) {
      const timer = setTimeout(() => this.expire(req.id, 'No answer in time. The provider asked in its own window instead.'), this.ttlMs);
      if (timer.unref) timer.unref();
      this.waiters.set(req.id, { res, timer });
      res.on('close', () => { if (req.state === 'pending') this.expire(req.id, 'The provider stopped waiting and asked in its own window.'); });
    }
    return this._add(req);
  }

  // Attention needed, answered in the provider (e.g. a question, or a permission prompt without the office hook).
  notice(session, employeeId, label, createdAt = this.clock()) {
    for (const r of this.items.values()) if (r.sessionKey === session.key && OPEN.has(r.state)) return r;   // one open item per session is enough
    return this._add(this._base(session, employeeId, { kind: 'notice', tool: '', input: null, command: null, commandHash: '', answerable: false, state: 'notified', expiresAt: null, createdAt, label: label || 'Needs your attention' }));
  }

  decide({ id, sessionKey, commandHash: hash, decision }) {
    const req = this.items.get(String(id || ''));
    if (!req) return { code: 404, body: { ok: false, error: 'not_found', message: 'This request no longer exists.' } };
    if (req.state !== 'pending') return { code: 409, body: { ok: false, error: 'not_pending', state: req.state, message: `This request is already ${req.state}.` } };
    if (req.sessionKey !== sessionKey) return { code: 409, body: { ok: false, error: 'session_mismatch', message: 'The request belongs to a different session.' } };
    if (req.commandHash !== hash) return { code: 409, body: { ok: false, error: 'command_mismatch', message: 'The command changed or does not match what you reviewed.' } };
    if (decision !== 'allow' && decision !== 'deny') return { code: 400, body: { ok: false, error: 'bad_decision' } };
    if (this.clock() >= req.expiresAt) { this.expire(req.id, 'Expired before your answer arrived.'); return { code: 410, body: { ok: false, error: 'expired', state: 'expired', message: 'The request expired. Answer it in the provider instead.' } }; }
    const w = this.waiters.get(req.id);
    req.decidedAt = this.clock(); req.decision = decision;
    if (!w || w.res.writableEnded || w.res.destroyed) {
      this._close(req, 'failed', 'The provider was no longer waiting, so the answer could not be delivered.');
      return { code: 502, body: { ok: false, error: 'delivery_failed', state: 'failed', message: req.note } };
    }
    try {
      const out = decision === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'Denied by the user in Agent Office.' };
      w.res.writeHead(200, { 'Content-Type': 'application/json' });
      w.res.end(JSON.stringify({ decision: out }));
      req.deliveredAt = this.clock();
      this._close(req, decision === 'allow' ? 'approved' : 'denied', 'Delivered to the provider.');
      return { code: 200, body: { ok: true, state: req.state, deliveredAt: req.deliveredAt } };
    } catch {
      this._close(req, 'failed', 'Delivery to the provider failed.');
      return { code: 502, body: { ok: false, error: 'delivery_failed', state: 'failed', message: req.note } };
    }
  }

  expire(id, note) {
    const req = this.items.get(id);
    if (!req || req.state !== 'pending') return;
    const w = this.waiters.get(id);
    if (w) this._noDecision(w.res);
    this.emit('expired', req, note || 'Expired.');               // before closing: confidential content is removed then
    this._close(req, 'expired', note || 'Expired.');
  }

  // Called when a session makes progress (a tool finished, a new task, a finished turn).
  // Requests answered in the provider are closed; approvals delivered from the office are confirmed.
  progress(sessionKey, ts) {
    for (const r of this.items.values()) {
      if (r.sessionKey !== sessionKey) continue;
      // An approval is confirmed only by something that happened after the provider received it.
      if (r.state === 'approved' ? ts < r.deliveredAt : ts < r.createdAt + 500) continue;
      if (r.state === 'notified') this._close(r, 'answered-in-provider', 'Answered in the provider.');
      else if (r.state === 'approved' && !r.confirmedAt) { r.confirmedAt = ts; this.emit('confirmed', r); this.emit('change', r); }
    }
  }

  // The session went quiet for hours: nobody is waiting for this answer any more.
  abandon(sessionKey) { for (const r of this.items.values()) if (r.sessionKey === sessionKey && r.state === 'notified') this._close(r, 'expired', 'The session went quiet.'); }

  openCount(sessionKey) { let n = 0; for (const r of this.items.values()) if (r.sessionKey === sessionKey && OPEN.has(r.state)) n++; return n; }
  pendingFor(sessionKey) { return [...this.items.values()].filter(r => r.sessionKey === sessionKey && OPEN.has(r.state)); }
  get(id) { return this.items.get(id) || null; }
  all() { return [...this.items.values()].reverse(); }
  closeAll(note) { for (const r of this.items.values()) if (r.state === 'pending') this.expire(r.id, note); }
}

module.exports = { ApprovalQueue, commandHash, stable, OPEN };

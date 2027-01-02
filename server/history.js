'use strict';
// Per-employee activity timeline, inferred from logs and sampled over time.
// It shows when an employee's sessions showed activity. It is not a measurement of work or productivity.
const fs = require('fs');
const path = require('path');
const { readJSON, writeJSONAtomic } = require('./config');
const { cleanId } = require('./employees');

const { BUCKET, sumDay } = require('../web/js/status');

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

class History {
  constructor(dir, { clock = Date.now } = {}) {
    this.dir = dir; this.clock = clock; this.error = '';
    this.day = dayOf(clock());
    this.data = this._read(this.day);
    this.onDisk = fs.existsSync(this.file(this.day));
  }
  file(day) { return path.join(this.dir, `history-${day}.json`); }
  // employees: id -> [[bucket, from, to], …]   outcomes: id -> { completions, failures }
  _read(day) {
    const d = obj(readJSON(this.file(day), {})), ids = v => Object.fromEntries(Object.entries(obj(v)).map(([id, x]) => [cleanId(id), x]));
    const employees = ids(d.employees);
    for (const id of Object.keys(employees)) employees[id] = (Array.isArray(employees[id]) ? employees[id] : []).filter(x => Array.isArray(x) && x.length === 3);
    return { employees, outcomes: ids(d.outcomes) };
  }
  // Someone deleted today's file while we were running (--delete-history): what we hold in memory goes too.
  _checkDeleted() { if (this.onDisk && !fs.existsSync(this.file(this.day))) { this.data = { employees: {}, outcomes: {} }; this.onDisk = false; return true; } return false; }
  _roll(now) { if (dayOf(now) !== this.day) { this.save(); this.day = dayOf(now); this.data = { employees: {}, outcomes: {} }; this.onDisk = false; } }
  sample(statuses, now = this.clock()) {
    this._roll(now); this._checkDeleted();
    for (const [id, status] of Object.entries(statuses)) {
      const b = BUCKET[status] || 'off';
      const list = this.data.employees[id] = this.data.employees[id] || [];
      const last = list[list.length - 1];
      if (last && last[0] === b && now - last[2] < 5 * 60e3) { last[2] = now; continue; }
      if (last) last[2] = Math.min(now, Math.max(last[2], last[1]));
      list.push([b, now, now]);
      if (list.length > 3000) list.splice(0, list.length - 3000);
    }
  }
  outcome(id, what, now = this.clock()) {
    if (!id) return;
    this._roll(now);
    const o = this.data.outcomes[id] = this.data.outcomes[id] || { completions: 0, failures: 0 };
    o[what] = (o[what] || 0) + 1;
  }
  today() { this._checkDeleted(); return { day: this.day, ...this.data }; }
  get(day) { return day === this.day ? this.today() : DAY_RE.test(day) ? { day, ...this._read(day) } : null; }
  // One line per saved day and agent, newest day first: time in each state, and what was seen to finish or fail.
  days() {
    const names = new Set(this._files().map(f => f.slice(8, 18)));
    this._checkDeleted();
    if (Object.keys(this.data.employees).length) names.add(this.day);
    return [...names].sort().reverse().map(day => {
      const d = this.get(day), agents = {};
      for (const id of new Set([...Object.keys(d.employees), ...Object.keys(d.outcomes)])) {
        const o = obj(d.outcomes[id]);
        agents[id] = { ...sumDay(d.employees[id] || []), completions: o.completions || 0, failures: o.failures || 0 };
      }
      return { day, agents };
    });
  }
  save() {
    if (this._checkDeleted()) return true;
    try { writeJSONAtomic(this.file(this.day), this.data); this.onDisk = true; this.error = ''; return true; }
    catch (e) { this.error = e.code || e.message; return false; }
  }
  // Remove files older than the retention period.
  prune(days) {
    const cutoff = this.clock() - days * 864e5;
    let n = 0;
    for (const f of this._files()) { const t = Date.parse(f.slice(8, 18)); if (Number.isFinite(t) && t < cutoff - 864e5) { try { fs.unlinkSync(path.join(this.dir, f)); n++; } catch { } } }
    return n;
  }
  // Returns how many files were deleted. Files that could not be deleted are still listed by left().
  left() { return this._files().length; }
  deleteAll() {
    let n = 0;
    for (const f of this._files()) { try { fs.unlinkSync(path.join(this.dir, f)); n++; } catch { } }
    this.data = { employees: {}, outcomes: {} }; this.onDisk = false;
    return n;
  }
  _files() { try { return fs.readdirSync(this.dir).filter(f => /^history-\d{4}-\d{2}-\d{2}\.json$/.test(f)); } catch { return []; } }
}

module.exports = { History, BUCKET, dayOf };

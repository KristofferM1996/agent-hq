'use strict';
// Per-employee activity timeline, inferred from logs and sampled over time.
// It shows when an employee's sessions showed activity. It is not a measurement of work or productivity.
const fs = require('fs');
const path = require('path');
const { readJSON, writeJSONAtomic } = require('./config');
const { cleanId } = require('./employees');

const BUCKET = { working: 'active', planning: 'active', researching: 'active', implementing: 'active', testing: 'active', waiting: 'waiting', blocked: 'blocked', completed: 'idle', idle: 'idle', unknown: 'off', disconnected: 'off' };
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

class History {
  constructor(dir, { clock = Date.now } = {}) {
    this.dir = dir; this.clock = clock;
    this.day = dayOf(clock());
    this.data = readJSON(this.file(this.day), { employees: {} });
    if (!this.data || !this.data.employees || typeof this.data.employees !== 'object') this.data = { employees: {} };
    this.data.employees = Object.fromEntries(Object.entries(this.data.employees).map(([id, v]) => [cleanId(id), v]));
  }
  file(day) { return path.join(this.dir, `history-${day}.json`); }
  sample(statuses, now = this.clock()) {
    if (dayOf(now) !== this.day) { this.save(); this.day = dayOf(now); this.data = { employees: {} }; }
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
  today() { return this.data; }
  save() { try { writeJSONAtomic(this.file(this.day), this.data); } catch { } }
  // Remove files older than the retention period.
  prune(days) {
    const cutoff = this.clock() - days * 864e5;
    let n = 0;
    for (const f of this._files()) { const t = Date.parse(f.slice(8, 18)); if (Number.isFinite(t) && t < cutoff - 864e5) { try { fs.unlinkSync(path.join(this.dir, f)); n++; } catch { } } }
    return n;
  }
  deleteAll() {
    let n = 0;
    for (const f of this._files()) { try { fs.unlinkSync(path.join(this.dir, f)); n++; } catch { } }
    this.data = { employees: {} };
    return n;
  }
  _files() { try { return fs.readdirSync(this.dir).filter(f => /^history-\d{4}-\d{2}-\d{2}\.json$/.test(f)); } catch { return []; } }
}

module.exports = { History, BUCKET, dayOf };

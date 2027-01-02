'use strict';
// Decision log: a local, append-only record of what the user decided in Agent Office and what happened next.
// One JSON object per line in <data>/decisions/decisions-YYYY-MM.jsonl. Nothing leaves this PC.
// Requests from confidential sessions are logged without the command, its arguments, folder or project;
// the command hash still identifies exactly what was decided.
const fs = require('fs');
const path = require('path');
const { cleanId } = require('./employees');
const { writeTextAtomic } = require('./config');

const FILE_RE = /^decisions-(\d{4})-(\d{2})\.jsonl$/;

class DecisionLog {
  constructor(dataDir, clock = Date.now) { this.dir = path.join(dataDir, 'decisions'); this.clock = clock; this.error = ''; }
  file(t) { const d = new Date(t); return path.join(this.dir, `decisions-${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}.jsonl`); }
  _files() { try { return fs.readdirSync(this.dir).filter(f => FILE_RE.test(f)).sort(); } catch { return []; } }

  record(entry) {
    const e = { at: this.clock(), ...entry };
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.appendFileSync(this.file(e.at), JSON.stringify(e) + '\n'); this.error = ''; return e; }
    catch (err) { this.error = err.code || err.message; return null; }
  }

  // Newest first. A damaged line is skipped, never fatal.
  list(limit = 300) {
    const out = [];
    for (const f of this._files().reverse()) {
      let lines;
      try { lines = fs.readFileSync(path.join(this.dir, f), 'utf8').split('\n'); } catch { continue; }
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        if (!lines[i].trim()) continue;
        try { const e = JSON.parse(lines[i]); if (e && typeof e === 'object') { if (e.employeeId) e.employeeId = cleanId(e.employeeId); if (e.by) e.by = cleanId(e.by); out.push(e); } } catch { }
      }
      if (out.length >= limit) break;
    }
    return out;
  }

  count() {
    let n = 0;
    for (const f of this._files()) { try { n += fs.readFileSync(path.join(this.dir, f), 'utf8').split('\n').filter(l => l.trim()).length; } catch { } }
    return n;
  }

  // Remove entries older than `days`: whole months at once, and older lines from the oldest remaining month.
  prune(days) {
    const cutoff = this.clock() - days * 864e5;
    let removed = 0;
    for (const f of this._files()) {
      const [, y, m] = FILE_RE.exec(f), monthEnd = Date.UTC(+y, +m, 1);
      const full = path.join(this.dir, f);
      if (monthEnd <= cutoff) { try { fs.unlinkSync(full); removed++; } catch { } continue; }
      if (Date.UTC(+y, +m - 1, 1) < cutoff) {
        try {
          const lines = fs.readFileSync(full, 'utf8').split('\n').filter(l => l.trim());
          const keep = lines.filter(l => { try { return JSON.parse(l).at >= cutoff; } catch { return false; } });
          if (keep.length !== lines.length) writeTextAtomic(full, keep.map(l => l + '\n').join(''));
        } catch { }
      }
    }
    return removed;
  }

  // Returns how many files were deleted. Files that could not be deleted are still listed by left().
  left() { return this._files().length; }
  deleteAll() {
    let n = 0;
    for (const f of this._files()) { try { fs.unlinkSync(path.join(this.dir, f)); n++; } catch { } }
    return n;
  }
}

module.exports = { DecisionLog };

'use strict';
// Reads new complete lines from a growing log file, safely:
// - partial lines wait until their newline arrives (no half-written JSON is parsed)
// - lines that aren't valid JSON are counted and skipped
// - extremely long lines are dropped instead of filling memory
// - a file that shrinks (rotated or rewritten) is read again from the start
// - each read is limited to a byte budget, so a huge backlog can't stall the connector
const fs = require('fs');

class Tailer {
  constructor(file, { maxLine = 2 * 1024 * 1024, budget = 1024 * 1024 } = {}) {
    this.file = file; this.pos = 0; this.rest = null; this.skipLine = false;
    this.maxLine = maxLine; this.budget = budget;
    this.badLines = 0; this.droppedLines = 0; this.resets = 0;
  }
  // Start near the end of an existing file. The first, probably partial, line is skipped.
  startFromTail(size, back) {
    this.pos = Math.max(0, size - back);
    this.skipLine = this.pos > 0;
  }
  read() {
    let st;
    try { st = fs.statSync(this.file); } catch { return { objects: [], gone: true }; }
    if (st.size < this.pos) { this.pos = 0; this.rest = null; this.skipLine = false; this.resets++; }
    if (st.size === this.pos) return { objects: [], more: false };
    const len = Math.min(st.size - this.pos, this.budget);
    const buf = Buffer.alloc(len);
    let n = 0, fd;
    try { fd = fs.openSync(this.file, 'r'); n = fs.readSync(fd, buf, 0, len, this.pos); }
    catch { return { objects: [], more: false }; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { } }
    this.pos += n;
    const data = this.rest ? Buffer.concat([this.rest, buf.subarray(0, n)]) : buf.subarray(0, n);
    const objects = [];
    let start = 0;
    for (;;) {
      const nl = data.indexOf(10, start);
      if (nl < 0) break;
      const line = data.subarray(start, nl);
      start = nl + 1;
      if (this.skipLine) { this.skipLine = false; continue; }
      if (line.length > this.maxLine) { this.droppedLines++; continue; }
      const text = line.toString('utf8').trim();
      if (!text) continue;
      try { const o = JSON.parse(text); if (o && typeof o === 'object' && !Array.isArray(o)) objects.push(o); else this.badLines++; }
      catch { this.badLines++; }
    }
    let rest = data.subarray(start);
    if (rest.length > this.maxLine) { this.droppedLines++; rest = Buffer.alloc(0); this.skipLine = true; }
    this.rest = rest.length ? Buffer.from(rest) : null;
    return { objects, more: this.pos < st.size };
  }
}

module.exports = { Tailer };

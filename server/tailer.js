'use strict';
// Reads new complete lines from a growing log file, safely:
// - partial lines wait until their newline arrives (no half-written JSON is parsed)
// - lines that aren't valid JSON are counted and skipped
// - extremely long lines are dropped instead of filling memory
// - a file that was replaced or rewritten is read again from the start, whatever its new size
// - each read is limited to a byte budget, so a huge backlog can't stall the connector
const fs = require('fs');

const ANCHOR = 256;          // the last bytes already read, used to notice that the file is no longer the same

class Tailer {
  constructor(file, { maxLine = 2 * 1024 * 1024, budget = 1024 * 1024 } = {}) {
    this.file = file; this.pos = 0; this.rest = null; this.skipLine = false;
    this.maxLine = maxLine; this.budget = budget;
    this.anchor = null; this.mtime = 0;
    this.badLines = 0; this.droppedLines = 0; this.resets = 0;
  }
  // Start near the end of an existing file. The first, probably partial, line is skipped.
  startFromTail(size, back) {
    this.pos = Math.max(0, size - back);
    this.skipLine = this.pos > 0;
  }
  _reset() { this.pos = 0; this.rest = null; this.skipLine = false; this.anchor = null; this.resets++; }
  // Is the text before our position still what we read?
  _sameFile(fd) {
    const a = this.anchor;
    if (!a) return true;
    const buf = Buffer.alloc(a.length);
    return fs.readSync(fd, buf, 0, a.length, this.pos - a.length) === a.length && buf.equals(a);
  }
  read() {
    let st;
    try { st = fs.statSync(this.file); } catch { return { objects: [], gone: true }; }
    if (st.size < this.pos) this._reset();
    if (st.size === this.pos && st.mtimeMs === this.mtime) return { objects: [], more: false };
    let buf, n = 0, fd;
    try {
      fd = fs.openSync(this.file, 'r');
      if (!this._sameFile(fd)) this._reset();
      const len = Math.min(st.size - this.pos, this.budget);
      if (len > 0) { buf = Buffer.alloc(len); n = fs.readSync(fd, buf, 0, len, this.pos); }
    } catch { return { objects: [], more: false }; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { } }
    this.mtime = st.mtimeMs;
    if (!n) return { objects: [], more: false };
    const fresh = buf.subarray(0, n);
    this.pos += n;
    this.anchor = Buffer.from(n >= ANCHOR || !this.anchor ? fresh.subarray(-ANCHOR) : Buffer.concat([this.anchor, fresh]).subarray(-ANCHOR));
    const data = this.rest ? Buffer.concat([this.rest, fresh]) : fresh;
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
    const rest = data.subarray(start);
    if (this.skipLine) this.rest = null;                 // still inside a line that is being skipped: nothing to keep
    else if (rest.length > this.maxLine) { this.droppedLines++; this.skipLine = true; this.rest = null; }
    else this.rest = rest.length ? Buffer.from(rest) : null;
    return { objects, more: this.pos < st.size };
  }
}

// A log's folder and model are written near its start. Reads from the top until the folder is known.
function readHead(file, parser, ctx, maxBytes = 4 * 1024 * 1024) {
  const t = new Tailer(file, { budget: 128 * 1024 });
  while (t.pos < maxBytes && !ctx.home) {
    const { objects, more, gone } = t.read();
    for (const o of objects) { try { parser.parse(o, ctx); } catch { } }
    if (gone || !more) break;
  }
  return ctx;
}

module.exports = { Tailer, readHead };

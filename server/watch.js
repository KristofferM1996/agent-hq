'use strict';
// Asks the system to say when a log changes, so a new line shows at once and the logs need less checking.
// It is only a hint: Windows can be late with news about a file that another program keeps open, and some network
// folders never send any. The regular checks in app.js therefore go on, but less often while this works.
const fs = require('fs');
const path = require('path');

// roots: folders to watch, with everything in them. onChange gets the full path of a changed .jsonl file.
class LogWatcher {
  constructor(roots, onChange, { watch = fs.watch } = {}) { this.roots = roots; this.onChange = onChange; this.watch = watch; this.open = new Map(); this.closed = false; }
  // Called now and then, because a tool's folder may appear later.
  refresh() {
    if (this.closed) return;
    for (const root of this.roots) {
      if (this.open.has(root) || !fs.existsSync(root)) continue;
      try {
        const w = this.watch(root, { recursive: true, persistent: false }, (type, name) => { if (name && String(name).endsWith('.jsonl')) this.onChange(path.join(root, String(name))); });
        this.open.set(root, w);
        w.on('error', () => this._drop(root));
      } catch { /* not supported here: the regular checks do the work */ }
    }
  }
  _drop(root) { const w = this.open.get(root); this.open.delete(root); if (w) try { w.close(); } catch { } }
  covers(file) { for (const root of this.open.keys()) if (file.startsWith(root + path.sep)) return true; return false; }
  close() { this.closed = true; for (const root of [...this.open.keys()]) this._drop(root); }
}
module.exports = { LogWatcher };

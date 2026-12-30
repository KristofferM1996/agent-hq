'use strict';
const path = require('path');

const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const base = p => (p ? path.basename(String(p).replace(/\\/g, '/').replace(/\/+$/, '')) : '');
const hostOf = u => { try { return new URL(u).hostname; } catch { return clip(u, 30); } };
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => (x && (x.text || (typeof x.content === 'string' ? x.content : ''))) || '').join(' ') : '';
// Some tools JSON-encode string arguments ("\"git status\""); decode those.
const unq = v => { if (typeof v === 'string' && /^".*"$/s.test(v)) { try { return JSON.parse(v); } catch { } } return v; };
// Longer details (prompts, commands) are kept for the activity view, up to a limit that is marked clearly.
const DETAIL_MAX = 4000;
const detail = s => { s = String(s == null ? '' : s); return s.length > DETAIL_MAX ? s.slice(0, DETAIL_MAX) + '\n… (shortened in the activity view)' : s; };
// Use the time written in the log line when it is valid and not in the future; otherwise now.
function lineTs(v, now = Date.now()) {
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) && t > 0 && t <= now + 5000 ? t : now;
}
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

module.exports = { clip, base, hostOf, textOf, unq, detail, lineTs, isObj };

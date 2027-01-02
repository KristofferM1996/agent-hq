'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Temporary folders, removed when the test file is done.
const made = [];
function tmpdir(name = 'office') { const d = fs.mkdtempSync(path.join(os.tmpdir(), `agent-office-${name}-`)); made.push(d); return d; }
process.on('exit', () => { for (const d of made) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch { } });

// Paths for an isolated, empty set of provider folders.
function fakePaths() {
  const root = tmpdir('paths');
  const p = { home: root, claude: path.join(root, '.claude'), codex: path.join(root, '.codex'), gemini: path.join(root, '.gemini'), data: path.join(root, '.agent-office') };
  for (const d of [p.claude, p.codex, p.gemini, p.data]) fs.mkdirSync(d, { recursive: true });
  return p;
}

function clock(start = Date.parse('2026-12-20T10:00:00Z')) {
  let t = start;
  const f = () => t;
  f.advance = ms => { t += ms; return t; };
  f.set = v => { t = v; };
  return f;
}

function request(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `localhost:${port}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, res => {
      let out = ''; res.setEncoding('utf8');
      res.on('data', d => { out += d; });
      res.on('end', () => { let json = null; try { json = JSON.parse(out); } catch { } resolve({ status: res.statusCode, headers: res.headers, body: out, json }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function freePort() {
  return new Promise(r => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
}

const appDir = path.join(__dirname, '..');
module.exports = { tmpdir, fakePaths, clock, request, freePort, appDir };

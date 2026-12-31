'use strict';
// Paths, defaults and safe JSON file handling.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const VERSION = '2.3.0';
const DEFAULT_PORT = 4317;
const { PROVIDERS } = require('../web/js/org.js');

// The program was called Agent HQ until 2.3. Its data folder is still used if it is the only one there.
function dataDir(home) {
  const now = path.join(home, '.agent-office'), before = path.join(home, '.agent-hq');
  return !fs.existsSync(now) && fs.existsSync(before) ? before : now;
}

function paths(env = process.env) {
  const home = os.homedir();
  return {
    home,
    claude: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    codex: env.CODEX_HOME || path.join(home, '.codex'),
    gemini: env.AGENT_OFFICE_GEMINI_DIR || path.join(home, '.gemini'),
    data: env.AGENT_OFFICE_DATA || dataDir(home)
  };
}

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// Write to a temporary file first, then rename, so a crash never leaves a half-written file.
function writeJSONAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function writeTextAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// A random secret known only to hook.js and the connector, so other programs can't post fake hook events.
// It lives in the Agent Office data folder, readable by your Windows account only (on Windows the user profile is private).
const SECRET_RE = /^[0-9a-f]{64}$/;
function hookSecretFile(dataDir) { return path.join(dataDir, 'hook-secret'); }
function readHookSecret(dataDir) {
  try { const s = fs.readFileSync(hookSecretFile(dataDir), 'utf8').trim(); return SECRET_RE.test(s) ? s : ''; } catch { return ''; }
}
function ensureHookSecret(dataDir) {
  const existing = readHookSecret(dataDir);
  if (existing) return existing;
  const s = crypto.randomBytes(32).toString('hex'), f = hookSecretFile(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${f}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, s + '\n', { mode: 0o600 });
  fs.renameSync(tmp, f);
  return s;
}

module.exports = { VERSION, DEFAULT_PORT, PROVIDERS, paths, dataDir, readJSON, writeJSONAtomic, writeTextAtomic, hookSecretFile, readHookSecret, ensureHookSecret };

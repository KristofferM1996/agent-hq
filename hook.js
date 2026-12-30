// Claude Code hook for Agent HQ. It passes hook events to Agent HQ on this PC.
// For a permission request it waits for the user's answer only if Agent HQ says it can answer
// (approvals from the office turned on and Agent HQ open). Otherwise, and whenever Agent HQ isn't
// running, it exits at once without answering, so Claude Code shows its normal prompt.
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PORT = Number(process.env.AGENT_HQ_PORT) || 4317;
// The secret that proves this request comes from Agent HQ's own hook (see server/config.js).
let SECRET = '';
try { SECRET = fs.readFileSync(path.join(process.env.AGENT_HQ_DATA || path.join(os.homedir(), '.agent-hq'), 'hook-secret'), 'utf8').trim(); } catch { }
let input = '';
const quit = () => process.exit(0);
let timer = setTimeout(quit, 2000);
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { input += d; if (input.length > 1e6) quit(); });
process.stdin.on('end', () => {
  let ev = '';
  try { ev = JSON.parse(input).hook_event_name || ''; } catch { }
  const approval = ev === 'PermissionRequest';
  if (approval) { clearTimeout(timer); timer = setTimeout(quit, 110000); }
  const req = http.request({
    host: '127.0.0.1', port: PORT, path: '/api/hook/claude', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Agent-HQ': '1', 'X-Agent-HQ-Secret': SECRET, Host: `127.0.0.1:${PORT}` },
    timeout: approval ? 105000 : 800
  }, res => {
    let out = '';
    res.setEncoding('utf8');
    res.on('data', d => { out += d; });
    res.on('end', () => {
      if (approval && res.statusCode === 200) {
        try {
          const r = JSON.parse(out || '{}');
          if (r.decision && (r.decision.behavior === 'allow' || r.decision.behavior === 'deny'))
            process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: r.decision } }));
        } catch { }
      }
      quit();
    });
  });
  req.on('error', quit);
  req.on('timeout', () => { req.destroy(); quit(); });
  req.end(input);
});

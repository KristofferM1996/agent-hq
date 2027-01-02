'use strict';
// Local security for the Agent Office server.
// - Only requests addressed to localhost on our port are served (blocks DNS rebinding).
// - Browser requests that change anything must come from our own page (Origin check) and carry the page token.
// - The page can't be framed by other sites (clickjacking) and can only load its own files.
const crypto = require('crypto');

function createGuard(port, token = crypto.randomBytes(24).toString('hex')) {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const origins = new Set([...hosts].map(h => `http://${h}`));
  const tokenBuf = Buffer.from(token);
  return {
    token,
    hostOk: req => hosts.has(String(req.headers.host || '').toLowerCase()),
    // Browsers always send Origin on POST/PUT/DELETE. A missing or foreign Origin is refused.
    originOk: req => origins.has(String(req.headers.origin || '').toLowerCase()),
    // The token is sent as a header. Only the event stream may have it in the address (queryToken), because
    // EventSource can't send headers.
    tokenOk: (req, queryToken) => {
      const t = String(req.headers['x-agent-office-token'] || queryToken || '');
      const b = Buffer.from(t);
      return b.length === tokenBuf.length && crypto.timingSafeEqual(b, tokenBuf);
    }
  };
}

// Constant-time comparison of two strings (empty never matches).
function sameSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "connect-src 'self'", "font-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
].join('; ');

function secureHeaders(res, extra = {}) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
}

module.exports = { createGuard, secureHeaders, CSP, sameSecret };

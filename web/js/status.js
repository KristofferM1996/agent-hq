// Agent Office status taxonomy, shared by the browser and the Node connector.
// Statuses are inferred from session logs and hooks. They describe observed activity, not productivity.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HQStatus = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STATUS = {
    working: { label: 'Working', tone: 'work' },
    planning: { label: 'Planning', tone: 'work' },
    researching: { label: 'Researching', tone: 'work' },
    implementing: { label: 'Implementing', tone: 'work' },
    testing: { label: 'Testing', tone: 'work' },
    waiting: { label: 'Waiting for you', tone: 'wait' },
    blocked: { label: 'Blocked', tone: 'alert' },
    completed: { label: 'Completed', tone: 'done' },
    idle: { label: 'Idle', tone: 'idle' },
    disconnected: { label: 'Disconnected', tone: 'off' },
    unknown: { label: 'Unknown or stale', tone: 'off' }
  };
  // When an agent has several sessions, the most urgent status wins.
  const ORDER = ['waiting', 'blocked', 'testing', 'implementing', 'researching', 'planning', 'working', 'completed', 'idle', 'unknown', 'disconnected'];
  const TIMING = { BLOCKED_AFTER: 2 * 60e3, COMPLETED_FOR: 10 * 60e3, STALE_AFTER: 15 * 60e3, FRESH_FOR: 60e3 };
  const TEST_CMD = /\b(test|tests|pytest|jest|vitest|mocha|phpunit|rspec|cargo\s+test|go\s+test|dotnet\s+test|lint|eslint|ruff|flake8|pylint|mypy|tsc|typecheck|type-check|build)\b/i;

  // The status a single activity points to, before time is taken into account.
  function activityStatus(kind, label) {
    switch (kind) {
      case 'think': return 'working';
      case 'plan': return 'planning';
      case 'read': case 'web': return 'researching';
      case 'edit': return 'implementing';
      case 'run': return TEST_CMD.test(label || '') ? 'testing' : 'working';
      case 'react': return /\btests?\b/i.test(label || '') ? 'testing' : 'working';
      case 'ask': return 'waiting';
      case 'done': return 'completed';
      case 'idle': return 'idle';
      default: return 'unknown';
    }
  }

  // s: { kind, label, ts, failure, pending }  (pending = open requests for this session)
  function sessionStatus(s, now) {
    if (s && s.pending > 0) return 'waiting';           // an open request always wins, even before any log activity
    if (!s || !s.ts) return 'unknown';
    const age = Math.max(0, now - s.ts);
    if (s.failure && age >= TIMING.BLOCKED_AFTER) return 'blocked';
    let base = activityStatus(s.kind, s.label);
    if (base === 'completed') return age < TIMING.COMPLETED_FOR ? 'completed' : 'idle';
    if (base === 'idle') return 'idle';
    if (base === 'waiting') base = 'working';          // the request was answered, so work resumed
    if (base === 'unknown') return 'unknown';
    return age >= TIMING.STALE_AFTER ? 'unknown' : base;
  }

  // How sure a status is. 'confirmed': the log or a hook says so right now. 'assumed': worked out from older lines,
  // or from silence. 'missing': there is nothing recent in the log to go by.
  function certainty(s, now) {
    if (s && s.pending > 0) return 'confirmed';
    const status = sessionStatus(s, now);
    if (status === 'unknown' || status === 'disconnected') return 'missing';
    if (status === 'completed' || status === 'idle') return 'confirmed';      // the log says that the work ended or was stopped
    if (status === 'blocked' || s.kind === 'ask') return 'assumed';
    return now - s.ts < TIMING.FRESH_FOR ? 'confirmed' : 'assumed';
  }

  // Statuses as they are drawn on a timeline, and the time spent in each of a day's pieces: [[bucket, from, to], …]
  const BUCKET = { working: 'active', planning: 'active', researching: 'active', implementing: 'active', testing: 'active', waiting: 'waiting', blocked: 'blocked', completed: 'idle', idle: 'idle', unknown: 'off', disconnected: 'off' };
  function sumDay(pieces) {
    const sum = { active: 0, waiting: 0, blocked: 0, idle: 0 };
    for (const [b, from, to] of pieces) if (b in sum && to > from) sum[b] += to - from;
    return sum;
  }

  function combine(statuses) {
    let best = 'disconnected';
    for (const s of statuses) if (ORDER.indexOf(s) !== -1 && ORDER.indexOf(s) < ORDER.indexOf(best)) best = s;
    return best;
  }

  const label = s => (STATUS[s] || STATUS.unknown).label;
  const tone = s => (STATUS[s] || STATUS.unknown).tone;
  return { STATUS, ORDER, TIMING, TEST_CMD, activityStatus, sessionStatus, certainty, combine, BUCKET, sumDay, label, tone };
});

# Agent Office: overview

How Agent Office works, its security model, what has been verified and what hasn't.

## How to look at it

- **Without installing:** open [the demo](https://kristofferm1996.github.io/agent-office/), or `web/index.html` from the folder. It runs a demo with simulated activity and no server.
- **Live:** follow [the user guide](docs/USER_GUIDE.md) on a Windows PC with Claude Code, Codex or Antigravity installed.
- **Tests:** `npm test` (104 unit and server tests), `npm run check` and `npm run lint` (static checks; lint downloads ESLint with npx) and `npm run test:ui` (browser checks, needs Playwright).
- **Self-check:** `node agent-office.js --doctor` prints what Agent Office finds on the PC, with nothing private in it.

## How it works

```
 Claude Code ── session logs ─┐
 Codex ──────── session logs ─┼─► connector (Node.js, 127.0.0.1:4317) ──► browser page (3D office)
 Antigravity ── transcripts ──┘        ▲      │ server-sent events          │
 Claude Code hooks ── hook.js ─────────┘      │◄── decisions, settings ─────┘  (token + Origin)
```

1. **Discovery and tailing** (`server/discovery.js`, `server/tailer.js`): finds recent session files and reads only new bytes. Partial lines wait for completion, corrupt lines are skipped and counted, oversized lines are dropped, truncated and replaced files are re-read, and UTF-8 split across reads is handled. At most 4 MB per file per second.
2. **Parsing** (`server/parsers/`): one pure function per provider turns a log line into events (`think`, `plan`, `read`, `edit`, `run`, `react`, `web`, `ask`, `done`, `idle`), with the model when the log records it. Timestamps come from the log; future timestamps are rejected.
3. **Sessions** (`server/sessions.js`): every session is stored separately under `provider:sessionId`, with its own activity, timestamp, project, files, events, completions, failures and requests. An older event never overwrites newer state.
4. **Agents** (`web/js/org.js`, shared by server and page): permanent records. A session belongs to an agent only through an explicit rule (a session ID, or a project, optionally for one provider). A rule naming only a provider is rejected. Unmatched sessions stay unassigned.
5. **Statuses** (`web/js/status.js`, shared): one taxonomy for server, page and tests. Waiting for you overrides everything for that session. An agent shows the most urgent status across their sessions.
6. **Approvals** (`server/approvals.js`): a queue of requests, each tied to one session and a SHA-256 hash of the exact tool input.
7. **Privacy** (`server/privacy.js`): exclusion, confidentiality and privacy mode are applied by the connector before anything is sent to the browser.
8. **Page** (`web/`): plain scripts, no build step, no external requests. three.js r147 is bundled. The page draws the office and shows only what the connector sends.

## Security model

The connector listens on 127.0.0.1 only. Threats considered: another website in your browser, another program on your PC acting as a provider, clickjacking, stale or replayed decisions, and wrong-session decisions.

| Protection | Detail |
|---|---|
| Host check | Requests must name `localhost` or `127.0.0.1` with the right port, which blocks DNS rebinding. |
| Page token | A random token is created at each start and placed in the served page. Every `/api/*` call needs it, compared in constant time. |
| Origin check | Every change (decide, reveal, settings, assign, exclude, delete history) must come from the Agent Office page's own origin. |
| Hook endpoint | Needs the `X-Agent-Office` header and a per-install secret, compared in constant time, and must not carry an `Origin`. Web pages can't post to it, and other programs can't send fake hook events unless they can read the user's Agent Office data folder. |
| Hook secret | 32 random bytes in `%USERPROFILE%\.agent-office\hook-secret`, created at install or first start (owner-only permissions where the system supports them). The connector re-reads it if Setup replaces it. It doesn't protect against malware already running as the user's Windows account. |
| Anti-framing | `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`. The page also refuses to decide when it detects it is inside a frame. |
| Content Security Policy | `default-src 'self'`, no inline scripts, no external scripts, fonts or connections. |
| Off by default | Approve from your office is off until the user turns it on and ticks an acknowledgement. Hook installation is opt-in and defaults to No. |
| Explicit decisions | Two clicks: Approve… then Confirm. The confirmation lapses after 20 seconds. Nothing is approved automatically. |
| Binding | A decision must name the request ID, its session key and the command hash. A mismatch is refused (409) and nothing is sent. |
| Single use and expiry | A request can be decided once. After 100 seconds it expires, and Claude Code falls back to its own prompt. |
| Decision log | Every decision made in Agent Office (with result), every request that expired unanswered, and every approval the session then acted on is appended to a local log, kept 90 days by default. Confidential sessions are logged by command hash only. |
| Delivery confirmation | The UI shows delivered, failed (the provider stopped waiting), expired, denied, answered in the provider, and "session continued" once the log shows progress. |
| Review before deciding | In privacy mode or for confidential sessions, the command isn't sent to the browser until the user clicks Show full request, and the connector refuses a decision before that. |
| Exact command | The command is stored and shown byte for byte, never shortened or normalised. A browser test checks a multiline command with a trailing backslash and repeated spaces. |
| Fallback | Whenever Agent Office can't answer (approvals off, no page open, connector down, timeout), the hook returns nothing and Claude Code shows its normal prompt. |

### Provider settings

- Hooks are added to Claude Code's `settings.json` only by `--install-hooks` or Setup, after asking.
- Before every change, a timestamped backup with a SHA-256 checksum is written. Existing backups are never overwritten.
- Restore writes back the exact original bytes, or removes `settings.json` if it didn't exist. It refuses a backup whose checksum no longer matches, and backs up the current state first so a restore can be undone.
- Invalid `settings.json` is never modified. Other hooks and settings are kept.

## Privacy

- **Excluded** projects and sessions are dropped before parsing results are stored.
- **Unknown folder:** when you have project rules and a session's folder isn't known yet, its content stays hidden until the rules can be checked.
- **Confidential** agents and projects keep only the activity kind and a generic label ("Editing a file"). Prompts, commands and file names are removed when events are stored. The folder and project name stay on the connector, because assignment rules need them, and the browser gets them only if you click Show full request. A rule you make for a project does contain its folder, and the settings page shows your own rules. ChatGPT (Advisor) is confidential by default.
- **Privacy mode** hides prompts, commands, file names and folders everywhere, and requires an explicit reveal per request.
- **Notifications** (toasts and Windows notifications) only say which agent needs attention.
- **Retention:** history files older than the configured days (default 7) are deleted; history can be deleted at any time. Session details are kept in memory only and forgotten after six quiet hours.
- **No external transmission:** no analytics, no fonts or scripts from the internet. The browser tests fail if the page makes any request outside the local connector.

## Files

| Path | Purpose |
|---|---|
| `agent-office.js` | Command line: start, setup, hooks, backups, restore, history deletion, uninstall |
| `hook.js` | Claude Code hook. Always exits 0; prints a decision only when the connector delivers one |
| `server/app.js` | HTTP API, event stream, log following, views with privacy applied |
| `server/approvals.js` | Approval queue: binding, expiry, delivery, confirmation |
| `server/decisions.js` | Decision log: append, list, retention, deletion |
| `server/doctor.js` | Self-check behind `--doctor` and Settings → Troubleshooting |
| `server/samples.js` | Reading log samples, what the parsers make of them, and anonymisation |
| `server/sessions.js` | Per-session store and statuses |
| `server/privacy.js` | Visibility rules, redaction, safe notification text |
| `server/security.js` | Host, Origin and token checks; security headers |
| `server/shortcuts.js` | Desktop and Startup shortcuts for this copy |
| `server/hooks.js` | Hook install and removal, backups, restore |
| `server/history.js` | Estimated activity timeline, daily totals, retention, deletion |
| `server/discovery.js`, `watch.js`, `tailer.js`, `parsers/` | Finding, watching and reading logs |
| `web/index.html`, `office.css`, `js/*.js` | The page: `core` (state), `i18n` and `i18n-check` (Norwegian), `sim` (movement), `ui` (shared helpers), `team`, `queue`, `panels`, `manager`, `settings`, `overlay` and `controls` (the parts of the page), `scene` and `scene-*` (3D), `live` (connector), `main` (loop) |
| `web/js/org.js`, `status.js` | Shared agent rules and statuses (browser and Node) |
| `web/vendor/` | three.js r147 and two add-ons (MIT licence included) |
| `test/` | `node:test` suites |
| `tools/ui-smoke.mjs` | Browser smoke test and screenshots |
| `eslint.config.js` | ESLint rules (`npm run lint`) |
| `tools/check.js` | Static checks: syntax, clashing names, missing ids and translations |

## Verification

### Verified

First in a Linux container with Node 22 and headless Chromium. The automated tests and browser checks also pass on Windows 11 with Chrome.

- **104 automated tests**, among them one or more for most of the faults found in the review of 2.4.0 (`test/regressions.test.js`):
  - Setup and uninstall through the real command line, in temporary folders. Uninstalling one copy leaves another copy's shortcuts alone.
  - Parsers for all three providers, including corrupt, partial, oversized and future-dated lines.
  - Tailing edge cases.
  - The status rules.
  - Agent validation, and project matching on Windows and Unix paths.
  - Multi-session independence: one session's events never clear another's request.
  - Confidential and excluded handling, and notification text.
  - Approval binding, expiry, single use and delivery failure.
  - Hook install, removal, backup and exact restore.
  - Server security: headers, Host, token and Origin checks.
  - Approvals off by default, the full approval round trip, the privacy reveal flow, assignment and exclusion, invalid configuration, and history deletion.
  - The hook secret: refused without it or with a wrong one, picked up again if replaced, and sent by the real `hook.js`.
  - The decision log: exact command, result, expiry, "session continued", nothing from confidential sessions written to disk, privacy mode, retention and deletion.
  - Anonymised samples: for sample logs from all three providers, the parsers see the same events after anonymisation, and none of the planted names, paths, prompts or secrets survive. Confidential and excluded sessions are left out.
  - The self-check: it finds damaged settings, hooks for another folder, a busy port and approvals without hooks, and its report contains no prompts, file names, project names or the user folder.
- **Browser checks**, demo and live:
  - The live checks run against a real connector with sample logs from 3 Claude Code sessions, 2 Codex sessions and 1 Antigravity session.
  - One agent with sessions from two providers.
  - Unassigned sessions, and assigning one from the list.
  - A request appears in the queue while another session stays active.
  - The exact command is shown.
  - The real `hook.js` prints Claude Code's "allow" format after the two-click approval.
  - A second decision is refused.
  - Privacy mode hides commands and file names until revealed, and a denial is delivered.
  - Agent add, rename, remove and desk validation work.
  - The decision log shows the approval with the exact command, in the demo and live.
  - The self-check and sample export work from Settings, without private content.
  - No errors and no external requests.
- **Command line:** hook install, backup, uninstall and exact restore, server start, page token, health check, `--doctor` and `--export-samples`.
- **Real logs:** the self-check and sample export were run on this test machine's real Claude Code session log. That showed Claude Code's task-list tools and tool search being counted as "Implementing"; they now count as Planning and Researching, and any unrecognised tool counts as general work rather than editing.

### Not verified

- **On Windows:** installing Node.js through winget, Windows notifications, and performance on a daily-use PC.
- **Real logs** from current versions of the Codex desktop app and the Antigravity desktop app. The parsers follow the formats documented by the open-source pixtuoid project's sample files. Antigravity tool names beyond `read_file`, `run_command` and `grep_search` are mapped by pattern.
- **Claude Code's live behaviour** with the PermissionRequest hook on the user's version. The tests use the documented output format.
- **All-day resource use** on real hardware. The page caps drawing at 60 frames a second (30 while you work in another window, 24 in low-power mode) and draws nothing when hidden; the connector reads at most 4 MB per file per second.

## Known limitations

- **ChatGPT** has no supported local interface: the web app and desktop app run in OpenAI's cloud and write nothing Agent Office may read. Reading the ChatGPT page with a browser extension would be page scraping, which this project excludes. It stays "Not connected".
- **Cloud agents** (Codex cloud tasks, Antigravity remote agents) write nothing locally and aren't shown.
- **Codex approvals** aren't written to its session log, so Agent Office can't see or answer them. Antigravity has no supported external approval interface either.
- **Five desks** in the current layout. More agents can be configured, but only five are shown in the office. The rest are in the team list.
- **Session details are in memory.** After a restart, Agent Office catches up from the last 256 KB of each recent log; open requests from before the restart are gone (the provider's own prompt still works).
- **Inferred, not measured:** statuses and the timeline come from log timestamps. They don't measure productivity.

# Changelog

## 2.5.1

- The self-check in Settings is shown in Norwegian when the page is.
- The countdown in the demo no longer flickers between two numbers while it is paused.
- Changing the language can no longer lose the choice, or your other settings for this browser, when the page loads again.
- ESLint runs in GitHub Actions, and what it found is tidied up.

## 2.5.0

A review of 2.4.0 found faults in privacy, log reading and the page. They are fixed here, each with a test where it could be tested automatically.

**Node.js 22 or newer is now needed.** Older versions no longer get security updates and were never tested here.

### Privacy and safety

- Long logs no longer lose their project at start, so excluded and confidential projects stay hidden. Until the folder of a session is known, its content is hidden whenever you have privacy rules.
- Requests from a session you exclude leave the queue, and a confidential request stays confidential after its session is forgotten.
- Log samples also hide values glued to short options (`-pSecret`) and names deep inside tool input.
- A backup of Claude Code settings without a valid checksum is not restored.
- An empty settings request can't overwrite your settings. If saved settings are damaged, privacy mode is on until you save again.
- The page token in an address works only for the event stream.

### Fixed

- Older Codex sessions that you continue are found again, and a Codex helper is no longer finished before it is.
- Open requests are always shown, also when there are more than a hundred newer ones.
- Replaced log files are read from the start. One oversized line counts once.
- Unassigning a session works when a project rule matched it, and a new project rule replaces the old one. Open requests follow.
- Antigravity sessions learn their project from the files they use.
- An approval counts as confirmed only by activity after it was delivered.
- A bad address or a closed browser window can't stop the connector, and æ, ø, å and emoji survive when a message arrives in pieces.
- `--port` is checked, and a busy port is reported as busy instead of "already running".
- With reduced motion on, the live office is no longer frozen. People change places without walking.
- Agents without a desk, and their sessions, are in the team list.
- Low-power mode keeps its lower resolution. Messages are shown on top of open dialogs. The demo's time limit stops while it is paused.
- Editing an agent's internal ID can't take over another agent's rules.

### New

- Statuses that are assumed, or have no recent log lines behind them, have a dashed outline.
- The timeline can show earlier days, and **Compare days** puts them side by side.
- **Compact view:** the team and the queue in a small window.
- Norwegian, under Settings → This browser. Names, roles you have written and log content are not translated.
- A message on the page when history, the decision log or settings can't be saved.

### Behind the scenes

- `ui.js` and `scene.js` are split into smaller files. People in the 3D office share shapes, so helpers leave nothing behind on the graphics card.
- Without a graphics card, the 3D office is drawn less often, so buttons answer at once.
- Drawing slows down when you work in another window, and logs are read when Windows reports a change, with fewer regular checks.
- The browser tests draw in low-power mode, which makes them faster and steadier.
- GitHub Actions runs static checks, the unit tests on Node.js 22 and 24, and the browser tests before the demo is published.

## 2.4.0

- The demo is published as a web page. It says what the office shows, and one button brings you a request to approve or deny.
- In the demo, an agent now runs the command you approved.
- On phones, the camera buttons no longer cover the agents, and labels stay inside the picture.
- The connection bar no longer shows the word "null" before the connector has answered.

## 2.3.0 · Agent Office

Agent HQ is called **Agent Office** again, as it was in 1.1. The start file, the environment variables (`AGENT_OFFICE_*`) and the data folder (`.agent-office`) have new names. An existing `.agent-hq` folder is still used if it is the only one, and hooks and shortcuts from Agent HQ are recognised. Run Setup again after upgrading, so the hooks point to the new folder.

## 2.2.1

- Uninstalling one copy of Agent HQ no longer removes the shortcuts of another copy on the same PC. It used to match them by name only.
- Setup reads all three answers when they are piped in, and changes nothing if the input ends early.
- Setup and uninstall now have tests, with their own folders for shortcuts and settings.

## 2.2.0

- Plainer wording: the AI tools are called agents, and the queue and office are yours. Internal IDs are unchanged, so saved settings still work.
- New sample data in the demo.
- The browser checks no longer sometimes click the previous request, wait for the queue to update, and ignore a missing favicon.

## 2.1.3

- Agents no longer have numbered IDs. Internally they are `founder`, `chatgpt`, `claude-code`, `codex` and `antigravity`; ones you add are `employee-5` and up. Saved settings, assignment rules, history and the decision log are converted automatically.

## 2.1.2

- Internal agent IDs are no longer shown anywhere: the office, team list, details, queue, notifications, decision log and screens use names (or roles) only. The IDs stay in the settings to keep sessions linked when someone is renamed.

## 2.1.1

- Agents are called after the AI tool they use until you name them: ChatGPT, Claude Code, Codex and Antigravity. Their provider is set to match.
- Unassigned sessions pre-select the one agent set to use that tool, as a suggestion. Nothing is assigned until you click.
- The demo's Claude Code agent now shows two Claude Code sessions.

## 2.1.0 · Troubleshooting and hardening

**Troubleshooting**
- Self-check: `node agent-hq.js --doctor`, **Check Agent HQ.cmd**, or Settings → Troubleshooting. Checks Node.js, the port, settings, each tool's logs and what Agent HQ reads from them, hooks, the hook secret, backups, history and the decision log. Shows your user folder as `~` and contains no prompts, commands, file names or project names.
- Anonymised log samples: `--export-samples` or Settings → Troubleshooting. Keeps only the structure of a few recent logs; skips confidential and excluded sessions; saved locally in `diagnostics`.

**Security and governance**
- Hook secret: hook events must carry a random per-install secret from the Agent HQ data folder. Other programs can no longer post fake requests. The old unauthenticated `/hook/claude` route is removed.
- Decision log: a local record of every approval and denial (with the exact command and whether it was delivered), unanswered expiries, and approvals the session then acted on. Viewer in your queue, retention setting (default 90 days), delete button and `--delete-decisions`.
- The connection bar warns when Claude Code hooks point to another folder or an older version.

**Accuracy**
- Claude Code's task-list tools now count as Planning and tool search as Researching. Unrecognised tools in all three providers count as general work, not Implementing. (Found by running the self-check on real logs.)

**Upgrading from 2.0:** unzip over the same folder and start Agent HQ; it creates the hook secret and the new `hook.js` uses it. If you unzip to a different folder, run Setup again so the hooks point there. Until the hooks and secret match, hook events are refused and Claude Code shows its normal prompts.

## 2.0.0 · Agent HQ (Phase 1: foundation)

Agent Office becomes **Agent HQ**.

**Identity and team**
- Permanent agents (the user and four AI agents) with dedicated desks and configurable appearance, provider, model and assignment.
- Agent manager: add, rename, configure and remove agents without code changes.
- Sessions are linked to agents only by explicit session or project rules, never by provider. Unmatched sessions wait in Unassigned sessions.

**Sessions and statuses**
- Multiple simultaneous sessions per provider and per agent, each with its own activity, timestamp, project, model and requests.
- Eleven statuses: Working, Planning, Researching, Implementing, Testing, Waiting for you, Blocked, Completed, Idle, Disconnected, Unknown or stale.
- Agent details: provider and model (configured vs. seen in logs), assignment, project, last activity, sessions, completions and failures, recent files, and an estimated timeline clearly labelled as such.

**Your queue and approvals**
- One queue for everything that needs the user, showing the originating agent, session, project and provider. The agent still walks into your office.
- Commands shown complete and unmodified. Two-click decisions. Delivery, expiry, failure, denial and "session continued" are each shown.
- Decisions bound to one session and one exact command, usable once, expiring after 100 seconds. Approve from your office is off by default; Claude Code's own prompt remains the fallback.
- Hardened against other websites (Host, token and Origin checks), clickjacking (frame-ancestors, X-Frame-Options, frame detection) and stale or mismatched decisions.

**Privacy and data**
- Privacy mode, hidden project names, include, exclude and confidential project lists, per-session hiding, and confidential agents (ChatGPT by default).
- Notifications never contain commands, prompts, files or projects.
- History retention setting (default 7 days) and history deletion from the app or command line.
- No external requests: system fonts replace Google Fonts; three.js stays bundled.

**Setup and reliability**
- Timestamped, checksummed backups before every change to Claude Code settings; exact restore with `--restore-settings`; `--list-backups`; `--uninstall` and an uninstall launcher.
- Resilient log reading: partial, corrupt, oversized and truncated lines, split UTF-8, bounded reads, catch-up after restart.
- Drawing capped at 60 frames a second (24 in low-power mode).
- Modular connector (`server/`) and page (`web/js/`), 49 automated tests and a 32-check browser smoke test.

**Removed**
- One character per AI tool, provider-keyed state, and the old single settings backup.

## 1.1.0 · Agent Office

The prototype: 3D office with four agents (Claude Code, Codex, Antigravity, ChatGPT), Windows connector for Claude Code, Codex and Antigravity logs, Claude Code approvals from the office, alerts, setup and bundled 3D library.

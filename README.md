# Agent Office

[![Tests](https://github.com/KristofferM1996/agent-office/actions/workflows/tests.yml/badge.svg)](https://github.com/KristofferM1996/agent-office/actions/workflows/tests.yml)

**A 3D office in the browser that shows what my AI coding agents are doing, and which one needs an answer.**

When several AI coding agents work at the same time, each in its own window, it is hard to see which one is busy, which one has stopped and which one is waiting for an answer. In Agent Office, each agent is a person who moves to the part of the room that matches what it is doing. An agent that needs you walks into your office, and the request appears in your queue.

It works with Claude Code, Codex and Antigravity. It reads the session logs those tools already write on the PC. It never calls an AI model and sends nothing over the internet.

## [Open the demo in your browser](https://kristofferm1996.github.io/agent-office/)

Choose **Send me a request**, watch the agent walk to your desk, then approve or deny what it wants to do. The activity is made up, and the page is not connected to any AI tool. You can also open `web/index.html` from a copy of the repository.

![The office, with four agents and simulated activity](docs/screenshots/office-day.png)

*All screenshots show made-up activity.*

`Node.js` · `JavaScript` · `three.js` · `GitHub Actions`

## How it works

```
Claude Code, Codex, Antigravity ── session logs ──► Node.js server on 127.0.0.1 ──► browser page
                                                         ▲                              │
                                                         └── settings and decisions ────┘
```

- **Node.js 22 or newer, no packages to install.** three.js is included for the 3D view, under its [MIT licence](web/vendor/three-LICENSE.txt).
- **One parser per tool** turns log lines into the same small set of events, such as reading, editing, running a command or asking.
- **Sessions are kept apart.** Two Claude Code sessions never overwrite each other's status or requests.
- **Private data is removed on the server,** before anything reaches the browser.
- **Answering a permission request from the page is off by default.** When it is on, each decision takes two clicks and is tied to one session and one exact command.

[OVERVIEW.md](OVERVIEW.md) covers the design, the security model and what has been tested.

## Try it

You need Windows, and Claude Code, Codex or Antigravity. Double-click **Setup.cmd**. It asks before it installs or changes anything, and every choice defaults to the safe one. To remove Agent Office, double-click **Uninstall Agent Office.cmd**.

The [user guide](docs/USER_GUIDE.md) covers the first run, agents, approvals, privacy settings, the command line and troubleshooting.

## Tests

- `npm test` runs the unit and server tests, and `npm run check` the static checks (Node.js 22 or newer, no dependencies).
- `npm run lint` runs ESLint, which npx downloads the first time. Agent Office itself never needs it.
- `npm run test:ui` runs the browser smoke test if Playwright with Chromium is available. Add `-- --shots docs/screenshots` to refresh the screenshots.
- GitHub Actions runs all of them, also in a browser, and publishes the `web` folder as the demo when they pass.

## Limits

- Statuses are worked out from log timestamps. They are not a measure of productivity.
- ChatGPT has no local logs, so it is shown as not connected. Cloud tasks are not shown either.
- Only Claude Code requests can be answered from the page. Codex and Antigravity must be answered in their own windows.
- Setup's questions, hooks and shortcuts are tested automatically on Windows. Installing Node.js through winget is not.
- The log formats belong to other companies and can change without notice.

The code was written with AI coding agents. [MIT licence](LICENSE). three.js has [its own licence](web/vendor/three-LICENSE.txt).

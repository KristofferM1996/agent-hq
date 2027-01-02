# Agent Office user guide

For an overview of the project, see the [README](../README.md).

## Install on Windows

1. Unzip Agent Office to a folder that stays put, for example `C:\Users\<you>\agent-office`.
2. Double-click **Setup.cmd**. It installs Node.js if needed (it asks first) and then asks three questions, each defaulting to the safe choice:
   - **Add the Claude Code hooks?** Default **No**. The hooks only report events to Agent Office, and are needed to show permission requests and to answer them from your office. Your Claude Code settings are backed up first.
   - **Put a desktop shortcut?** Default Yes.
   - **Start with Windows?** Default No.
3. Agent Office opens in your browser at http://localhost:4317. Keep the black Agent Office window open while you use it.

Afterwards, start it with **Start Agent Office.cmd** or the desktop shortcut.

### First run checklist

- The connection bar under the title shows **Connector: Connected** and, for each tool, **Logs found**.
- New sessions appear under **Unassigned sessions**. Agent Office never guesses who a session belongs to: assign each one (or its whole project) to an agent.
- Do one small task in each tool and check the right person moves.
- If a tool says **No logs found**, see [Troubleshooting](#troubleshooting).
- Double-click **Check Agent Office.cmd** (or Settings → Troubleshooting → Run self-check) and send the report if anything looks wrong.

## Using Agent Office

### The team

Each agent has a desk, and keeps who they are when their provider, model or sessions change.

| Name (until you change it) | Role | Desk |
|---|---|---|
| You | Reviews and approves | Corner office |
| ChatGPT | Advisor (confidential by default) | Desk 3 |
| Claude Code | Software Engineer | Desk 1 |
| Codex | Quality & Reliability Engineer | Desk 2 |
| Antigravity | Product Researcher | Desk 4 |

Each agent is called after the AI tool they use until you give them a name in **Agents**. The name is only a label: a session still belongs to an agent only once you assign it. When exactly one agent is set to use a session's tool, the Unassigned sessions list pre-selects them as a suggestion, and nothing is assigned until you click.

Behind the scenes each agent also has an internal ID (such as `claude-code`, or `employee-5` for the next one you add). It's never shown in the office; it only keeps sessions linked to the right person when you rename someone.

Click a person, or their card, for details: name and role, provider and model, assignment, current activity, project, last activity, open requests, every session with its own status, completions and failures, recent files and an estimated timeline. The timeline is estimated from log timestamps and is not a measure of productivity. Choose an earlier day above it, or open **Compare days**, to look back as far as your history goes.

### Statuses

| Status | Meaning |
|---|---|
| Working, Planning, Researching, Implementing, Testing | What the latest log entry shows |
| Waiting for you | A request is open for you |
| Blocked | The last command failed and nothing has happened for two minutes |
| Completed | Finished a task in the last ten minutes |
| Idle | Nothing in progress |
| Unknown or stale | No log entry for fifteen minutes while a task seemed to be running |
| Disconnected | No sessions, or the connector isn't running |

An agent with several sessions shows the most urgent status across them.

A dashed outline means the status is less certain: it is assumed from older log lines, or there are no recent ones. **How sure** in the details says which.

### Agents and assignments

Click **Agents** to add, rename, configure or remove agents, choose desks, set the provider, model and current assignment, mark someone confidential, and change their appearance. Changes are saved on your PC and the office updates immediately.

Sessions are linked to agents only by rules you set:

- **A project:** a folder name such as `demo-api`, or a path such as `C:\code\demo`. `*` works as a wildcard. Optionally only for one provider.
- **A single session ID.**

The quickest way is **Assign this session** or **Assign this project** in the Unassigned sessions list. A rule that names only a provider is refused, because a provider doesn't identify a person.

### Your queue

Everything that needs you is listed in your queue, with the agent, provider, project, folder and session it came from. The agent also walks into your office, a notification appears, and the tab title shows the count.

There are two kinds of request:

- **Answer it in the provider:** a question or permission prompt that the provider shows in its own window. Agent Office lists it so nothing is missed, and marks it answered once the session moves on.
- **Waiting for your decision:** a Claude Code permission request you can answer from your office (see below).

### Approving from your office (off by default)

When **Approve from your office** is on (Settings → Approvals, after confirming you understand it) and the Claude Code hooks are installed, Claude Code waits up to 100 seconds for your decision in Agent Office:

1. Open the request. The command is shown exactly as received: complete, never shortened or reformatted, with all its arguments.
2. Click **Approve…** or **Deny…**, then **Confirm**. Nothing is ever approved automatically.
3. The queue confirms whether Claude Code received the decision, and later whether the session continued. Expired, failed, denied and pending requests are each shown as such.

If you don't answer in time, or Agent Office isn't open, Claude Code shows its normal permission prompt instead. Each decision is tied to one session and one exact command and can be used only once.

The hooks prove who they are with a random secret that Setup creates in your Agent Office data folder, so other programs can't send Agent Office fake requests.

Codex and Antigravity don't offer a supported way to answer from outside their own windows, so their requests are always answered there.

### Privacy

In **Settings → Privacy**:

- **Privacy mode** hides prompts, commands, file names and folders everywhere. A request stays hidden until you click **Show full request**.
- **Hide project names.**
- **Only include** and **Never include** project lists. Excluded sessions are ignored completely.
- **Confidential projects** are shown in the office without prompts, commands, files, folders or project names. Use this for quarantined research. Marking an agent confidential does the same for all their sessions (the Advisor is confidential by default).
- **Hide this session** on any session removes it until you show it again in Settings.

Notifications only ever say who needs you, never what the request is. Hidden information is removed by the connector, so it never reaches the browser.

### Decision log

Click **Decision log** in your queue to see every approval and denial you made in Agent Office, with the agent, provider, project, the exact command and whether it was delivered. It also records requests that expired without an answer, and when a session continued after your approval. Requests from confidential sessions are recorded without the command, folder or project; a fingerprint (hash) of the command still identifies it.

The log is stored only on your PC and kept for 90 days by default (Settings → History). **Delete decision log now** removes it.

### History

Activity history is kept for 7 days by default (Settings → History, 1 to 365 days) in your Agent Office data folder. **Delete activity history now** removes it all. Apart from history, Agent Office stores only your settings, the decision log, the hook secret and backups of your Claude Code settings.

### Compact view

**Compact view** opens a small window with only the team and your queue, for a second screen. Requests can be answered there too. Leave it with **Full view**.

### Settings for this browser

Sounds, desktop notifications (only when the tab is in the background), name tags and **low-power mode** (24 frames a second, no shadows, lower resolution) are saved in your browser. So is the **language**, English or Norwegian. Text from logs is not translated, and the self-check is translated on the page but not on the command line.

## What's connected

| Tool | How | What you see |
|---|---|---|
| Claude Code (terminal) | Session logs, plus optional hooks | Full activity. Permission requests need the hooks; answering from your office also needs Approve from your office. |
| Codex app and CLI | Session logs in `%USERPROFILE%\.codex\sessions` | Full activity for local tasks. Cloud tasks write nothing on your PC. Approval prompts aren't logged. |
| Antigravity app, IDE and CLI | Transcripts in `%USERPROFILE%\.gemini\...\brain` | Activity for local agents. Some tool names are mapped by pattern and may show as "Using …". |
| ChatGPT | Not connected | There's no supported local interface. See [OVERVIEW.md](../OVERVIEW.md). |

## Uninstall

Double-click **Uninstall Agent Office.cmd** (or run `node agent-office.js --uninstall`). It removes Agent Office's Claude Code hooks (backing up your settings first) and its shortcuts. Then delete the Agent Office folder, and `%USERPROFILE%\.agent-office` if you also want to remove settings, history and settings backups.

## Command line

```
node agent-office.js                  Start Agent Office
node agent-office.js --open           Start and open it in your browser
node agent-office.js --setup          Guided setup (asks before changing anything)
node agent-office.js --install-hooks  Add the Claude Code hooks (backs up settings first)
node agent-office.js --remove-hooks   Remove the Claude Code hooks (backs up settings first)
node agent-office.js --list-backups   List backups of Claude Code settings
node agent-office.js --restore-settings [latest|file]   Restore Claude Code settings exactly as they were
node agent-office.js --delete-history Delete saved activity history
node agent-office.js --delete-decisions  Delete the decision log
node agent-office.js --doctor [--save] Check everything Agent Office needs (--save writes the report to diagnostics\)
node agent-office.js --export-samples Save anonymised log samples to diagnostics\
node agent-office.js --uninstall      Remove hooks and shortcuts
```

Keep the default port (4317) if you use the hooks. With `--port`, set the environment variable `AGENT_OFFICE_PORT` to the same number for Claude Code.

## Where things are

| What | Where |
|---|---|
| Settings, agents, history, decision log, backups, hook secret | `%USERPROFILE%\.agent-office` (or `AGENT_OFFICE_DATA`) |
| Self-check reports and log samples | `diagnostics` next to Agent Office |
| Claude Code logs | `%USERPROFILE%\.claude\projects` (or `CLAUDE_CONFIG_DIR`) |
| Codex logs | `%USERPROFILE%\.codex\sessions` (or `CODEX_HOME`) |
| Antigravity logs | `%USERPROFILE%\.gemini` (or `AGENT_OFFICE_GEMINI_DIR`) |

## Troubleshooting

**Start with the self-check.** Double-click **Check Agent Office.cmd**, or use Settings → Troubleshooting → **Run self-check**. It checks Node.js, the port, your settings, each tool's logs (and what Agent Office makes of them), the Claude Code hooks and secret, backups, history and the decision log. Your user folder is shown as `~`, and the report has no prompts, commands, file names or project names, so you can send it as it is.

**Anonymised log samples** help fix how Agent Office reads a tool's logs. Check Agent Office.cmd asks whether to save them; Settings → Troubleshooting has a button too. They keep only the structure of a few recent logs: every prompt, reply, file and folder name, URL, ID and command argument is replaced, times are shifted, and sessions Agent Office treats as confidential or excluded are left out. Open the file to check it before you send it. Nothing is sent anywhere by Agent Office.


- **Nobody moves.** Check the connection bar. New sessions wait under Unassigned sessions until you assign them.
- **A tool says No logs found.** Use that tool once, then wait a few seconds. If you moved its folder, set the environment variable in the table above before starting Agent Office.
- **The page says it is out of date or shows nothing.** Agent Office makes a new page key each time it starts. The page reloads by itself; if not, reload it.
- **"Agent Office is already running".** It is open in another window; the browser opens the running one. If another program uses the port, the message says so: close that program, or start with `--port`.
- **Approvals don't appear in Agent Office.** Install the hooks, restart Claude Code sessions, and keep an Agent Office page open. Approve from your office must be on to answer from Agent Office.
- **"Set up for another folder" next to the hooks.** You moved the Agent Office folder or still have Agent HQ's hooks. Run Setup again from the current folder.
- **Undo a change to Claude Code settings.** `node agent-office.js --restore-settings latest`.

# Rollback

Agent HQ never changes your AI tools except Claude Code's `settings.json`, and only when you install or remove its hooks. Everything else is in its own folder and in `%USERPROFILE%\.agent-hq`.

## Undo a change to Claude Code settings

Every change is preceded by a timestamped backup in `%USERPROFILE%\.agent-hq\backups`.

```
node agent-hq.js --list-backups
node agent-hq.js --restore-settings latest
```

`latest` restores the newest backup, which is the state just before the last change. To go further back, pass a file name from the list. Restoring writes the exact original bytes, removes `settings.json` if it didn't exist then, refuses a backup that has been altered, and backs up the current state first, so a restore can itself be undone.

Restart open Claude Code sessions afterwards.

## Go back to an earlier version

Stop Agent HQ, replace the folder with the earlier version, and start it again. Settings in `%USERPROFILE%\.agent-hq\config.json` are read by any 2.x version; unknown fields are ignored and missing ones get defaults.

## Remove Agent HQ completely

Run `Uninstall Agent HQ.cmd`, then delete the Agent HQ folder and `%USERPROFILE%\.agent-hq`.

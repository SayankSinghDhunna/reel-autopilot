---
description: Run Reel Autopilot every day (scheduled task or cron recipe)
---
Read `${CLAUDE_PLUGIN_ROOT}/docs/schedule.md` and follow it:

- In the Claude desktop app, if a scheduled-tasks tool is available, offer to create the daily task described there
  (ask for the time first; 08:30 is the default). Create it only after the user says yes.
- Otherwise show the cron lines from `node "${CLAUDE_PLUGIN_ROOT}/src/cli.mjs" schedule`.
- The poster job is only needed when `posting.mode` is `approve` or `autopost`. Say so, and never switch the mode
  yourself.

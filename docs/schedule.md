# Run it every day

Two separate jobs. The first makes reels; the second posts them, and you only need it if you turned posting on.

## 1. The daily run (makes reels)

It's a normal Claude Code chat, so it runs on your Claude plan. No API key.

**Claude desktop app (recommended).** Ask Claude: `/reel-autopilot:schedule`, or create a scheduled task by hand:

- **Name:** reel-autopilot-daily
- **When:** every day, 08:30
- **Folder:** your workspace (e.g. `~/reel-autopilot`)
- **Prompt:**

  ```
  /reel-autopilot:run
  Then tell me in one line what was queued and whether anything needs me.
  ```

The first run may ask you to allow tools (web search, web fetch, `node`). Approve them once.

**cron (macOS / Linux).** `reelauto run` starts `claude -p` with only the tools it needs allowed:

```
30 8 * * *  cd ~/reel-autopilot && REELAUTO_HOME=~/reel-autopilot node /path/to/reel-autopilot/src/cli.mjs run >> ~/reel-autopilot/run.log 2>&1
```

`reelauto schedule` prints these lines with your real paths. The computer must be awake at that time.

**Claude API instead.** Put `"engine": { "default": "api" }` in your settings (or run `reelauto run --engine api`)
and sign in with `ant auth login`, or set `ANTHROPIC_API_KEY`. Research then runs through the API's web search and
web fetch tools and is billed per token.

## 2. The poster (only for `approve` or `autopost` mode)

```
*/15 * * * *  REELAUTO_HOME=~/reel-autopilot node /path/to/reel-autopilot/src/cli.mjs due --live >> ~/reel-autopilot/post.log 2>&1
```

Every 15 minutes it posts reels whose slot started in the last 3 hours, and only those that pass every gate
(see the README's safety section). In `queue` mode it posts nothing, so you don't need it.

## What a scheduled run never does

- Change your posting mode, approve a reel for you, or post in `queue` mode.
- Post a reel that is pulled, failed its check, needs a person to look, or isn't a final render.
- Post the same caption twice in 24 hours.

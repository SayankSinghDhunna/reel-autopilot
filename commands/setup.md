---
description: Install what Reel Autopilot needs (ffmpeg, HyperFrames, Node packages), make a workspace and run the doctor
argument-hint: "[--example ai-news|cafe-sample] [--no-system]"
---
Set up Reel Autopilot on this machine.

1. Run: `bash "${CLAUDE_PLUGIN_ROOT}/install.sh" $ARGUMENTS`. On macOS it uses Homebrew for ffmpeg and node; on Linux
   it prints the apt line for anything missing. It fetches HyperFrames and its Chrome, makes the workspace
   (`~/reel-autopilot`) with a settings file, and runs the doctor. Don't run `sudo` yourself.
2. Show the doctor's result and the exact fix for anything missing.
3. Then help the user fill in `reel-autopilot.config.json`: ask for their page's niche, audience, 3-5 topics, 2-5
   sources they trust, the tone, and their brand name. Keep `posting.mode` at `queue` unless they ask otherwise.
4. Next step in one line: "Say: make today's reels" (or `/reel-autopilot:run`).

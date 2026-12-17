---
description: Pull a reel so it never posts (or undo a pull)
argument-hint: "<reel id or words from its title> [--undo]"
---
Find the reel the user means with `node "${CLAUDE_PLUGIN_ROOT}/src/cli.mjs" status` (match $ARGUMENTS against the ids
and titles; ask if more than one fits). Then run `node "${CLAUDE_PLUGIN_ROOT}/src/cli.mjs" pull <id>` (add `--undo`
if they asked to undo) and confirm in one line.

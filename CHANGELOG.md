# Changelog

## 0.1.0 · 2026-12-17

First release.

- Daily run (`reelauto run`, `/reel-autopilot:run`, the `autopilot` skill): research news on your topics, write
  sourced items, check, build, render and queue. Runs through `claude -p` on your Claude subscription; `--engine api`
  uses the Claude API with web search and web fetch instead.
- The safety check (`reelauto check`): every fact's quote fetched and matched on its source page, every number on
  screen, in the voice-over and in the caption traced to a quote, fresh sources only, blocked topics, words that need
  a person, public figures only, no audio but the voice-over and the bundled CC0 effects, caption limits.
- Reel builder: local Kokoro voice-over, local Whisper word timings aligned to the script's spelling, HyperFrames
  composition with a hook card, source clipping, beats (number, note, stamp, list, quote), word-by-word captions and an
  end card. Three looks: paper, navy, mono; per-reel override.
- Renders one at a time (lock + check for other HyperFrames renders). Final = standard quality, -14 LUFS, 48 kHz, with
  checks for loudness, sample rate and black frames.
- Queue with posting slots, three modes (queue, approve, autopost), approve, pull and undo.
- Tracker page (`reelauto tracker`, `--serve` for working buttons on 127.0.0.1).
- Instagram Reels poster through the Graph API (direct upload), dry run by default, re-checks every gate at post time,
  no duplicate captions within 24 hours.
- `reelauto doctor`, `install.sh`, two example settings (made-up cafe sample, AI news), 15 tests.

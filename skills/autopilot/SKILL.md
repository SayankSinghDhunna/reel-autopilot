---
name: autopilot
description: Run a faceless short-video page that makes its own content. Finds today's news on the page's topic, writes a short script with every fact quoted from a cited source, renders a captioned 9:16 reel in code, and queues it for review (or posts it, only if the user switched auto-post on). Use when the user says "make today's reels", "run the autopilot", "run reel autopilot", "make a reel about <news>", or asks to fill their reel queue.
---

# Reel Autopilot: the daily run

You make short vertical news reels for the page described in the user's settings. Code checks your work after you;
your job is to find real stories and write them so that every fact traces to a source.

`reelauto` below means `node "${CLAUDE_PLUGIN_ROOT}/src/cli.mjs"` (or the `reelauto` command if it's on PATH).
The workspace is `$REELAUTO_HOME` (default `~/reel-autopilot`).

## 0. Read the settings and the queue
1. `reelauto status`. If it says there are no settings, run `reelauto init` and ask the user to fill in the page,
   news, voice and look sections, then stop.
2. Read `reel-autopilot.config.json` in the workspace: page, news (topics, sources, max_age_days, reels_per_run),
   voice (tone, hook_rule, length), look and posting.mode.
3. Read the item format: `${CLAUDE_PLUGIN_ROOT}/docs/item-format.md`.

## 1. Research (only news from the last `news.max_age_days` days)
- Use WebSearch for each topic, plus the listed sources. Prefer the primary source (the company's own post, the
  official report) over an aggregator. Note each page's URL, publisher, headline and date.
- Skip stories already in the queue (titles in `reelauto status`) and stories older than the limit.
- Shortlist a few, then pick the `reels_per_run` strongest for this audience: a concrete change, with a number or a
  known name, that matters to them this week. Skip a day rather than force a weak story.
- Never choose: politics, elections, religion, war, crime stories about named people, or anything about a private
  person. If a story needs an accusation (fraud, lawsuit, lied...), skip it.

## 2. Write each item
Open the source page with WebFetch and copy the exact sentences you rely on. Then write
`<workspace>/inbox/<YYYY-MM-DD>-<slug>.json` in the item format:
- `hook`: the first 2 seconds. A concrete fact with a number or a known name (the settings' `voice.hook_rule`).
  Never a lesson, a question or "you need to".
- `script`: the voice-over, `voice.length_seconds` long at about 2.6 words a second. It opens by saying the hook.
  Plain sentences, numbers as digits, no em dashes, no hype words. It says nothing the sources don't say.
- `beats`: 2-4 visual moments keyed to spoken words: a `number` for the key figure, a `list` for steps, a `note`
  for the why, a `stamp` for the one-word takeaway, a `quote` for a line from the source.
- `facts`: one per claim, with the quote copied word for word from the page and the source's index.
- `sources`: publisher, headline, URL, date. Don't write snapshot files yourself; the check fetches each page.
- `people`: every person named, with their public role and `"public": true`. Private people never appear.
- `caption`: opens with `voice.caption_cta`, 2-3 short paragraphs, credits the sources by name. No links.

## 3. Check, then make
1. `reelauto check-file <file>`. It fails when a number isn't inside one of your quotes, a quote isn't on the page,
   a blocked topic appears, or a person isn't a listed public figure. Fix the item (or drop the story) and re-run
   until it passes. Never change a quote to make it pass: quotes are copied, not written.
2. `reelauto make <file>`: it checks again, makes the voice-over and captions, builds the reel, renders a draft and
   then the final (one render at a time), and queues it with the next open posting slot.
   - Before rendering, look at a few frames (`npx --yes hyperframes@0.6.97 snapshot --frames 6` in the reel's
     folder, then read `snapshots/contact-sheet.jpg`). Fix overlaps or cut-off text in item.json and rebuild.
   - If free disk is under 5 GB, stop after `reelauto build <id>` and say so.
3. The mode decides what happens next, and only the code sets it:
   - `queue` (default): nothing posts. The reel waits in the tracker for the user to download and post.
   - `approve`: posts only what the user approves (`reelauto approve <id>` or the tracker's Approve button).
   - `autopost`: a reel whose check passes with nothing to review is approved as `auto` and posts in its slot.
   Never change `posting.mode`, never approve on the user's behalf, never run `reelauto post --live` or
   `reelauto due --live` yourself. Posting is the scheduled poster's job.

## 4. Hand off
- `reelauto tracker` (it rebuilds `tracker.html` in the workspace).
- Reply in a few lines: each reel made (title, slot, check result, source), anything skipped and why, and anything
  that needs the user (reels marked "needs a look", render or check failures).

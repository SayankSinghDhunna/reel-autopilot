<p align="center"><img src=".claude-plugin/icon.png" width="96" alt="Reel Autopilot"></p>

# Reel Autopilot

**A faceless page that runs itself. News in, sourced and captioned 9:16 reels out. Runs on your Claude subscription.**

A Claude Code plugin. Set a topic once. Every day it finds the news, writes a short script where every fact is quoted
from a cited source, renders a captioned vertical reel in code, and puts it in a review queue. Posting to Instagram is
off until you switch it on.

<p align="center"><img src="docs/media/hero.gif" width="100%" alt="Three sample reels made by Reel Autopilot, in the paper, navy and mono looks"></p>

<p align="center"><sub>Three reels it made for a <b>made-up</b> sample page about running a cafe (the publications are invented too, and
labelled "sample"). Paper, navy and mono looks. Watch them with sound: <a href="docs/media/samples/oat-milk.mp4">oat milk</a> ·
<a href="docs/media/samples/saturday-rush.mp4">Saturday rush</a> · <a href="docs/media/samples/vela-espresso.mp4">espresso machine</a>.</sub></p>

## The problem

A faceless news page wins on consistency: one good reel a day, every day. Doing that by hand means reading the news,
writing a script, recording or generating a voice, cutting captions word by word and designing every frame. That's
two hours a reel. The tools that automate it make generic AI slop, invent numbers, and post things you never saw,
which is how a page gets a correction, a strike, or a legal letter.

Clip OS cuts a video you already have. Reel Autopilot makes content from nothing, and it is built so that it can't
make things up.

## How it works

```
research  ->  write  ->  check  ->  build  ->  render  ->  queue  ->  (post, only if you turned it on)
```

1. **Research.** Claude searches the topics and sources in your settings for news from the last few days, prefers the
   primary source (the company's own post, the official report), and skips stories it already covered.
2. **Write.** One item per story: a hook for the first 2 seconds, a 15-35 second script, 2-4 visual beats, the
   caption, and a list of facts, each with the exact sentence it comes from and the source's URL and date.
3. **Check.** Code, not a prompt, checks the item against the source pages (below). A failed item never gets built.
4. **Build.** A local voice-over ([Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), no cloud), word timings from
   local Whisper, and a [HyperFrames](https://www.npmjs.com/package/hyperframes) composition: hook card, the source
   as a clipping, beats keyed to the spoken word (count-up numbers, notes, stamps, lists, quotes), word-by-word
   captions, an end card. It's plain HTML + GSAP: open it and edit anything.
5. **Render.** Draft, then final: standard quality, loudness at -14 LUFS, 48 kHz audio. One render at a time, so an
   8 GB laptop copes.
6. **Queue.** The reel gets the next open posting slot and lands in the tracker with its sources and check result.

## Safe by default

Your page's name is on every reel, so the rules are features, and they run in code before anything can post.

| Rule | What the code does |
|---|---|
| **Every fact has a source** | Each claim carries an exact quote, and the check fetches the source page and confirms the quote is on it, word for word. The source (publisher, headline, URL, date) is written into the queue item and the caption credits it. |
| **No invented numbers** | Every number in the hook, voice-over, on-screen beats and caption must appear inside a verified quote. "Two new mills" in the source and "2 new mills" on screen fails. |
| **Fresh news only** | Sources older than `news.max_age_days` fail, unless you mark an item evergreen. |
| **No politics** | Words from `rules.blocked_topics` (elections, parties, ministers, war...) fail the item. Edit the list for your niche. |
| **No defamation** | Words that read as an accusation (fraud, lied, sued...) send the reel to a person, never to auto-post. |
| **No private people** | Anyone named must be listed as a public figure with their public role. A name the sources don't back up needs a person. |
| **No third-party music** | A reel may only contain its own voice-over and two bundled CC0 sound effects. Any other audio file fails the check. |
| **Queue by default** | `posting.mode` is `queue`: nothing posts. `approve` posts only what you approve. `autopost` posts only reels whose check passed with nothing to review. Only you change the mode. |
| **Pull it** | One button (or `reelauto pull <id>`) and a reel never posts, in any mode. Undo is one click too. |
| **Checked again at post time** | The poster re-runs the check, refuses drafts, pulled or unapproved reels, audio above 48 kHz and over-long captions, and never posts the same caption twice in 24 hours. |

## The tracker

<p align="center"><img src="docs/media/tracker.png" width="100%" alt="The tracker page with sample reels: one failed its check (a number not in any quote), one approved, one waiting, one pulled"></p>

`reelauto tracker` writes one local page: what needs you, what's up next, what posted, what you pulled. Each card has
the reel, its slot, the check result, every source and quote, and the caption. `reelauto tracker --serve` makes the
Approve and Pull it buttons work (it listens on `127.0.0.1` only). Above, the sample page in `approve` mode: one story
failed its check because "30%" isn't in any quote.

## Install

In Claude Code:

```
/plugin marketplace add SayankSinghDhunna/reel-autopilot
/plugin install reel-autopilot@reel-autopilot
/reel-autopilot:setup
```

Or from a terminal:

```bash
git clone https://github.com/SayankSinghDhunna/reel-autopilot && cd reel-autopilot && ./install.sh
```

`install.sh` installs ffmpeg and Node with Homebrew on macOS (on Linux it prints the apt line), fetches HyperFrames and
the Chrome it renders with, makes your workspace in `~/reel-autopilot`, and runs the doctor. Add
`--example cafe-sample` to start from the sample page, or `--example ai-news` for an AI-news page.

`reelauto doctor` names exactly what is missing and how to fix it:

```
✓ Node.js 20+                                        v24.10.0
✓ ffmpeg + ffprobe                                   ffmpeg version 8.1.1
✓ Python 3                                           Python 3.11.9
✓ HyperFrames 0.6.97 (render, voice, captions)       0.6.97
✓ Chrome for rendering                               found
✓ Claude Code (daily run on your subscription)       2.1.348 (Claude Code)
– Anthropic SDK (only for --engine api)              not installed
    fix: cd <the reel-autopilot folder> && npm install
✓ Workspace settings                                 ~/reel-autopilot/reel-autopilot.config.json
✓ Posting mode                                       queue (safe default: nothing posts)
✓ Free disk (5 GB+ for renders)                      21 GB
✓ Memory                                             8 GB (8 GB is enough; renders run one at a time)
```

Needs: macOS or Linux, Node 20+, Python 3, and Claude Code logged in to a Claude plan.

## Use it

In Claude Code, just ask: *"make today's reels"*, or `/reel-autopilot:run`.

Or from a terminal:

```bash
reelauto run                    # the daily run, through `claude -p` on your subscription
reelauto status                 # every reel and where it stands
reelauto tracker --serve        # review, approve, pull
reelauto schedule               # the lines to run it every morning (installs nothing)
```

**No API key needed.** The daily run is a Claude Code chat, so it counts toward the plan you already pay for. Prefer
the API? `reelauto run --engine api` uses Claude's web search and web fetch tools with `ANTHROPIC_API_KEY` (or
`ant auth login`), billed per token.

| Command | What it does |
|---|---|
| `/reel-autopilot:run [n]` | The daily run: research, write, check, build, render, queue |
| `/reel-autopilot:setup` | Installs what's missing, makes a workspace, helps you fill in the settings |
| `/reel-autopilot:doctor` | Checks ffmpeg, HyperFrames, Claude Code and your settings |
| `/reel-autopilot:status` | What posts next, what needs you |
| `/reel-autopilot:pull <reel>` | Pull a reel so it never posts |
| `/reel-autopilot:schedule` | Run it every day (Claude desktop scheduled task or cron) |

Step by step: `reelauto make <item.json>` runs one item through check, build, render and queue; `reelauto check <id>`,
`build`, `render [--final]`, `queue`, `approve`, `pull [--undo]`, `post <id> [--live]` and `due [--live]` each do one
step. Preview a reel before rendering: `cd ~/reel-autopilot/reels/<id> && npm run dev`.

## Settings

One file, `~/reel-autopilot/reel-autopilot.config.json`. Your page, not the code, decides what gets made.

| Section | What you set |
|---|---|
| `page` | Name, niche, audience, language |
| `news` | Topics, the sources you trust, extra search words, `max_age_days`, reels per run |
| `voice` | Tone, the hook rule, the voice (any [Kokoro voice](https://huggingface.co/hexgrad/Kokoro-82M)), speed, length, caption opener, hashtags |
| `look` | `paper`, `navy` or `mono`, your brand name, the kicker, accent colours, end card line |
| `posting` | `mode` (queue / approve / autopost), timezone, posting times, minimum lead time |
| `rules` | Blocked topics, words that need a person, numbers-in-quotes, no em dashes |
| `engine` | `claude` (default, your subscription) or `api`, and the API model |

Two examples ship with it: [`examples/cafe-sample`](examples/cafe-sample) (the made-up page above, with its items and
source files) and [`examples/ai-news`](examples/ai-news) (the settings behind a real AI-news page for founders, made
generic). The item format is in [docs/item-format.md](docs/item-format.md).

## Posting (optional)

In `queue` mode you download each reel from the tracker and post it yourself, with whatever trending sound you like.
For `approve` or `autopost`, add your Instagram keys to the workspace `.env` ([docs/instagram.md](docs/instagram.md))
and schedule the poster ([docs/schedule.md](docs/schedule.md)). It uses Meta's official Graph API with a direct upload,
so your video never needs a public URL. `reelauto post <id>` without `--live` is a dry run.

## What's in a workspace

```
~/reel-autopilot/
  reel-autopilot.config.json   your settings
  .env                         Instagram keys (only for posting; never committed)
  queue/<id>.md                one file per reel: slot, check, approval, sources, quotes, caption
  reels/<id>/                  item.json, check.json, sources/ (page snapshots), index.html (the reel), renders/
  posted/<id>.md               link and numbers for what went out
  tracker.html                 the tracker
```

Set `REELAUTO_HOME` to keep it somewhere else.

## What's inside

| Part | What it does |
|---|---|
| `skills/autopilot` | Lets Claude run the whole day when you say "make today's reels" |
| `commands/` | `run`, `setup`, `doctor`, `status`, `pull`, `schedule` |
| `src/check.mjs` | The safety check: quotes against source pages, numbers, topics, people, audio |
| `engine/build.mjs` | Item to HyperFrames reel, three looks |
| `src/` | The `reelauto` CLI: queue, render, tracker, Instagram poster, doctor, the two engines |
| `assets/` | Three OFL fonts and two CC0 sound effects ([fonts](assets/fonts/LICENSE.md), [sounds](assets/sfx/CREDITS.md)) |
| `tests/` | `npm test`: 15 tests for the check, the queue and the posting gates |

## Coming next

- Repo-of-the-day and podcast-moment formats next to news.
- Pulling each reel's numbers back from Instagram into the tracker, so the daily run learns which hooks work.

Part of a family of Claude Code plugins that run on your own Claude subscription, with
[Venture OS](https://github.com/SayankSinghDhunna/venture-os), [Clip OS](https://github.com/SayankSinghDhunna/clip-os)
and [Outreach OS](https://github.com/SayankSinghDhunna/outreach-os).

## License

MIT. Made by [Sayank Singh Dhunna](https://github.com/SayankSinghDhunna). See the [changelog](CHANGELOG.md).

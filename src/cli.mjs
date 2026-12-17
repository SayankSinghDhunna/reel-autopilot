#!/usr/bin/env node
// reelauto: Reel Autopilot's command line. `reelauto help` lists everything.
import fs from "node:fs";
import path from "node:path";
import { check, summary } from "./check.mjs";
import { build } from "../engine/build.mjs";
import { doctor } from "./doctor.mjs";
import { runApi, runClaude } from "./engines.mjs";
import { CONFIG_NAME, HOME, ROOT, args, die, listQueue, loadConfig, readItem, stateOf, ws } from "./lib.mjs";
import { post } from "./post.mjs";
import { addItem, approve, make, pull, queueItem, runCheck } from "./queue.mjs";
import { render } from "./render.mjs";
import { serve, writeTracker } from "./tracker.mjs";

const HELP = `Reel Autopilot: a faceless page that runs itself.

  reelauto init [--example ai-news|cafe-sample]   make a workspace (${HOME}) with a settings file
  reelauto doctor                                 check ffmpeg, HyperFrames, Python, Claude Code, your settings
  reelauto run [--engine claude|api] [--n 2]      the daily run: research, write, check, build, render, queue
  reelauto make <item.json|id> [--draft-only]     one item: check -> build -> render -> queue
  reelauto check <id>                             the safety check (sources, numbers, topics, people, audio)
  reelauto build <id> [--voice]                   voice-over + word timings + HyperFrames project
  reelauto render <id> [--final]                  draft, or final (standard, -14 LUFS, 48 kHz)
  reelauto queue <id> [--slot "YYYY-MM-DD HH:MM"] put a final render in the queue
  reelauto approve <id>   /   reelauto pull <id> [--undo]
  reelauto status                                 every reel and where it stands
  reelauto tracker [--serve]                      the tracker page (--serve: buttons work, 127.0.0.1 only)
  reelauto post <id> [--live]  /  reelauto due [--live]   post to Instagram (dry run without --live)
  reelauto schedule                               how to run it every day (prints the lines; installs nothing)

Settings: ${path.join(HOME, CONFIG_NAME)}   Workspace: set REELAUTO_HOME to move it.`;

const { pos: [cmd, ...rest], opt } = args(process.argv.slice(2));
const need = (x, what = "<id>") => x || die(`usage: reelauto ${cmd} ${what}`);

switch (cmd) {
  case undefined: case "help": case "--help": case "-h": console.log(HELP); break;
  case "init": {
    const ex = opt.example;
    const from = ex ? path.join(ROOT, "examples", ex, CONFIG_NAME) : path.join(ROOT, "templates", CONFIG_NAME);
    if (!fs.existsSync(from)) die(`no example "${ex}" (try ai-news or cafe-sample)`);
    fs.mkdirSync(ws("queue"), { recursive: true }); fs.mkdirSync(ws("posted"), { recursive: true });
    if (fs.existsSync(ws(CONFIG_NAME)) && !opt.force) console.log(`kept your settings: ${ws(CONFIG_NAME)} (--force to overwrite)`);
    else { fs.copyFileSync(from, ws(CONFIG_NAME)); console.log(`settings: ${ws(CONFIG_NAME)}${ex ? ` (from the ${ex} example)` : ""}`); }
    if (!fs.existsSync(ws(".gitignore"))) fs.writeFileSync(ws(".gitignore"), ".env\nreels/*/renders/\nreels/*/build/\n*.mp4\n");
    if (!fs.existsSync(ws(".env"))) fs.writeFileSync(ws(".env"), "# Only needed for posting (posting.mode approve or autopost). Never commit this file.\nIG_USER_ID=\nIG_ACCESS_TOKEN=\n", { mode: 0o600 });
    console.log("next: edit the settings (page, news, voice, look), then: reelauto doctor");
    break;
  }
  case "doctor": doctor(); break;
  case "run": {
    const c = loadConfig(), n = +opt.n || c.news.reels_per_run || 2;
    if ((opt.engine || c.engine.default) === "api") await runApi(c, n); else runClaude(c, n);
    break;
  }
  case "add": console.log(addItem(need(rest[0], "<item.json>"), loadConfig())); break;
  case "make": await make(need(rest[0], "<item.json|id>"), loadConfig(), { final: !opt["draft-only"] }); writeTracker(loadConfig()); break;
  case "check": { const r = await runCheck(need(rest[0]), loadConfig()); if (r.status === "fail") process.exitCode = 2; break; }
  case "check-file": { // check an item.json before adding it (used by the skill)
    const f = need(rest[0], "<item.json>"), item = JSON.parse(fs.readFileSync(f, "utf8"));
    const r = await check(item, loadConfig(), { dir: path.dirname(path.resolve(f)) });
    console.log(summary(r)); for (const p of [...r.problems, ...r.warnings]) console.log(`  - ${p}`);
    if (r.status === "fail") process.exitCode = 2;
    break;
  }
  case "build": await build(readItem(need(rest[0])), loadConfig(), { redoVoice: !!opt.voice }); break;
  case "render": await render(need(rest[0]), { final: !!opt.final }); break;
  case "queue": await queueItem(need(rest[0]), loadConfig(), { slot: opt.slot }); writeTracker(loadConfig()); break;
  case "approve": approve(need(rest[0]), loadConfig()); writeTracker(loadConfig()); break;
  case "pull": pull(need(rest[0]), { undo: !!opt.undo }); writeTracker(loadConfig()); break;
  case "status": {
    const c = loadConfig(), rows = listQueue();
    console.log(`${c.page.name} · mode ${c.posting.mode} · ${rows.length} reels\n`);
    for (const q of rows) console.log(`${stateOf(q).padEnd(10)} ${(q.fields.time || "-").padEnd(17)} ${q.id}\n${" ".repeat(29)}check: ${q.fields.check || "-"}`);
    break;
  }
  case "tracker": { const c = loadConfig(); const f = writeTracker(c, { serve: !!opt.serve }); console.log(f); if (opt.serve) serve(c, +opt.port || 4747); break; }
  case "post": await post(rest, loadConfig(), { live: !!opt.live }); break;
  case "due": await post([], loadConfig(), { live: !!opt.live, due: true }); break;
  case "schedule": {
    const cli = path.join(ROOT, "src/cli.mjs"), c = loadConfig();
    console.log(`Two jobs. Read docs/schedule.md first; nothing is installed by this command.

1) The daily run (research -> queue), on your Claude subscription. Claude desktop app: a scheduled task with the prompt
   "/reel-autopilot:run". Or cron, every day at 08:30:
   30 8 * * *  cd ${HOME} && REELAUTO_HOME=${HOME} node ${cli} run >> ${HOME}/run.log 2>&1

2) The poster${c.posting.mode === "queue" ? " (not needed: your mode is queue, so nothing posts)" : ""}. Every 15 minutes:
   */15 * * * *  REELAUTO_HOME=${HOME} node ${cli} due --live >> ${HOME}/post.log 2>&1`);
    break;
  }
  default: die(`unknown command "${cmd}"\n\n${HELP}`);
}

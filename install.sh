#!/usr/bin/env bash
# Reel Autopilot installer: system tools (macOS via Homebrew), HyperFrames + its Chrome, a workspace, then the doctor.
#   ./install.sh                          everything, blank settings
#   ./install.sh --example cafe-sample    start from an example (cafe-sample, ai-news)
#   ./install.sh --no-system              skip brew/apt (you install ffmpeg + node yourself)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXAMPLE=""; SYSTEM=1
while [ $# -gt 0 ]; do case "$1" in --example) EXAMPLE="$2"; shift 2;; --no-system) SYSTEM=0; shift;; *) echo "unknown option $1"; exit 1;; esac; done
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

if [ "$SYSTEM" = 1 ]; then
  if [ "$(uname)" = Darwin ]; then
    if command -v brew >/dev/null; then
      for pair in ffmpeg:ffmpeg node:node python3:python; do
        cmd=${pair%%:*}; pkg=${pair##*:}
        command -v "$cmd" >/dev/null || { say "brew install $pkg"; brew install "$pkg"; }
      done
    else echo "Homebrew not found (https://brew.sh). Install ffmpeg and node 20+ yourself, then re-run with --no-system."; fi
  else
    missing=""
    command -v ffmpeg >/dev/null || missing="$missing ffmpeg"
    command -v node >/dev/null || missing="$missing nodejs"
    command -v python3 >/dev/null || missing="$missing python3"
    [ -n "$missing" ] && echo "Install:$missing   (e.g. sudo apt install$missing)"
  fi
fi

say "HyperFrames 0.6.97 (renders, voice-over, captions) and its Chrome"
npx --yes hyperframes@0.6.97 --version
npx --yes hyperframes@0.6.97 browser ensure || echo "Chrome for rendering: run 'npx --yes hyperframes@0.6.97 browser ensure' later"

say "Node packages (optional SDK for --engine api)"
(cd "$ROOT" && npm install --silent --no-audit --no-fund) || echo "npm install failed: only --engine api needs it"

if [ -d "$HOME/.local/bin" ] || mkdir -p "$HOME/.local/bin" 2>/dev/null; then
  chmod +x "$ROOT/src/cli.mjs" && ln -sf "$ROOT/src/cli.mjs" "$HOME/.local/bin/reelauto"
  case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "add ~/.local/bin to your PATH to run 'reelauto' from anywhere";; esac
fi

say "Workspace"
if [ -n "$EXAMPLE" ]; then node "$ROOT/src/cli.mjs" init --example "$EXAMPLE"; else node "$ROOT/src/cli.mjs" init; fi

say "reelauto doctor"
node "$ROOT/src/cli.mjs" doctor || true

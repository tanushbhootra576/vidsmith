#!/usr/bin/env bash
# Vidsmith Video skill installer (macOS/Linux)
# Usage: ./install.sh [all|opencode|claude|agents|project]
set -euo pipefail
TARGET="${1:-all}"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

copy_skill() {
  local base="$1"
  if [ -z "$base" ] || [ "$base" = "/" ]; then
    echo "Refusing unsafe destination: '$base'" >&2
    exit 1
  fi
  mkdir -p "$base"
  local dest="$base/vidsmith-video"
  if [ -d "$dest" ]; then
    rm -r "$dest"
  fi
  cp -R "$HERE/vidsmith-video" "$dest"
  echo "  skill -> $dest"
}

echo "Installing Vidsmith Video skill..."
case "$TARGET" in
  all|opencode) copy_skill "$HOME/.config/opencode/skills" ;;
esac
case "$TARGET" in
  all|claude) copy_skill "$HOME/.claude/skills" ;;
esac
case "$TARGET" in
  all|agents) copy_skill "$HOME/.agents/skills" ;;
esac
case "$TARGET" in
  project) copy_skill "./.opencode/skills" ;;
esac

if [ -d "$REPO/engine" ]; then
  DEST="$HOME/.vidsmith/engine"
  mkdir -p "$DEST"
  cp "$REPO/engine/"*.js "$REPO/engine/"*.ps1 "$REPO/engine/package.json" "$DEST/"
  echo "  engine -> $DEST"
  if [ ! -d "$DEST/node_modules" ]; then
    echo "  Installing engine deps (one time)..."
    (cd "$DEST" && npm install >/dev/null && (./node_modules/.bin/playwright install chromium >/dev/null 2>&1 || true))
  fi
fi

echo ""
echo "Done. In your agent say:"
echo "  'Use vidsmith-video: make a 16:9 walkthrough video for my project, Indian male voice'"

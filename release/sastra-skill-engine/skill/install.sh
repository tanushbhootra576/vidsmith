#!/usr/bin/env bash
# Sastra Video skill installer (macOS/Linux)
# Usage: ./install.sh [all|opencode|claude|agents|project]
set -euo pipefail
TARGET="${1:-all}"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

copy_skill() {
  mkdir -p "$1"
  rm -rf "$1/sastra-video"
  cp -R "$HERE/sastra-video" "$1/sastra-video"
  echo "  skill -> $1/sastra-video"
}

echo "Installing Sastra Video skill..."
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
  DEST="$HOME/.sastra/engine"
  mkdir -p "$DEST"
  cp "$REPO/engine/"*.js "$REPO/engine/"*.ps1 "$REPO/engine/package.json" "$DEST/"
  echo "  engine -> $DEST"
  if [ ! -d "$DEST/node_modules" ]; then
    echo "  Installing engine deps (one time)..."
    (cd "$DEST" && npm install >/dev/null && (npx playwright install chromium >/dev/null 2>&1 || true))
  fi
fi

echo ""
echo "Done. In your agent say:"
echo "  'Use sastra-video: make a portrait video about <topic>, female voice, for Shorts'"

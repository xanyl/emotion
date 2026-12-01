#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${EMOTION_REPO_URL:-https://github.com/xanyl/emotion.git}"
REPO_BRANCH="${EMOTION_BRANCH:-main}"
EMOTION_HOME="${EMOTION_HOME:-$HOME/.local/share/emotion}"

SOURCE_PATH="${BASH_SOURCE[0]:-}"
SCRIPT_DIR=""
if [ -n "$SOURCE_PATH" ] && [ -f "$SOURCE_PATH" ]; then
  SCRIPT_DIR="$(cd "$(dirname "$SOURCE_PATH")" && pwd)"
fi

if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/skills/emotion/SKILL.md" ]; then
  REPO_ROOT="$SCRIPT_DIR"
else
  # Remote curl | bash mode: clone or fast-forward local cache into $EMOTION_HOME
  if command -v git >/dev/null 2>&1; then
    if [ -d "$EMOTION_HOME/.git" ]; then
      git -C "$EMOTION_HOME" fetch --depth 1 origin "$REPO_BRANCH" >/dev/null 2>&1 || true
      git -C "$EMOTION_HOME" checkout -q "$REPO_BRANCH" >/dev/null 2>&1 || true
      git -C "$EMOTION_HOME" reset --hard "origin/$REPO_BRANCH" >/dev/null 2>&1 || true
    else
      mkdir -p "$(dirname "$EMOTION_HOME")"
      rm -rf "$EMOTION_HOME"
      git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$EMOTION_HOME"
    fi
    REPO_ROOT="$EMOTION_HOME"
  else
    TAR_URL="${EMOTION_TARBALL_URL:-https://github.com/xanyl/emotion/archive/refs/heads/$REPO_BRANCH.tar.gz}"
    TMP_DIR="$(mktemp -d)"
    trap 'rm -rf "$TMP_DIR"' EXIT
    curl -fsSL "$TAR_URL" -o "$TMP_DIR/emotion.tar.gz"
    tar -xzf "$TMP_DIR/emotion.tar.gz" -C "$TMP_DIR"
    EXTRACTED="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    mkdir -p "$(dirname "$EMOTION_HOME")"
    rm -rf "$EMOTION_HOME"
    mv "$EXTRACTED" "$EMOTION_HOME"
    REPO_ROOT="$EMOTION_HOME"
  fi
fi

SKILL_SRC="$REPO_ROOT/skills/emotion"
INSTALLER_JS="$SKILL_SRC/scripts/install.mjs"

if command -v node >/dev/null 2>&1 && [ -f "$INSTALLER_JS" ]; then
  exec node "$INSTALLER_JS" "$@"
fi

# Fallback POSIX installer when Node.js is not yet on PATH
CODEX_DIR="${CODEX_HOME:-$HOME/.codex}/skills/emotion"
MUSE_DIR="${MUSE_HOME:-$HOME/.config/muse}/skills/emotion"
AGENTS_DIR="${AGENTS_HOME:-$HOME/.agents}/skills/emotion"
GEMINI_DIR="${GEMINI_HOME:-$HOME/.gemini}/skills/emotion"
GEMINI_CFG_DIR="${GEMINI_HOME:-$HOME/.gemini}/config/skills/emotion"
CLAUDE_DIR="${CLAUDE_HOME:-$HOME/.claude}/skills/emotion"
DEEPSEEK_DIR="${DEEPSEEK_HOME:-$HOME/.deepseek}/skills/emotion"
OPENCODE_DIR="${OPENCODE_HOME:-$HOME/.config/opencode}/skills/emotion"

DRY_RUN=0
UNINSTALL=0
VERIFY=0
ALL=0
DO_CODEX=0
DO_MUSE=0
DO_GEMINI=0
DO_CLAUDE=0
DO_DEEPSEEK=0
DO_OPENCODE=0
PROJECT_DIR=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --codex) DO_CODEX=1 ;;
    --muse) DO_MUSE=1 ;;
    --gemini|--agy|--antigravity) DO_GEMINI=1 ;;
    --claude) DO_CLAUDE=1 ;;
    --deepseek) DO_DEEPSEEK=1 ;;
    --opencode) DO_OPENCODE=1 ;;
    --all) ALL=1 ;;
    --project)
      if [ "${2:-}" != "" ] && [[ "${2:-}" != -* ]]; then
        PROJECT_DIR="$2"
        shift
      else
        PROJECT_DIR="$(pwd)"
      fi
      ;;
    --dry-run) DRY_RUN=1 ;;
    --uninstall|--remove) UNINSTALL=1 ;;
    --verify) VERIFY=1 ;;
    -h|--help)
      echo "Usage: ./install.sh [--codex] [--muse] [--gemini|--agy] [--claude] [--deepseek] [--opencode] [--project [dir]] [--all] [--dry-run] [--verify] [--uninstall]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
  shift
done

if [ "$ALL" -eq 1 ]; then
  DO_CODEX=1; DO_MUSE=1; DO_GEMINI=1; DO_CLAUDE=1; DO_DEEPSEEK=1; DO_OPENCODE=1
elif [ "$DO_CODEX" -eq 0 ] && [ "$DO_MUSE" -eq 0 ] && [ "$DO_GEMINI" -eq 0 ] && [ "$DO_CLAUDE" -eq 0 ] && [ "$DO_DEEPSEEK" -eq 0 ] && [ "$DO_OPENCODE" -eq 0 ] && [ -z "$PROJECT_DIR" ]; then
  DO_CODEX=1; DO_MUSE=1; DO_GEMINI=1; DO_CLAUDE=1; DO_DEEPSEEK=1
fi

TARGETS=()
[ "$DO_CODEX" -eq 1 ] && TARGETS+=("$CODEX_DIR")
[ "$DO_MUSE" -eq 1 ] && TARGETS+=("$MUSE_DIR" "$AGENTS_DIR")
[ "$DO_GEMINI" -eq 1 ] && TARGETS+=("$GEMINI_DIR" "$GEMINI_CFG_DIR")
[ "$DO_CLAUDE" -eq 1 ] && TARGETS+=("$CLAUDE_DIR")
[ "$DO_DEEPSEEK" -eq 1 ] && TARGETS+=("$DEEPSEEK_DIR")
[ "$DO_OPENCODE" -eq 1 ] && TARGETS+=("$OPENCODE_DIR")
[ -n "$PROJECT_DIR" ] && TARGETS+=("$PROJECT_DIR/.agents/skills/emotion")

for target in "${TARGETS[@]}"; do
  if [ "$VERIFY" -eq 1 ]; then
    if [ -f "$target/SKILL.md" ] && [ -f "$target/agents/openai.yaml" ] && [ -f "$target/muse/muse.json" ] && [ -f "$target/deepseek/deepseek.json" ]; then
      echo "[OK] $target"
    else
      echo "[FAIL] $target" >&2
      exit 1
    fi
  elif [ "$UNINSTALL" -eq 1 ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      echo "[dry-run] would remove $target"
    else
      rm -rf "$target"
      echo "[removed] $target"
    fi
  else
    if [ "$DRY_RUN" -eq 1 ]; then
      echo "[dry-run] would copy $SKILL_SRC -> $target"
    else
      mkdir -p "$(dirname "$target")"
      rm -rf "$target"
      cp -R "$SKILL_SRC" "$target"
      echo "[installed] $target"
    fi
  fi
done

#!/usr/bin/env bash
set -euo pipefail

# Register or remove a daily macOS launchd user agent for eMotion Video Studio Series Automation.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

SERIES_PATH="$REPO_ROOT/series.json"
TIME_HM="09:00"
LABEL="com.emotion.daily"
UNINSTALL=0
DRY_RUN=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Options:
  --series <path>     Path to series.json (default: $REPO_ROOT/series.json)
  --time <HH:MM>      Daily 24h run time (default: 09:00)
  --label <label>     launchd label (default: com.emotion.daily)
  --uninstall         Unload and remove launchd plist
  --dry-run           Print plist and actions without writing
  -h, --help          Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --series) SERIES_PATH="$2"; shift 2 ;;
    --time) TIME_HM="$2"; shift 2 ;;
    --label) LABEL="$2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ ! "$TIME_HM" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]]; then
  echo "Invalid --time '$TIME_HM'. Expected HH:MM (24-hour)." >&2
  exit 1
fi
HOUR=$((10#${BASH_REMATCH[1]}))
MINUTE=$((10#${BASH_REMATCH[2]}))

PLIST_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$PLIST_DIR/${LABEL}.plist"
NODE_BIN="$(command -v node || echo /usr/local/bin/node)"
ABS_SERIES="$(cd "$(dirname "$SERIES_PATH")" 2>/dev/null && pwd)/$(basename "$SERIES_PATH")" || ABS_SERIES="$SERIES_PATH"
OUTBOX_DIR="$(dirname "$ABS_SERIES")/outbox"
LOG_FILE="$OUTBOX_DIR/daily-scheduler.log"
ERR_FILE="$OUTBOX_DIR/daily-scheduler.err.log"

if [[ "$UNINSTALL" -eq 1 ]]; then
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Would unload and remove $PLIST_PATH"
    exit 0
  fi
  launchctl bootout "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  echo "Uninstalled launchd job '$LABEL'."
  exit 0
fi

PLIST_CONTENT=$(cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_ROOT}/bin/emotion.mjs</string>
    <string>daily</string>
    <string>${ABS_SERIES}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${REPO_ROOT}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${PATH}</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>${HOUR}</integer>
    <key>Minute</key>
    <integer>${MINUTE}</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>${LOG_FILE}</string>
  <key>StandardErrorPath</key>
  <string>${ERR_FILE}</string>
  <key>RunAtLoad</key>
  <false/>
</dict>
</plist>
EOF
)

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[dry-run] Plist: $PLIST_PATH"
  echo "$PLIST_CONTENT"
  exit 0
fi

mkdir -p "$PLIST_DIR" "$OUTBOX_DIR"
printf '%s\n' "$PLIST_CONTENT" > "$PLIST_PATH"

launchctl bootout "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || launchctl load "$PLIST_PATH"
echo "Installed macOS launchd job '$LABEL' at $(printf '%02d:%02d' "$HOUR" "$MINUTE") for: $ABS_SERIES"
echo "Plist: $PLIST_PATH"
echo "Logs:  $LOG_FILE"

#!/usr/bin/env bash
set -euo pipefail

# Register or remove a daily Linux systemd --user timer (or cron fallback)
# for eMotion Video Studio Series Automation.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

SERIES_PATH="$REPO_ROOT/series.json"
TIME_HM="09:00"
MODE="auto" # auto | systemd | cron
UNINSTALL=0
DRY_RUN=0
SERVICE_NAME="emotion-daily"

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Options:
  --series <path>     Path to series.json (default: $REPO_ROOT/series.json)
  --time <HH:MM>      Daily 24h run time (default: 09:00)
  --systemd           Force systemd user timer
  --cron              Force user crontab entry
  --uninstall         Remove installed timer/cron entry
  --dry-run           Print actions without writing files
  -h, --help          Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --series) SERIES_PATH="$2"; shift 2 ;;
    --time) TIME_HM="$2"; shift 2 ;;
    --systemd) MODE="systemd"; shift ;;
    --cron) MODE="cron"; shift ;;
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
HOUR="${BASH_REMATCH[1]}"
MINUTE="${BASH_REMATCH[2]}"

NODE_BIN="$(command -v node || echo node)"
ABS_SERIES="$(cd "$(dirname "$SERIES_PATH")" 2>/dev/null && pwd)/$(basename "$SERIES_PATH")" || ABS_SERIES="$SERIES_PATH"
OUTBOX_DIR="$(dirname "$ABS_SERIES")/outbox"
LOG_FILE="$OUTBOX_DIR/daily-scheduler.log"

if [[ "$MODE" == "auto" ]]; then
  if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
    MODE="systemd"
  else
    MODE="cron"
  fi
fi

SYSTEMD_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
SERVICE_FILE="$SYSTEMD_DIR/${SERVICE_NAME}.service"
TIMER_FILE="$SYSTEMD_DIR/${SERVICE_NAME}.timer"

if [[ "$UNINSTALL" -eq 1 ]]; then
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Would remove $SERVICE_FILE, $TIMER_FILE, and cron entry tagged #$SERVICE_NAME"
    exit 0
  fi
  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user disable --now "${SERVICE_NAME}.timer" 2>/dev/null || true
    rm -f "$SERVICE_FILE" "$TIMER_FILE"
    systemctl --user daemon-reload 2>/dev/null || true
  fi
  if command -v crontab >/dev/null 2>&1; then
    (crontab -l 2>/dev/null | grep -v "# ${SERVICE_NAME}$" || true) | crontab -
  fi
  echo "Removed eMotion daily Linux schedule."
  exit 0
fi

if [[ "$MODE" == "systemd" ]]; then
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Mode: systemd --user"
    echo "[dry-run] Service: $SERVICE_FILE"
    echo "[dry-run] Timer:   $TIMER_FILE (OnCalendar=*-*-* ${HOUR}:${MINUTE}:00)"
    echo "[dry-run] Series:  $ABS_SERIES"
    exit 0
  fi

  mkdir -p "$SYSTEMD_DIR" "$OUTBOX_DIR"
  cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=eMotion Video Studio Daily Series Episode
After=network.target

[Service]
Type=oneshot
WorkingDirectory=$REPO_ROOT
ExecStart=$NODE_BIN $REPO_ROOT/bin/emotion.mjs daily $ABS_SERIES
StandardOutput=append:$LOG_FILE
StandardError=append:$LOG_FILE
EOF

  cat > "$TIMER_FILE" <<EOF
[Unit]
Description=Run eMotion Daily Series Episode at $TIME_HM

[Timer]
OnCalendar=*-*-* ${HOUR}:${MINUTE}:00
Persistent=true

[Install]
WantedBy=timers.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable --now "${SERVICE_NAME}.timer"
  echo "Installed systemd user timer '${SERVICE_NAME}.timer' at ${TIME_HM} for: $ABS_SERIES"
  echo "Logs: $LOG_FILE"
else
  CRON_CMD="$((10#$MINUTE)) $((10#$HOUR)) * * * cd \"$REPO_ROOT\" && \"$NODE_BIN\" \"$REPO_ROOT/bin/emotion.mjs\" daily \"$ABS_SERIES\" >> \"$LOG_FILE\" 2>&1 # ${SERVICE_NAME}"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Mode: cron"
    echo "[dry-run] Entry: $CRON_CMD"
    exit 0
  fi
  mkdir -p "$OUTBOX_DIR"
  ( (crontab -l 2>/dev/null | grep -v "# ${SERVICE_NAME}$" || true); echo "$CRON_CMD" ) | crontab -
  echo "Installed daily cron job at ${TIME_HM} for: $ABS_SERIES"
  echo "Logs: $LOG_FILE"
fi

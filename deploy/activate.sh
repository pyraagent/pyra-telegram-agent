#!/bin/bash
# Run as root once the token is set: starts pyra-bot and its health timer, and enables both at boot.
set -euo pipefail
ENV=/etc/pyra-bot/bot.env
grep -qE '^TELEGRAM_BOT_TOKEN=.+' "$ENV" || { echo "No token in $ENV. Run set-token.sh first."; exit 1; }
systemctl enable --now pyra-bot.service pyra-bot-health.timer
sleep 8
systemctl --no-pager --lines=0 status pyra-bot.service | sed -n 1,4p
port=$(sed -n 's/^BOT_HEALTH_PORT=//p' "$ENV"); curl -sS --max-time 5 "http://127.0.0.1:${port:-8820}/health"; echo
journalctl -u pyra-bot -n 5 --no-pager -o cat

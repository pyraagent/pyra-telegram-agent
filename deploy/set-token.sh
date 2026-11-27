#!/bin/bash
# Run as root on the server: /opt/pyra-bot/current/deploy/set-token.sh
# Reads the new bot token without showing it, checks it with Telegram, and stores it in /etc/pyra-bot/bot.env (root 600).
# It prints only the bot's username. It does not start the bot.
set -euo pipefail
umask 077
ENV=/etc/pyra-bot/bot.env
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
[ -f "$ENV" ] || { echo "$ENV is missing. Run install.sh first."; exit 1; }

read -rsp "Paste the new Telegram bot token (input hidden), then press Enter: " TOKEN; echo
TOKEN=$(printf '%s' "$TOKEN" | tr -d '[:space:]')
[[ "$TOKEN" =~ ^[0-9]{5,}:[A-Za-z0-9_-]{30,}$ ]] || { echo "That does not look like a bot token. Nothing was saved."; exit 1; }

# Ask Telegram who the token belongs to. The URL goes through a temp config file so the token never appears in the process list.
CFG=$(mktemp); trap 'rm -f "$CFG"' EXIT
printf 'url = "https://api.telegram.org/bot%s/getMe"\n' "$TOKEN" > "$CFG"
RESP=$(curl -sS --max-time 15 -K "$CFG" || true)
NAME=$(printf '%s' "$RESP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);if(j.ok)console.log(j.result.username)}catch{}})')
[ -n "$NAME" ] || { echo "Telegram did not accept that token. Nothing was saved."; exit 1; }

TMP=$(mktemp "$ENV.XXXX")
grep -v '^TELEGRAM_BOT_TOKEN=' "$ENV" > "$TMP" || true
printf 'TELEGRAM_BOT_TOKEN=%s\n' "$TOKEN" >> "$TMP"
chown root:root "$TMP"; chmod 600 "$TMP"; mv "$TMP" "$ENV"
unset TOKEN
echo "Saved the token for @$NAME. Start the bot with: /opt/pyra-bot/current/deploy/activate.sh"

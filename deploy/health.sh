#!/bin/sh
# Restarts pyra-bot when it is running but has stopped polling Telegram. Does nothing while the service is stopped.
set -u
systemctl is-active --quiet pyra-bot || exit 0
since=$(systemctl show pyra-bot -p ActiveEnterTimestampMonotonic --value)
now=$(cut -d' ' -f1 /proc/uptime | cut -d. -f1)
[ $(( now - since / 1000000 )) -lt 120 ] && exit 0
port=$(sed -n 's/^BOT_HEALTH_PORT=//p' /etc/pyra-bot/bot.env 2>/dev/null)
if ! curl -fsS --max-time 5 "http://127.0.0.1:${port:-8820}/health" >/dev/null 2>&1; then
  echo "pyra-bot health check failed, restarting"
  systemctl restart pyra-bot
fi

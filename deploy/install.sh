#!/bin/bash
# Run as root on the server: install.sh <release tarball>
# Installs a new release under /opt/pyra-bot and the systemd units. Touches nothing else on the host.
# Leaves the bot stopped on a first install. On an update it restarts the bot only if it was already running.
set -euo pipefail
TAR=${1:?usage: install.sh <tarball>}
TS=$(date -u +%Y%m%d%H%M%S)
REL=/opt/pyra-bot/releases/$TS
mkdir -p "$REL"
tar -xzf "$TAR" -C "$REL"
cd "$REL" && npm ci --omit=dev --no-audit --no-fund --loglevel=error
chmod 755 deploy/*.sh
chown -R root:root "$REL"; chmod -R go-w "$REL"
ln -sfn "$REL" /opt/pyra-bot/current.new && mv -Tf /opt/pyra-bot/current.new /opt/pyra-bot/current

install -d -m 700 -o root -g root /etc/pyra-bot
if [ ! -f /etc/pyra-bot/bot.env ]; then install -m 600 -o root -g root deploy/bot.env.example /etc/pyra-bot/bot.env; echo "Created /etc/pyra-bot/bot.env with no token."; fi

install -m 644 deploy/pyra-bot.service deploy/pyra-bot-health.service deploy/pyra-bot-health.timer /etc/systemd/system/
systemctl daemon-reload
if systemctl is-active --quiet pyra-bot; then systemctl restart pyra-bot; echo "Restarted pyra-bot on $TS."; else echo "Installed $TS. pyra-bot is not running."; fi

# Keep the five newest releases.
ls -1dt /opt/pyra-bot/releases/* | tail -n +6 | xargs -r rm -rf --

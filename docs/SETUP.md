# Running PYRA Intelligence

You need Node 22 or newer, a Telegram bot token from [@BotFather](https://t.me/BotFather), and optionally an Anthropic API key for plain-language answers. Without the key every command, button and tutorial still works.

The bot reads only public data: PYRA's public API and the public Robinhood Chain RPC. Never give it a wallet key, seed phrase or any PYRA credential. It has no use for one.

## Locally

```bash
git clone https://github.com/pyraagent/pyra-telegram-agent
cd pyra-telegram-agent
npm ci
npm test
TELEGRAM_BOT_TOKEN=123456:your-token ANTHROPIC_API_KEY=your-key npm start
```

The bot uses long polling, so it needs no public URL and no open port. State (daily spend and group settings) goes in `./state`, or in `$STATE_DIRECTORY` when set.

To try the model without Telegram: `node scripts/ask.mjs "How does escrow work?"`. Each question is billed. `node scripts/ask.mjs --snapshot` prints the live snapshot the bot gives the model, at no cost.

## Settings

All optional except the token. See [`deploy/bot.env.example`](../deploy/bot.env.example).

| Variable | Default | Meaning |
|:---|:---|:---|
| `TELEGRAM_BOT_TOKEN` | none | Required. The bot exits with code 78 without it, or if Telegram refuses it. |
| `ANTHROPIC_API_KEY` | none | Or a systemd credential named `anthropic_api_key`. Without it, plain questions get a short notice. |
| `BOT_MODEL` | `claude-opus-5-5` | The model for plain questions |
| `BOT_EFFORT` | `low` | Model effort |
| `BOT_DAILY_USD` | `5` | Hard daily AI ceiling in USD, reset at 00:00 UTC |
| `BOT_MAX_INPUT` | `1200` | Longest question accepted, in characters |
| `BOT_CONCURRENCY` | `3` | Model calls at once, across everyone |
| `BOT_HEALTH_PORT` | `8820` | Health endpoint on 127.0.0.1 |
| `BOT_BLOCKED_USERS` | empty | Comma-separated Telegram user ids to ignore |
| `PYRA_SITE` | `https://pyraagent.com` | The PYRA deployment to read |
| `PYRA_RPC` | `https://rpc.mainnet.chain.robinhood.com` | Robinhood Chain RPC for `/tx` |

## On a Linux server with systemd

The unit in [`deploy/pyra-bot.service`](../deploy/pyra-bot.service) runs the bot as a throwaway dynamic user with a read-only filesystem, no home directory, no capabilities, 256 MB of memory and half a CPU. The only secret it receives is the Anthropic key, as a systemd credential. The token is read from a root-only environment file.

As root:

```bash
# 1. Package and install a release under /opt/pyra-bot (keeps the five newest)
tar --exclude=node_modules --exclude=state -czf pyra-bot.tgz package.json package-lock.json src knowledge deploy scripts test
bash deploy/install.sh pyra-bot.tgz

# 2. The Anthropic key, as a root-only file (skip to run without AI answers, and remove LoadCredential from the unit)
read -rsp "Anthropic key: " K; echo; (umask 077; printf '%s' "$K" > /etc/pyra-bot/anthropic_api_key); unset K

# 3. The Telegram token: read hidden, checked with Telegram, saved to /etc/pyra-bot/bot.env
/opt/pyra-bot/current/deploy/set-token.sh

# 4. Start the bot and its health timer
/opt/pyra-bot/current/deploy/activate.sh
```

Check it with `curl -s http://127.0.0.1:8820/health` and `journalctl -u pyra-bot`. The health timer restarts the bot if it stops polling Telegram.

Updating is step 1 again: the bot restarts only if it was already running. To roll back, point `/opt/pyra-bot/current` at an older folder in `/opt/pyra-bot/releases` and run `systemctl restart pyra-bot`.

## In a group

1. Add the bot to the group. It posts a short introduction.
2. Privacy mode is on by default in BotFather, so the bot sees only messages that mention it, reply to it, or are its commands. That is all it needs to answer.
3. A group admin can send `/settings` to turn on welcome messages and scam warnings. Scam warnings only reply; they never delete or ban. To check every post rather than only the ones addressed to the bot, turn privacy mode off in BotFather. The bot still answers only mentions and replies, and logs no message text.
4. For moderation, make the bot an admin with only **Delete messages** and **Ban users**. As an admin it receives every group message, whatever its privacy setting. Then send `/modsettings` in the group: it shows the bot's actual rights and has the switch to turn moderation on. It is off until an admin does.

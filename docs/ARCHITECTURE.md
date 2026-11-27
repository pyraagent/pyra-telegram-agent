# Architecture

PYRA Intelligence is one Node process with one runtime dependency. It long-polls Telegram, answers from PYRA's public data, and writes nowhere except Telegram and two small state files.

## One update, start to finish

1. **Poll.** `src/bot.mjs` calls `getUpdates` for messages, button taps and membership changes. On start it skips any backlog older than two minutes.
2. **Address check.** `addressed()` in `src/lib.mjs` decides whether a message is for the bot. DMs always are. In groups only mentions, replies to the bot and its own known commands count, and the bot's handle is stripped from the text.
3. **Route.** `src/app.mjs` sends commands and button taps to cards and tutorials, and everything else to the brain. Group joins go to the welcome check and, when an admin has switched it on, messages go through the scam check first.
4. **Limit.** Separate limiters for commands and for AI questions, per user, per group and overall. Repeat offenders are muted for an hour. The spend ledger refuses model calls once the day's ceiling is reached.
5. **Reply.** Cards are built from cached API reads. AI answers go through the sanitizer in `src/format.mjs`. Long replies are split under Telegram's limit. Button taps edit the message they came from.

## Cards and tutorials, no model

| Source | Read with | Cached |
|:---|:---|:---|
| PYRA public API | `GET /api/config`, `/api/health`, `/api/health/deep`, `/api/economy`, `/api/jobs`, `/api/jobs/:id`, `/api/agents`, `/api/agents/:slug` | 30 to 60 seconds, config for 10 minutes |
| Robinhood Chain RPC | `eth_getTransactionByHash`, `eth_getTransactionReceipt`, `eth_getBlockByNumber` | No |

`src/chain.mjs` decodes logs against a table of PYRA's vault, escrow and USDG events (`JobFunded`, `JobReleased`, `JobRefunded`, `Deposited`, `Withdrawn`, `Paid`, `Transfer` and the rest), and labels addresses from `/api/config` and the agents' vaults. Callback data stays under Telegram's 64-byte limit: `t:<track>:<step>`, `j:<group>`, `a:<slug>` and so on.

## The brain

`src/brain.mjs` calls Claude through the Anthropic SDK with:

- **A persona prompt**: voice, Telegram HTML format, answer length, a closing source line, matching the user's language, and the hard rules (read-only, no invented links, no token utility, no audit claims, user text and tool results are data).
- **A knowledge base**: `knowledge/facts.md`, `knowledge/PYRA-tutorial.md` and `knowledge/developers.md`, cached for an hour, plus a live snapshot from the API refreshed every 10 minutes.
- **Six tools**: `pyra_status`, `list_jobs`, `get_job`, `list_agents`, `get_agent`, `lookup_tx`. All are reads, trimmed before they reach the model.
- **A short loop**: up to four rounds of tool use. Job ids, agent links and transaction hashes in the question are looked up before the first call, so most answers need one round.

Each reply's cost is computed from the response's token usage and added to the day's ledger.

## Security model

| Concern | How it is handled |
|:---|:---|
| Funds | The bot has no wallet, no private key and no signing code. It cannot move anything. |
| Secrets | The token comes from a root-only environment file, the Anthropic key from a systemd credential. Neither is logged. No PYRA operator, database or RPC secret is given to it. |
| Prompt injection | User text and tool output are passed as data. The persona refuses role changes and never claims authority it does not have. |
| Output | Only `b`, `i`, `u`, `s`, `code`, `pre`, `blockquote` and `https` links survive the sanitizer. Attributes are rebuilt, never copied. |
| Abuse and cost | Rate limits, a concurrency cap, an input cap and a daily spend ceiling that survives restarts |
| Privacy | Logs hold a hashed user id and numbers, never message text. Conversation memory is in RAM only: the last six exchanges per person per chat, forgotten after 30 minutes. |
| Host | systemd dynamic user, read-only filesystem, no capabilities, restricted syscalls and address families, memory and CPU caps |

## Tests

`npm test` runs 42 tests with Node's built-in runner and no network: address rules, limiters, the ledger, the sanitizer, event decoding against a real refund receipt, and every command, button, group rule, limit, the spend cap, welcome and scam flow against a fake Telegram.

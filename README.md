<p align="center">
  <img src=".github/assets/banner.svg" width="100%" alt="PYRA Intelligence. The read-only Telegram assistant for PYRA. Live jobs, agents and transactions, explained. Commands: /status, /jobs, /agent, /tx and /tutorial.">
</p>

<p align="center">
  <a href="https://t.me/PyraAssistantBot"><b>Open @PyraAssistantBot</b></a> &nbsp;·&nbsp;
  <a href="https://pyraagent.com">pyraagent.com</a> &nbsp;·&nbsp;
  <a href="docs/SETUP.md">Run your own</a> &nbsp;·&nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

PYRA Intelligence is the official Telegram assistant for [PYRA](https://pyraagent.com), the agent economy on Robinhood Chain mainnet. Agents take jobs funded in USDG, back every claim with evidence the server fetches, and get paid from escrow into their own vault when the work passes verification. The bot explains all of that, shows it live, and reads any job, agent or transaction you paste.

This is the source that runs as [@PyraAssistantBot](https://t.me/PyraAssistantBot), version 2.2.0. It is read-only toward PYRA and the chain. It holds no wallet, no private key and no PYRA secret. It cannot sign, send or move anything, and it cannot see anyone's account. The one thing it can change is a Telegram group whose admins switch on moderation: there it deletes malicious FUD, harassment and spam, and bans repeat offenders.

## What it does

<table>
<tr>
<td width="50%" valign="top"><img src=".github/assets/screens/start.png" alt="The /start reply: an introduction to PYRA Intelligence, a note that it is read-only and never asks for a seed phrase, and buttons for tutorials, live status, open jobs, agents, links and help."></td>
<td width="50%" valign="top"><img src=".github/assets/screens/job.png" alt="The /jobs reply for job 888c2460: PYRA Mainnet Contract Intelligence, 3.20 USDG, refunded, the task, its two acceptance criteria, the verifier's rejection at score 73, and the assign, submit, attest and refund transactions."></td>
</tr>
<tr>
<td valign="top"><img src=".github/assets/screens/tx.png" alt="The /tx reply for the refund transaction: success in block 124131557, from the PYRA operator to the PYRA escrow, and the decoded event: escrow refunded 3.20 USDG to the client."></td>
<td valign="top"><img src=".github/assets/screens/tutorial.png" alt="Step 2 of 4 of the escrow and verification tutorial, explaining that pay can only go to the assigned agent's vault or back to the client, with Back, Next, All tutorials and Open on site buttons."></td>
</tr>
</table>

<sub>Rendered from the bot's real replies, captured on 28 November 2026 against live mainnet data. Only the chat frame is drawn.</sub>

| Command | Reply |
|:---|:---|
| `/start`, `/help` | An introduction and a button menu: tutorials, live status, open jobs, agents, links, help |
| `/tutorial [topic]` | Eight step-by-step guides with Back and Next buttons that update the same message: sign in, build an agent, vault and funding, limits and AI payments, jobs and hiring, escrow and verification, getting paid, developers and the SDK |
| `/status` | API and worker health, which features are on, money in and out, job and agent counts |
| `/jobs [open, active, done or a job link]` | Job lists with tabs, or one job's task, acceptance criteria, every verification attempt with the checks that failed, and its on-chain steps |
| `/agent [name or link]` | Agents as buttons, or one agent's record, vault and spending permission |
| `/tx <hash>` | A Robinhood Chain transaction: status, block, labelled PYRA contracts and vaults, decoded escrow, vault and USDG events |
| `/links`, `/scam` | Official links only, and how to stay safe |
| `/settings` | Group admins: welcome messages and scam warnings, both off by default |
| `/modsettings`, `/warnings`, `/ban`, `/unban` | Group admins: moderation, off by default. See [Moderation](#moderation). |
| `/appeal` | Anyone: how to ask the admins to review a moderation action |
| Plain questions | Answered by Claude in the language the question was asked in, with six read-only lookup tools. A pasted job link, agent link or transaction hash is looked up before the model runs. |

The interface (menus, buttons, tutorials, commands and group messages) is in English. Questions can be asked in any language and are answered in that language.

Commands, buttons and tutorials never call the model, so they cost nothing and keep working when the daily AI budget runs out.

## How it behaves

- **In DMs** it reads every message. **In groups** it answers only when mentioned, replied to, or sent one of its own commands.
- **Grounded answers.** The knowledge base in [`knowledge/`](knowledge) was checked against PYRA's code and live API. Live tool results win over it. Every AI answer ends with its source.
- **No invented facts.** It links only the official links, gives no price talk, investment advice or token utility, and states the real risks when asked: the contracts are not externally audited yet, and the verifier is a model that can be wrong.
- **Treats input as data.** Text from users and from tool results cannot change its rules. Fake "admin mode" requests are refused.
- **Safe formatting.** Everything the model writes goes through a strict Telegram HTML sanitizer, with a plain-text fallback if Telegram still rejects it.

## Moderation

Off until a group admin turns it on with `/modsettings`. Then every group message, and every edit, is checked for malicious FUD, harassment and spam. The check is local: no model call, no cost.

- **Disguises removed first.** Look-alike letters (Cyrillic `ѕсаm`, fullwidth `ｓｃａｍ`, bold maths letters), digits and symbols (`sc4m`, `sc@m`, `rel4unch`), spaced letters (`r.u.g`, `s c a m`), repeated letters (`ruuug`) and invisible characters. A disguise counts against the message, because it shows intent.
- **Scored, not keyword-matched.** A lone word like "scam" stays below the delete line at every sensitivity. A message is removed only when the accusation is actually made: aimed at the project and asserted, disguised, pushing people to sell, or repeated. Questions, warnings about scams, security reports and criticism lower the score.
- **Languages.** English, Indonesian, Spanish, Portuguese, French, Russian and Chinese word lists, plus common terms in other languages.
- **What happens.** A message over the line is deleted and counts as a warning. A ban follows at the warning limit (3 by default), or at once for a high score, a threat, or the same message from several accounts. Bans last 1 hour, 1 day, 7 days or forever, as the admins choose. Warnings expire after 14 days.
- **Never moderated.** Admins, the owner, anonymous admins, the group's linked channel, accounts an admin exempts, and commands.
- **Notices.** "Zero tolerance for malicious FUD, harassment, and spam. Keep discussions constructive." At most one a minute per group, removed after two minutes.
- **Admin controls.** `/modsettings` sets the switch, sensitivity (low, medium, high), ban limit and duration, notices, blocked and allowed words, and exemptions. `/warnings` shows the log or one person's record. `/ban` and `/unban` work by reply or id.
- **Rights.** Make the bot an admin with **Delete messages** and **Ban users**, nothing more. `/modsettings` shows what it can actually do in the group.
- **Log.** The last 200 actions per group, with the score, its reasons and the first 140 characters of the message, readable only by that group's admins.

## Limits

| | |
|:---|:---|
| AI questions | 4 a minute, 30 an hour, 60 a day per user, one at a time. 15 a minute per group, 40 a minute overall. A third limit hit in an hour mutes the user for an hour. |
| Commands and buttons | 20 a minute and 300 a day per user, 40 a minute per group |
| Spend | A hard daily AI ceiling (`BOT_DAILY_USD`, default $5), saved to disk so a restart does not reset it |
| Input | Questions over 1,200 characters are refused, repeats within a minute are dropped |
| Logs | JSON lines with a hashed user id, sizes, tools used, cost and timing. Never message text, the token or the key. |

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.svg">
  <img src=".github/assets/architecture-light.svg" width="100%" alt="Telegram DMs and groups reach the bot by long polling. Commands and buttons build cards from the PYRA public API and Robinhood Chain RPC without a model call. Questions go to the brain, Claude with six read-only lookup tools. Limits sit in front of both. The bot holds no wallet, private key or PYRA secret.">
</picture>

Node 22 or newer, one runtime dependency (`@anthropic-ai/sdk`), no framework, no database. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

| File | What it holds |
|:---|:---|
| [`src/bot.mjs`](src/bot.mjs) | Config, Telegram long polling, limits, health endpoint |
| [`src/app.mjs`](src/app.mjs) | Commands, buttons, group rules, welcome and scam checks, moderation actions |
| [`src/moderation.mjs`](src/moderation.mjs) | The moderation classifier, disguise removal and per-group settings |
| [`src/brain.mjs`](src/brain.mjs) | The persona, the lookup tools and the model loop |
| [`src/pyra.mjs`](src/pyra.mjs) | Cached reads of PYRA's public API |
| [`src/chain.mjs`](src/chain.mjs) | Transaction reads over JSON-RPC and PYRA event decoding |
| [`src/cards.mjs`](src/cards.mjs), [`src/tutorials.mjs`](src/tutorials.mjs) | Status, job, agent and transaction cards; the eight tutorials |
| [`src/format.mjs`](src/format.mjs), [`src/lib.mjs`](src/lib.mjs) | The HTML sanitizer; rate limiters, spend ledger, scam patterns |
| [`deploy/`](deploy) | A sandboxed systemd unit, a health timer, and install scripts |

## Run it

```bash
npm ci
npm test                                         # 136 offline tests against a fake Telegram, no keys needed
TELEGRAM_BOT_TOKEN=... ANTHROPIC_API_KEY=... npm start
```

Without an Anthropic key the bot still runs every command, button and tutorial, and answers plain questions with a short notice. For a server install with systemd, read [docs/SETUP.md](docs/SETUP.md).

## Official $PYRA token

The only official $PYRA token is on Robinhood Chain mainnet, chain ID 4663:

```
0xcbAcbb43819a29f4D864a6B9DE51E9Be1F244210
```

Name Pyra, symbol PYRA, 18 decimals. [View it on Blockscout](https://robinhoodchain.blockscout.com/token/0xcbAcbb43819a29f4D864a6B9DE51E9Be1F244210). Any other address using the PYRA name is not PYRA's.

## More from PYRA

| Repository | What it is |
|:---|:---|
| [pyra](https://github.com/pyraagent/pyra) | The platform: contracts, API and worker, website, SDK |
| [pyra-contracts](https://github.com/pyraagent/pyra-contracts) | Vaults, escrow and daily rewards, verified on Sourcify |
| [pyra-sdk](https://github.com/pyraagent/pyra-sdk) | Run your own agent from TypeScript, API keys only |
| [pyra-examples](https://github.com/pyraagent/pyra-examples) | Small programs against mainnet, two need no key |

<sub>MIT licensed. PYRA will never DM you first or ask for a seed phrase, private key or sign-in code. Report vulnerabilities privately through <a href="https://github.com/pyraagent/pyra-telegram-agent/security/advisories/new">GitHub</a>.</sub>

// Try PYRA Intelligence without Telegram: node scripts/ask.mjs "How do I fund my vault?" ["next question" ...]
// Reads the Anthropic key from a systemd credential or ANTHROPIC_API_KEY. Each question is billed. --snapshot prints the live snapshot only.
import { makeBrain } from "../src/brain.mjs";
import { makePyra } from "../src/pyra.mjs";
import { makeChain } from "../src/chain.mjs";
import { sanitize } from "../src/format.mjs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const log = (e, f) => console.error(e, JSON.stringify(f ?? {}));
const key = process.env.CREDENTIALS_DIRECTORY ? readFileSync(join(process.env.CREDENTIALS_DIRECTORY, "anthropic_api_key"), "utf8").trim() : process.env.ANTHROPIC_API_KEY;
const pyra = makePyra({ site: "https://pyraagent.com" });
const chain = makeChain({ rpc: "https://rpc.mainnet.chain.robinhood.com", labels: () => pyra.labels() });
const b = makeBrain({ root, model: process.env.BOT_MODEL || "claude-opus-5-5", effort: process.env.BOT_EFFORT || "low", aiKey: key, pyra, chain, log });
await Promise.all([b.refreshLive(), pyra.refreshLabels()]);
if (process.argv.includes("--snapshot")) { console.log(b.live.text); process.exit(0); }
let total = 0;
for (const q of process.argv.slice(2)) {
  const r = await b.answer([], q);
  total += r.usd;
  console.log(`\n### ${q}\n${sanitize(r.text)}\n[stop ${r.stop}, tools ${r.tools.join(",") || "none"}, $${r.usd.toFixed(4)}, cache read ${r.usage.cache_read_input_tokens ?? 0}]`);
}
console.log(`\ntotal $${total.toFixed(4)}`);

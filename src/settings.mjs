// Per-group settings (welcome messages, scam warnings), saved to the state directory. Both are off until an admin turns them on.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export function makeStore(dir, file = "groups.json") {
  const path = join(dir, file);
  let data = {};
  try { data = JSON.parse(readFileSync(path, "utf8")); } catch {}
  const save = () => {
    try { mkdirSync(dir, { recursive: true }); writeFileSync(path + ".tmp", JSON.stringify(data)); renameSync(path + ".tmp", path); } catch {}
  };
  return {
    get: (chatId) => ({ welcome: false, scam: false, ...(data[String(chatId)] ?? {}) }),
    set: (chatId, s) => { data[String(chatId)] = { welcome: !!s.welcome, scam: !!s.scam }; save(); },
    count: () => Object.keys(data).length,
  };
}

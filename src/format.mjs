// Telegram HTML: escaping, a strict sanitizer for model output, and a plain-text fallback.

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = (s) => esc(s).replace(/"/g, "&quot;");
export const b = (s) => `<b>${esc(s)}</b>`;
export const code = (s) => `<code>${esc(s)}</code>`;
export const link = (href, text) => (safeHref(href) ? `<a href="${escAttr(href)}">${esc(text ?? href)}</a>` : esc(text ?? href));

const ALLOWED = new Set(["b", "strong", "i", "em", "u", "s", "code", "pre", "a", "blockquote"]);
const CANON = { strong: "b", em: "i" };

export function safeHref(href) {
  try {
    const u = new URL(String(href).replace(/&amp;/g, "&"));
    return u.protocol === "https:" && !u.username && !u.password;
  } catch { return false; }
}

/** Light Markdown a model may slip in, turned into HTML before sanitizing. Code spans are left alone. */
function mdToHtml(t) {
  return t
    .replace(/```[a-z]*\n([\s\S]*?)```/g, (_, c) => `<pre>${esc(c.replace(/\n$/, ""))}</pre>`)
    .replace(/(^|[^`])`([^`\n]+)`/g, (_, p, c) => `${p}<code>${esc(c)}</code>`)
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>")
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
}

/**
 * Keep only Telegram's safe tags, escape everything else, drop unsafe links and balance the tags.
 * The result always parses, so a model can never break a message or inject markup.
 */
export function sanitize(input) {
  const src = mdToHtml(String(input ?? ""));
  const out = [];
  const open = [];
  const re = /<(\/?)([a-zA-Z]+)([^<>]*)>|&(#\d+|#x[0-9a-fA-F]+|amp|lt|gt|quot);|([<>&])/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    out.push(escText(src.slice(last, m.index)));
    last = re.lastIndex;
    if (m[5]) { out.push(esc(m[5])); continue; }
    if (m[4]) { out.push(`&${m[4]};`); continue; }
    const closing = m[1] === "/", raw = m[2].toLowerCase(), tag = CANON[raw] ?? raw;
    if (!ALLOWED.has(raw)) { out.push(esc(m[0])); continue; }
    if (closing) {
      const i = open.lastIndexOf(tag);
      if (i === -1) continue;
      while (open.length > i) out.push(`</${open.pop()}>`);
      continue;
    }
    if (tag === "a") {
      const href = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i.exec(m[3]);
      const h = href ? (href[1] ?? href[2]) : "";
      if (!safeHref(h) || open.includes("a")) { out.push(""); open.push("a:skip"); continue; }
      out.push(`<a href="${escAttr(h.replace(/&amp;/g, "&"))}">`); open.push("a"); continue;
    }
    if ((tag === "code" || tag === "pre") && (open.includes("code") || open.includes("pre"))) continue;
    out.push(`<${tag}>`); open.push(tag);
  }
  out.push(escText(src.slice(last)));
  while (open.length) { const t = open.pop(); if (t !== "a:skip") out.push(`</${t}>`); }
  return out.join("").replace(/<a:skip>/g, "").replace(/<\/a:skip>/g, "").replace(/\n{3,}/g, "\n\n").trim();
}
const escText = (s) => s;

/** Strip tags for the plain-text fallback when Telegram rejects HTML. */
export function plain(html) {
  return String(html).replace(/<a href="([^"]+)">([^<]*)<\/a>/g, (_, h, t) => (t === h ? h : `${t} (${h})`)).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

/** Split long HTML on paragraph breaks and re-balance each piece. */
export function htmlChunks(html, size = 3800) {
  if (html.length <= size) return [html];
  const parts = [];
  let cur = "";
  for (const para of html.split(/\n\n/)) {
    if ((cur + "\n\n" + para).length > size && cur) { parts.push(cur); cur = para; } else cur = cur ? cur + "\n\n" + para : para;
    while (cur.length > size) { parts.push(cur.slice(0, size)); cur = cur.slice(size); }
  }
  if (cur) parts.push(cur);
  return parts.map(sanitize);
}

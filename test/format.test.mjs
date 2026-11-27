import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, plain, htmlChunks, safeHref } from "../src/format.mjs";
import { tutorial, menu, TRACKS } from "../src/tutorials.mjs";

test("keeps Telegram's tags and escapes everything else", () => {
  assert.equal(sanitize("<b>Hi</b> & <i>there</i>"), "<b>Hi</b> &amp; <i>there</i>");
  assert.equal(sanitize("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  assert.equal(sanitize("1 < 2 > 0"), "1 &lt; 2 &gt; 0");
  assert.equal(sanitize("<div onclick=x>ok</div>"), "&lt;div onclick=x&gt;ok&lt;/div&gt;");
  assert.equal(sanitize("<strong>x</strong><em>y</em>"), "<b>x</b><i>y</i>");
});

test("balances tags and drops stray closers", () => {
  assert.equal(sanitize("<b>open <i>both"), "<b>open <i>both</i></b>");
  assert.equal(sanitize("text</b> more"), "text more");
  assert.equal(sanitize("<b>a <i>b</b> c</i>"), "<b>a <i>b</i></b> c");
});

test("only https links survive, attributes are rebuilt", () => {
  assert.equal(sanitize('<a href="https://pyraagent.com/jobs">Jobs</a>'), '<a href="https://pyraagent.com/jobs">Jobs</a>');
  assert.equal(sanitize('<a href="javascript:alert(1)">x</a>'), "x");
  assert.equal(sanitize('<a href="http://evil.test">x</a>'), "x");
  assert.equal(sanitize('<a href="https://pyraagent.com" onclick="x">ok</a>'), '<a href="https://pyraagent.com">ok</a>');
  assert.equal(safeHref("https://user:pw@pyraagent.com"), false);
});

test("Markdown slips become HTML", () => {
  assert.equal(sanitize("**Bold** and `0xabc` and [site](https://pyraagent.com)"), '<b>Bold</b> and <code>0xabc</code> and <a href="https://pyraagent.com">site</a>');
  assert.equal(sanitize("## Title\nbody"), "<b>Title</b>\nbody");
  assert.equal(sanitize("```js\nconst a = 1 < 2;\n```"), "<pre>const a = 1 &lt; 2;</pre>");
});

test("no nested code, entities kept", () => {
  assert.equal(sanitize("<code>a <code>b</code></code>"), "<code>a b</code>");
  assert.equal(sanitize("&amp; &lt; &#39;"), "&amp; &lt; &#39;");
});

test("plain fallback keeps link targets", () => {
  assert.equal(plain('<b>Hi</b> <a href="https://pyraagent.com">site</a> &amp; more'), "Hi site (https://pyraagent.com) & more");
});

test("long HTML splits into balanced pieces under the limit", () => {
  const para = "<b>step</b> " + "word ".repeat(150);
  const parts = htmlChunks(Array(12).fill(para).join("\n\n"), 3800);
  assert.ok(parts.length > 1);
  for (const p of parts) { assert.ok(p.length <= 3900); assert.equal(sanitize(p), p); }
});

test("every tutorial step is valid Telegram HTML with working buttons", () => {
  for (const lang of ["en"]) {
    const m = menu(lang);
    assert.equal(sanitize(m.text), m.text);
    assert.equal(m.kb.flat().length, TRACKS.length);
    for (const id of TRACKS) {
      for (let i = 0; i < 12; i++) {
        const v = tutorial(lang, id, i);
        assert.equal(sanitize(v.text), v.text.trim(), `${lang} ${id} ${i}`);
        assert.ok(v.text.length < 3500, `${lang} ${id} ${i} too long`);
        for (const btn of v.kb.flat()) {
          if (btn.callback_data) { assert.ok(Buffer.byteLength(btn.callback_data) <= 64); assert.match(btn.callback_data, /^t(:[a-z]+:\d+)?$/); }
          else assert.ok(safeHref(btn.url));
        }
        const hasNextStep = v.kb.flat().some((k) => k.callback_data === `t:${id}:${i + 1}`);
        if (!hasNextStep) break;
      }
    }
  }
});

test("tutorial steps clamp out-of-range input and reject unknown tracks", () => {
  assert.equal(tutorial("en", "nope", 0), null);
  assert.match(tutorial("en", "build", 99).text, /6\/6/);
  assert.match(tutorial("en", "build", -5).text, /1\/6/);
});

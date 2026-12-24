// Every function that index.html calls from an event handler must exist in app.js.
Deno.test("index.html handlers exist in app.js", async () => {
  const html = await Deno.readTextFile("index.html");
  const js = await Deno.readTextFile("app.js");
  for (const [, name] of html.matchAll(/\son\w+="(\w+)\(/g)) {
    if (!new RegExp(`function\\s+${name}\\b`).test(js)) throw new Error(`missing ${name}`);
  }
});

Deno.test("model replies cannot add HTML", async () => {
  await import("./markdown.js");
  const md = globalThis.parseMarkdown;
  for (const bad of ["<img src=x onerror=alert(1)>", "`<b>`", "- <script>x</script>", "# <svg onload=x>", "```html\n<i>\n```", "```<x>\nhi"]) {
    // Remove the few tags the formatter adds itself; no "<" may remain
    const rest = md(bad).replace(/<\/?(p|br|pre|div|span|button|i|code|h\d|ul|ol|li)( (class|onclick)="[\w\s().-]*")*>/g, "");
    if (/<|<i>|<b>/.test(rest)) throw new Error(md(bad));
  }
});

Deno.test("markdown basics", async () => {
  await import("./markdown.js");
  const md = globalThis.parseMarkdown;
  const eq = (a, b) => { if (a !== b) throw new Error(`${a} != ${b}`); };
  eq(md("# Hi"), "<h3>Hi</h3>");
  eq(md("- a\n- **b**\n\ntext"), "<ul><li>a</li><li><strong>b</strong></li></ul><p>text</p>");
  eq(md("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  eq(md("2 * 3 * 4 and `a*b*c`"), "<p>2 * 3 * 4 and <code>a*b*c</code></p>");
});

Deno.test("websites are recognised and shown with their own files", async () => {
  await import("./site.js");
  await import("./builder.js");
  const { Builder, Site } = globalThis;
  for (const text of ["build a website for my college", "coffee shop ku website build pannu"]) if (!Builder.isBuildRequest(text)) throw new Error(text);
  for (const text of ["Tamil Nadu CM yaaru", "write a python snake game"]) if (Builder.isBuildRequest(text)) throw new Error(text);
  const files = Site.readSite("```html index.html\n<!doctype html><html><head><link rel=\"stylesheet\" href=\"style.css\"></head></html>\n```\n\n```css style.css\nh1{}\n```");
  if (files.length !== 2 || !Site.previewPage(files, "index.html").includes("<style>h1{}</style>")) throw new Error("preview");
});

function fakeStorage(limit = Infinity) {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => data.delete(k),
    setItem: (k, v) => { if (v.length > limit) throw new Error("full"); data.set(k, v); },
  };
}
const same = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };

Deno.test("chats are saved, updated, removed, and the oldest make room", async () => {
  await import("./chats.js");
  const { Chats } = globalThis;
  const make = (id, updated, text = "hi") => ({ id, title: id, updated, turns: [{ role: "user", text }] });
  const storage = fakeStorage();
  Chats.save(storage, make("a", 1));
  Chats.save(storage, make("b", 2));
  Chats.save(storage, make("a", 3, "again"));
  same(Chats.load(storage).map((c) => c.id), ["a", "b"]);
  Chats.remove(storage, "a");
  same(Chats.load(storage).map((c) => c.id), ["b"]);
  const small = fakeStorage(400);
  for (let i = 1; i < 9; i++) Chats.save(small, make(`c${i}`, i, "x".repeat(100)));
  same(Chats.load(small).map((c) => c.id), ["c8", "c7"]);
  storage.setItem("nexus_chats", "{broken");
  same(Chats.load(storage), []);
  same(Chats.save(null, make("a", 1)), false);
  same(Chats.toContents([{ role: "user", text: "1" }, { role: "user", text: "2" }, { role: "model", text: "3" }]),
    [{ role: "user", parts: [{ text: "1" }, { text: "2" }] }, { role: "model", parts: [{ text: "3" }] }]);
});

// Runs Gemini.ask against prepared answers. A reply is an HTTP status or a list of stream pieces.
async function askWith(replies, options = {}) {
  await import("./builder.js");
  await import("./gemini.js");
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const { status = 200, message = "", pieces = [] } = replies[calls.length] || replies.at(-1);
    calls.push({ model: url.match(/models\/([^:]+)/)[1], url, body: JSON.parse(init.body) });
    if (status !== 200) return Promise.resolve(new Response(JSON.stringify({ error: { message } }), { status }));
    const bytes = new TextEncoder().encode(pieces.map((p) => `data: ${JSON.stringify(p)}\r\n\r\n`).join(""));
    // Cut in odd places, also in the middle of a Tamil letter
    const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
    return Promise.resolve(new Response(stream));
  };
  const seen = [];
  try {
    const reply = await globalThis.Gemini.ask({ key: "k", model: "gemini-3.8-flash", contents: [{ role: "user", parts: [{ text: options.question || "Hello" }] }], onText: (t) => seen.push(t) });
    return { reply, seen, calls };
  } catch (error) {
    return { error, seen, calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}
const piece = (text, more = {}) => ({ candidates: [{ content: { parts: [{ text }] }, ...more }] });

Deno.test("answers are streamed with their sources", async () => {
  const meta = { groundingChunks: [{ web: { uri: "https://example.com/a", title: "A" } }] };
  const { reply, seen, calls } = await askWith([{ pieces: [piece("வண"), piece("க்கம்", { finishReason: "STOP", groundingMetadata: meta })] }]);
  same([reply.text, reply.live, reply.links, reply.cut], ["வணக்கம்", true, [["https://example.com/a", "A"]], false]);
  same(seen, ["வண", "வணக்கம்"]);
  if (calls[0].url.includes("key=")) throw new Error("the key must not be in the address");
});

Deno.test("other models and answers without search are tried, a wrong key is not", async () => {
  const missing = { status: 404, message: "model not found" };
  const busy = { status: 429, message: "quota" };
  let r = await askWith([missing, busy, busy, { pieces: [piece("ok")] }]);
  same([r.reply.text, r.reply.live, r.calls.map((c) => c.model)], ["ok", false, ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"]]);
  r = await askWith([{ status: 400, message: "API key not valid" }]);
  same([r.calls.length, /API key/.test(r.error.message)], [1, true]);
});

Deno.test("a long website is continued", async () => {
  const { reply, calls } = await askWith([
    { pieces: [piece("```html index.html\n<h1>", { finishReason: "MAX_TOKENS" })] },
    { pieces: [piece("```html\nHi</h1>\n```", { finishReason: "STOP" })] },
  ], { question: "build a website for my shop" });
  same([reply.text, reply.building, reply.cut, calls.length], ["```html index.html\n<h1>Hi</h1>\n```", true, false, 2]);
});

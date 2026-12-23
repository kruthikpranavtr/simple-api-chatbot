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

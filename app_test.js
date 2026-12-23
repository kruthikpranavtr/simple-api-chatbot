// Every function that index.html calls from an event handler must exist in app.js.
Deno.test("index.html handlers exist in app.js", async () => {
  const html = await Deno.readTextFile("index.html");
  const js = await Deno.readTextFile("app.js");
  for (const [, name] of html.matchAll(/\son\w+="(\w+)\(/g)) {
    if (!new RegExp(`function\\s+${name}\\b`).test(js)) throw new Error(`missing ${name}`);
  }
});

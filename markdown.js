/**
 * Turns a model reply into HTML. Everything is escaped first, so text from the
 * model can never run as code (the API key is kept in this browser).
 */
function escapeHTML(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return String(str).replace(/[&<>"']/g, (c) => map[c]);
}

function inlineMarkdown(escaped) {
  const codes = [];
  return escaped
    .replace(/`([^`]+)`/g, (_m, code) => `\u0000${codes.push(code) - 1}\u0000`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>')
    // deno-lint-ignore no-control-regex
    .replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code>${codes[i]}</code>`);
}

function parseMarkdown(text) {
  if (!text) return '';
  const out = [];
  let paragraph = [];
  let list = null;
  let code = null;

  const endParagraph = () => {
    if (paragraph.length) out.push(`<p>${paragraph.join('<br>')}</p>`);
    paragraph = [];
  };
  const endList = () => {
    if (list) out.push(`<${list.tag}${list.start}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  const endCode = () => {
    const body = `<code>${escapeHTML(code.lines.join('\n'))}</code>`;
    out.push(
      `<pre><div class="code-header"><span><i class="fa-solid fa-code"></i> ${escapeHTML(code.name || code.lang || 'code')}</span>` +
        `<button class="btn-copy-code" onclick="copyCode(this)"><i class="fa-regular fa-copy"></i> Copy</button></div>` +
        // Long files start closed, so the answer stays readable
        (code.lines.length > 60 ? `<details class="long-code"><summary>Show ${code.lines.length} lines</summary>${body}</details>` : body) + '</pre>',
    );
    code = null;
  };

  for (const line of String(text).replaceAll('\u0000', '').split(/\r?\n/)) {
    const fence = line.match(/^\s*```\s*([\w+#.-]*)[ \t]*([\w./-]*)/);
    if (code) {
      if (fence) endCode();
      else code.lines.push(line);
      continue;
    }
    if (fence) {
      endParagraph();
      endList();
      code = { lang: fence[1], name: fence[2], lines: [] };
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*$/);
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
    const number = line.match(/^\s*(\d+)[.)]\s+(.+)$/);
    if (heading) {
      endParagraph();
      endList();
      const level = Math.min(6, heading[1].length + 2);
      out.push(`<h${level}>${inlineMarkdown(escapeHTML(heading[2]))}</h${level}>`);
    } else if (bullet || number) {
      endParagraph();
      const tag = bullet ? 'ul' : 'ol';
      if (!list || list.tag !== tag) {
        endList();
        list = { tag, start: number && number[1] !== '1' ? ` start="${number[1]}"` : '', items: [] };
      }
      list.items.push(inlineMarkdown(escapeHTML(bullet ? bullet[1] : number[2])));
    } else if (!line.trim()) {
      endParagraph();
      // a blank line between list items does not end the list
    } else {
      endList();
      paragraph.push(inlineMarkdown(escapeHTML(line)));
    }
  }
  if (code) endCode();
  endParagraph();
  endList();
  return out.join('');
}

globalThis.escapeHTML = escapeHTML;
globalThis.parseMarkdown = parseMarkdown;

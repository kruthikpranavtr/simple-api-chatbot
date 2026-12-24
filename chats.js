(function () {
// Conversations, kept in this browser. A chat is { id, title, updated, turns }, a turn is { role, text, time, ... }.
const STORE = 'nexus_chats';
const MAX_CHATS = 50;

function load(storage) {
  try {
    const list = JSON.parse(storage.getItem(STORE));
    return Array.isArray(list) ? list.filter((c) => c && c.id && Array.isArray(c.turns)) : [];
  } catch (_e) {
    return []; // damaged data, or a browser that blocks storage
  }
}

/** Writes the list, newest first. When the browser's storage is full, the oldest chats make room. */
function write(storage, list) {
  const chats = [...list].sort((a, b) => b.updated - a.updated).slice(0, MAX_CHATS);
  while (chats.length) {
    try {
      storage.setItem(STORE, JSON.stringify(chats));
      return true;
    } catch (_e) {
      chats.pop();
    }
  }
  try { storage.removeItem(STORE); } catch (_e) { /* storage is blocked */ }
  return list.length === 0;
}

// Both read the list again first, because another tab may have changed it
const save = (storage, chat) => write(storage, [chat, ...load(storage).filter((c) => c.id !== chat.id)]);
const remove = (storage, id) => write(storage, load(storage).filter((c) => c.id !== id));

function create(now = Date.now()) {
  return { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, title: '', updated: now, turns: [] };
}

function titleOf(text) {
  const line = text.trim().replace(/\s+/g, ' ');
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}...` : line;
}

/** The turns as Gemini wants them. Two questions in a row (the first got no answer) become one turn. */
function toContents(turns) {
  const contents = [];
  for (const { role, text } of turns) {
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push({ text });
    else contents.push({ role, parts: [{ text }] });
  }
  return contents;
}

function toMarkdown(chat) {
  const turns = chat.turns.map((t) => {
    const links = (t.links || []).map(([url, title]) => `- ${title}: ${url}`).join('\n');
    return `## ${t.role === 'user' ? 'You' : 'Nexus AI'}\n\n${t.text}${links ? `\n\nSources:\n${links}` : ''}`;
  });
  return `# ${chat.title}\n\n${turns.join('\n\n')}\n`;
}

globalThis.Chats = { load, save, remove, create, titleOf, toContents, toMarkdown };
})();

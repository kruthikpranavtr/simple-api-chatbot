/* global Builder */
(function () {
// Talks to the Gemini API: streams the answer, tries other models, and finishes long answers.
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
// Tried in order if the selected model is not available for this key
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

function post(model, key, body, { stream = false, signal } = {}) {
  // The key goes in a header, not in the address, so it does not end up in logs
  return fetch(`${API}${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
    body: JSON.stringify(body),
    signal,
  });
}

/** Calls onData with the JSON of every "data:" event of a streamed response. */
async function readEvents(response, onData) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const takeLine = (line) => {
    if (line.startsWith('data:')) onData(JSON.parse(line.slice(5)));
  };
  while (true) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? '' : lines.pop();
    lines.forEach(takeLine);
    if (done) return;
  }
}

// A reply can come in several parts; "thought" parts are not for the user
function readReply(data) {
  return (data.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
}

// Web pages that Gemini used, plus the search suggestions that Google asks apps to show
function readSources(meta) {
  const links = new Map();
  for (const chunk of meta?.groundingChunks || []) {
    const { uri, title } = chunk.web || {};
    if (/^https?:\/\//i.test(uri || '') && links.size < 6) links.set(uri, title || new URL(uri).hostname);
  }
  return { links: [...links], searchHtml: meta?.searchEntryPoint?.renderedContent || '' };
}

// Answers about today need today's date and a live search, because the model's own knowledge is older
function liveRules(canSearch) {
  const now = new Date().toString();
  return canSearch
    ? `Now it is ${now}. Your training data is older than this. For anything that can change (leaders and office holders, elections, news, prices, sports, weather, versions, laws), use Google Search before answering, never memory. Prefer official and recent pages. If sources disagree, say so.`
    : `Now it is ${now}. Google Search is not available for this answer. If the question is about something that can change, say that you could not check it live and it may be out of date.`;
}

async function readError(response) {
  const data = await response.json().catch(() => ({}));
  return data.error?.message || `HTTP error ${response.status}`;
}

/** Streams one answer. onText gets the whole text so far. */
async function streamAnswer(model, key, body, { signal, onText, before = '' }) {
  const response = await post(model, key, body, { stream: true, signal });
  if (!response.ok) {
    const message = await readError(response);
    throw Object.assign(new Error(message), { status: response.status });
  }
  let text = before;
  let finish = '';
  let meta = {};
  await readEvents(response, (data) => {
    const candidate = data.candidates?.[0];
    finish = candidate?.finishReason || finish;
    meta = { ...meta, ...candidate?.groundingMetadata };
    const more = readReply(data);
    if (!more) return;
    text += more;
    onText(text);
  });
  return { text, finish, meta };
}

/**
 * Answers the last question of a chat. Returns { text, live, building, links, searchHtml, cut }.
 * `cut` is true when the connection broke or the user stopped it, and the text so far is kept.
 */
async function ask({ key, model, contents, persona = '', signal, onText = () => {} }) {
  const answers = contents.filter((turn) => turn.role === 'model');
  const building = Builder.isBuildRequest(contents.at(-1).parts.at(-1).text, answers.at(-1)?.parts[0].text);
  const models = [...new Set([model, ...FALLBACK_MODELS])];
  // Every model with Google Search first; without it only when search fails everywhere.
  // Building a page needs no search.
  const attempts = (building ? [false] : [true, false]).flatMap((live) => models.map((name) => ({ name, live })));
  let lastError = null;

  for (const { name, live } of attempts) {
    const body = {
      contents,
      systemInstruction: { parts: [{ text: `${persona.trim()}\n\n${Builder.CODE_RULES}\n\n${building ? Builder.BUILD_RULES : liveRules(live)}`.trim() }] },
      generationConfig: { maxOutputTokens: 65536 },
      ...(live ? { tools: [{ google_search: {} }] } : {}),
    };
    let soFar = '';
    const keep = (text) => { soFar = text; onText(text); };
    try {
      let reply = await streamAnswer(name, key, body, { signal, onText: keep });
      if (!reply.text) {
        lastError = new Error('The model sent an empty reply. Please try again or change the question.');
        continue;
      }
      const { meta } = reply;
      // A long website can need more than one answer: ask for the rest when the length limit was reached
      for (let part = 1; part < 4 && reply.finish === 'MAX_TOKENS'; part++) {
        const start = reply.text;
        reply = await streamAnswer(name, key, {
          ...body,
          contents: [...contents, { role: 'model', parts: [{ text: start }] }, { role: 'user', parts: [{ text: Builder.CONTINUE }] }],
        }, { signal, onText: (text) => keep(joinParts(start, text)) });
        reply.text = joinParts(start, reply.text);
      }
      return { text: reply.text, live, building, ...readSources(meta), cut: reply.finish === 'MAX_TOKENS' };
    } catch (error) {
      if (soFar) return { text: soFar, live, building, links: [], searchHtml: '', cut: true };
      if (error.name === 'AbortError') throw error;
      if (/api.?key/i.test(error.message) && [400, 401, 403].includes(error.status)) {
        throw new Error('Google did not accept this API key. Please check it in Settings.');
      }
      // Search can have its own limit, and another model may still answer
      lastError = error.status === 429
        ? new Error('Too many questions for this key right now. Please wait a minute and try again.')
        : error instanceof TypeError ? new Error('No connection to Google. Please check your internet.') : error;
    }
  }
  throw lastError;
}

// The rest of a cut answer sometimes opens the code block again; that line does not belong in the file
const joinParts = (start, rest) => start + rest.replace(/^\s*```[^\n`]*\n/, '');

/** Tries the key with a short question. Returns the name of the model that answered. */
async function testKey(key, model) {
  let message = '';
  for (const name of new Set([model, ...FALLBACK_MODELS])) {
    const response = await post(name, key, { contents: [{ role: 'user', parts: [{ text: 'Hello' }] }] });
    if (response.ok) return name;
    message = await readError(response);
    if (response.status !== 404) break;
  }
  throw new Error(message);
}

globalThis.Gemini = { ask, testKey, readEvents };
})();

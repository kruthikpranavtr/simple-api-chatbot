/* global Site, Chats, Gemini, buildSitePreview, parseMarkdown, escapeHTML */
// Functions here are called from index.html event handlers, which the linter cannot see.
// deno-lint-ignore-file no-unused-vars
/**
 * Nexus AI Chatbot - Client-side Logic
 * Powered by Google Gemini API
 */

// Settings and the open chat
let apiKey = readSetting('nexus_gemini_api_key');
let systemPrompt = readSetting('nexus_gemini_system_prompt');
let chat = Chats.create();
let running = null; // { chat, abort } while an answer is being written

// Some browsers block storage; the chat then works until the page is closed
function readSetting(name) {
  try { return localStorage.getItem(name) || ''; } catch (_e) { return ''; }
}
function writeSetting(name, value) {
  try {
    if (value) localStorage.setItem(name, value);
    else localStorage.removeItem(name);
  } catch (_e) { /* storage is blocked */ }
}
function browserStorage() {
  let storage = null;
  try { storage = localStorage; } catch (_e) { /* storage is blocked */ }
  return storage;
}
const saveChat = (item) => Chats.save(browserStorage(), item);

// DOM Elements
const chatMain = document.getElementById('chatMain');
const messagesContainer = document.getElementById('messagesContainer');
const welcomeScreen = document.getElementById('welcomeScreen');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const modelSelect = document.getElementById('modelSelect');
const keyStatusBadge = document.getElementById('keyStatusBadge');
const keyStatusText = document.getElementById('keyStatusText');

// Dialogs
const chatsDialog = document.getElementById('chatsDialog');
const chatList = document.getElementById('chatList');
const keyModal = document.getElementById('keyModal');
const apiKeyInput = document.getElementById('apiKeyInput');
const systemPromptInput = document.getElementById('systemPromptInput');
const modalAlert = document.getElementById('modalAlert');

// Initialize on Load
document.addEventListener('DOMContentLoaded', () => {
  updateKeyStatusUI();
  if (apiKey) {
    apiKeyInput.value = apiKey;
  }
  if (systemPrompt) {
    systemPromptInput.value = systemPrompt;
  }
  const model = readSetting('nexus_model');
  if ([...modelSelect.options].some((o) => o.value === model)) modelSelect.value = model;
  modelSelect.addEventListener('change', () => writeSetting('nexus_model', modelSelect.value));
  const lastChat = Chats.load(browserStorage()).find((c) => c.id === readSetting('nexus_open_chat'));
  if (lastChat) showChat(lastChat);
  checkInputState();
});

// Update Key Status Indicator in Header
function updateKeyStatusUI() {
  if (apiKey && apiKey.trim().length > 10) {
    keyStatusBadge.className = 'key-status-badge set';
    keyStatusText.textContent = 'API Key Set';
  } else {
    keyStatusBadge.className = 'key-status-badge missing';
    keyStatusText.textContent = 'Set API Key';
  }
}

// Enable/Disable Send Button based on input & key
function checkInputState() {
  // While an answer is being written, the send button stops it
  sendBtn.disabled = !running && !userInput.value.trim();
  sendBtn.classList.toggle('stop', Boolean(running));
  sendBtn.title = running ? 'Stop the answer' : 'Send message';
  sendBtn.setAttribute('aria-label', sendBtn.title);
  sendBtn.innerHTML = `<i class="fa-solid ${running ? 'fa-stop' : 'fa-arrow-up'}"></i>`;
}

function autoResizeTextarea(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 140) + 'px';
  checkInputState();
}

function handleKeyDown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
}

// Send Starter Prompt from Welcome Screen Cards
function sendStarterPrompt(promptText) {
  userInput.value = promptText;
  autoResizeTextarea(userInput);
  sendMessage();
}

function activateCard(event) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    event.currentTarget.click();
  }
}

function sendOrStop() {
  if (running) running.abort.abort();
  else sendMessage();
}

function sendMessage() {
  const text = userInput.value.trim();
  if (!text || running) return;
  if (!needKey()) return;

  userInput.value = '';
  userInput.style.height = 'auto';
  const turn = { role: 'user', text, time: Date.now() };
  if (!chat.turns.length) chat.title = Chats.titleOf(text);
  chat.turns.push(turn);
  welcomeScreen.style.display = 'none';
  messagesContainer.querySelector('.message-row.unanswered')?.remove();
  removeButton('.act-again');
  messagesContainer.appendChild(buildTurn(turn));
  answer();
}

function needKey() {
  if (apiKey) return true;
  openKeyModal();
  showModalAlert('Add your Gemini API key to start chatting. Your question stays in the box.', 'error');
  return false;
}

// Gets the answer to the last question of the open chat
async function answer() {
  const mine = chat; // the user can open another chat meanwhile
  const abort = new AbortController();
  running = { chat: mine, abort };
  checkInputState();
  touch(mine);

  const row = document.createElement('div');
  row.className = 'message-row ai';
  row.innerHTML = `${AI_AVATAR}
    <div class="message-content-wrapper"><div class="message-bubble">
      <div class="typing-dots" role="status" aria-label="Writing an answer"><span></span><span></span><span></span></div>
    </div></div>`;
  messagesContainer.setAttribute('aria-busy', 'true');
  messagesContainer.appendChild(row);
  scrollToBottom();

  let latest = '';
  let timer = 0;
  const draw = () => {
    timer = 0;
    const follow = nearBottom();
    row.querySelector('.message-bubble').innerHTML = parseMarkdown(latest);
    if (follow) scrollToBottom();
  };

  let newRow;
  try {
    const { building, ...reply } = await Gemini.ask({
      key: apiKey,
      model: modelSelect.value,
      persona: systemPrompt,
      contents: Chats.toContents(mine.turns),
      signal: abort.signal,
      onText(text) {
        latest = text;
        timer ||= setTimeout(draw, 80); // drawing every small piece would be slow for long pages
      },
    });
    if (mine.deleted) return;
    const turn = { role: 'model', time: Date.now(), ...reply, ...(building ? { building } : {}) };
    mine.turns.push(turn);
    touch(mine);
    newRow = buildTurn(turn, true);
  } catch (error) {
    const stopped = error.name === 'AbortError';
    if (!stopped) console.error('Gemini API error:', error);
    newRow = buildUnanswered(stopped ? 'Stopped before an answer came.' : error.message);
  } finally {
    clearTimeout(timer);
    running = null;
    checkInputState();
  }
  if (mine !== chat) return;
  const follow = nearBottom();
  messagesContainer.setAttribute('aria-busy', 'false');
  row.replaceWith(newRow);
  if (follow) scrollToBottom();
}

// Saves a chat and moves it to the top of the list
function touch(item) {
  item.updated = Date.now();
  saveChat(item);
  if (item === chat) writeSetting('nexus_open_chat', item.id);
}

function tryAgain() {
  if (running || !needKey()) return;
  if (chat.turns.at(-1)?.role === 'model') chat.turns.pop();
  if (chat.turns.at(-1)?.role !== 'user') return;
  messagesContainer.lastElementChild.remove(); // the old answer or the error
  answer();
}

const AI_AVATAR = '<div class="avatar"><i class="fa-solid fa-wand-magic-sparkles"></i></div>';
const USER_AVATAR = '<div class="avatar"><i class="fa-regular fa-user"></i></div>';

function timeText(time) {
  const date = new Date(time);
  const day = date.toDateString() === new Date().toDateString() ? '' : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, `;
  return day + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// One message. A fresh website opens its preview at once, one from an old chat waits for a click.
function buildTurn(turn, fresh = false) {
  const row = document.createElement('div');
  const isUser = turn.role === 'user';
  row.className = `message-row ${isUser ? 'user' : 'ai'}`;
  row.innerHTML = `${isUser ? USER_AVATAR : AI_AVATAR}
    <div class="message-content-wrapper">
      <div class="message-bubble">${isUser ? escapeHTML(turn.text).replace(/\n/g, '<br>') : parseMarkdown(turn.text)}</div>
      <div class="message-time">${timeText(turn.time)}</div>
    </div>`;
  if (isUser) return row;

  const bubble = row.querySelector('.message-bubble');
  if (turn.cut) {
    const note = document.createElement('p');
    note.className = 'answer-cut';
    note.textContent = 'This answer is not complete.';
    bubble.appendChild(note);
  }
  if (!turn.building) appendSources(bubble, turn);
  const site = Site.readSite(turn.text);
  if (site.length) {
    row.classList.add('has-site');
    bubble.prepend(buildSitePreview(site, fresh));
  }
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.append(
    actionButton('Copy', 'act-copy', (event) => copyText(turn.text, event.currentTarget)),
    actionButton('Try again', 'act-again', tryAgain),
  );
  row.querySelector('.message-content-wrapper').appendChild(actions);
  return row;
}

function actionButton(label, className, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.onclick = action;
  return button;
}

// Only the last answer can be written again
function removeButton(selector) {
  messagesContainer.querySelectorAll(selector).forEach((b) => b.remove());
}

function buildUnanswered(message) {
  const row = document.createElement('div');
  row.className = 'message-row ai unanswered';
  row.innerHTML = `${AI_AVATAR}<div class="message-content-wrapper"><div class="message-bubble" role="alert"></div><div class="message-actions"></div></div>`;
  row.querySelector('.message-bubble').textContent = message;
  row.querySelector('.message-actions').append(actionButton('Try again', '', tryAgain));
  return row;
}

// Show where the answer came from, or say that it was not checked on the web
function appendSources(bubble, { live, links = [], searchHtml }) {
  const box = document.createElement('div');
  box.className = 'answer-sources';
  if (!live) {
    box.textContent = 'Not checked on the web. Facts that change may be out of date.';
  } else if (links.length) {
    box.append('Sources: ');
    for (const [url, title] of links) {
      const a = document.createElement('a');
      a.href = url;
      a.textContent = title;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      box.append(a, ' ');
    }
  }
  if (box.childNodes.length) bubble.appendChild(box);
  if (searchHtml) {
    const frame = document.createElement('iframe');
    frame.title = 'Google Search suggestions';
    frame.className = 'search-suggestions';
    frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox'); // no scripts, no access to the saved key
    frame.srcdoc = `<base target="_blank">${searchHtml}`;
    bubble.appendChild(frame);
  }
}

async function copyText(text, button) {
  const label = button.innerHTML;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch (_e) {
    button.textContent = 'Copy is blocked';
  }
  setTimeout(() => { button.innerHTML = label; }, 2000);
}

// Copy Code Snippet Helper
function copyCode(btn) {
  copyText(btn.closest('pre').querySelector('code').textContent, btn); // also when the code is folded
}

function nearBottom() {
  return chatMain.scrollHeight - chatMain.scrollTop - chatMain.clientHeight < 120;
}

function scrollToBottom() {
  // Not smooth: a moving page would look as if the user had scrolled away
  chatMain.scrollTo({ top: chatMain.scrollHeight, behavior: 'instant' });
}

// --- CHATS ---
// Shows a chat. An answer that is still being written is stopped; what is there is kept in its own chat.
function showChat(item) {
  running?.abort.abort();
  chat = item;
  writeSetting('nexus_open_chat', item.turns.length ? item.id : '');
  messagesContainer.setAttribute('aria-busy', 'false');
  messagesContainer.replaceChildren(...item.turns.map((turn) => buildTurn(turn)));
  const last = item.turns.at(-1);
  messagesContainer.querySelectorAll('.message-row:not(:last-child) .act-again').forEach((b) => b.remove());
  if (last?.role === 'user') messagesContainer.appendChild(buildUnanswered('This question has no answer yet.'));
  welcomeScreen.style.display = last ? 'none' : 'block';
  if (last) scrollToBottom();
  else chatMain.scrollTop = 0;
}

function newChat() {
  chatsDialog.close();
  showChat(Chats.create());
  userInput.focus();
}

function openChats() {
  drawChatList();
  chatsDialog.showModal();
}

function drawChatList() {
  const chats = Chats.load(browserStorage());
  document.getElementById('noChats').hidden = chats.length > 0;
  chatList.replaceChildren(...chats.map((item) => {
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'chat-open';
    if (item.id === chat.id) open.setAttribute('aria-current', 'true');
    const title = document.createElement('span');
    title.textContent = item.title;
    const time = document.createElement('small');
    time.textContent = timeText(item.updated);
    open.append(title, time);
    open.onclick = () => {
      chatsDialog.close();
      if (item.id !== chat.id) showChat(item);
    };
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn-icon';
    del.setAttribute('aria-label', `Delete chat: ${item.title}`);
    del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
    del.onclick = () => deleteChat(item);
    li.append(open, del);
    return li;
  }));
}

function closeOnBackdrop(event) {
  if (event.target === chatsDialog) chatsDialog.close();
}

function deleteChat(item) {
  if (!confirm(`Delete the chat "${item.title}"?`)) return;
  if (item.id === chat.id) {
    chat.deleted = true; // a late answer must not bring it back
    showChat(Chats.create());
  }
  Chats.remove(browserStorage(), item.id);
  drawChatList();
}

// Saves the open chat as a text file
function exportChat() {
  if (!chat.turns.length) {
    alert('There is no conversation to download yet.');
    return;
  }
  const url = URL.createObjectURL(new Blob([Chats.toMarkdown(chat)], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `nexus-chat-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Modal Handlers
function openKeyModal() {
  keyModal.classList.add('active');
  hideModalAlert();
}

// Remove the saved key, for example on a shared computer
function removeApiKey() {
  apiKey = '';
  apiKeyInput.value = '';
  writeSetting('nexus_gemini_api_key', '');
  updateKeyStatusUI();
  showModalAlert('API key removed from this browser.', 'success');
}

function closeKeyModal() {
  keyModal.classList.remove('active');
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  const icon = btn.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    icon.className = 'fa-regular fa-eye-slash';
  } else {
    input.type = 'password';
    icon.className = 'fa-regular fa-eye';
  }
}

function showModalAlert(message, type) {
  modalAlert.textContent = message;
  modalAlert.className = `modal-alert ${type}`;
}

function hideModalAlert() {
  modalAlert.className = 'modal-alert hidden';
}

// Save API key and instructions. The instructions can be saved before there is a key.
function saveApiKey() {
  apiKey = apiKeyInput.value.trim() || apiKey;
  systemPrompt = systemPromptInput.value.trim();
  apiKeyInput.value = apiKey;
  writeSetting('nexus_gemini_api_key', apiKey);
  writeSetting('nexus_gemini_system_prompt', systemPrompt);
  updateKeyStatusUI();
  if (!apiKey) {
    showModalAlert('Instructions saved. Add a key to start chatting.', 'success');
    return;
  }
  showModalAlert('Settings saved.', 'success');
  setTimeout(closeKeyModal, 800);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeKeyModal();
});

// Test Connection Action in Modal
async function testApiKeyConnection() {
  const key = apiKeyInput.value.trim();
  if (!key) {
    showModalAlert('Please enter an API key to test.', 'error');
    return;
  }
  showModalAlert('Testing the key...', 'success');
  try {
    showModalAlert(`The key works. Connected to ${await Gemini.testKey(key, modelSelect.value)}.`, 'success');
  } catch (error) {
    showModalAlert(`Error: ${error.message}`, 'error');
  }
}

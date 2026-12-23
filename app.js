/* global Site, Builder, buildSitePreview */
// Functions here are called from index.html event handlers, which the linter cannot see.
// deno-lint-ignore-file no-unused-vars
/**
 * Nexus AI Chatbot - Client-side Logic
 * Powered by Google Gemini API
 */

// Global State
let apiKey = localStorage.getItem('nexus_gemini_api_key') || '';
let systemPrompt = localStorage.getItem('nexus_gemini_system_prompt') || '';
let chatHistory = []; // Stores standard Gemini role/parts objects
let isGenerating = false;
let chatId = 0; // Changes when the chat is cleared, so a late reply is not added to a new chat

// Models tried in order if the selected one is not available for this key
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

// DOM Elements
const chatMain = document.getElementById('chatMain');
const messagesContainer = document.getElementById('messagesContainer');
const welcomeScreen = document.getElementById('welcomeScreen');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const modelSelect = document.getElementById('modelSelect');
const keyStatusBadge = document.getElementById('keyStatusBadge');
const keyStatusText = document.getElementById('keyStatusText');

// Modals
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
  const text = userInput.value.trim();
  sendBtn.disabled = !text || isGenerating;
}

function autoResizeTextarea(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 140) + 'px';
  checkInputState();
}

function handleKeyDown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    if (!sendBtn.disabled) {
      sendMessage();
    }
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

// Main Send Message Function
async function sendMessage() {
  const text = userInput.value.trim();
  if (!text || isGenerating) return;

  // Check if API key is missing
  if (!apiKey) {
    openKeyModal();
    showModalAlert('Please enter a valid Gemini API Key to start chatting.', 'error');
    return;
  }

  // Hide welcome hero on first message
  if (welcomeScreen.style.display !== 'none') {
    welcomeScreen.style.display = 'none';
  }

  // Reset input state
  userInput.value = '';
  userInput.style.height = 'auto';
  isGenerating = true;
  checkInputState();
  const thisChat = chatId;

  // Render User Message UI
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  appendMessageUI('user', text, timeStr);

  // Update Gemini History Data
  chatHistory.push({
    role: 'user',
    parts: [{ text: text }]
  });

  // Render AI Loading / Typing Bubble
  const aiMessageId = 'msg-' + Date.now();
  appendLoadingBubbleUI(aiMessageId);
  scrollToBottom();

  const selectedModel = modelSelect.value || FALLBACK_MODELS[0];

  try {
    const apiResponse = await callGeminiAPI(selectedModel);
    
    // Parse response content
    if (thisChat !== chatId) return;
    const responseText = apiResponse.fullText;
    if (!responseText) throw new Error('The model sent an empty reply. Please try again or change the question.');

    // Save response to history
    chatHistory.push({
      role: 'model',
      parts: [{ text: responseText }]
    });

    // Update AI Bubble with parsed HTML
    updateMessageUI(aiMessageId, responseText);
    if (!apiResponse.building) appendSourcesUI(aiMessageId, apiResponse);
    const site = Site.readSite(responseText);
    if (site.length) {
      const row = document.getElementById(aiMessageId);
      row.classList.add('has-site');
      row.querySelector('.message-bubble').prepend(buildSitePreview(site, true));
    }
  } catch (error) {
    if (thisChat !== chatId) return;
    console.error('Gemini API Error:', error);
    // Take the unanswered question back out, so it is not sent twice, and let the user resend it
    chatHistory.pop();
    if (!userInput.value) userInput.value = text;
    updateMessageUI(aiMessageId, `⚠️ **Error:** ${error.message || 'Failed to fetch response from Gemini API.'}`, true);
  } finally {
    isGenerating = false;
    checkInputState();
    scrollToBottom();
  }
}

// A reply can come in several parts; "thought" parts are not for the user
function readReply(data) {
  return (data.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
}

// A long website can need more than one answer: ask for the rest when the length limit was reached
async function readWholeReply(model, body, data) {
  let text = readReply(data);
  for (let part = 1; part < 4 && data.candidates?.[0]?.finishReason === 'MAX_TOKENS'; part++) {
    const response = await postToGemini(model, apiKey, {
      ...body,
      contents: [...body.contents, { role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: Builder.CONTINUE }] }]
    });
    if (!response.ok) break;
    data = await response.json();
    text += readReply(data).replace(/^\s*```[^\n`]*\n/, '');
  }
  return text;
}

// Answers about today need today's date and a live search, because the model's own knowledge is older
function liveRules(canSearch) {
  const now = new Date().toString();
  return canSearch
    ? `Now it is ${now}. Your training data is older than this. For anything that can change (leaders and office holders, elections, news, prices, sports, weather, versions, laws), use Google Search before answering, never memory. Prefer official and recent pages. If sources disagree, say so.`
    : `Now it is ${now}. Google Search is not available for this answer. If the question is about something that can change, say that you could not check it live and it may be out of date.`;
}

// Web pages that Gemini used, plus the search suggestions that Google asks apps to show
function readSources(data) {
  const meta = data.candidates?.[0]?.groundingMetadata;
  const links = new Map();
  for (const chunk of meta?.groundingChunks || []) {
    const { uri, title } = chunk.web || {};
    if (/^https?:\/\//i.test(uri || '') && links.size < 6) links.set(uri, title || new URL(uri).hostname);
  }
  return { links: [...links], searchHtml: meta?.searchEntryPoint?.renderedContent || '' };
}

function postToGemini(model, key, body) {
  // The key goes in a header, not in the address, so it does not end up in logs
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
    body: JSON.stringify(body)
  });
}

// Call Google Gemini REST API Endpoint with automatic fallback
async function callGeminiAPI(modelName) {
  const lastAnswer = chatHistory.findLast((turn) => turn.role === 'model')?.parts[0].text;
  const building = Builder.isBuildRequest(chatHistory.at(-1).parts[0].text, lastAnswer);
  const fallbackModels = [modelName, ...FALLBACK_MODELS];
  // Remove duplicates while preserving order
  const modelsToTry = [...new Set(fallbackModels)];

  let lastError = null;
  // Every model with Google Search first; without it only when search fails everywhere.
  // Building a page needs no search.
  const attempts = (building ? [false] : [true, false]).flatMap((live) => modelsToTry.map((model) => ({ model, live })));

  for (const { model: currentModel, live } of attempts) {
    const requestBody = {
      contents: chatHistory,
      systemInstruction: { parts: [{ text: `${systemPrompt.trim()}\n\n${Builder.CODE_RULES}\n\n${building ? Builder.BUILD_RULES : liveRules(live)}`.trim() }] },
      generationConfig: { maxOutputTokens: 65536 },
      ...(live ? { tools: [{ google_search: {} }] } : {})
    };

    try {
      const response = await postToGemini(currentModel, apiKey, requestBody);

      if (response.ok) {
        const data = await response.json();
        if (!readReply(data)) { lastError = new Error('The model sent an empty reply. Please try again or change the question.'); continue; }
        return { ...data, live, building, fullText: await readWholeReply(currentModel, requestBody, data) };
      }

      let errorMsg = `HTTP Error ${response.status}: ${response.statusText}`;
      try {
        const errData = await response.json();
        if (errData.error && errData.error.message) {
          errorMsg = errData.error.message;
        }
      } catch (_e) {
        // ignore: keep the default value
      }

      if (response.status === 400 && errorMsg.toLowerCase().includes('key')) {
        throw new Error('Invalid API Key. Please verify your key in Settings.');
      } else if (response.status === 429) {
        // Search can have its own limit, so an answer without it may still work
        lastError = new Error('Rate limit exceeded. Please wait a few seconds before trying again.');
        continue;
      }

      // If model not found, loop to next fallback model
      if (errorMsg.includes('not found') || response.status === 404) {
        lastError = new Error(errorMsg);
        continue;
      }

      throw new Error(errorMsg);
    } catch (err) {
      if (err.message.includes('Invalid API Key')) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError || new Error('Failed to connect to Gemini API models.');
}

// Render User or AI Message Element
function appendMessageUI(role, rawContent, timeStr) {
  const row = document.createElement('div');
  row.className = `message-row ${role}`;
  
  const icon = role === 'user' ? '<i class="fa-regular fa-user"></i>' : '<i class="fa-solid fa-wand-magic-sparkles"></i>';
  const parsedContent = role === 'user' ? escapeHTML(rawContent).replace(/\n/g, '<br>') : parseMarkdown(rawContent);

  row.innerHTML = `
    <div class="avatar">${icon}</div>
    <div class="message-content-wrapper">
      <div class="message-bubble">${parsedContent}</div>
      <div class="message-time">${timeStr}</div>
    </div>
  `;

  messagesContainer.appendChild(row);
}

// Render Loading Dots Indicator
function appendLoadingBubbleUI(id) {
  const row = document.createElement('div');
  row.className = 'message-row ai';
  row.id = id;

  row.innerHTML = `
    <div class="avatar"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
    <div class="message-content-wrapper">
      <div class="message-bubble">
        <div class="typing-dots">
          <span></span><span></span><span></span>
        </div>
      </div>
    </div>
  `;

  messagesContainer.appendChild(row);
}

// Update AI Message Bubble after receiving API response
function updateMessageUI(id, rawContent, isError = false) {
  const element = document.getElementById(id);
  if (!element) return;

  const bubble = element.querySelector('.message-bubble');
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (isError) {
    bubble.style.border = '1px solid rgba(244, 63, 94, 0.4)';
    bubble.style.background = 'rgba(244, 63, 94, 0.1)';
  }

  bubble.innerHTML = parseMarkdown(rawContent);
  
  const timeEl = document.createElement('div');
  timeEl.className = 'message-time';
  timeEl.textContent = timeStr;
  element.querySelector('.message-content-wrapper').appendChild(timeEl);
}

// Show where the answer came from, or say that it was not checked on the web
function appendSourcesUI(id, data) {
  const bubble = document.getElementById(id)?.querySelector('.message-bubble');
  if (!bubble) return;
  const { links, searchHtml } = readSources(data);
  const box = document.createElement('div');
  box.className = 'answer-sources';
  if (!data.live) {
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

// Copy Code Snippet Helper
function copyCode(btn) {
  const pre = btn.closest('pre');
  const code = pre.querySelector('code').textContent; // also when the code is folded

  navigator.clipboard.writeText(code).then(() => {
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
    setTimeout(() => {
      btn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
    }, 2000);
  }).catch(err => {
    console.error('Copy failed:', err);
  });
}

function scrollToBottom() {
  chatMain.scrollTop = chatMain.scrollHeight;
}

// Clear Chat Action
function clearChat() {
  if (confirm('Are you sure you want to clear the conversation history?')) {
    chatHistory = [];
    chatId++;
    messagesContainer.innerHTML = '';
    welcomeScreen.style.display = 'block';
  }
}

// Export Chat History Action
function exportChat() {
  if (chatHistory.length === 0) {
    alert('No conversation to export yet.');
    return;
  }

  const exportData = chatHistory.map(msg => ({
    role: msg.role === 'user' ? 'User' : 'Nexus AI',
    content: msg.parts[0].text
  }));

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `nexus-chat-${new Date().toISOString().slice(0,10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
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
  localStorage.removeItem('nexus_gemini_api_key');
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

// Save API Key & System Prompt
function saveApiKey() {
  const newKey = apiKeyInput.value.trim();
  const newPrompt = systemPromptInput.value.trim();

  if (!newKey) {
    showModalAlert('Please enter a valid API key.', 'error');
    return;
  }

  apiKey = newKey;
  systemPrompt = newPrompt;

  localStorage.setItem('nexus_gemini_api_key', apiKey);
  localStorage.setItem('nexus_gemini_system_prompt', systemPrompt);

  updateKeyStatusUI();
  showModalAlert('Settings saved successfully!', 'success');

  setTimeout(() => {
    closeKeyModal();
  }, 1000);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeKeyModal();
});

// Test Connection Action in Modal
async function testApiKeyConnection() {
  const testKey = apiKeyInput.value.trim();
  if (!testKey) {
    showModalAlert('Please enter an API key to test.', 'error');
    return;
  }

  showModalAlert('Testing API key connection...', 'success');

  const modelsToTest = [modelSelect.value || FALLBACK_MODELS[0], ...FALLBACK_MODELS];
  const uniqueModels = [...new Set(modelsToTest)];

  let success = false;
  let lastErrMsg = '';

  for (const model of uniqueModels) {
    try {
      const res = await postToGemini(model, testKey, { contents: [{ role: 'user', parts: [{ text: 'Hello' }] }] });

      if (res.ok) {
        showModalAlert(`Connection successful! Connected to ${model}.`, 'success');
        success = true;
        break;
      } else {
        const err = await res.json().catch(() => ({}));
        lastErrMsg = err.error?.message || `HTTP ${res.status}`;
        if (res.status !== 404 && !lastErrMsg.includes('not found')) break;
      }
    } catch (err) {
      lastErrMsg = err.message;
    }
  }

  if (!success) {
    showModalAlert(`Error: ${lastErrMsg}`, 'error');
  }
}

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
  checkInputState();
  isGenerating = true;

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

  const selectedModel = modelSelect.value || 'gemini-1.5-flash';

  try {
    const apiResponse = await callGeminiAPI(selectedModel);
    
    // Parse response content
    const responseText = apiResponse.candidates?.[0]?.content?.parts?.[0]?.text 
      || 'I received an empty response. Please check your prompt or try again.';

    // Save response to history
    chatHistory.push({
      role: 'model',
      parts: [{ text: responseText }]
    });

    // Update AI Bubble with parsed HTML
    updateMessageUI(aiMessageId, responseText);
  } catch (error) {
    console.error('Gemini API Error:', error);
    updateMessageUI(aiMessageId, `⚠️ **Error:** ${error.message || 'Failed to fetch response from Gemini API.'}`, true);
  } finally {
    isGenerating = false;
    checkInputState();
    scrollToBottom();
  }
}

// Call Google Gemini REST API Endpoint with automatic fallback
async function callGeminiAPI(modelName) {
  const fallbackModels = [modelName, 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash-latest'];
  // Remove duplicates while preserving order
  const modelsToTry = [...new Set(fallbackModels)];

  let lastError = null;

  for (const currentModel of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    
    // Format payload
    const requestBody = {
      contents: chatHistory
    };

    // Add system instruction if specified
    if (systemPrompt.trim()) {
      requestBody.systemInstruction = {
        parts: [{ text: systemPrompt.trim() }]
      };
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      if (response.ok) {
        return await response.json();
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
        throw new Error('Rate limit exceeded. Please wait a few seconds before trying again.');
      }

      // If model not found, loop to next fallback model
      if (errorMsg.includes('not found') || response.status === 404) {
        lastError = new Error(errorMsg);
        continue;
      }

      throw new Error(errorMsg);
    } catch (err) {
      if (err.message.includes('Invalid API Key') || err.message.includes('Rate limit')) {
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
  
  const icon = role === 'user' ? '<i class="fa-regular fa-user"></i>' : '<i class="fa-solid fa-sparkles"></i>';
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
    <div class="avatar"><i class="fa-solid fa-sparkles"></i></div>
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

// Light Weight Markdown & Code Formatter
function parseMarkdown(text) {
  if (!text) return '';

  let html = text;

  // Code blocks ```lang ... ```
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    const cleanLang = lang || 'code';
    const escapedCode = escapeHTML(code.trim());
    return `
      <pre>
        <div class="code-header">
          <span><i class="fa-solid fa-code"></i> ${cleanLang}</span>
          <button class="btn-copy-code" onclick="copyCode(this)">
            <i class="fa-regular fa-copy"></i> Copy
          </button>
        </div>
        <code>${escapedCode}</code>
      </pre>
    `;
  });

  // Inline code `...`
  html = html.replace(/`([^`]+)`/g, (match, code) => `<code>${escapeHTML(code)}</code>`);

  // Bold **text**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic *text*
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Unordered Lists (- or *)
  html = html.replace(/^\s*[\-\*]\s+(.*)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

  // New lines (outside of pre)
  const parts = html.split(/(<pre>[\s\S]*?<\/pre>)/);
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].startsWith('<pre>')) {
      parts[i] = parts[i].replace(/\n/g, '<br>');
    }
  }
  
  return parts.join('');
}

function escapeHTML(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Copy Code Snippet Helper
function copyCode(btn) {
  const pre = btn.closest('pre');
  const code = pre.querySelector('code').innerText;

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

// Test Connection Action in Modal
async function testApiKeyConnection() {
  const testKey = apiKeyInput.value.trim();
  if (!testKey) {
    showModalAlert('Please enter an API key to test.', 'error');
    return;
  }

  showModalAlert('Testing API key connection...', 'success');

  const modelsToTest = [modelSelect.value || 'gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash-latest'];
  const uniqueModels = [...new Set(modelsToTest)];

  let success = false;
  let lastErrMsg = '';

  for (const model of uniqueModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(testKey)}`;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Hello' }] }]
        })
      });

      if (res.ok) {
        showModalAlert(`Connection successful! Connected to ${model}.`, 'success');
        success = true;
        break;
      } else {
        const err = await res.json().catch(() => ({}));
        lastErrMsg = err.error?.message || `HTTP ${res.status}`;
        if (lastErrMsg.includes('not found')) continue;
      }
    } catch (err) {
      lastErrMsg = err.message;
    }
  }

  if (!success) {
    showModalAlert(`Error: ${lastErrMsg}`, 'error');
  }
}

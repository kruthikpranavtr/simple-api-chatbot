# ⚡ Nexus AI - Simple API Key Powered Chatbot

Nexus AI is a sleek, responsive, modern AI Chatbot web application powered by the **Google Gemini API**. Built with lightweight HTML5, CSS3, and JavaScript (ES Modules), it features glassmorphism aesthetics, real-time response rendering, syntax-highlighted code blocks, custom system prompt instructions, and client-side local storage API key management.


**Live site:** https://kruthikpranavtr.github.io/simple-api-chatbot/

---

**Builds websites:** ask "build a website for..." and it writes the files, shows them in a live preview and gives a download. Ask for changes in the chat.

## ✨ Key Features

- 🔑 **Secure Local Key Management**: Enter your Google Gemini API Key in the settings modal. Saved in browser `localStorage` and sent only to Google's API.
- 🧠 **Multi-Model Selector**: Switch between `Gemini 3.8 Flash`, `3.6 Flash`, `3.5 Flash-Lite` and `3.1 Pro (Preview)`.
- 🌐 **Live Web Answers**: Current facts are looked up with Google Search and shown with source links. If search is not available, the answer says so.
- 🎭 **Custom System Prompt / Persona**: Define custom AI instructions (e.g., Code Tutor, Technical Writer, Interview Coach).
- 💬 **Interactive Chat Interface**:
  - Starter prompt cards for instant testing.
  - Multi-line textarea auto-resizing with keyboard shortcuts (`Enter` to send, `Shift+Enter` for newline).
  - Clean markdown rendering (bold, lists, headings).
  - Code block formatting with single-click **Copy Code** button.
- 💾 **Chat Management**:
  - Conversations are saved in the browser: open an old chat, start a new one, or delete one.
  - Answers appear while they are written, and can be stopped, copied or written again.
  - Download a chat as a Markdown file.
- 🔌 **Built-in API Key Tester**: Test connection directly from the modal UI before starting a chat session.

---

## 🚀 Quick Start (Running Locally)

Since Nexus AI is built with clean Vanilla web technologies, no heavy setup or `npm install` is required!

### Option 1: Direct File Opening
Double click `index.html` in your file explorer to open directly in Chrome, Edge, Safari, or Firefox.

### Option 2: Using Node / npx serve
```bash
# Serve current directory on a local HTTP port
npx serve .
```
Then open `http://localhost:3000` in your browser.

---

## 🔑 How to get a Free Gemini API Key

1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Sign in with your Google account.
3. Click **Create API Key**.
4. Copy your key (starts with `AIzaSy...`).
5. Open Nexus AI, click **Set API Key**, paste your key, and click **Save Settings**.

---

## 📁 Project Structure

```
simple-api-chatbot/
├── index.html            # Main UI HTML layout & modals
├── style.css             # Design system, HSL theme tokens & glassmorphism
├── app.js                # Page logic: messages, chats, settings
├── gemini.js             # Gemini API: streaming, other models, sources
├── chats.js              # Saved conversations
├── markdown.js           # Turns replies into safe HTML
├── builder.js, site.js, preview.js  # Website building and live preview
├── app_test.js           # Tests (deno test -A)
├── README.md             # Documentation & quick start guide
├── PRESENTATION_GUIDE.md # 3-minute explanation cheat sheet for session
└── .gitignore            # Excluded files for git
```

---

## 🎤 Presentation Notes for Today's Session

If you are selected to present this project today, open [`PRESENTATION_GUIDE.md`](./PRESENTATION_GUIDE.md) for a ready-to-use 3-minute presentation script, architectural diagram, and live demo steps!

# 🎤 Presenter Cheat Sheet: Nexus AI Chatbot

> **Note for the presenter**: If you are randomly chosen to explain this project in today's session, this guide provides everything you need to deliver a clear, impressive 3-minute presentation.

---

## 🎯 1. 30-Second Elevator Pitch

"Today I'm presenting **Nexus AI**, a lightweight, responsive AI Chatbot web application powered by the **Google Gemini REST API**. 

Instead of relying on heavy frameworks or backend proxy servers, Nexus AI demonstrates how a front-end client can securely interact directly with Google's LLM APIs using an API key stored locally in the browser (`localStorage`). It features a modern glassmorphic interface, multi-model selection, markdown parsing, code snippet copying, and chat transcript exporting."

---

## 📊 2. Architecture & Data Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Browser (index.html & app.js)
    participant Storage as localStorage
    participant Gemini as Google Gemini REST API

    User->>UI: Enter API Key in Settings Modal
    UI->>Storage: Save key securely (nexus_gemini_api_key)
    User->>UI: Type message & press Send
    UI->>UI: Append User Bubble & show Typing Indicator
    UI->>Storage: Retrieve API Key & System Prompt
    UI->>Gemini: POST https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent (key in a header)
    Gemini-->>UI: The answer in small pieces (server-sent events)
    UI->>UI: Turn the Markdown into safe HTML while it arrives
    UI->>Storage: Save the conversation (nexus_chats)
```

---

## 🧩 3. Key Code Walkthrough (How it Works Under the Hood)

### A. API Key Security & Storage (`app.js`)
- The API key is entered via a modal and saved in browser `localStorage`.
- There is no server of our own. The key and the messages go only from the browser to Google.

### B. Gemini API Payload (`gemini.js`)
- When the user sends a message, `gemini.js` constructs a standardized JSON payload:
```javascript
const requestBody = {
  contents, // [{ role: 'user'|'model', parts: [{ text: '...' }] }]
  systemInstruction: { parts: [{ text: systemPrompt }] }
};
```
- A simple `fetch()` request is sent to:
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`
- The key goes in the `x-goog-api-key` header, so it does not end up in addresses or logs.

### C. Markdown & Code Formatting (`markdown.js` & `style.css`)
- AI responses are formatted on the fly using regular expressions to detect code blocks (```` ```lang ````), bold text (`**`), lists (`-`), and inline code (`` ` ``).
- Code snippets are automatically wrapped in a styled header container complete with a **Copy Code** button.

---

## 🎬 4. Live Demo Walkthrough (Step-by-Step)

1. **Show the Interface**:
   - Highlight the dark mode glassmorphic theme and quick starter prompt cards.
2. **Configure API Key**:
   - Click the **Set API Key** badge at the top right.
   - Show how the modal lets you input your Google Gemini API Key and test connection with the **Test Key** button.
3. **Send a Query**:
   - Click one of the starter cards (e.g., *"Explain quantum computing in simple terms"*).
   - Point out that the answer appears while it is written, and that the stop button ends it.
   - Show the formatted markdown output.
4. **Code Copying**:
   - Ask a coding question like *"Write a JS function to sum an array"*.
   - Click the **Copy** button on the code block to show clipboard integration.
5. **Export Chat**:
   - Click the download icon in the header to download the conversation as a Markdown file.
6. **Saved Chats**:
   - Reload the page: the conversation is still there. Open the clock icon to see older chats.

---

## ❓ 5. Anticipated Q&A

- **Q: Why Google Gemini?**
  - *A:* Gemini offers a generous free tier, fast inference (Flash models), and clean REST API endpoint structure.
- **Q: Is storing the API key in `localStorage` safe for a simple client app?**
  - *A:* Yes, for client-side applications or personal utility tools, `localStorage` ensures the key stays strictly on the user's device without being logged by external backend servers. For commercial apps, a backend proxy or serverless function is recommended.
- **Q: Can we change the system instructions/personality of the bot?**
  - *A:* Yes! Opening Settings allows entering custom system instructions like *"You are a strict code auditor"* or *"You explain concepts as simple analogies"*.

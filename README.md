<h3 align="center"><img width="100" alt="Build logo" src="./icon-256.png"></h3>
<h3 align="center">AI Builder For Creating Sites and Apps!</h3>

<p align="center">
    <a href="https://builder.puter.com/"><strong>« LIVE DEMO »</strong></a>
    <br />
    <br />
    <a href="https://builder.puter.com">Official Site</a>
    ·
    <a href="https://puter.com">Puter.com</a>
    ·
    <a href="https://developer.puter.com/">Developers</a>
    ·
    <a href="https://twitter.com/HeyPuter">X</a>
</p>

<h3 align="center"><img style="border-radius:5px;" alt="screenshot" src="./src/screenshots/gh.png"></h3>

<br>

## AI Builder

Use AI to build websites and applications without writing any code. An open-source alternative to Lovable, Replit, v0, and similar platforms, AI Builder is licensed under the Apache License 2.0 to ensure freedom and flexibility for developers. Fork it, customize it, and make it your own!

AI Builder uses <a href="https://developer.puter.com/">Puter.js</a> to provide everything your projects might need; from authentication, storage, and database to serverless functions, hosting, and real-time capabilities, all seamlessly integrated without requiring any additional setup.

<br>

## Features

Go from an idea to a working website or application in your browser. AI Builder brings creation, editing, and publishing together in one place.

- **Build with AI:** Describe what you want in plain language and turn it into a website or application, without coding or any technical knowledge.
- **Secure and scalable apps:** Built on <a href="https://github.com/HeyPuter/puter">Puter's Open-source Internet OS</a> technology, your apps will run securely and scale effortlessly without requiring you to manage infrastructure or API keys.
- **Batteries included:** Authentication, storage, databases, AI, networking, realtime capabilities, and serverless functions, all handled seamlessly by Puter.js.
- **Publish and share:** Publish your project to a public URL when you're ready to share it with the world.
- **Live preview:** See your project take shape and try it out as you make changes.
- **Chat and visual editing:** Ask for changes in chat or select an element in the preview to tell the AI exactly what to update.
- **Version history:** Revisit saved versions and restore an earlier state as you experiment with your project.
- **MCP connections:** Connect remote MCP servers so the AI can use tools from your other services while it builds.
- **Templates:** Start from a finished app or website, copied into your own account, and make it yours by describing changes.

Follow the steps below to start building your first website or app.

<br>

## Getting Started

### 💻 Installation

```bash
git clone https://github.com/HeyPuter/builder
cd builder
npm install
npm run dev
```

<br>

### Custom API provider (local Builder)

Puter AI remains the default. The local Node/Vite server also supports an
OpenAI-compatible text/build provider for the main conversation, agent tool
rounds, project naming, version labels, and follow-up suggestions.

**Windows (PowerShell):**

1. Install Git and Node.js 22 or 24 LTS (use the current patched release).
2. Clone this fork and run the development server:

   ```powershell
   git clone -b feature/custom-ai-provider https://github.com/thangtm82/builder.git
   cd builder
   npm ci
   npm run dev
   ```

3. Open http://localhost:8080 (or the actual URL printed by Vite). Keep the
   terminal running. Sign into Puter as usual for existing project services.
4. In the composer, open **AI Provider**, select **Custom API**, then enter:

   | Setting | Example |
   | --- | --- |
   | Base URL | `https://api.openai.com/v1` or `http://localhost:11434/v1` |
   | API Key | Provider-issued API key (optional for keyless local servers) |
   | API protocol | Chat Completions or Responses API, as supported by the provider |
   | Model ID | Enter the exact model ID, or use **Load Models** |
   | Reasoning effort | Provider default (omit), or a supported effort level |

5. **Load Models** calls `GET {Base URL}/models` (normally `GET /v1/models`).
   If the provider has no model listing endpoint, type the model ID manually.
   **Test Connection** makes a non-streamed text request (may incur provider
   charges). It does not establish that the model supports tools or vision.
   Both buttons save the endpoint settings to the local backend session;
   **Save settings** switches the active provider.
6. Send a build prompt. Choose a model that supports SSE streaming, function
   calling, and sufficient context for a coding agent. Leave reasoning effort
   at Provider default when unsupported. Custom failures are surfaced and
   never retried against Puter; existing transient retries stay on Custom.
   Select **Puter AI (default)** and save to switch back explicitly.

The Base URL includes the API prefix (usually `/v1`), not the chat endpoint.
The proxy appends `/chat/completions` or `/responses` according to the selected
protocol. It supports function calling across rounds and streamed text/tool
arguments. Compatible providers can differ in supported features.

**Security and scope:** The API key is sent only to the same-origin backend
when configuring the provider, then stored in process memory in a separate
HttpOnly-cookie session; it is not returned by the configuration API or
stored in localStorage, code, or project history. A process restart or 12
hours of inactivity clears the server session; the selected provider is
remembered, so re-enter its settings after expiration. The local proxy
rejects non-loopback clients, cross-origin requests, URL credentials and
redirects; use HTTPS for non-local providers. Do not expose Vite publicly or
use this proxy as a multi-user production gateway. A static deployment of
`dist` alone does not include the proxy. For a local production-build check,
run `npm run build` and then `npm run preview`; open its printed local URL.

Existing Puter project storage, authentication, hosting, media-generation
tools, and runtime calls in generated apps are unchanged. These can still
require a Puter account or incur Puter usage; Custom API changes the
Builder's text/agent model calls, not every Puter service.

Run `npm run test:custom-ai` for mocked protocol/proxy tests or `npm test`
for the full regression suite.

<br>

### 🌐 Live Demo

Check out the live demo of AI Builder at [https://builder.puter.com/](https://builder.puter.com/).

<br>


## Support

Connect with the maintainers and community through these channels:

- Bug report or feature request? Please [open an issue](https://github.com/HeyPuter/builder/issues/new/choose).
- X (Twitter): [x.com/HeyPuter](https://x.com/HeyPuter)
- Security issues or abuse reports? [security@puter.com](mailto:security@puter.com)
- Email maintainers at [hi@puter.com](mailto:hi@puter.com)

We are always happy to help you with any questions you may have. Don't hesitate to ask!

<br/>

## License

This repository, including all its contents, sub-projects, modules, and components, is licensed under [Apache License 2.0](LICENSE) unless explicitly stated otherwise. Bundled third-party libraries and fonts retain their own licenses; see [Third-party notices](THIRD_PARTY_NOTICES.md).

<br/>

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

### Website Inspector (local reference workflow)

For a reference-based build, pasting a URL into the conversation alone only
allows the existing text-fetch tool to read public HTML; it does not render a
JavaScript app. Website Inspector adds an explicit, user-approved **rendered
reference** to the conversation. It is available in local Vite dev/preview, with
either Puter AI or Custom API. It does not change the provider routing.

**Windows PowerShell / CMD:**

```powershell
git fetch origin
git switch feature/website-inspector
npm ci
npx playwright install chromium
npm run dev
```

Open http://localhost:8080. In the chat composer, click **Website Inspector**,
paste the reference URL (a URL already in the composer is prefilled), and choose:

- **Isolated Chromium**: starts a clean headless browser; captures desktop and
  optional mobile viewports of one public URL. No authenticated sessions are
  imported. Public subresources can load, but private addresses, non-read HTTP
  methods, cross-origin top-level navigation and WebSockets are blocked. This
  can prevent some applications from rendering completely.
- **Existing Chrome tab (read-only CDP)**: for an authorized website, start a
  separate Chrome profile with a local debugging port, navigate manually to the
  exact URL, and select the matching port in Inspector. Do not expose the
  debugging port on the network. Example for CMD (adjust Chrome's path):

  ```cmd
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9999 --remote-debugging-address=127.0.0.1 --user-data-dir="%LOCALAPPDATA%\BuilderInspectorChrome"
  ```

  Inspector connects to the existing tab without navigating, reloading, clicking,
  filling forms, or importing credentials. Inspect each relevant page or UI
  state manually and capture again. It observes only new network responses
  during the brief capture; it cannot recover previous network traffic.
  Existing Chrome is not needed for isolated mode.

Select **Include screenshots** only if the AI model accepts images and you
want to send them. Confirm consent, click **Analyze website**, review the
rendered report and screenshots, then click **Use reference in chat**. The
reference ID and analysis instructions are appended to your draft; add or keep
your own build request and send. The agent's read-only `GetWebsiteReference`
tool retrieves report and optional screenshots, then analyzes the observed UI
before building and verifying the app. A reference can also be used with a
text-only model (leave screenshots unchecked).

The report is a bounded sample of visible text, DOM element types, computed
styles, geometry, links, viewport sizes and observed request methods, URL paths,
resource types and response status. It is **not** full DevTools, full DOM source,
HAR export, a crawler, or an API contract extractor; no request/response bodies,
cookies, headers, storage or input values are collected. Query strings and
fragments are excluded from metadata. Visible text, paths and screenshots can
still contain sensitive information: review before sharing. The snapshot tool receives
only approved reference IDs in the conversation; screenshots and reports
retrieved by a tool are saved in the existing chat history and sent to the
selected provider. References are held in local server memory for 30 minutes
(maximum three per browser session). Snapshot mode remains read-only; the optional scoped AI-guided mode below is separate.
The local server is not a hardened multi-user URL fetch gateway.

Run `npm run test:website-inspector` for the mocked protocol and permission
tests; after installing Chromium, run `npm run test:website-inspector-browser`
for a real-browser smoke test with a synthetic fixture. Run `npm run test:custom-ai`
to verify the earlier provider integration.

<br>

### AI-guided website exploration (Chrome CDP)

In Website Inspector, choose **AI-guided browser exploration (CDP)** rather than
the read-only snapshot mode. Open the exact reference URL in a dedicated Chrome
debugging profile first (see the CMD example above); use port 9999 or your actual
local debugging port. Only explore sites and accounts you are authorized to use.

1. Enter that exact URL and port. Optionally enable screenshots for a vision
   model and **Infer request and response schemas** for field names/types. Choose **Smart Exploration (query POSTs)** to permit search/filter/list/pagination POSTs, or leave **Strict** selected to block all POSTs. Optional approved endpoints are exact URLs or /paths, one per line, without query strings or wildcards. Only approve endpoints you know are read-only.
2. Confirm both capture and exploration consent, then **Start AI exploration**.
   A visible, dedicated tab opens in the same Chrome profile. The original tab
   stays intact; cookies/localStorage can be shared by the profile, but a site
   relying on sessionStorage may require a fresh login or manual snapshot.
3. Review the initial report, then **Use explorer in chat**. Keep the inserted
   Explorer ID and add your own goal, e.g. "Explore navigation, product filters
   and observed list/detail APIs. Summarize the verified functionality before
   building an original application."
4. Send. With tool calling enabled, the agent uses `ExploreWebsite` to inspect
   rendered states, discover current control handles, click conservative links,
   menus and tabs, select safe dropdown options, scroll, go back, collect
   network metadata, optionally inspect screenshots, and finish. Each action
   returns new evidence and control handles. No manual capture per page needed.
5. Use **Stop Explorer** (or stop the Builder turn) at any time. The dedicated
   tab closes on finish/stop/expiry; the original browser tab remains open.

Each lease allows up to 35 tool actions / 15 minutes and is tied to the current
local browser session and explicit chat authorization. Only current discovered
controls can be acted on. There is no arbitrary selector, script execution,
direct API replay, arbitrary URL navigation, credential access, form submission,
or unrestricted browser control. Cross-origin navigation, risky action labels,
WebSocket traffic and non-read HTTP methods are restricted; Smart mode permits only browser-generated fetch/XHR POSTs with a bounded JSON object or URL-encoded form body, read-like same-origin endpoint and query-like fields, or an explicitly approved exact endpoint. Mutation-like paths/fields, method overrides, GraphQL, unsupported bodies and cross-origin POSTs without approval are blocked. External approved endpoints must pass the public-address check. A GET or browser script
can nevertheless cause site-specific side effects, so use a test account or
non-production environment where possible. This is a conservative exploration
guard, not a guaranteed read-only security sandbox (including browser redirect and page-script behavior). Some filters use unconventional POSTs or complex custom controls and will remain unverified. POST semantics are heuristic, not a guarantee; do not use Smart against sensitive production accounts. The agent marks gaps rather
than inventing behavior. Do not send private data to the configured AI provider.

The API inventory is based on actual fetch/XHR responses since exploration starts,
with method, origin/path, status and resource type; query values, cookies, auth
headers and request bodies are not exported. Optional schemas extract only field names and types from bounded JSON/form requests, URL query parameter names (as strings), and small, uncompressed JSON responses with a declared size. The network and finish actions return requestSchema, querySchema, responseSchema and blocked reason where applicable;
no sample values or raw response bodies are returned. Observed paths/visible
text/screenshots may still contain sensitive information. These are not a full
OpenAPI contract, full HAR, or proof of API implementation.

Tests: `npm run test:website-explorer` and, with Playwright Chromium installed,
`npm run test:website-explorer-browser`.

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

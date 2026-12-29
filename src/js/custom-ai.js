// Local provider UI and dispatcher. Puter remains the default; once Custom is
// selected, even an expired session or unsuccessful request must not fall back.
window.CustomAI = (() => {
    const endpoint = '/__custom-ai/';
    const selectionKey = 'builder.customAI.selected';
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    let selected = false, config = null, initial;
    try { selected = localStorage.getItem(selectionKey) === 'true'; } catch {}
    const isCustom = () => selected;
    const current = () => config;
    async function request(route, method = 'GET', payload, signal) {
        const response = await fetch(endpoint + route, {
            method, credentials: 'same-origin', signal, cache: 'no-store',
            ...(payload !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}),
        });
        if (!response.ok) {
            let reason;
            try { reason = (await response.json()).error; } catch {}
            const error = new Error(typeof reason === 'string' ? reason : 'Custom AI proxy unavailable (HTTP ' + response.status + ').');
            error.customAI = true; error.status = response.status;
            throw error;
        }
        return response;
    }
    async function load() {
        const result = await (await request('config')).json();
        config = result.config;
        refreshLabel();
        return config;
    }
    // Capture one provider and configuration per turn; the proxy rejects old
    // revisions rather than sending stale requests to a newly selected endpoint.
    // Keep the initialization promise if the user sends before it finishes.
    function capture() {
        return selected ? { config, ready: !config ? initial : null } : null;
    }
    async function chat(history, options, captured) {
        if (!captured) return puter.ai.chat(history, options);
        try {
            const active = captured.config || await captured.ready;
            if (!active?.model) throw new Error('Configure a Custom API model in AI Provider settings before sending.');
            captured.config = active;
            const response = await request('chat', 'POST', {
                revision: active.revision, payload: window.CustomAICore.payload(history, options, active),
            }, options.signal);
            if (!options.stream) return window.CustomAICore.extract(await response.json(), active);
            if (!response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('Custom API did not return SSE for a streaming request.');
            return window.CustomAICore.normalize(window.CustomAICore.sse(response.body), active);
        } catch (error) {
            if (error.name !== 'AbortError') error.customAI = true;
            throw error;
        }
    }
    function refreshLabel() {
        const button = document.querySelector('.custom-ai-provider-btn');
        if (button) {
            const label = selected ? 'Custom: ' + (config?.model || 'Configure') : 'AI Provider';
            if (button.textContent !== label) button.textContent = label;
            button.title = button.textContent;
            button.setAttribute('aria-pressed', String(selected));
        }
    }
    function buttonMarkup() {
        if (!local) return '';
        return '<button type="button" class="custom-ai-provider-btn" aria-haspopup="dialog" title="AI Provider">AI Provider</button>';
    }
    function busy() {
        return (typeof isProcessing !== 'undefined' && isProcessing) || (typeof _sendSetupInFlight !== 'undefined' && _sendSetupInFlight);
    }
    function open() {
        if (busy()) { window.showToast?.('Stop or finish the active build before changing AI settings.', { type: 'info' }); return; }
        const dialog = document.createElement('dialog');
        dialog.className = 'custom-ai-dialog';
        dialog.innerHTML = `
            <form method="dialog" class="custom-ai-form">
                <h2>AI Provider settings</h2>
                <label>Provider<select name="provider"><option value="puter">Puter AI (default)</option><option value="custom">Custom API</option></select></label>
                <fieldset class="custom-ai-fields">
                    <label>Base URL<input name="baseUrl" type="url" placeholder="https://api.example.com/v1" autocomplete="off"></label>
                    <label>API key<input name="apiKey" type="password" autocomplete="new-password" placeholder="Optional for local models"></label>
                    <label class="custom-ai-check"><input name="clearKey" type="checkbox"> Clear saved API key</label>
                    <label>API protocol<select name="protocol"><option value="chat">Chat Completions</option><option value="responses">Responses API</option></select></label>
                    <label>Model ID<input name="model" list="custom-ai-models" placeholder="Enter model ID or load models" autocomplete="off"><datalist id="custom-ai-models"></datalist></label>
                    <label>Reasoning effort<select name="reasoning"><option value="">Provider default (omit)</option><option>minimal</option><option>low</option><option>medium</option><option>high</option><option>xhigh</option></select></label>
                    <p>Load Models and Test Connection save the entered endpoint settings without switching provider. Test Connection makes a small billable request using the selected model. Keys stay in local server memory until the session expires or server restarts.</p>
                    <div class="custom-ai-actions"><button type="button" data-action="models">Load Models</button><button type="button" data-action="test">Test Connection</button></div>
                </fieldset>
                <p role="status" class="custom-ai-status"></p>
                <div class="custom-ai-actions"><button value="cancel">Close</button><button type="button" data-action="save">Save settings</button></div>
            </form>`;
        document.body.appendChild(dialog);
        const form = dialog.querySelector('form'), fields = form.elements;
        const status = dialog.querySelector('.custom-ai-status'), fieldset = dialog.querySelector('fieldset');
        const updateMode = () => { fieldset.hidden = fields.provider.value !== 'custom'; };
        function show(current) {
            fields.provider.value = selected ? 'custom' : 'puter';
            fields.baseUrl.value = current?.baseUrl || '';
            fields.model.value = current?.model || '';
            fields.protocol.value = current?.protocol || 'chat';
            fields.reasoning.value = current?.reasoning || '';
            fields.apiKey.value = '';
            fields.apiKey.placeholder = current?.hasKey ? 'Saved on server — leave blank to keep' : 'Optional for local models';
            fields.clearKey.checked = false;
            updateMode();
        }
        show(config);
        fields.provider.addEventListener('change', updateMode);
        dialog.addEventListener('close', () => { fields.apiKey.value = ''; dialog.remove(); refreshLabel(); });
        dialog.showModal();
        async function action(fn) {
            if (busy()) return status.textContent = 'A build is running. Stop or finish it first.';
            const buttons = [...dialog.querySelectorAll('button[data-action]')];
            buttons.forEach(b => b.disabled = true);
            try { status.textContent = 'Working…'; await fn(); }
            catch (e) { status.textContent = e.message || 'Custom API request failed.'; }
            finally { buttons.forEach(b => b.disabled = false); }
        }
        async function saveConfig() {
            const data = { baseUrl: fields.baseUrl.value, apiKey: fields.apiKey.value, clearKey: fields.clearKey.checked,
                protocol: fields.protocol.value, model: fields.model.value, reasoning: fields.reasoning.value };
            config = (await (await request('config', 'POST', data)).json()).config;
            fields.apiKey.value = ''; fields.clearKey.checked = false;
            fields.apiKey.placeholder = config.hasKey ? 'Saved on server — leave blank to keep' : 'Optional for local models';
            return config;
        }
        // Loading and testing use the exact settings entered in the form. They
        // save the server configuration but do not switch the active provider.
        dialog.querySelector('[data-action="models"]').onclick = () => action(async () => {
            await saveConfig();
            const result = await (await request('models')).json();
            const list = dialog.querySelector('datalist'); list.replaceChildren();
            for (const model of result.models) { const option = document.createElement('option'); option.value = model; list.appendChild(option); }
            if (!fields.model.value && result.models.length) fields.model.value = result.models[0];
            status.textContent = result.models.length + ' models loaded. Select or enter a model, then save.';
        });
        dialog.querySelector('[data-action="test"]').onclick = () => action(async () => {
            if (!fields.model.value.trim()) throw new Error('Enter a model ID first.');
            const active = await saveConfig();
            const result = await chat([{ role: 'user', content: 'Reply OK.' }], { stream: false }, { config: active });
            if (!result.text) throw new Error('The API responded without text.');
            status.textContent = 'Connection successful.';
        });
        dialog.querySelector('[data-action="save"]').onclick = () => action(async () => {
            if (fields.provider.value === 'custom') {
                if (!fields.model.value.trim()) throw new Error('Enter a model ID first.');
                await saveConfig();
            }
            selected = fields.provider.value === 'custom';
            try { localStorage.setItem(selectionKey, String(selected)); } catch {}
            refreshLabel(); dialog.close();
        });
    }
    if (local) {
        initial = load().catch(() => null);
        document.addEventListener('click', event => { if (event.target.closest?.('.custom-ai-provider-btn')) open(); });
        // ui.js constructs the composer after this script; update the label
        // whenever it is mounted, without changing the original model picker.
        document.addEventListener('DOMContentLoaded', () => {
            new MutationObserver(refreshLabel).observe(document.body, { childList: true, subtree: true });
            refreshLabel();
        });
    }
    return { capture, chat, isCustom, current, open, buttonMarkup };
})();

// Convert Builder's portable conversation/tool format to OpenAI wire formats,
// and normalize streaming replies to the existing agent loop's events.
window.CustomAICore = (() => {
    const blocks = value => Array.isArray(value) ? value : typeof value === 'string'
        ? [{ type: 'text', text: value }] : value && typeof value === 'object' ? [value] : [];
    const textOf = value => blocks(value).map(b => b.type === 'text' || b.type === 'text-hidden' ? b.text || '' :
        b.type === 'image' ? '[Image attached separately]' : b.type === 'document' ? '[Document unavailable to this model]' : '').join('\n');
    function parts(value) {
        return blocks(value).flatMap(b => {
            if (b.type === 'text' || b.type === 'text-hidden') return [{ type: 'text', text: b.text || '' }];
            if (b.type === 'image') {
                const s = b.source || {};
                const url = s.type === 'base64' ? 'data:' + s.media_type + ';base64,' + s.data : s.url;
                return url ? [{ type: 'image_url', image_url: { url } }] : [];
            }
            if (b.type === 'document') return [{ type: 'text', text: '[Document unavailable to this model]' }];
            return [];
        });
    }
    function chatMessages(history) {
        const out = [];
        for (const m of history || []) {
            if (!m || !['system', 'user', 'assistant'].includes(m.role)) continue;
            const bs = blocks(m.content);
            const calls = bs.filter(b => b.type === 'tool_use');
            const results = bs.filter(b => b.type === 'tool_result');
            for (const r of results) out.push({ role: 'tool', tool_call_id: r.tool_use_id, content: typeof r.content === 'string' ? r.content : textOf(r.content) || JSON.stringify(r.content ?? '') });
            if (calls.length) {
                // Builder stores a streamed assistant's text and calls as
                // successive entries; merge them into the same wire message.
                const previous = out[out.length - 1];
                const content = textOf(m.content);
                const message = previous?.role === 'assistant' && !previous.tool_calls ? (out.pop(), previous) : { role: 'assistant', content: null };
                if (content) message.content = [message.content, content].filter(Boolean).join('\n');
                message.tool_calls = calls.map(b => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
                out.push(message);
            } else {
                const p = parts(m.content);
                if (p.length) out.push({ role: m.role, content: p.every(b => b.type === 'text') ? p.map(b => b.text).join('\n') : p });
            }
        }
        return out;
    }
    function responsesInput(history, config) {
        const out = [];
        // Replay encrypted reasoning items alongside calls for providers that
        // support stateless reasoning. Never replay across a config revision.
        for (const m of history || []) {
            if (!m || !['system', 'user', 'assistant'].includes(m.role)) continue;
            const bs = blocks(m.content);
            for (const b of bs) {
                if (b.type === 'custom_reasoning' && b.revision === config.revision) out.push(b.item);
                if (b.type === 'tool_use') out.push({ type: 'function_call', call_id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) });
                if (b.type === 'tool_result') out.push({ type: 'function_call_output', call_id: b.tool_use_id, output: typeof b.content === 'string' ? b.content : textOf(b.content) || JSON.stringify(b.content ?? '') });
            }
            const p = parts(m.content);
            if (p.length) out.push({ role: m.role, content: p.every(b => b.type === 'text') ? p.map(b => b.text).join('\n') : p.map(b => b.type === 'text' ? { type: 'input_text', text: b.text } : { type: 'input_image', image_url: b.image_url.url }) });
        }
        return out;
    }
    function payload(history, options, config) {
        const stream = !!options.stream;
        const tools = (options.tools || []).filter(t => t.type === 'function' && t.function?.name).map(t => ({
            name: t.function.name, description: t.function.description || '', parameters: t.function.parameters || { type: 'object', properties: {} },
        }));
        if (config.protocol === 'responses') return {
            input: responsesInput(history, config), stream, store: false,
            ...(config.reasoning ? { include: ['reasoning.encrypted_content'] } : {}),
            ...(tools.length ? { tools: tools.map(t => ({ type: 'function', ...t, strict: false })), tool_choice: 'auto' } : {}),
        };
        return {
            messages: chatMessages(history), stream,
            ...(tools.length ? { tools: tools.map(t => ({ type: 'function', function: t })), tool_choice: 'auto' } : {}),
        };
    }
    async function* sse(body) {
        const reader = body.getReader();
        const decoder = new TextDecoder();
        let buffer = '', data = [];
        function parse() {
            if (!data.length) return undefined;
            const event = data.join('\n'); data = [];
            if (event === '[DONE]') return { done: true };
            try { return JSON.parse(event); }
            catch { throw new Error('Custom API sent invalid SSE JSON.'); }
        }
        try {
            for (;;) {
                const { value, done } = await reader.read();
                buffer += decoder.decode(value, { stream: !done });
                if (done && buffer) buffer += '\n';
                let end;
                while ((end = buffer.indexOf('\n')) !== -1) {
                    const line = buffer.slice(0, end).replace(/\r$/, ''); buffer = buffer.slice(end + 1);
                    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
                    else if (line === '') { const event = parse(); if (event) yield event; }
                }
                if (done) { const event = parse(); if (event) yield event; break; }
            }
        } finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
    }
    function usage(u = {}) {
        return { type: 'usage', usage: { input_tokens: u.input_tokens ?? u.prompt_tokens ?? 0, output_tokens: u.output_tokens ?? u.completion_tokens ?? 0 } };
    }
    function completeCall(id, name, args) {
        if (!id || !name) throw new Error('Custom API returned an incomplete tool call.');
        let input;
        try { input = JSON.parse(args || '{}'); } catch { throw new Error('Custom API returned incomplete or invalid tool arguments. No tools from this round were executed.'); }
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Custom API tool arguments must be a JSON object.');
        return { type: 'tool_use', id, name, input };
    }
    async function* normalize(events, config) {
        const calls = new Map(), reasoning = new Map();
        let totals = {}, terminal = false, finish = null;
        for await (const ev of events) {
            if (ev.error || ['error','response.failed','response.incomplete'].includes(ev.type)) throw new Error('Custom API stream failed or was incomplete; no incomplete tools were executed.');
            if (config.protocol === 'chat') {
                if (ev.usage) totals = ev.usage;
                if (ev.done) { if (!finish) throw new Error('Custom API stream ended before a finish reason.'); terminal = true; break; }
                const choice = ev.choices?.[0];
                if (!choice) continue;
                const d = choice.delta || {};
                if (typeof d.content === 'string' && d.content) yield { type: 'text', text: d.content };
                if (typeof d.reasoning_content === 'string' && d.reasoning_content) yield { type: 'reasoning', reasoning: d.reasoning_content };
                for (const t of d.tool_calls || []) {
                    const k = t.index ?? 0;
                    const c = calls.get(k) || { id: '', name: '', args: '', started: false };
                    c.id = t.id || c.id;
                    c.name += t.function?.name || '';
                    c.args += t.function?.arguments || '';
                    calls.set(k, c);
                    if (!c.started && c.id && c.name) {
                        c.started = true;
                        yield { type: 'tool_use_start', id: c.id, name: c.name };
                        if (c.args) yield { type: 'tool_input_delta', id: c.id, partialJson: c.args };
                    } else if (c.started && t.function?.arguments) {
                        yield { type: 'tool_input_delta', id: c.id, partialJson: t.function.arguments };
                    }
                }
                if (choice.finish_reason) finish = choice.finish_reason;
            } else {
                const k = ev.output_index ?? ev.item_id;
                if (ev.type === 'response.output_text.delta') yield { type: 'text', text: ev.delta || '' };
                if (ev.type === 'response.reasoning_summary_text.delta') yield { type: 'reasoning', reasoning: ev.delta || '' };
                if (ev.type === 'response.output_item.added' && ev.item?.type === 'function_call') {
                    calls.set(k, { id: ev.item.call_id, name: ev.item.name, args: ev.item.arguments || '' });
                    yield { type: 'tool_use_start', id: ev.item.call_id, name: ev.item.name };
                    if (ev.item.arguments) yield { type: 'tool_input_delta', id: ev.item.call_id, partialJson: ev.item.arguments };
                }
                if (ev.type === 'response.function_call_arguments.delta') {
                    const c = calls.get(k);
                    if (!c) throw new Error('Custom API returned a tool delta without its start event.');
                    c.args += ev.delta || '';
                    yield { type: 'tool_input_delta', id: c.id, partialJson: ev.delta || '' };
                }
                if (ev.type === 'response.function_call_arguments.done' && calls.has(k)) calls.get(k).args = ev.arguments ?? calls.get(k).args;
                if (ev.type === 'response.output_item.done' && ev.item?.type === 'function_call') calls.set(k, { id: ev.item.call_id, name: ev.item.name, args: ev.item.arguments });
                if (ev.type === 'response.output_item.done' && ev.item?.type === 'reasoning' && ev.item.encrypted_content) reasoning.set(k, ev.item);
                if (ev.type === 'response.completed') {
                    if (ev.response?.status && ev.response.status !== 'completed') throw new Error('Custom API response did not complete.');
                    totals = ev.response?.usage || {};
                    // The completed response is authoritative, including call IDs.
                    const output = ev.response?.output;
                    if (Array.isArray(output)) {
                        calls.clear(); reasoning.clear();
                        output.forEach((item, i) => {
                            if (item.type === 'function_call') calls.set(i, { id: item.call_id, name: item.name, args: item.arguments });
                            if (item.type === 'reasoning' && item.encrypted_content) reasoning.set(i, item);
                        });
                    }
                    terminal = true; break;
                }
            }
        }
        if (config.protocol === 'chat') terminal ||= !!finish;
        if (!terminal || (config.protocol === 'chat' && !['stop', 'tool_calls'].includes(finish))) throw new Error('Custom API stream was interrupted or truncated. No incomplete tools were executed.');
        // Validate the complete batch BEFORE emitting any tool (the existing
        // runner drains the round only after its terminal usage event).
        const completed = [...calls.values()].map(c => completeCall(c.id, c.name, c.args));
        if (new Set(completed.map(c => c.id)).size !== completed.length) throw new Error('Custom API returned duplicate tool IDs.');
        for (const item of reasoning.values()) yield { type: 'custom_reasoning', item, revision: config.revision };
        for (const c of completed) yield c;
        yield { ...usage(totals), stopReason: completed.length ? 'tool_use' : 'end_turn' };
    }
    function extract(data, config) {
        if (data.error) throw new Error('Custom API returned an error.');
        if (config.protocol === 'chat') {
            if (!data.choices?.[0]?.message) throw new Error('Invalid Chat Completions response.');
            return { text: data.choices[0].message.content || '' };
        }
        if (data.status && data.status !== 'completed') throw new Error('Responses API did not complete.');
        if (!Array.isArray(data.output)) throw new Error('Invalid Responses API response.');
        return { text: data.output.flatMap(i => i.content || []).filter(c => c.type === 'output_text').map(c => c.text || '').join('') };
    }
    return { payload, chatMessages, responsesInput, sse, normalize, extract };
})();

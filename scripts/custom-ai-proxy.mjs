// Single-user, loopback-only proxy. Credentials live in server memory, never in
// browser storage, project files, Vite's client env or the response to GET config.
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const PREFIX = '/__custom-ai/';
const MAX_BODY = 32 * 1024 * 1024;
const protocols = new Set(['chat', 'responses']);
const efforts = new Set(['', 'minimal', 'low', 'medium', 'high', 'xhigh']);
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const localAddress = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function validateSettings(input, previous = {}) {
    let url;
    try { url = new URL(String(input?.baseUrl || '').trim()); } catch { throw new Error('Invalid API base URL.'); }
    if (url.username || url.password || url.search || url.hash ||
        !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname)))) {
        throw new Error('Use an HTTPS API base URL (HTTP is allowed only for localhost). No embedded credentials, query or fragment.');
    }
    const baseUrl = url.href.replace(/\/+$/, '');
    const model = String(input.model || '').trim();
    if (model.length > 256 || /[\r\n]/.test(model)) throw new Error('Invalid model ID.');
    if (!protocols.has(input.protocol)) throw new Error('Invalid API protocol.');
    const reasoning = String(input.reasoning || '');
    if (!efforts.has(reasoning)) throw new Error('Invalid reasoning effort.');
    const apiKey = input.clearKey ? '' : typeof input.apiKey === 'string' && input.apiKey.length ? input.apiKey : previous.apiKey || '';
    if (apiKey.length > 8192 || /[\r\n]/.test(apiKey)) throw new Error('Invalid API key.');
    // Never reuse a credential for a changed endpoint unless explicitly supplied.
    if (baseUrl !== previous.baseUrl && !input.apiKey && !input.clearKey && previous.apiKey) {
        throw new Error('Changing the endpoint requires entering the API key again or selecting Clear key.');
    }
    return { baseUrl, model, protocol: input.protocol, reasoning, apiKey, revision: randomUUID() };
}

function safeConfig(config) {
    if (!config) return null;
    const { apiKey, ...safe } = config;
    return { ...safe, hasKey: !!apiKey };
}
function json(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(value));
}
async function body(req) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('Expected application/json.');
    let length = 0;
    const chunks = [];
    for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_BODY) throw new Error('Request too large.');
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function allowed(req) {
    if (!localAddress.has(req.socket.remoteAddress)) return false;
    try {
        const host = new URL('http://' + req.headers.host);
        if (!loopback.has(host.hostname) || host.username || host.password || host.pathname !== '/') return false;
        // Reject cross-origin requests, including hostile DNS rebinding hosts.
        if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return false;
        if (req.headers.origin && req.headers.origin !== host.origin && req.headers.origin !== 'https://' + host.host) return false;
        if (req.method !== 'GET' && !req.headers.origin) return false;
        return true;
    } catch { return false; }
}

export function customAIMiddleware({ fetchImpl = fetch } = {}) {
    // Separate random, HttpOnly browser sessions; cap memory and expire unused
    // configurations. A process restart intentionally forgets credentials.
    const sessions = new Map();
    const ttl = 12 * 60 * 60 * 1000;
    return async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith(PREFIX)) return next();
        if (!allowed(req)) return json(res, 403, { error: 'Custom AI is available only from the local Builder origin.' });
        const route = path.slice(PREFIX.length);
        const now = Date.now();
        for (const [id, s] of sessions) if (now - s.lastSeen > ttl) sessions.delete(id);
        let sid = /(?:^|;\s*)builder_custom_ai=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
        let session = sessions.get(sid);
        if (!session) {
            if (sessions.size >= 100) return json(res, 503, { error: 'Too many local Custom AI sessions.' });
            sid = randomUUID();
            session = { lastSeen: now, config: null };
            sessions.set(sid, session);
            res.setHeader('Set-Cookie', 'builder_custom_ai=' + sid + '; HttpOnly; SameSite=Strict; Path=' + PREFIX);
        }
        session.lastSeen = now;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
        res.on('close', () => controller.abort());
        try {
            if (route === 'config' && req.method === 'GET') return json(res, 200, { config: safeConfig(session.config) });
            if (route === 'config' && req.method === 'POST') {
                let input;
                try { input = await body(req); } catch { return json(res, 400, { error: 'Invalid settings request.' }); }
                if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 400, { error: 'Invalid settings request.' });
                session.config = validateSettings(input, session.config || {});
                return json(res, 200, { config: safeConfig(session.config) });
            }
            const config = session.config;
            if (!config) return json(res, 409, { error: 'Custom AI is not configured. Open AI Provider settings.' });
            const headers = { Accept: 'application/json, text/event-stream', ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}) };
            if (route === 'models' && req.method === 'GET') {
                const upstream = await fetchImpl(config.baseUrl + '/models', { headers, signal: controller.signal, redirect: 'error' });
                if (!upstream.ok) return json(res, upstream.status, { error: 'Custom API model list failed (HTTP ' + upstream.status + ').' });
                const data = await upstream.json();
                return json(res, 200, { models: (Array.isArray(data.data) ? data.data : []).map(m => m.id).filter(id => typeof id === 'string').slice(0, 5000) });
            }
            if (route !== 'chat' || req.method !== 'POST') return json(res, 404, { error: 'Unknown Custom AI route.' });
            const { revision, payload } = await body(req);
            if (revision !== config.revision) return json(res, 409, { error: 'Custom AI settings changed or expired. Open settings and start a new turn.' });
            if (!config.model || !payload || typeof payload !== 'object') return json(res, 400, { error: 'Choose a model in AI Provider settings.' });
            // Model and protocol are server-side; arbitrary upstream paths and
            // arbitrary authentication headers are never accepted per request.
            const upstreamBody = { ...payload, model: config.model };
            delete upstreamBody.reasoning_effort;
            delete upstreamBody.reasoning;
            if (config.reasoning) {
                if (config.protocol === 'responses') upstreamBody.reasoning = { effort: config.reasoning };
                else upstreamBody.reasoning_effort = config.reasoning;
            }
            const upstream = await fetchImpl(config.baseUrl + (config.protocol === 'responses' ? '/responses' : '/chat/completions'), {
                method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify(upstreamBody), signal: controller.signal, redirect: 'error',
            });
            if (!upstream.ok) return json(res, upstream.status, { error: 'Custom API request failed (HTTP ' + upstream.status + '). Check endpoint, model, key and provider limits.' });
            const contentType = upstream.headers.get('content-type') || '';
            if (!upstream.body || !/application\/json|text\/event-stream/i.test(contentType)) return json(res, 502, { error: 'Custom API returned an unsupported response type.' });
            res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no' });
            await pipeline(Readable.fromWeb(upstream.body), res);
        } catch (err) {
            if (!res.headersSent && !res.destroyed) {
                // Only validation messages are returned; fetch failures or provider
                // errors may embed secrets, so never forward their raw contents.
                const validation = route === 'config' && err instanceof Error && !controller.signal.aborted;
                json(res, validation ? 400 : 502, { error: validation ? (/^Invalid URL$/.test(err.message) ? 'Invalid API base URL.' : err.message) : 'Custom API connection failed or timed out.' });
            } else if (!res.destroyed) res.destroy();
        } finally { clearTimeout(timer); }
    };
}

export function customAIProxyPlugin() {
    const middleware = customAIMiddleware();
    return {
        name: 'custom-ai-local-proxy',
        configureServer(server) { server.middlewares.use(middleware); },
        configurePreviewServer(server) { server.middlewares.use(middleware); },
    };
}

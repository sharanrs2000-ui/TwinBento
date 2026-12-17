// Health Chat: a local server for one Mac. Listens on this computer only.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vault } from './lib/vault.mjs';
import { Store } from './lib/store.mjs';
import { PROVIDERS, listModels } from './lib/providers.mjs';
import { runTurn } from './lib/agent.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4317);
const ROOT = path.resolve(process.env.HEALTH_CHAT_VAULT || path.join(HERE, '..', 'Obsidian', 'Health'));
const profiles = JSON.parse(await fs.readFile(path.join(HERE, 'profiles.json'), 'utf8'));
const vault = new Vault(ROOT, profiles);
const store = new Store();
await store.init();

const STATIC = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/markdown.js': ['markdown.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const SECURITY = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
};
const fail = (status, message) => Object.assign(new Error(message), { status });
const provider = (v) => { if (!Object.hasOwn(PROVIDERS, v)) throw fail(400, 'Unknown provider'); return v; };

async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw fail(415, 'Expected JSON');
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 200_000) throw fail(413, 'Message is too long'); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw fail(400, 'Invalid JSON'); }
}
function send(res, status, data) { res.writeHead(status, { ...SECURITY, 'content-type': 'application/json' }); res.end(JSON.stringify(data)); }

async function publicSettings() {
  const s = await store.settings(), k = await store.keys();
  return { ...s, keys: Object.fromEntries(Object.keys(PROVIDERS).map((p) => [p, k[p] ? k[p].slice(-4) : null])) };
}

const busy = new Map(); // chat id -> { abort, finished }
async function chat(req, res) {
  const { profile, chatId, text } = await readBody(req);
  vault.profile(profile);
  if (typeof text !== 'string' || !text.trim()) throw fail(400, 'Type a question first');
  const settings = await store.settings(), key = (await store.keys())[settings.provider];
  if (!key) throw fail(400, 'Add an API key in Settings first');
  if (!settings.models[settings.provider]) throw fail(400, 'Choose a model in Settings first');
  const c = chatId ? await store.chat(chatId, profile) : store.newChat(profile);
  if (busy.has(c.id)) throw fail(409, 'This chat is still answering');
  const abort = new AbortController();
  let finish; busy.set(c.id, { abort, finished: new Promise((ok) => { finish = ok; }) });
  res.on('close', () => abort.abort());
  res.writeHead(200, { ...SECURITY, 'content-type': 'application/x-ndjson' });
  const write = (o) => { if (!res.destroyed) res.write(JSON.stringify(o) + '\n'); };
  const reply = { role: 'assistant', text: '', sources: [], links: [], saved: [], usage: { input: 0, output: 0 }, model: settings.models[settings.provider] };
  const emit = (ev) => {
    if (ev.type === 'break') { if (!reply.text || reply.text.endsWith('\n\n')) return; ev = { type: 'text', text: '\n\n' }; }
    if (ev.type === 'text') reply.text += ev.text;
    if (ev.type === 'source') reply.sources.push(ev.file);
    if (ev.type === 'link') { if (!/^https?:\/\//.test(ev.url) || reply.links.some((l) => l.url === ev.url)) return; reply.links.push({ url: ev.url, title: ev.title }); }
    if (ev.type === 'saved') reply.saved.push({ ref: ev.ref, file: ev.file, title: ev.title, text: ev.text, date: ev.date });
    if (ev.type === 'notice') reply.notice = ev.text;
    if (ev.type === 'usage') { reply.usage.input += ev.input; reply.usage.output += ev.output; ev = { type: 'usage', ...reply.usage }; }
    write(ev);
  };
  try {
    c.title ||= text.trim().replace(/\s+/g, ' ').slice(0, 60);
    write({ type: 'chat', id: c.id, title: c.title });
    await runTurn({ vault, profileId: profile, settings, key, messages: c.messages, text: text.trim(), emit, signal: abort.signal });
  } catch (e) {
    reply.notice = abort.signal.aborted ? 'Stopped.' : e.message;
    if (reply.text || reply.saved.length) write({ type: 'error', text: reply.notice });
  } finally {
    try {
      // Keep the turn if anything came of it, so saved facts always stay visible and undoable.
      if (reply.text || reply.saved.length) { c.messages.push({ role: 'user', text: text.trim() }, reply); await store.saveChat(c); write({ type: 'done' }); }
      else write({ type: 'error', text: reply.notice || 'The model sent an empty answer. Try again.' });
    } catch (e) { console.error(e.message); write({ type: 'error', text: 'This answer could not be stored in the chat list.' }); }
    finally { busy.delete(c.id); finish(); res.end(); }
  }
}

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`, q = url.searchParams;
  if (route === 'GET /api/state') return send(res, 200, { root: ROOT, profiles: profiles.map(({ id, name, ask }) => ({ id, name, ask })), settings: await publicSettings() });
  if (route === 'PUT /api/settings') {
    const b = await readBody(req), s = await store.settings();
    if (b.provider !== undefined) s.provider = provider(b.provider);
    if (b.model !== undefined) { if (!/^[\w.:-]{1,100}$/.test(b.model)) throw fail(400, 'Unknown model'); s.models[s.provider] = b.model; }
    if (b.effort !== undefined) { if (!['low', 'medium', 'high'].includes(b.effort)) throw fail(400, 'Unknown depth'); s.effort = b.effort; }
    if (b.web !== undefined) s.web = b.web === true;
    await store.saveSettings(s);
    return send(res, 200, await publicSettings());
  }
  if (route === 'PUT /api/key') {
    const b = await readBody(req), key = String(b.key || '').trim();
    provider(b.provider);
    if (key && !/^[\x21-\x7e]{20,400}$/.test(key)) throw fail(400, 'That does not look like an API key');
    if (key) await listModels(b.provider, key); // proves the key works before it is stored
    await store.setKey(b.provider, key);
    return send(res, 200, await publicSettings());
  }
  if (route === 'GET /api/models') {
    const p = provider(q.get('provider')), key = (await store.keys())[p];
    return send(res, 200, key ? await listModels(p, key) : []);
  }
  if (route === 'GET /api/chats') { const p = vault.profile(q.get('profile')); return send(res, 200, { chats: await store.list(p.id), notes: await vault.list(p.id) }); }
  if (route === 'POST /api/chat') return chat(req, res);
  if (route === 'POST /api/undo') {
    const b = await readBody(req);
    if (busy.has(b.chatId)) throw fail(409, 'Wait for the answer to finish, then undo');
    const r = await vault.undo(b.profile, { ref: String(b.ref), date: String(b.date), text: String(b.text) });
    if (b.chatId) {
      const c = await store.chat(String(b.chatId), b.profile).catch(() => null);
      if (c) { for (const m of c.messages) for (const s of m.saved || []) if (s.ref === b.ref) s.undone = true; await store.saveChat(c); }
    }
    return send(res, 200, r);
  }
  const m = /^\/api\/chats\/([^/]+)$/.exec(url.pathname);
  if (m && req.method === 'GET') return send(res, 200, await store.chat(m[1], q.get('profile')));
  if (m && req.method === 'DELETE') { vault.profile(q.get('profile')); const run = busy.get(m[1]); if (run) { await store.chat(m[1], q.get('profile')); run.abort.abort(); await run.finished; } await store.deleteChat(m[1], q.get('profile')); return send(res, 200, {}); }
  throw fail(404, 'Not found');
}

const server = http.createServer(async (req, res) => {
  try {
    // Only this computer's own page may talk to the server (blocks other websites and DNS rebinding).
    if (!HOSTS.has(req.headers.host)) throw fail(403, 'Forbidden');
    if (req.headers.origin && !HOSTS.has(req.headers.origin.replace(/^http:\/\//, ''))) throw fail(403, 'Forbidden');
    if (req.url.startsWith('/api/') && req.headers['sec-fetch-site'] === 'cross-site') throw fail(403, 'Forbidden');
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const f = STATIC[url.pathname];
    if (!f || req.method !== 'GET') throw fail(404, 'Not found');
    const data = await fs.readFile(path.join(HERE, 'public', f[0]));
    res.writeHead(200, { ...SECURITY, 'content-type': `${f[1]}; charset=utf-8` });
    res.end(data);
  } catch (e) {
    if (!e.status) console.error(e.message);
    if (res.headersSent) res.end(); else send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong in the app. Check the Terminal window for details.' });
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Health Chat may already be open at http://localhost:${PORT}` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Health Chat is open at http://localhost:${PORT}\nNotes: ${ROOT}\nPress Control-C to stop.`));

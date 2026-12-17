import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startMock } from './mock.mjs';
import { Vault, pregnancyLine, localDate } from '../lib/vault.mjs';
import { recentHistory } from '../lib/agent.mjs';
import { render } from '../public/markdown.js';

const APP = path.join(import.meta.dirname, '..');
const PORT = 4399, URL_ = `http://localhost:${PORT}`;
let tmp, mock, proc, vault;
const j = async (method, url, body, headers = {}) => { const r = await fetch(URL_ + url, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
const chat = async (body) => { const r = await fetch(`${URL_}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return (await r.text()).trim().split('\n').map((l) => JSON.parse(l)); };
const note = (f) => fs.readFile(path.join(tmp, 'vault', f), 'utf8');

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'health-chat-'));
  for (const d of ['Sharan', 'Shree', 'Baby', 'Shared']) await fs.cp(path.join(APP, '..', 'Obsidian', 'Health', d), path.join(tmp, 'vault', d), { recursive: true });
  vault = new Vault(path.join(tmp, 'vault'), JSON.parse(await fs.readFile(path.join(APP, 'profiles.json'), 'utf8')));
  mock = await startMock();
  proc = spawn(process.execPath, ['server.mjs'], { cwd: APP, env: { ...process.env, PORT, HEALTH_CHAT_DATA: path.join(tmp, 'data'), HEALTH_CHAT_VAULT: path.join(tmp, 'vault'), HEALTH_CHAT_ANTHROPIC_URL: mock.url, HEALTH_CHAT_OPENAI_URL: mock.url } });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server did not start'))); });
});
after(async () => { proc.kill(); mock.close(); await fs.rm(tmp, { recursive: true, force: true }); });

test('questions find the right note', async () => {
  const cases = [
    ['sharan', 'What was my sugar after meals in June?', 'Sharan Lab Results'], ['sharan', 'Can I eat kiwi?', 'Sharan Diet'], ['sharan', 'what weight for bench press in week 1', 'Gym Plan'],
    ['shree', 'When do I take Duphaston?', 'Shree Medicines'], ['shree', 'What was my thyroid result?', 'Shree Lab Results'], ['shree', 'hospital phone number', 'Shree Doctors'],
    ['baby', 'What was the heartbeat?', 'Baby Scans'],
  ];
  for (const [who, q, want] of cases) { const r = await vault.search(who, q); assert.ok(r.slice(0, 4).some((c) => c.title === want), `${q} -> ${r.map((c) => c.title)}`); }
});

test('a profile cannot read another profile', async () => {
  assert.ok((await vault.list('sharan')).every((n) => /^(Sharan|Shared)\//.test(n.file)));
  assert.equal(await vault.readNote('sharan', 'Shree Medicines'), null);
  assert.equal(await vault.readNote('sharan', '../Shree/Shree Medicines'), null);
  assert.equal(await vault.readNote('baby', 'Shree Diet'), null);
});

test('retrieval sends a small part of the vault', async () => {
  let total = 0; for (const n of await vault.list('sharan')) total += (await note(n.file)).length;
  const used = (await vault.search('sharan', 'What was my sugar after meals in June?')).reduce((a, c) => a + c.text.length, 0);
  assert.ok(used < total * 0.35, `${used} of ${total}`);
});

test('saving adds one line and undo restores the note', async () => {
  const before_ = await note('Sharan/Sharan Medicines.md');
  const a = await vault.save('sharan', { topic: 'Medicines', date: '2026-07-01', text: 'Started\n\n## vitamin D' });
  const b = await vault.save('sharan', { topic: 'Medicines', date: null, text: 'Second' });
  const mid = await note('Sharan/Sharan Medicines.md');
  for (const l of before_.split('\n')) if (!/^updated:/.test(l)) assert.ok(mid.includes(l));
  assert.ok(mid.includes('- **2026-07-01:** Started ## vitamin D ^' + a.ref));
  assert.ok(mid.indexOf(b.ref) < mid.indexOf(a.ref), 'newest first');
  assert.equal((await vault.list('sharan')).find((n) => n.title === 'Sharan Medicines').asOf, localDate());
  await vault.undo('sharan', a); await vault.undo('sharan', b);
  assert.equal((await vault.list('sharan')).find((n) => n.title === 'Sharan Medicines').asOf, '2026-06-29');
  const end = await note('Sharan/Sharan Medicines.md');
  assert.ok(!end.includes('^hc-'));
  await assert.rejects(vault.undo('sharan', a));
  await assert.rejects(vault.save('sharan', { topic: '../Shree/x', date: null, text: 'x' }));
  await assert.rejects(vault.save('sharan', { topic: 'Log', date: 'yesterday', text: 'x' }));
  await assert.rejects(vault.save('sharan', { topic: 'Log', date: '2026-02-30', text: 'x' }));
  await vault.search('sharan', 'constructor toString');
});

test('undo leaves a line alone once someone has edited it', async () => {
  const f = path.join(tmp, 'vault', 'Sharan/Sharan Log.md');
  const s = await vault.save('sharan', { topic: 'Log', date: null, text: 'Walked 2 km' });
  await fs.writeFile(f, (await fs.readFile(f, 'utf8')).replace('Walked 2 km', 'Walked 2 km, knee hurt after'));
  await assert.rejects(vault.undo('sharan', s), { status: 409 });
  assert.match(await note('Sharan/Sharan Log.md'), /knee hurt after/);
});

test('line endings are kept and unreadable files are left alone', async () => {
  const f = path.join(tmp, 'vault', 'Baby/Baby Feeding.md');
  await fs.writeFile(f, '---\r\nupdated: 2020-01-01\r\n---\r\n\r\n## Updates from chat\r\n\r\n- old\r\n');
  await vault.save('baby', { topic: 'Feeding', date: null, text: 'New' });
  const t = await note('Baby/Baby Feeding.md');
  assert.equal(t.split('## Updates from chat').length, 2); assert.ok(!/[^\r]\n/.test(t)); assert.ok(!t.includes('2020-01-01'));
  await fs.writeFile(f, Buffer.from([0xe9, 0x0a]));
  await assert.rejects(vault.save('baby', { topic: 'Feeding', date: null, text: 'New' }), /UTF-8/);
  assert.equal((await fs.readFile(f)).length, 2);
});

test('a new topic creates a note, and parallel saves all land', async () => {
  await Promise.all(Array.from({ length: 12 }, (_, i) => vault.save('baby', { topic: 'Growth', date: null, text: `Weight ${i}` })));
  const t = await note('Baby/Baby Growth.md');
  assert.equal(t.match(/\^hc-/g).length, 12);
  assert.match(t, /^---\nprofile: Baby/);
});

test('pregnancy dates', () => {
  const m = { last_period: '2026-05-13', due_date: '2027-02-17' };
  assert.match(pregnancyLine(m, '2026-07-04'), /^7 weeks 3 days/);
  assert.match(pregnancyLine(m, '2026-12-16'), /^31 weeks 0 days/);
  assert.equal(pregnancyLine(m, '2027-06-01'), '');
});

test('history keeps recent pairs only', () => {
  const msgs = []; for (let i = 0; i < 40; i++) msgs.push({ role: 'user', text: `q${i}` }, { role: 'assistant', text: 'x'.repeat(1000), saved: [{ title: 'T', text: 's' }] });
  const h = recentHistory(msgs);
  assert.ok(h.length < 40); assert.equal(h[0].role, 'user'); assert.match(h.at(-1).content, /\[Saved to T: s\]/);
});

test('markdown is escaped and tables render', () => {
  const h = render('<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1)) [ok](https://a.b/"onx)\n\n| A | B |\n|---|---|\n| 1 | **2** |\n\n- a\n  - b\n- c');
  assert.ok(!h.includes('<img') && !h.includes('href="javascript'));
  assert.match(h, /<td><strong>2<\/strong><\/td>/); assert.match(h, /<ul><li>a<ul><li>b<\/li><\/ul><\/li><li>c/);
  assert.ok(!/href="[^"]*"onx/.test(h));
});

test('other sites and hosts are refused', async () => {
  assert.equal((await j('GET', '/api/state', null, { origin: 'https://evil.example' })).status, 403);
  const status = await new Promise((ok) => http.get({ port: PORT, host: '127.0.0.1', path: '/api/state', headers: { host: 'evil.example' } }, (r) => ok(r.statusCode)));
  assert.equal(status, 403);
  assert.equal((await fetch(`${URL_}/..%2fserver.mjs`)).status, 404);
  assert.equal((await fetch(`${URL_}/api/key`, { method: 'PUT', body: '{}' })).status, 415);
});

test('keys: checked, stored privately, never returned', async () => {
  assert.equal((await j('PUT', '/api/key', { provider: 'anthropic', key: 'bad-key-000000000000000000' })).status, 502);
  const key = 'test-key-aaaaaaaaaaaaaaaaaaaa1234';
  const r = await j('PUT', '/api/key', { provider: 'anthropic', key });
  assert.equal(r.data.keys.anthropic, '1234');
  assert.ok(!JSON.stringify((await j('GET', '/api/state')).data).includes(key));
  assert.equal((await fs.stat(path.join(tmp, 'data', 'keys.json'))).mode & 0o777, 0o600);
});

for (const provider of ['anthropic', 'openai']) test(`full turn with ${provider}`, async () => {
  await j('PUT', '/api/key', { provider, key: 'test-key-aaaaaaaaaaaaaaaaaaaa1234' });
  const models = (await j('GET', `/api/models?provider=${provider}`)).data.map((m) => m.id);
  assert.deepEqual(models, provider === 'openai' ? ['gpt-6.3-astra', 'gpt-6.2-sol'] : ['claude-opus-5-5', 'claude-fable-5-2', 'claude-haiku-5-5']);
  await j('PUT', '/api/settings', { provider, model: models[0], web: true });
  mock.seen.length = 0;
  const ev = await chat({ profile: 'sharan', text: 'What was my sugar after meals?' });
  assert.equal(ev.at(-1).type, 'done'); assert.ok(ev.some((e) => e.type === 'source' && /Lab Results/.test(e.file)));
  const id = ev[0].id, sent = JSON.stringify(mock.seen[0].body);
  assert.ok(sent.includes(localDate()) && sent.includes('PPBS') && sent.includes('web_search')); assert.ok(!sent.includes('Duphaston 10mg'));
  const ev2 = await chat({ profile: 'sharan', chatId: id, text: 'I have a headache after lunch' });
  const saved = ev2.find((e) => e.type === 'saved');
  assert.equal(saved.title, 'Sharan Symptoms'); assert.match(await note('Sharan/Sharan Symptoms.md'), /Mild headache/);
  assert.equal(ev2.at(-1).type, 'done');
  assert.equal((await j('GET', `/api/chats/${id}?profile=shree`)).status, 404, 'chats belong to one person');
  assert.equal((await j('POST', '/api/undo', { profile: 'sharan', chatId: id, ref: saved.ref, date: saved.date, text: saved.text })).status, 200);
  assert.ok(!(await note('Sharan/Sharan Symptoms.md')).includes('headache'));
  const c = (await j('GET', `/api/chats/${id}?profile=sharan`)).data;
  assert.equal(c.messages.length, 4); assert.equal(c.messages[3].saved[0].undone, true);
  if (provider === 'anthropic') { // deleting a chat while it is answering must not bring it back
    const running = chat({ profile: 'sharan', chatId: id, text: 'a slow one' }).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await j('DELETE', `/api/chats/${id}?profile=sharan`)).status, 200);
    await running;
    assert.equal((await j('GET', `/api/chats/${id}?profile=sharan`)).status, 404);
  } else assert.equal((await j('DELETE', `/api/chats/${id}?profile=sharan`)).status, 200);
});

test('a model switch mid-answer saves a fact once', async () => {
  await j('PUT', '/api/settings', { provider: 'anthropic', model: 'claude-opus-5-5' });
  const ev = await chat({ profile: 'baby', text: 'switch models: headache' });
  assert.equal(ev.filter((e) => e.type === 'saved').length, 1);
  assert.deepEqual(mock.seen.at(-1).body.messages.at(-2).content.map((b) => b.type), ['fallback', 'tool_use']);
});

test('an empty answer is reported', async () => {
  const ev = await chat({ profile: 'baby', text: 'empty please' });
  assert.equal(ev.at(-1).type, 'error');
});

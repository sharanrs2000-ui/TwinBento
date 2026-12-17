import { render } from './markdown.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };

const S = { root: '', profiles: [], settings: null, person: null, chatId: null, notes: [], drafts: {}, running: null };

async function api(method, url, body) {
  let r;
  try { r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error('The app is not running. Open Start Health Chat again.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
const ready = () => S.settings.keys[S.settings.provider] && S.settings.models[S.settings.provider];
const noteUrl = (file) => `obsidian://open?path=${encodeURIComponent(`${S.root}/${file}`)}`;
const noteName = (file) => file.split('/').pop().replace(/\.md$/, '');
const niceDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : d;

/* ---------- people and chats ---------- */
function paintPeople() {
  $('people').replaceChildren(...S.profiles.map((p) => {
    const b = el('button', { type: 'button', textContent: p.name, onclick: () => choosePerson(p.id) });
    b.setAttribute('aria-pressed', p.id === S.person.id);
    return b;
  }));
}

async function choosePerson(id) {
  if (S.person?.id === id) return;
  S.running?.abort();
  if (S.person) S.drafts[S.person.id] = $('input').value;
  S.person = S.profiles.find((p) => p.id === id);
  localStorage.setItem('person', id);
  document.documentElement.dataset.person = id;
  document.title = `${S.person.name} - Health`;
  $('input').value = S.drafts[id] || '';
  $('input').placeholder = `Ask about ${S.person.name}`;
  $('input-label').textContent = `Ask about ${S.person.name}`;
  const focused = $('people').contains(document.activeElement);
  paintPeople();
  if (focused) $('people').querySelector('[aria-pressed="true"]').focus();
  S.chatId = null; S.notes = [];
  welcome(); $('chats').replaceChildren();
  await loadChats();
  if (S.person.id === id && !S.chatId && !S.running) welcome();
}

async function loadChats() {
  const id = S.person.id;
  let data;
  try { data = await api('GET', `/api/chats?profile=${id}`); } catch (e) { say(e.message); return; }
  if (S.person.id !== id) return;
  S.notes = data.notes;
  const held = document.activeElement?.closest('#chats li')?.dataset.id;
  $('chats').replaceChildren(...data.chats.map((c) => {
    const del = el('button', { type: 'button', className: 'del' }, icon('M6 6l12 12M18 6L6 18'));
    del.setAttribute('aria-label', `Delete chat: ${c.title}`);
    del.onclick = async () => {
      if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = 'Delete?'; del.setAttribute('aria-label', `Press again to delete: ${c.title}`); say('Press again to delete this chat'); return; }
      try { await api('DELETE', `/api/chats/${c.id}?profile=${id}`); if (S.chatId === c.id) newChat(); await loadChats(); } catch (e) { say(e.message); }
    };
    del.onblur = () => { del.classList.remove('sure'); del.replaceChildren(icon('M6 6l12 12M18 6L6 18')); del.setAttribute('aria-label', `Delete chat: ${c.title}`); };
    const open = el('button', { type: 'button', className: 'open', textContent: c.title, onclick: () => openChat(c.id) });
    if (c.id === S.chatId) open.setAttribute('aria-current', 'true');
    const li = el('li', { className: c.id === S.chatId ? 'on' : '' }, open, del);
    li.dataset.id = c.id;
    return li;
  }));
  if (held) ([...$('chats').children].find((li) => li.dataset.id === held)?.querySelector('.open') || $('new-chat')).focus();
}

async function openChat(id) {
  S.running?.abort();
  const person = S.person.id;
  rail(false);
  try {
    const c = await api('GET', `/api/chats/${id}?profile=${person}`);
    if (S.person.id !== person) return;
    S.chatId = id;
    $('thread').replaceChildren(...c.messages.map((m) => (m.role === 'user' ? question(m.text) : answer(m).node)));
    $('scroll').scrollTop = $('scroll').scrollHeight;
    loadChats();
  } catch (e) { say(e.message); }
}
function newChat() { S.running?.abort(); S.chatId = null; welcome(); loadChats(); rail(false); if (matchMedia('(pointer: fine)').matches) $('input').focus(); }

function welcome() {
  const p = S.person, newest = S.notes.filter((n) => n.file.startsWith(`${p.name}/`)).map((n) => n.asOf).sort().at(-1);
  const box = el('section', { className: 'welcome' }, el('h1', { textContent: p.name }));
  if (!ready()) {
    box.append(el('p', { textContent: 'Connect Claude or OpenAI with an API key to start asking questions.' }), el('button', { type: 'button', className: 'primary', textContent: 'Open settings', onclick: openSettings }));
  } else {
    box.append(el('p', { textContent: newest ? `The newest facts on file are from ${niceDate(newest)}. Tell me what has changed and I will add it to the notes.` : 'Ask a question, or tell me something to remember.' }));
    box.append(el('div', { className: 'asks' }, ...p.ask.map((t) => el('button', { type: 'button', textContent: t, onclick: () => ask(t) }))));
  }
  $('thread').replaceChildren(box);
}

/* ---------- messages ---------- */
const question = (text) => el('div', { className: 'q', textContent: text });

function answer(m) {
  const md = el('div', { className: 'md' }), status = el('p', { className: 'status' }), saved = el('div'), src = el('details', { className: 'src', hidden: true }), notice = el('p', { className: 'notice', hidden: true });
  const node = el('article', { className: 'a' }, md, status, notice, saved, src);
  const chatId = S.chatId;
  const a = {
    node, m, status, saved,
    text() { md.innerHTML = render(m.text); },
    notice(t) { notice.textContent = t; notice.hidden = !t; },
    addSaved(s) {
      const undo = el('button', { type: 'button', textContent: 'Undo' });
      const line = el('div', { className: 'saved' }, el('p', {}, el('b', { textContent: `Saved to ${s.title}` }), el('span', { textContent: `${niceDate(s.date)}: ${s.text}` })), undo);
      const done = () => { line.classList.add('undone'); line.querySelector('b').textContent = `Removed from ${s.title}`; undo.remove(); };
      undo.onclick = async () => {
        undo.disabled = true;
        try { await api('POST', '/api/undo', { profile: person, chatId: a.chatId ?? chatId, ref: s.ref, date: s.date, text: s.text }); done(); say(`Removed from ${s.title}`); }
        catch (e) { undo.disabled = false; a.notice(e.message); }
      };
      const person = S.person.id;
      if (s.undone) done();
      saved.append(line);
    },
    sources() {
      const n = m.sources.length, l = m.links.length;
      if (!n && !l) return;
      const t = m.usage.input ? `, ${Math.round((m.usage.input + m.usage.output) / 100) / 10}k tokens` : '';
      src.hidden = false;
      src.replaceChildren(el('summary', { textContent: `Read ${n} ${n === 1 ? 'note' : 'notes'}${l ? ` and ${l} web ${l === 1 ? 'page' : 'pages'}` : ''}${t}` }),
        el('ul', {}, ...m.sources.map((f) => el('li', {}, el('a', { href: noteUrl(f), textContent: noteName(f) }))), ...m.links.map((x) => el('li', {}, el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', textContent: x.title })))));
    },
  };
  if (m.text) a.text();
  m.saved.forEach((s) => a.addSaved(s));
  if (m.notice) a.notice(m.notice);
  a.sources();
  return a;
}

async function ask(text) {
  text = text.trim();
  if (!text || S.running) return;
  if (!ready()) return openSettings();
  const person = S.person.id, ctl = new AbortController();
  S.running = ctl; $('composer').classList.add('busy'); $('send').setAttribute('aria-label', 'Stop');
  if (!S.chatId) $('thread').replaceChildren();
  if ($('input').value.trim() === text) $('input').value = '';
  S.drafts[person] = $('input').value;
  const q = question(text), m = { text: '', sources: [], links: [], saved: [], usage: { input: 0, output: 0 } }, a = answer(m), sc = $('scroll');
  a.status.textContent = 'Reading the notes';
  $('thread').append(q, a.node);
  sc.scrollTop = sc.scrollHeight;
  const follow = (fn) => { const near = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80; fn(); if (near) sc.scrollTop = sc.scrollHeight; };
  let frame = 0, finished = false;
  const paint = () => { frame ||= requestAnimationFrame(() => { frame = 0; follow(() => a.text()); }); };
  const giveBack = () => {
    if (m.text || m.saved.length) return;
    if (S.person.id !== person) S.drafts[person] ||= text; else $('input').value ||= text;
  };
  const on = {
    chat: (e) => { a.chatId = e.id; if (S.person.id === person) S.chatId = e.id; },
    text: (e) => { m.text += e.text; a.status.textContent = ''; paint(); },
    status: (e) => { a.status.textContent = e.text; },
    source: (e) => { m.sources.push(e.file); },
    link: (e) => { m.links.push(e); },
    saved: (e) => { m.saved.push(e); follow(() => a.addSaved(e)); say(`Saved to ${e.title}`); },
    usage: (e) => { m.usage = e; },
    notice: (e) => a.notice(e.text),
    error: (e) => { a.notice(e.text); say(e.text); giveBack(); },
    done: () => { finished = true; },
  };
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: person, chatId: S.chatId, text }), signal: ctl.signal });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Something went wrong');
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let buf = '', part; !(part = await reader.read()).done;) {
      buf += part.value;
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) if (l) { const e = JSON.parse(l); on[e.type]?.(e); }
    }
    if (finished) say('Answer ready');
  } catch (e) {
    on.error({ text: e.name === 'AbortError' ? 'Stopped.' : e instanceof TypeError ? 'The app stopped running. Open Start Health Chat again.' : e.message });
  } finally {
    a.status.textContent = '';
    cancelAnimationFrame(frame); follow(() => { a.text(); a.sources(); });
    // A chat with nothing saved on the server must not be reopened by its id.
    if (!m.text && !m.saved.length && S.chatId === a.chatId && $('thread').querySelectorAll('.q').length === 1) S.chatId = null;
    if (S.running === ctl) { S.running = null; $('composer').classList.remove('busy'); $('send').setAttribute('aria-label', 'Send'); }
    if (S.person.id === person) loadChats();
  }
}

/* ---------- settings ---------- */
const LABEL = { anthropic: 'Claude', openai: 'OpenAI' };
const KEY_PAGE = { anthropic: 'platform.claude.com', openai: 'platform.openai.com' };
let shownKey = '';
function paintSettings() {
  const s = S.settings, p = s.provider, last = s.keys[p];
  if (shownKey !== `${p} ${last}`) { $('key').value = ''; shownKey = `${p} ${last}`; } // keep a half-entered key when other settings change
  for (const r of $('settings-form').elements.provider) r.checked = r.value === p;
  for (const r of $('settings-form').elements.effort) r.checked = r.value === s.effort;
  $('web').checked = s.web;
  $('key-label').textContent = `${LABEL[p]} API key`;
  $('key').placeholder = last ? `Saved, ends in ${last}` : 'Paste your key';
  $('save-key').textContent = last ? 'Replace key' : 'Save key';
  if (last) $('key-hint').replaceChildren('Stored only on this Mac. ', el('button', { type: 'button', textContent: 'Remove key', onclick: () => put('/api/key', { provider: p, key: '' }).then(loadModels) }));
  else $('key-hint').textContent = `Create one at ${KEY_PAGE[p]}. API use is billed there, separately from a chat subscription.`;
  $('model-label').textContent = last ? s.models[p] || 'Choose a model' : 'No key yet';
}
async function put(url, body) {
  $('settings-err').textContent = '';
  try { S.settings = await api('PUT', url, body); paintSettings(); if (!S.chatId && !S.running) welcome(); return true; }
  catch (e) { $('settings-err').textContent = e.message; paintSettings(); return false; }
}
async function loadModels() {
  const p = S.settings.provider, sel = $('model'), current = S.settings.models[p];
  sel.disabled = true; sel.replaceChildren(el('option', { textContent: S.settings.keys[p] ? 'Loading models' : 'Save a key to see models' }));
  $('model-hint').textContent = '';
  if (!S.settings.keys[p]) return;
  let list = [];
  try { list = await api('GET', `/api/models?provider=${p}`); } catch (e) { $('settings-err').textContent = e.message; }
  if (S.settings.provider !== p) return;
  if (current && !list.some((m) => m.id === current)) list.unshift({ id: current, name: current });
  sel.replaceChildren(...(current ? [] : [el('option', { value: '', textContent: 'Choose a model' })]), ...list.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === current })));
  sel.disabled = !list.length;
  $('model-hint').textContent = p === 'anthropic' ? 'Opus suits most questions. Fable is the strongest and costs more. Haiku is the cheapest.' : 'Astra is the strongest and costs more. Smaller models are cheaper.';
  if (!current) { const pick = list.find((m) => /astra$/.test(m.id)) || list[0]; if (pick && await put('/api/settings', { model: pick.id })) sel.value = pick.id; }
}
function openSettings() { rail(false); $('settings-err').textContent = ''; paintSettings(); $('settings').showModal(); loadModels(); }
async function saveKey() {
  const key = $('key').value.trim(), b = $('save-key');
  if (!key) { $('key').focus(); return; }
  b.disabled = true; b.textContent = 'Checking';
  if (await put('/api/key', { provider: S.settings.provider, key })) { $('key').value = ''; await loadModels(); }
  b.disabled = false;
}

/* ---------- wiring ---------- */
let sayTimer; const say = (t) => { $('announce').textContent = ''; clearTimeout(sayTimer); sayTimer = setTimeout(() => { $('announce').textContent = t; }, 60); };
function rail(open) {
  const was = $('rail').classList.contains('open');
  $('rail').classList.toggle('open', open); $('scrim').hidden = !open; $('menu').setAttribute('aria-expanded', open);
  if (open) $('new-chat').focus(); else if (was) $('menu').focus();
}
$('menu').onclick = () => rail(!$('rail').classList.contains('open'));
$('scrim').onclick = () => rail(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('rail').classList.contains('open')) rail(false); });
matchMedia('(max-width: 760px)').addEventListener('change', () => { $('rail').classList.remove('open'); $('scrim').hidden = true; });
$('new-chat').onclick = newChat;
$('open-settings').onclick = $('open-settings-top').onclick = openSettings;
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) $('settings').close(); });
$('settings').addEventListener('close', () => { $('key').value = ''; });
for (const r of $('settings-form').elements.provider) r.onchange = () => put('/api/settings', { provider: r.value }).then(loadModels);
for (const r of $('settings-form').elements.effort) r.onchange = () => put('/api/settings', { effort: r.value });
$('model').onchange = () => $('model').value && put('/api/settings', { model: $('model').value });
$('web').onchange = () => put('/api/settings', { web: $('web').checked });
$('save-key').onclick = saveKey;
$('key').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveKey(); } };
$('composer').onsubmit = (e) => { e.preventDefault(); if (S.running) S.running.abort(); else ask($('input').value); };
$('input').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !S.running && matchMedia('(pointer: fine)').matches) { e.preventDefault(); ask($('input').value); } };

try {
  Object.assign(S, await api('GET', '/api/state'));
  const want = localStorage.getItem('person');
  paintSettings();
  await choosePerson(S.profiles.some((p) => p.id === want) ? want : S.profiles[0].id);
} catch (e) { $('thread').replaceChildren(el('p', { className: 'notice', textContent: e.message })); }

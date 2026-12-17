// Reads, searches and appends to the Markdown notes. Every path goes through a profile's allow-list.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const CHUNK_MAX = 2400;
const UPDATES = '## Updates from chat';
const STOP = new Set('a an and are as at be by can do does for from had has have how i if in is it me my of on or should so that the their them then there this to was we what when which who will with you your she he her his'.split(' '));
// Everyday words people type, mapped to the words the notes use.
const SYNONYMS = {
  sugar: ['ppbs', 'fbs', 'glucose', 'hba1c'], glucose: ['ppbs', 'fbs', 'sugar'], diabetes: ['hba1c', 'ppbs', 'metformin'],
  cholesterol: ['ldl', 'hdl', 'lipid', 'triglyceride'], tablet: ['medicine', 'dose'], medication: ['medicine'], drug: ['medicine'], pill: ['medicine'],
  blood: ['cbc', 'hb'], hemoglobin: ['hb', 'cbc', 'anemia'], haemoglobin: ['hb', 'cbc', 'anemia'], thyroid: ['tsh'], ultrasound: ['scan'],
  heartbeat: ['fhr'], acidity: ['gerd', 'reflux'], stomach: ['ileitis', 'gerd', 'abdominal'], pile: ['hemorrhoid'], liver: ['nafld'],
  vomit: ['nausea'], vomiting: ['nausea'], workout: ['gym', 'exercise'], exercise: ['gym', 'cycling', 'fitness'], bike: ['cycling'], cycle: ['cycling'],
  eat: ['diet', 'food'], food: ['diet'], meal: ['diet', 'lunch', 'dinner', 'breakfast'], test: ['lab', 'retest'], due: ['edd', 'pending'],
};
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export const tokens = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w)).map(stem);

export function parseNote(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const meta = {};
  if (m) for (const line of m[1].split('\n')) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1');
  }
  return { meta, body: m ? text.slice(m[0].length) : text };
}

function chunkNote(file, text) {
  const { meta, body } = parseNote(text);
  const title = path.basename(file, '.md');
  const chunks = [];
  let h2 = '', h3 = '', buf = [], fence = false;
  const flush = () => {
    const full = buf.join('\n').trim();
    buf = [];
    if (full.replace(/^#+ .*$/gm, '').trim().length < 3) return;
    let part = '';
    const emit = () => { if (part.trim()) chunks.push({ file, title, heading: [h2, h3].filter(Boolean).join(' / '), text: part.trim(), asOf: `## ${h2}` === UPDATES ? 'the date on each line' : meta.data_as_of, tags: meta.tags || '' }); part = ''; };
    for (const line of full.split('\n')) {
      if (part.length + line.length > CHUNK_MAX) emit();
      part += line + '\n';
    }
    emit();
  };
  for (const line of body.split('\n')) {
    if (line.startsWith('```')) fence = !fence;
    const h = !fence && /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      flush();
      if (h[1].length < 3) { h2 = h[1].length === 2 ? h[2] : ''; h3 = ''; } else h3 = h[2];
    }
    buf.push(line);
  }
  flush();
  return chunks;
}

export class Vault {
  constructor(root, profiles) { this.root = root; this.profiles = profiles; this.cache = new Map(); this.lock = Promise.resolve(); }

  profile(id) {
    const p = this.profiles.find((x) => x.id === id);
    if (!p) throw Object.assign(new Error('Unknown profile'), { status: 400 });
    return p;
  }

  async files(profile) {
    const out = [];
    for (const entry of profile.reads) {
      if (entry.endsWith('.md')) { out.push(entry); continue; }
      const names = await fs.readdir(path.join(this.root, entry), { withFileTypes: true, recursive: true }).catch(() => []);
      for (const n of names) if (n.isFile() && n.name.endsWith('.md') && !n.name.startsWith('.')) out.push(path.relative(this.root, path.join(n.parentPath ?? n.path, n.name)));
    }
    return out.sort();
  }

  async load(file) {
    const abs = path.join(this.root, file);
    const st = await fs.stat(abs).catch(() => null);
    if (!st) return null;
    const hit = this.cache.get(file);
    if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit;
    const text = (await fs.readFile(abs, 'utf8')).replace(/\r\n/g, '\n');
    const rec = { mtime: st.mtimeMs, size: st.size, text, ...parseNote(text), chunks: chunkNote(file, text) };
    for (const c of rec.chunks) {
      const weighted = [...tokens(c.title), ...tokens(c.title), ...tokens(c.heading), ...tokens(c.heading), ...tokens(c.heading), ...tokens(c.tags), ...tokens(c.text)];
      c.tf = new Map(); for (const w of weighted) c.tf.set(w, (c.tf.get(w) || 0) + 1); c.len = weighted.length;
    }
    this.cache.set(file, rec);
    return rec;
  }

  // Always-loaded context: the person's own overview and safety rules.
  async core(id) {
    const p = this.profile(id);
    const parts = [];
    for (const file of [`${p.folder}/${p.folder}.md`, `${p.folder}/${p.folder} Safety Rules.md`]) {
      const n = await this.load(file);
      if (n) parts.push({ file, text: n.body.trim() });
    }
    return parts;
  }

  // BM25 over note sections.
  async search(id, query, { limit = 8, budget = 12000, skip = new Set() } = {}) {
    const p = this.profile(id);
    const chunks = [];
    for (const f of await this.files(p)) { if (skip.has(f)) continue; const n = await this.load(f); if (n) chunks.push(...n.chunks); }
    const weights = new Map();
    for (const w of tokens(query)) { weights.set(w, 1); for (const s of Object.hasOwn(SYNONYMS, w) ? SYNONYMS[w] : []) if (!weights.has(stem(s))) weights.set(stem(s), 0.5); }
    const avg = chunks.reduce((a, c) => a + c.len, 0) / (chunks.length || 1);
    const scored = chunks.map((c) => ({ c, s: 0 }));
    for (const [w, weight] of weights) {
      const df = chunks.filter((c) => c.tf.has(w)).length;
      if (!df) continue;
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      for (const r of scored) { const tf = r.c.tf.get(w); if (tf) r.s += weight * idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * r.c.len / avg)); }
    }
    for (const r of scored) if (r.s && r.c.file.startsWith(p.folder + '/')) r.s *= 1.25;
    scored.sort((a, b) => b.s - a.s);
    const top = scored[0]?.s || 0, out = [];
    let used = 0;
    for (const { c, s } of scored) {
      if (out.length >= limit || !s || s < top * 0.25) break;
      if (used + c.text.length > budget) continue;
      used += c.text.length;
      out.push({ file: c.file, title: c.title, heading: c.heading, asOf: c.asOf, text: c.text });
    }
    return out;
  }

  async readNote(id, title) {
    const p = this.profile(id);
    const want = String(title).replace(/\.md$/, '').toLowerCase();
    const file = (await this.files(p)).find((f) => path.basename(f, '.md').toLowerCase() === want || f.replace(/\.md$/, '').toLowerCase() === want);
    return file ? { file, text: (await this.load(file)).body.trim() } : null;
  }

  async list(id) {
    const out = [];
    for (const f of await this.files(this.profile(id))) { const n = await this.load(f); if (n) out.push({ file: f, title: path.basename(f, '.md'), summary: n.meta.summary || '', asOf: [n.meta.data_as_of || '', ...[...n.text.matchAll(/^- \*\*(\d{4}-\d{2}-\d{2}):\*\* .* \^hc-[0-9a-f]{8}$/gm)].map((m) => m[1])].sort().at(-1) }); }
    return out;
  }

  exclusive(fn) { const run = this.lock.then(fn, fn); this.lock = run.catch(() => {}); return run; }

  async write(file, text) {
    const abs = path.join(this.root, file);
    const tmp = path.join(path.dirname(abs), `.${randomBytes(4).toString('hex')}.tmp`);
    try { await fs.writeFile(tmp, text); await fs.rename(tmp, abs); } catch (e) { await fs.rm(tmp, { force: true }); throw e; }
  }

  // Appends one dated fact. Never edits or removes what is already in a note.
  save(id, { topic, date, text }) {
    return this.exclusive(async () => {
      const p = this.profile(id);
      if (!p.topics.includes(topic)) throw new Error(`Topic must be one of: ${p.topics.join(', ')}`);
      const today = localDate();
      if (date && !realDate(date)) throw new Error('Date must be a real date, as YYYY-MM-DD');
      const when = date || today;
      const fact = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
      if (!fact) throw new Error('Nothing to save');
      const title = `${p.folder} ${topic}`, file = `${p.folder}/${title}.md`;
      const ref = `hc-${randomBytes(4).toString('hex')}`;
      const line = savedLine({ date: when, text: fact, ref });
      const abs = path.join(this.root, file);
      const raw = await fs.readFile(abs).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
      let body = raw && decode(raw, title);
      const eol = body?.includes('\r\n') ? '\r\n' : '\n';
      body ??= `---\nprofile: ${p.folder}\ntopic: ${topic}\nsummary: "${topic} for ${p.name}."\nupdated: ${today}\ntags: [${p.id}, ${topic.toLowerCase().replace(/ /g, '-')}]\n---\n\n# ${title}\n\nPart of [[${p.folder}]].\n`;
      const lines = body.trimEnd().split(/\r?\n/);
      const at = lines.indexOf(UPDATES);
      if (at < 0) lines.push('', UPDATES, '', line);
      else lines.splice(lines[at + 1] === '' ? at + 2 : at + 1, 0, line);
      const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
      // data_as_of stays put: one new line does not make the older facts in the note current.
      for (let i = 1; i < end; i++) if (lines[i].startsWith('updated:')) lines[i] = `updated: ${today}`;
      await this.write(file, lines.join(eol) + eol);
      return { ref, file, title, text: fact, date: when };
    });
  }

  // Removes exactly one line the app added, and only if nobody has edited it since.
  undo(id, { ref, date, text }) {
    return this.exclusive(async () => {
      if (!/^hc-[0-9a-f]{8}$/.test(ref)) throw Object.assign(new Error('Unknown entry'), { status: 400 });
      const p = this.profile(id);
      for (const topic of p.topics) {
        const file = `${p.folder}/${p.folder} ${topic}.md`;
        const raw = await fs.readFile(path.join(this.root, file)).catch(() => null);
        if (!raw?.includes(`^${ref}`)) continue;
        const lines = decode(raw, file).split('\n');
        const at = lines.findIndex((l) => l.replace(/\r$/, '') === savedLine({ date, text, ref }));
        if (at >= 0) { lines.splice(at, 1); await this.write(file, lines.join('\n')); return { file }; }
        if (lines.some((l) => l.startsWith('- **') && l.includes(`^${ref}`) && !l.includes(`#^${ref}`))) throw Object.assign(new Error(`This line was edited in ${p.folder} ${topic}, so it was left alone. Remove it in Obsidian.`), { status: 409 });
      }
      throw Object.assign(new Error('That entry is no longer in the notes'), { status: 404 });
    });
  }
}

const savedLine = ({ date, text, ref }) => `- **${date}:** ${text} ^${ref}`;
const realDate = (d) => { const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d) : NaN; return !Number.isNaN(t) && new Date(t).toISOString().startsWith(d); };
function decode(raw, name) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw); }
  catch { throw new Error(`${name} is not saved as UTF-8 text, so it was left alone.`); }
}

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function pregnancyLine(meta, today = localDate()) {
  if (!meta?.last_period || !meta.due_date) return '';
  const days = Math.round((Date.parse(today) - Date.parse(meta.last_period)) / 864e5);
  if (!(days >= 0) || days > 301) return '';
  const left = Math.round((Date.parse(meta.due_date) - Date.parse(today)) / 864e5);
  return `${Math.floor(days / 7)} weeks ${days % 7} days from the last period date; due date ${meta.due_date} (${left >= 0 ? left + ' days away' : -left + ' days ago'}). This is calculated from dates and assumes the pregnancy is continuing; the notes do not record a birth.`;
}

// Settings, API keys and chats. Kept in the user's Library, outside the vault, so syncing the vault never copies a key.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

const DEFAULTS = { provider: 'anthropic', models: { anthropic: 'claude-opus-5-5', openai: '' }, effort: 'medium', web: false };
const UUID = /^[0-9a-f-]{36}$/;

export class Store {
  constructor(dir = process.env.HEALTH_CHAT_DATA || path.join(os.homedir(), 'Library', 'Application Support', 'Health Chat')) { this.dir = dir; this.chats = path.join(dir, 'chats'); }
  async init() {
    await fs.mkdir(this.chats, { recursive: true, mode: 0o700 });
    await fs.chmod(this.dir, 0o700);
  }
  async readJson(name, fallback) {
    try { return JSON.parse(await fs.readFile(path.join(this.dir, name), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  }
  async writeJson(name, data) {
    const file = path.join(this.dir, name), tmp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    await fs.rename(tmp, file);
  }
  async settings() { const s = await this.readJson('settings.json', {}); return { ...DEFAULTS, ...s, models: { ...DEFAULTS.models, ...s.models } }; }
  saveSettings(s) { return this.writeJson('settings.json', s); }
  keys() { return this.readJson('keys.json', {}); }
  async setKey(provider, key) { const k = await this.keys(); if (key) k[provider] = key; else delete k[provider]; await this.writeJson('keys.json', k); }

  chatFile(id) { if (!UUID.test(id)) throw Object.assign(new Error('Unknown chat'), { status: 404 }); return path.join('chats', `${id}.json`); }
  async chat(id, profile) {
    const c = await this.readJson(this.chatFile(id), null);
    if (!c || c.profile !== profile) throw Object.assign(new Error('Chat not found'), { status: 404 });
    return c;
  }
  newChat(profile) { return { id: randomUUID(), profile, title: '', updated: Date.now(), messages: [] }; }
  saveChat(c) { c.updated = Date.now(); return this.writeJson(this.chatFile(c.id), c); }
  async deleteChat(id, profile) { await this.chat(id, profile); await fs.rm(path.join(this.dir, this.chatFile(id))); }
  async list(profile) {
    const out = [];
    for (const f of await fs.readdir(this.chats)) {
      if (!f.endsWith('.json')) continue;
      const c = await this.readJson(path.join('chats', f), null).catch(() => null);
      if (c?.profile === profile) out.push({ id: c.id, title: c.title, updated: c.updated });
    }
    return out.sort((a, b) => b.updated - a.updated);
  }
}

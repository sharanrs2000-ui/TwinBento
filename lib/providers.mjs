// Anthropic Messages API and OpenAI Responses API behind one interface.
// Plain fetch, no SDK: nothing to install, so no node_modules folder inside the Obsidian vault.
const BASE = {
  anthropic: process.env.HEALTH_CHAT_ANTHROPIC_URL || 'https://api.anthropic.com',
  openai: process.env.HEALTH_CHAT_OPENAI_URL || 'https://api.openai.com',
};
const NAMES = { anthropic: 'Anthropic', openai: 'OpenAI' };
const MAX_ROUNDS = 8;

function headers(provider, key, extra) {
  return provider === 'anthropic'
    ? { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'content-type': 'application/json', ...extra }
    : { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
}

async function call(provider, key, path, { body, signal, extra } = {}) {
  let res;
  try { res = await fetch(BASE[provider] + path, { method: body ? 'POST' : 'GET', headers: headers(provider, key, extra), body: body && JSON.stringify(body), signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error(`Could not reach ${NAMES[provider]}. Check the internet connection and try again.`); }
  if (res.ok) return res;
  const detail = await res.json().then((j) => j.error?.message, () => '') || '';
  const hint = {
    401: `${NAMES[provider]} rejected the API key. Replace it in Settings.`,
    403: `This ${NAMES[provider]} key is not allowed to do that.`,
    404: 'That model is not available to this key. Choose another in Settings.',
    429: `${NAMES[provider]} is limiting requests, or the account is out of credit. Wait a minute or check billing.`,
  }[res.status] || (res.status >= 500 ? `${NAMES[provider]} is having trouble right now. Try again shortly.` : `${NAMES[provider]} could not process the request.`);
  throw Object.assign(new Error(detail ? `${hint} (${detail.slice(0, 300)})` : hint), { status: 502 });
}

async function* sse(res) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const part of res.body) {
    buf += dec.decode(part, { stream: true }).replace(/\r/g, '');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      buf = buf.slice(i + 2);
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
  }
}

export async function listModels(provider, key) {
  if (provider === 'anthropic') {
    const { data } = await (await call(provider, key, '/v1/models?limit=100')).json();
    return data.map((m) => ({ id: m.id, name: m.display_name || m.id }));
  }
  const { data } = await (await call(provider, key, '/v1/models')).json();
  return data
    .filter((m) => /^(gpt-([5-9]|\d\d)|o\d)/.test(m.id) && !/audio|realtime|image|transcribe|tts|search|embed|moderation|codex|live/.test(m.id))
    .sort((a, b) => b.created - a.created)
    .map((m) => ({ id: m.id, name: m.id }));
}

const badArgs = { output: 'The tool input was not valid JSON. Try again.', error: true };
async function runTool(exec, name, args) {
  try { return { output: await exec(name, args) }; } catch (e) { return { output: e.message, error: true }; }
}

async function anthropic({ key, model, effort, system, history, message, tools, web, exec, emit, signal }) {
  const messages = [...history, { role: 'user', content: message }];
  const old = /haiku-4|sonnet-4-5|opus-4-[015]|claude-3/.test(model);
  // Safety filters can decline ordinary health questions; this lets Anthropic retry on a suitable model.
  const fallback = /^claude-(fable-5|opus-5|sonnet-5-5)/.test(model);
  const body = {
    model, max_tokens: old ? 8000 : 32000, stream: true,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    tools: [...tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
      ...(web ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }] : [])],
    ...(old ? {} : { output_config: { effort } }),
    ...(fallback ? { fallbacks: 'default' } : {}),
  };
  const extra = fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {};
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await call('anthropic', key, '/v1/messages', { body: { ...body, messages }, signal, extra });
    const blocks = [], json = {};
    let stop = null, input = 0, output = 0;
    for await (const ev of sse(res)) {
      if (ev.type === 'message_start') { const u = ev.message.usage || {}; input = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
      else if (ev.type === 'content_block_start') {
        blocks[ev.index] = structuredClone(ev.content_block);
        if (ev.content_block.type === 'text' && round + ev.index > 0) emit({ type: 'break' });
        if (ev.content_block.type === 'server_tool_use') emit({ type: 'status', text: 'Searching the web' });
      } else if (ev.type === 'content_block_delta') {
        const b = blocks[ev.index], d = ev.delta;
        if (d.type === 'text_delta') { b.text += d.text; emit({ type: 'text', text: d.text }); }
        else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta') b.signature = (b.signature || '') + d.signature;
        else if (d.type === 'input_json_delta') json[ev.index] = (json[ev.index] || '') + d.partial_json;
        else if (d.type === 'citations_delta') { (b.citations ??= []).push(d.citation); if (d.citation.url) emit({ type: 'link', url: d.citation.url, title: d.citation.title || d.citation.url }); }
      } else if (ev.type === 'message_delta') { stop = ev.delta.stop_reason ?? stop; output = ev.usage?.output_tokens ?? output; }
      else if (ev.type === 'error') throw new Error(`Anthropic stopped the answer: ${ev.error?.message || 'unknown error'}`);
    }
    emit({ type: 'usage', input, output });
    if (!stop) throw new Error('The connection to Anthropic dropped before the answer finished.');
    if (stop === 'refusal') throw new Error('The model declined to answer this. Try rewording it, or choose another model in Settings.');
    if (stop === 'max_tokens') { emit({ type: 'notice', text: 'The answer reached its length limit and was cut short.' }); return; }
    const bad = new Set();
    for (const [i, raw] of Object.entries(json)) { try { blocks[i].input = JSON.parse(raw || '{}'); } catch { blocks[i].input = {}; bad.add(blocks[i].id); } }
    // If another model took over mid-answer, the first model's unfinished steps must be neither replayed nor run.
    const switched = blocks.findLastIndex((b) => b?.type === 'fallback');
    const paired = new Set(blocks.map((b) => b?.tool_use_id));
    const kept = blocks.filter((b, i) => b && (i >= switched || !(/^(redacted_)?thinking$|^tool_use$/.test(b.type) || (b.type === 'server_tool_use' && !paired.has(b.id)))));
    messages.push({ role: 'assistant', content: kept });
    if (stop === 'pause_turn') continue;
    if (stop !== 'tool_use') return;
    const results = [];
    for (const b of kept) if (b.type === 'tool_use') {
      const r = bad.has(b.id) ? badArgs : await runTool(exec, b.name, b.input);
      results.push({ type: 'tool_result', tool_use_id: b.id, content: r.output, ...(r.error ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
  }
  emit({ type: 'notice', text: 'The answer needed too many lookups and stopped early. Try a narrower question.' });
}

async function openai({ key, model, effort, system, history, message, tools, web, exec, emit, signal }) {
  const input = [...history, { role: 'user', content: message }];
  const body = {
    model, instructions: system, stream: true, store: false, max_output_tokens: 32000,
    include: ['reasoning.encrypted_content'], reasoning: { effort },
    tools: [...tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters, strict: true })), ...(web ? [{ type: 'web_search' }] : [])],
  };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await call('openai', key, '/v1/responses', { body: { ...body, input }, signal });
    const items = [];
    let done = null, parts = 0;
    for await (const ev of sse(res)) {
      if (ev.type === 'response.output_text.delta' || ev.type === 'response.refusal.delta') emit({ type: 'text', text: ev.delta });
      else if (ev.type === 'response.content_part.added') { if (round + parts++ > 0) emit({ type: 'break' }); }
      else if (ev.type === 'response.output_item.added' && ev.item.type === 'web_search_call') emit({ type: 'status', text: 'Searching the web' });
      else if (ev.type === 'response.output_item.done') {
        items.push(ev.item);
        for (const c of ev.item.content || []) for (const a of c.annotations || []) if (a.type === 'url_citation') emit({ type: 'link', url: a.url, title: a.title || a.url });
      } else if (ev.type === 'response.completed' || ev.type === 'response.incomplete') done = ev.response;
      else if (ev.type === 'response.failed') throw new Error(`OpenAI stopped the answer: ${ev.response?.error?.message || 'unknown error'}`);
      else if (ev.type === 'error') throw new Error(`OpenAI stopped the answer: ${ev.message || ev.error?.message || 'unknown error'}`);
    }
    if (!done) throw new Error('The connection to OpenAI dropped before the answer finished.');
    emit({ type: 'usage', input: done.usage?.input_tokens || 0, output: done.usage?.output_tokens || 0 });
    if (done.status === 'incomplete') { emit({ type: 'notice', text: 'The answer was cut short by a limit at OpenAI.' }); return; }
    const calls = items.filter((i) => i.type === 'function_call');
    if (!calls.length) return;
    input.push(...items);
    for (const c of calls) {
      let args; try { args = JSON.parse(c.arguments || '{}'); } catch { args = null; }
      const r = args ? await runTool(exec, c.name, args) : badArgs;
      input.push({ type: 'function_call_output', call_id: c.call_id, output: r.error ? `Error: ${r.output}` : r.output });
    }
  }
  emit({ type: 'notice', text: 'The answer needed too many lookups and stopped early. Try a narrower question.' });
}

export const PROVIDERS = { anthropic, openai };

// Stand-in for both providers, so the app can be tested without a key or real cost.
import http from 'node:http';
export function startMock(port = 0) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : null;
    const key = req.headers['x-api-key'] || (req.headers.authorization || '').slice(7);
    if (key.includes('bad')) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"invalid key"}}'); }
    if (req.url.startsWith('/v1/models')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ data: req.headers['x-api-key']
        ? [['claude-opus-5-5', 'Claude Opus 5.5'], ['claude-fable-5-2', 'Claude Fable 5.2'], ['claude-haiku-5-5', 'Claude Haiku 5.5']].map(([id, display_name]) => ({ id, display_name }))
        : [{ id: 'gpt-6.3-astra', created: 3 }, { id: 'gpt-6.2-sol', created: 2 }, { id: 'gpt-6-audio', created: 4 }, { id: 'text-embedding-3', created: 1 }] }));
    }
    seen.push({ url: req.url, headers: req.headers, body });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (d) => res.write(`event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
    const claude = req.url === '/v1/messages';
    const msgs = claude ? body.messages : body.input;
    const last = msgs.at(-1);
    const after = claude ? Array.isArray(last.content) : last.type === 'function_call_output';
    const ask = after ? '' : last.content;
    const save = /headache/.test(ask.split('</context>')[1] || '');
    const slow = /slow/.test(ask.split('</context>')[1] || '');
    const args = JSON.stringify({ topic: 'Symptoms', date: null, text: 'Mild headache after lunch, 4/10.' });
    const answer = after ? 'Noted. I added the headache to the symptoms.' : `## Sugar readings\n\nYour after-meal sugar went up in June, after the 40-day break.\n\n| Date | Fasting | After meal | HbA1c |\n|---|---|---|---|\n| 30 Mar 2026 | 98 | 151 | 7.4% |\n| 9 May 2026 | 88 | 152 | **6.0%** |\n| 18 Jun 2026 | 95 | **180** | not tested |\n\n1. The HbA1c retest was due around **9-11 July** and is not in the notes.\n2. Dr. Boppana had the June results; no reply is recorded.\n\nQuestion for the doctor: does the metformin dose need a review? <script>alert(1)</script>`;
    if (claude && /empty please/.test(ask)) { ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }); return res.end(); }
    if (claude && /switch models/.test(ask)) {
      const tool = (index, id) => { ev({ type: 'content_block_start', index, content_block: { type: 'tool_use', id, name: 'save_note', input: {} } }); ev({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: args } }); };
      ev({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: 's' } });
      tool(1, 'tu_a'); ev({ type: 'content_block_start', index: 2, content_block: { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } } }); tool(3, 'tu_b');
      ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }); return res.end();
    }
    if (claude) {
      ev({ type: 'message_start', message: { usage: { input_tokens: 4100 } } });
      ev({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
      ev({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } });
      ev({ type: 'content_block_stop', index: 0 });
      if (save) {
        ev({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu_1', name: 'save_note', input: {} } });
        for (const p of args.match(/.{1,20}/g)) ev({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: p } });
      } else {
        ev({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
        for (const p of answer.match(/[\s\S]{1,24}/g)) { ev({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: p } }); if (slow) await new Promise((r) => setTimeout(r, 150)); }
      }
      ev({ type: 'message_delta', delta: { stop_reason: save ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 220 } });
      ev({ type: 'message_stop' });
    } else {
      if (save) ev({ type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'c_1', name: 'save_note', arguments: args } });
      else {
        for (const p of answer.match(/[\s\S]{1,24}/g)) ev({ type: 'response.output_text.delta', delta: p });
        ev({ type: 'response.output_item.done', item: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: answer, annotations: [{ type: 'url_citation', url: 'https://example.org/a', title: 'Example' }] }] } });
      }
      ev({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 4000, output_tokens: 200 } } });
    }
    res.end();
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() })));
}
if (process.argv[2]) startMock(Number(process.argv[2])).then((m) => console.log('mock at', m.url));

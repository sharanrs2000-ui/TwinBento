// Small Markdown renderer. Everything is escaped first, so model text can never become live HTML.
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function inline(raw) {
  const held = [];
  const hold = (html) => `\u0000${held.push(html) - 1}\u0000`;
  let s = raw.replace(/\u0000/g, '')
    .replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => hold(`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`))
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, t) => t || n);
  s = esc(s)
    .replace(/&lt;br\s*\/?&gt;/g, '<br>')
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w*])\*(?=[^\s*])([^*]+?)(?<=\S)\*(?![\w*])/g, '<em>$1</em>');
  const restore = (t) => t.replace(/\u0000(\d+)\u0000/g, (_, i) => restore(held[i]));
  return restore(s);
}

const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function list(lines) {
  const base = ITEM.exec(lines[0]);
  const ordered = /\d/.test(base[2]), items = [];
  for (const l of lines) {
    const m = ITEM.exec(l);
    if (m && m[1].length <= base[1].length) items.push({ text: m[3], sub: [] });
    else items.at(-1).sub.push(l);
  }
  const body = items.map(({ text, sub }) => {
    const at = sub.findIndex((l) => ITEM.test(l));
    const more = (at < 0 ? sub : sub.slice(0, at)).map((l) => ' ' + l.trim()).join('');
    return `<li>${inline(text + more)}${at < 0 ? '' : list(sub.slice(at))}</li>`;
  }).join('');
  const start = ordered ? parseInt(base[2], 10) : 1;
  return ordered ? `<ol${start > 1 ? ` start="${start}"` : ''}>${body}</ol>` : `<ul>${body}</ul>`;
}

export function render(src) {
  const L = src.replace(/\r/g, '').split('\n');
  let out = '', i = 0;
  const special = (n) => /^\s*$|^#{1,6} |^```|^\s*>|^\s*(-{3,}|\*{3,})\s*$/.test(L[n]) || ITEM.test(L[n]) || (/\|/.test(L[n]) && /^\s*\|?\s*:?-+:?\s*(\||$)/.test(L[n + 1] || ''));
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) { const b = []; i++; while (i < L.length && !L[i].startsWith('```')) b.push(L[i++]); i++; out += `<pre><code>${esc(b.join('\n'))}</code></pre>`; continue; }
    const h = /^(#{1,6}) (.*)$/.exec(l);
    if (h) { const n = Math.min(h[1].length + 2, 5); out += `<h${n}>${inline(h[2])}</h${n}>`; i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out += '<hr>'; i++; continue; }
    if (/^\s*>/.test(l)) { const b = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*>\s?/, '')); out += `<blockquote>${render(b.join('\n'))}</blockquote>`; continue; }
    if (/\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\||$)/.test(L[i + 1] || '')) {
      const head = cells(l), rows = []; i += 2;
      while (i < L.length && /\|/.test(L[i]) && L[i].trim()) rows.push(cells(L[i++]));
      out += `<div class="table" tabindex="0"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${r[k] ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      continue;
    }
    if (ITEM.test(l)) {
      const b = [l], indent = ITEM.exec(l)[1].length, type = /\d/.test(ITEM.exec(l)[2]); i++;
      while (i < L.length) {
        const m = ITEM.exec(L[i]);
        if (m && m[1].length <= indent && /\d/.test(m[2]) !== type) break;
        if (m || /^\s{2,}\S/.test(L[i])) b.push(L[i++]);
        else if (!L[i].trim() && (ITEM.test(L[i + 1] || '') || /^\s{2,}\S/.test(L[i + 1] || ''))) i++;
        else break;
      }
      out += list(b); continue;
    }
    const b = [l]; i++;
    while (i < L.length && !special(i)) b.push(L[i++]);
    out += `<p>${b.map((x) => inline(x.trim())).join('<br>')}</p>`;
  }
  return out;
}

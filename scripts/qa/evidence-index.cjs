// Builds a static before/after page from qa-reports/evidence/{before,after}.
const fs = require('node:fs'), path = require('node:path');
const [out, before, after] = process.argv.slice(2);
const names = new Set([...fs.readdirSync(path.join(out, 'before')), ...fs.readdirSync(path.join(out, 'after'))].filter(n => n.endsWith('.png')));
const esc = s => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const rows = [...names].sort().map(n => {
  const cell = side => fs.existsSync(path.join(out, side, n)) ? `<img loading="lazy" src="${side}/${esc(n)}" alt="${side} ${esc(n)}">` : '<p>not captured</p>';
  return `<section><h2>${esc(n.replace('.png', ''))}</h2><div class="pair"><figure>${cell('before')}<figcaption>Before ${esc(before)}</figcaption></figure><figure>${cell('after')}<figcaption>After ${esc(after)}</figcaption></figure></div></section>`;
}).join('\n');
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>P8 evidence ${esc(before)} → ${esc(after)}</title>
<style>body{font:14px system-ui;margin:24px;color:#111827}section{margin-block:28px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}img{width:100%;border:1px solid #d6dbe6}figure{margin:0}</style>
<h1>P8 visual evidence</h1><p>Before ${esc(before)} · After ${esc(after)} · ${names.size} captures. See docs/blueprint/v1.0/p8/EVALUATION.md.</p>${rows}`);

#!/usr/bin/env node
// Refresh products.json from a new showcase capture (data/showcase-products.json).
//
//   node scripts/import-showcase.mjs        then   node build.mjs
//
// The capture owns: order, pid, full title, seller, in_stock.
// products.json owns (kept, matched by pid): category, image, and everything Brett
// wrote for scored bottles (name, slug, short, rank, score, mood, notes, heads_up).
// A pid that is new and has no category yet makes this script fail and list it.
// Add the category in products.json (or in CATEGORY_FOR_NEW below) and run it again.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cap = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/showcase-products.json'), 'utf8'));
const cur = JSON.parse(fs.readFileSync(path.join(ROOT, 'products.json'), 'utf8'));
const CATEGORY_FOR_NEW = {}; // "pid": "category-id", for products that are new in a capture

const prev = new Map(cur.products.filter((p) => p.pid).map((p) => [String(p.pid), p]));
const KEEP = ['slug', 'short', 'rank', 'score', 'mood', 'notes', 'heads_up', 'image'];

// Display cleanup. Only removes text from the seller's title; never adds or reorders words.
export function clean(title) {
  let t = title.replace(/ /g, ' ').replace(/｜/g, ' | ').replace(/\s+/g, ' ').trim();
  // Leading marketing tags: 【Black Friday】, [New Arrival], "Black Friday", "Christmas Sale".
  // A bracket holding a single ALL-CAPS word is the brand (【BEDLORE】, [YCZ]), so keep the word.
  for (let prevT; prevT !== t;) {
    prevT = t;
    t = t.replace(/^(?:【([^】]*)】|\[([^\]]*)\])\s*/, (_, a, b) => { const x = (a ?? b).trim(); return /^[A-Z0-9]{2,12}$/.test(x) ? x + ' ' : ''; })
      .replace(/^(?:black ?friday|christmas sale|cyber monday)\b[\s:-]*/i, '');
  }
  t = t.replace(/\s*#[\p{L}\p{N}_]+/gu, ''); // hashtags
  // Trailing keyword stuffing: ",thanksgiving,christmas decor,gift" (comma with no space, then lowercase).
  for (let prevT; prevT !== t;) { prevT = t; t = t.replace(/,(?=\S)[a-z][^,]*$/, ''); }
  t = t.replace(/[\s,|–—-]+$/, '').trim();
  // Split into a headline (up to the first separator outside brackets) and the rest of the seller's text.
  const seps = [];
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const m = t.slice(i).match(/^(?:\s+(?:\||--|-|–|—)\s+|,\s+)/);
      if (m) { seps.push([i, i + m[0].length]); i += m[0].length - 1; }
    }
  }
  let k = 0;
  while (k < seps.length && t.slice(0, seps[k][0]).split(' ').length < 3) k++;
  const name = (k < seps.length ? t.slice(0, seps[k][0]) : t).trim();
  const details = (k < seps.length ? t.slice(seps[k][1]) : '').trim();
  return { name, details };
}

const missing = [];
const products = cap.products.map((r) => {
  const pid = String(r.pid);
  const old = prev.get(pid) || {};
  const { name, details } = clean(r.title);
  const category = old.category || CATEGORY_FOR_NEW[pid];
  if (!category) missing.push(`${pid}  ${r.title.slice(0, 70)}`);
  const scored = 'score' in old;
  // Scored bottles keep Brett's name; the seller's cleaned title becomes the detail line.
  const p = { idx: r.order, name: scored ? old.name : name };
  const d = scored ? [name, details].filter(Boolean).join(' · ') : details;
  if (d) p.details = d;
  Object.assign(p, { seller: r.seller, category, in_stock: r.in_stock === true, pid });
  for (const k of KEEP) if (k in old) p[k] = old[k];
  p.title = r.title;
  return p;
});

const gone = [...prev.values()].filter((p) => !cap.products.some((r) => String(r.pid) === String(p.pid)));
for (const g of gone) if ('score' in g) missing.push(`scored product ${g.slug} (pid ${g.pid}) is not in the new capture`);
if (missing.length) {
  console.error('✗ Import stopped. Needs attention:\n' + missing.map((m) => '  - ' + m).join('\n'));
  process.exit(1);
}
if (gone.length) console.log(`  dropped ${gone.length} product(s) no longer in the showcase: ${gone.map((g) => g.name).join('; ')}`);

const out = { ...cur, showcase_read: cap.captured_at.slice(0, 10), products };
fs.writeFileSync(path.join(ROOT, 'products.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`✓ products.json refreshed from capture ${cap.captured_at}: ${products.length} products. Now run: node build.mjs`);

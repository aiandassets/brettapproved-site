#!/usr/bin/env node
// Brett Approved site builder. No dependencies: needs Node 18+ only.
//
//   node build.mjs           validate products.json, then write the HTML pages + sitemap.xml
//   node build.mjs --check   validate, then fail if the committed pages are out of date
//
// Validation fails loud: every problem is listed and the process exits 1.
// Nothing is written unless products.json is fully valid.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE = 'https://brettapprovedscents.com';
const CHECK = process.argv.includes('--check');

// ---------------------------------------------------------------- validation

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'products.json'), 'utf8'));
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const TOP_KEYS = ['_readme', 'showcase_url', 'showcase_read', 'moods', 'categories', 'products'];
for (const k of Object.keys(data)) if (!TOP_KEYS.includes(k)) err('products.json', `unknown top-level key "${k}"`);
if (!/^https:\/\/www\.tiktok\.com\/@[\w.]+$/.test(data.showcase_url || '')) err('showcase_url', 'must be https://www.tiktok.com/@handle');
if (!/^\d{4}-\d{2}-\d{2}$/.test(data.showcase_read || '')) err('showcase_read', 'must be a YYYY-MM-DD date');

const moods = Array.isArray(data.moods) ? data.moods : (err('moods', 'must be an array'), []);
const moodNames = new Set();
moods.forEach((m, i) => {
  const w = `moods[${i}]`;
  if (!isStr(m.name)) err(w, 'name is required');
  else if (moodNames.has(m.name)) err(w, `duplicate mood "${m.name}"`);
  else moodNames.add(m.name);
  if (!isStr(m.blurb)) err(w, 'blurb is required');
  if (!isStr(m.image)) err(w, 'image is required');
  else if (!exists(m.image)) err(w, `image file not found: ${m.image}`);
});

const categories = Array.isArray(data.categories) ? data.categories : (err('categories', 'must be an array'), []);
const catLabel = new Map();
categories.forEach((c, i) => {
  if (!/^[a-z0-9-]+$/.test(c.id || '')) err(`categories[${i}]`, 'id must be lowercase-with-dashes');
  else if (catLabel.has(c.id)) err(`categories[${i}]`, `duplicate id "${c.id}"`);
  if (!isStr(c.label)) err(`categories[${i}]`, 'label is required');
  catLabel.set(c.id, c.label);
});

const PRODUCT_KEYS = ['idx', 'name', 'details', 'seller', 'category', 'in_stock', 'pid', 'slug', 'short',
  'rank', 'score', 'mood', 'notes', 'heads_up', 'image', 'title'];
const SCORE_ONLY = ['slug', 'short', 'rank', 'mood', 'notes', 'heads_up'];
const products = Array.isArray(data.products) ? data.products : (err('products', 'must be an array'), []);
const seenIdx = new Set(), seenSlug = new Set(), seenRank = new Set(), seenPid = new Set();

products.forEach((p, i) => {
  const w = `products[${i}] (idx ${p.idx ?? '?'})`;
  for (const k of Object.keys(p)) if (!PRODUCT_KEYS.includes(k)) err(w, `unknown field "${k}" (typo?)`);
  if (!Number.isInteger(p.idx) || p.idx < 1) err(w, 'idx must be a positive integer');
  else if (seenIdx.has(p.idx)) err(w, 'duplicate idx');
  else seenIdx.add(p.idx);
  if (!isStr(p.name)) err(w, 'name is required');
  else {
    if (/[【】]|#\w/.test(p.name)) err(w, 'name still contains a 【marketing】 prefix or a hashtag');
    if (/\u00a0/.test(p.name + (p.details || ''))) err(w, 'name/details contain a non-breaking space');
  }
  if (!isStr(p.seller)) err(w, 'seller is required');
  if (!catLabel.has(p.category)) err(w, `category "${p.category}" is not in the categories list`);
  if (typeof p.in_stock !== 'boolean') err(w, 'in_stock must be true or false');
  if ('details' in p && !isStr(p.details)) err(w, 'details, if present, must be text');
  if (!isStr(p.title)) err(w, 'title (the full seller title from the capture) is required');
  // Every product links to its own TikTok Shop page, so a pid is required.
  if (!/^\d{15,22}$/.test(String(p.pid ?? ''))) err(w, 'pid is required: the digits from shop.tiktok.com/us/pdp/<pid>');
  else if (seenPid.has(String(p.pid))) err(w, `duplicate pid ${p.pid}`);
  else seenPid.add(String(p.pid));
  if ('image' in p) {
    if (!isStr(p.image)) err(w, 'image, if present, must be a path like img/showcase/36.webp');
    else if (!/\.(webp|avif|jpe?g|png)$/i.test(p.image)) err(w, 'image must be .webp, .avif, .jpg or .png');
    else if (!exists(p.image)) err(w, `image file not found: ${p.image}`);
  }

  if ('score' in p) {
    // A Brett score. Everything an honest score card needs must be present.
    if (!/^(10\.0|\d\.\d)$/.test(String(p.score))) err(w, 'score must be text like "9.4"');
    if (!('image' in p)) err(w, 'scored products need an image');
    if (!/^[a-z0-9-]+$/.test(p.slug || '')) err(w, 'scored products need a slug (lowercase-with-dashes)');
    else if (seenSlug.has(p.slug)) err(w, `duplicate slug "${p.slug}"`);
    else seenSlug.add(p.slug);
    if (!isStr(p.short)) err(w, 'scored products need a short name');
    if (!Number.isInteger(p.rank)) err(w, 'scored products need an integer rank');
    else if (seenRank.has(p.rank)) err(w, `duplicate rank ${p.rank}`);
    else seenRank.add(p.rank);
    if (!moodNames.has(p.mood)) err(w, `mood "${p.mood}" is not in the moods list`);
    if (!isStr(p.notes)) err(w, 'scored products need notes');
    if (typeof p.heads_up !== 'string') err(w, 'scored products need heads_up (use "" if there is none)');
  } else {
    // Unscored: Brett has not reviewed it, so no opinion fields are allowed.
    for (const k of SCORE_ONLY) if (k in p) err(w, `"${k}" is only allowed on products with a Brett score`);
  }
});

const scored = products.filter((p) => 'score' in p).sort((a, b) => a.rank - b.rank);
scored.forEach((p, i) => {
  if (p.rank !== i + 1) err(`idx ${p.idx}`, `ranks must run 1..${scored.length} with no gaps`);
  if (i && Number(p.score) > Number(scored[i - 1].score)) err(`idx ${p.idx}`, `rank ${p.rank} scores higher than rank ${p.rank - 1}`);
});

if (errors.length) {
  console.error(`\n✗ products.json has ${errors.length} problem(s):\n`);
  for (const e of errors) console.error('  - ' + e);
  console.error('\nNothing was written. Fix the list above and run `node build.mjs` again.\n');
  process.exit(1);
}

// ---------------------------------------------------------------- helpers

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tier = (s) => (Number(s) >= 9.5 ? 'S' : Number(s) >= 9.0 ? 'A' : 'B');
const pdp = (p) => `https://shop.tiktok.com/us/pdp/${p.pid}`;
const SHOWCASE = data.showcase_url;
const HANDLE = SHOWCASE.split('@')[1];
const readDate = new Date(data.showcase_read + 'T12:00:00Z');
const READ_LONG = readDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const READ_SHORT = readDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// Image size from the file header (webp, png, jpeg, avif), so every <img> gets width/height.
function imageSize(rel) {
  const b = fs.readFileSync(path.join(ROOT, rel));
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  }
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let o = 2; o < b.length;) {
      const m = b[o + 1], len = b.readUInt16BE(o + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(o + 7), b.readUInt16BE(o + 5)];
      o += 2 + len;
    }
  }
  const ispe = b.indexOf('ispe');
  if (ispe > 0) return [b.readUInt32BE(ispe + 8), b.readUInt32BE(ispe + 12)];
  throw new Error(`Cannot read the size of ${rel}`);
}

// Find sibling sizes/formats: img/p-habik-928.webp -> p-habik-{400,800,928}.{avif,webp}
function variants(rel) {
  const m = rel.match(/^(.*)-(\d+)\.(webp|avif|jpe?g|png)$/i);
  const [w, h] = imageSize(rel);
  if (!m) return { src: rel, w, h, sources: [] };
  const [, base] = m;
  const dir = path.dirname(base), stem = path.basename(base);
  const files = fs.readdirSync(path.join(ROOT, dir));
  const sources = [];
  for (const fmt of ['avif', 'webp']) {
    const re = new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)\\.${fmt}$`);
    const ws = files.map((f) => f.match(re)).filter(Boolean).map((x) => +x[1]).sort((a, b) => a - b);
    if (ws.length) sources.push({ type: `image/${fmt}`, srcset: ws.map((x) => `${dir}/${stem}-${x}.${fmt} ${x}w`).join(', ') });
  }
  return { src: rel, w, h, sources };
}

function picture(rel, { alt, sizes, eager = false, cls = '' }) {
  const v = variants(rel);
  const srcs = v.sources.map((s) => `<source type="${s.type}" srcset="${s.srcset}" sizes="${sizes}">`).join('');
  const load = eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"';
  return `<picture${cls ? ` class="${cls}"` : ''}>${srcs}<img src="${v.src}" alt="${esc(alt)}" width="${v.w}" height="${v.h}" ${load}></picture>`;
}

const ICONS = {
  fragrance: '<path d="M9.5 3h5v3h-5z"/><path d="M7 9.5A2.5 2.5 0 0 1 9.5 7h5A2.5 2.5 0 0 1 17 9.5V19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path d="M10 13.5h4"/>',
  'bath-body': '<path d="M12 3v4M9.5 3H14"/><path d="M10 7h4v2.5h-4z"/><path d="M8.5 9.5h7A1.5 1.5 0 0 1 17 11v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8a1.5 1.5 0 0 1 1.5-1.5z"/>',
  sleep: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/><path d="M16 4v3M14.5 5.5h3"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  kitchen: '<path d="M4 10.5h16v3a6.5 6.5 0 0 1-6.5 6.5h-3A6.5 6.5 0 0 1 4 13.5z"/><path d="M2 10.5h2M20 10.5h2M9.5 7.5c0-1.2 1-1.3 1-2.5M13.5 7.5c0-1.2 1-1.3 1-2.5"/>',
  tech: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8.5 21h7M12 17v4"/>',
  outdoor: '<path d="m2.5 20 6.5-11 4.5 7 2.5-3.5 5.5 7.5z"/><circle cx="17" cy="6" r="2"/>',
  'toys-games': '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1"/><circle cx="15" cy="9" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="9" cy="15" r="1.1"/><circle cx="15" cy="15" r="1.1"/>',
  apparel: '<path d="M9 4 3.5 7l2 4.5 2-1V20h9v-9.5l2 1 2-4.5L15 4a3 3 0 0 1-6 0z"/>',
  gifts: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5.5 12v8h13v-8M12 8v12"/><path d="M12 8C10 8 7.5 7.2 7.5 5.3S10.7 4 12 8c1.3-4 4.5-4.6 4.5-2.7S14 8 12 8z"/>',
  arrow: '<path d="M7 17 17 7M9 7h8v8"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
};
const iconSprite = `<svg class="sprite" aria-hidden="true" focusable="false"><defs>${Object.entries(ICONS)
  .map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${v}</symbol>`)
  .join('')}</defs></svg>`;
const icon = (k, cls = 'ic') => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${k}"/></svg>`;

const CSS = fs.readFileSync(path.join(ROOT, 'src/site.css'), 'utf8').trim();
const JS = fs.readFileSync(path.join(ROOT, 'src/site.js'), 'utf8').trim();

// ---------------------------------------------------------------- layout

const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b0a09'/%3E%3Ctext x='32' y='44' font-size='34' text-anchor='middle' fill='%23e9c46a' font-family='Georgia' font-weight='700'%3EB%3C/text%3E%3C/svg%3E";

function layout({ title, description, canonical, body, head = '', home = false, noindex = false }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical ? `<link rel="canonical" href="${canonical}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="theme-color" content="#0b0a09">
<meta name="color-scheme" content="dark">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Brett Approved">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}/img/hero-wide-1672.webp">
${canonical ? `<meta property="og:url" content="${canonical}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${FAVICON}">
<link rel="preload" href="fonts/fraunces-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<script>document.documentElement.className='js'</script>
<style>${CSS}</style>
${head}</head>
<body${home ? ' class="home"' : ''}>
${iconSprite}
<a class="skip" href="#main">Skip to content</a>
<div class="disc" role="note"><div class="wrap"><strong>Affiliate links.</strong> I earn a commission when you buy through links on this site, at no extra cost to you. <a href="disclosure.html">How that works</a></div></div>
<header class="nav">
<div class="wrap">
<a class="logo" href="./" aria-label="Brett Approved home">BRETT <b>APPROVED</b></a>
<nav aria-label="Main">
<a href="./#scores">Scores</a><a href="./#showcase">Showcase</a><a class="hide-sm" href="./#how">How I score</a>
<a class="cta-mini" href="${SHOWCASE}" rel="noopener">TikTok ${icon('arrow', 'ic ic-sm')}</a>
</nav>
</div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
<div class="wrap">
<div class="foot-top">
<a class="logo" href="./">BRETT <b>APPROVED</b></a>
<nav aria-label="Footer"><a href="./#scores">Scores</a><a href="./#showcase">Showcase</a><a href="disclosure.html">Affiliate disclosure</a><a href="privacy.html">Privacy</a><a href="${SHOWCASE}" rel="noopener">@${HANDLE}</a></nav>
</div>
<p><strong>Affiliate disclosure:</strong> Brett Approved is a TikTok Shop affiliate. Every shop link on this site is an affiliate link, and I may earn a commission if you buy, at no extra cost to you. Scores are mine and never change with price, seller or commission.</p>
<p>Only bottles shown with a Brett score have been scored by me. Everything else is simply in my TikTok Shop Showcase, with no review or rating from me. Photos of scored bottles are AI-assisted renders made from the real bottle, styled in a scene; other Showcase photos are the seller's own TikTok Shop listing images. Showcase list last checked ${READ_LONG}; price, details and stock live on TikTok.</p>
<p class="fine">© Brett Approved. Not affiliated with TikTok or any brand shown. Product names are the sellers' own.</p>
</div>
</footer>
${home ? `<script>${JS}</script>\n` : ''}</body>
</html>
`;
}

// ---------------------------------------------------------------- home page

const inStock = products.filter((p) => p.in_stock);
const outOfStock = products.filter((p) => !p.in_stock);
const catOrder = new Map(categories.map((c, i) => [c.id, i]));
const showcaseSort = (a, b) =>
  catOrder.get(a.category) - catOrder.get(b.category) ||
  ('score' in b) - ('score' in a) || (a.rank ?? 0) - (b.rank ?? 0) || a.idx - b.idx;
const sTier = scored.filter((p) => tier(p.score) === 'S').length;

const scoreRing = (p) =>
  `<div class="ring" style="--v:${Math.round(Number(p.score) * 10)}" role="img" aria-label="Brett score ${p.score} out of 10"><span>${p.score}</span></div>`;

function scoredCard(p) {
  const t = tier(p.score);
  const lead = p.rank === 1;
  const oos = !p.in_stock;
  return `<li class="sc${lead ? ' lead' : ''}" id="${p.slug}" data-mood="${esc(p.mood)}">
<article aria-labelledby="h-${p.slug}">
<div class="sc-media">${picture(p.image, { alt: `${p.name} bottle, styled photo`, sizes: lead ? '(max-width:699px) 100vw, 760px' : '(max-width:699px) 40vw, 380px' })}
<span class="rank">#${p.rank}</span>${scoreRing(p)}</div>
<div class="sc-body">
<p class="sc-meta"><span class="tier t${t}">${t} tier</span><span class="mlabel">${esc(p.mood)}</span>${oos ? '<span class="oos-tag">Out of stock right now</span>' : ''}</p>
<h3 id="h-${p.slug}">${esc(p.name)}</h3>
<p class="notes">${esc(p.notes)}</p>
${p.heads_up ? `<p class="hu"><strong>Heads up:</strong> ${esc(p.heads_up)}</p>` : ''}
<a class="btn btn-sm" href="${pdp(p)}" rel="sponsored noopener" target="_blank">${oos ? 'Check on TikTok' : 'Shop on TikTok'} ${icon('arrow', 'ic ic-sm')}<span class="sr"> (opens TikTok Shop, affiliate link)</span></a>
${oos ? `<p class="oos-note">Sold out on TikTok when checked ${READ_SHORT}. The link shows current stock.</p>` : ''}
</div>
</article>
</li>`;
}

function moodButton(m) {
  const n = scored.filter((p) => p.mood === m.name).length;
  return `<button type="button" class="mood" data-mood-btn="${esc(m.name)}" aria-pressed="false">
${picture(m.image, { alt: '', sizes: '(max-width:699px) 42vw, 240px' })}
<span class="mood-txt"><span class="mood-n">${n} ${n === 1 ? 'pick' : 'picks'}</span><span class="mood-t">${esc(m.name)}</span><span class="mood-b">${esc(m.blurb)}</span></span>
</button>`;
}

function item(p) {
  const isScored = 'score' in p;
  const plate = p.image
    ? `<span class="plate has-img">${picture(p.image, { alt: '', sizes: '72px' })}</span>`
    : `<span class="plate c-${p.category}" aria-hidden="true">${icon(p.category, 'ic ic-plate')}</span>`;
  return `<li data-cat="${p.category}"${isScored ? ' data-scored' : ''}><a class="it" href="${pdp(p)}" rel="sponsored noopener" target="_blank">
${plate}<span class="it-b"><span class="it-cat">${esc(catLabel.get(p.category))}${isScored ? `<span class="badge">Brett ${p.score}</span>` : ''}</span>
<span class="it-n">${esc(p.name)}</span>${p.details ? `<span class="it-d">${esc(p.details)}</span>` : ''}
<span class="it-s">Sold by ${esc(p.seller)}</span>
<span class="it-go">${p.in_stock ? 'Shop on TikTok' : 'Check on TikTok'} ${icon('arrow', 'ic ic-sm')}</span></span></a></li>`;
}

const catCounts = new Map(categories.map((c) => [c.id, inStock.filter((p) => p.category === c.id).length]));

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Brett Approved fragrance scores',
  itemListElement: scored.map((p) => ({
    '@type': 'ListItem',
    position: p.rank,
    item: {
      '@type': 'Product',
      name: p.name,
      url: pdp(p),
      review: {
        '@type': 'Review',
        author: { '@type': 'Person', name: 'Brett Approved' },
        reviewRating: { '@type': 'Rating', ratingValue: Number(p.score), bestRating: 10, worstRating: 0 },
        reviewBody: p.notes,
      },
    },
  })),
};

const chip = (p) => `<a class="chipp" href="#${p.slug}"><img src="img/s-${p.slug}-96.webp" alt="" width="36" height="36" loading="lazy" decoding="async">${esc(p.short)} <b>${p.score}</b></a>`;
for (const p of scored) if (!exists(`img/s-${p.slug}-96.webp`)) { console.error(`✗ missing marquee thumbnail img/s-${p.slug}-96.webp for idx ${p.idx}`); process.exit(1); }

const homeBody = `
<section class="hero" aria-labelledby="hero-h">
<picture class="hero-bg">
<source media="(max-width:699px)" type="image/avif" srcset="img/hero-tall-540.avif 540w" sizes="100vw">
<source media="(max-width:699px)" type="image/webp" srcset="img/hero-tall-540.webp 540w" sizes="100vw">
<source type="image/avif" srcset="img/hero-wide-960.avif 960w, img/hero-wide-1600.avif 1600w, img/hero-wide-1672.avif 1672w" sizes="100vw">
<source type="image/webp" srcset="img/hero-wide-960.webp 960w, img/hero-wide-1600.webp 1600w, img/hero-wide-1672.webp 1672w" sizes="100vw">
<img src="img/hero-wide-1600.webp" alt="A bright luxury fragrance showroom with glass shelves, mirrors and plants" width="1672" height="941" fetchpriority="high">
</picture>
<div class="wrap hero-in">
<p class="eyebrow">Honest scores · TikTok Shop picks</p>
<h1 id="hero-h">Smell <em>expensive.</em><br>Pay smart.</h1>
<p class="hero-lead">I've spent Lamborghini money on cologne. These are the bottles I'd tell a friend to buy, each with one locked score out of 10.</p>
<div class="btns"><a class="btn" href="#scores">See my ${scored.length} scores</a><a class="btn ghost" href="#showcase">Browse the Showcase</a></div>
<dl class="stats"><div><dt>bottles scored</dt><dd>${scored.length}</dd></div><div><dt>S-tier picks</dt><dd>${sTier}</dd></div><div><dt>in my Showcase</dt><dd>${inStock.length}</dd></div></dl>
</div>
</section>

<div class="marquee" aria-label="Scored bottles">
<div class="track"><div class="set">${scored.map(chip).join('')}</div><div class="set" aria-hidden="true" inert>${scored.map(chip).join('')}</div></div>
</div>

<section class="block" id="scores" aria-labelledby="scores-h">
<div class="wrap">
<header class="sec-head">
<p class="kicker">Brett Scored</p>
<h2 id="scores-h">${scored.length} bottles. <em>One locked score each.</em></h2>
<p class="sub">Ranked by my score. Every one comes with the notes and an honest heads-up. Pick a mood to narrow it down.</p>
</header>
<div class="moods" role="group" aria-label="Filter scored bottles by mood">
<button type="button" class="mood mood-all" data-mood-btn="all" aria-pressed="true"><span class="mood-txt"><span class="mood-n">Ranked</span><span class="mood-t">All ${scored.length}</span><span class="mood-b">Every bottle I've scored.</span></span></button>
${moods.map(moodButton).join('\n')}
</div>
<ol class="scored" id="scored" data-filter="all">
${scored.map(scoredCard).join('\n')}
</ol>
</div>
</section>

<section class="block showcase" id="showcase" aria-labelledby="showcase-h">
<div class="wrap">
<header class="sec-head">
<p class="kicker">The Showcase</p>
<h2 id="showcase-h">Everything I link <em>on TikTok.</em></h2>
<p class="sub">All ${inStock.length} picks in my TikTok Shop Showcase, in one place. Only the bottles with a number carry my score; the rest I haven't reviewed. Tap any one to open it on TikTok Shop, where the price and details live.</p>
</header>
<div class="tools">
<label class="search"><span class="sr">Search the Showcase</span>${icon('search')}<input type="search" id="q" placeholder="Search ${inStock.length} picks: Afnan, pillow, vacuum…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
<div class="cats" role="group" aria-label="Filter the Showcase by category">
<button type="button" class="cat" data-cat-btn="all" aria-pressed="true">All <span>${inStock.length}</span></button>
${categories.filter((c) => catCounts.get(c.id)).map((c) => `<button type="button" class="cat" data-cat-btn="${c.id}" aria-pressed="false">${esc(c.label)} <span>${catCounts.get(c.id)}</span></button>`).join('\n')}
</div>
</div>
<p class="count" id="count" aria-live="polite">${inStock.length} picks</p>
<ul class="items" id="items">
${[...inStock].sort(showcaseSort).map(item).join('\n')}
</ul>
<div class="more"><button type="button" class="btn ghost" id="more" hidden>Show more</button></div>
<div class="empty" id="empty" hidden><p>Nothing in the list matches that. My TikTok Showcase may have something newer.</p><a class="btn ghost" href="${SHOWCASE}" rel="sponsored noopener" target="_blank">Open my TikTok Showcase ${icon('arrow', 'ic ic-sm')}</a></div>
<details class="oos" id="oos">
<summary>Out of stock right now <span id="oos-n">${outOfStock.length}</span></summary>
<p class="oos-intro">These were sold out when I last checked on ${READ_LONG}. Some come back; TikTok has the current stock.</p>
<ul class="items muted" id="oos-items">
${[...outOfStock].sort(showcaseSort).map(item).join('\n')}
</ul>
</details>
<p class="asof">Showcase list last checked ${READ_LONG}. Names and descriptions are the sellers' own titles, trimmed of sale tags.</p>
</div>
</section>

<section class="block how" id="how" aria-labelledby="how-h">
<div class="wrap">
<header class="sec-head">
<p class="kicker">How I score</p>
<h2 id="how-h">One number. <em>No games.</em></h2>
</header>
<div class="how-grid">
<div><span class="big">1</span><h3>Locked score</h3><p>Every bottle gets one score out of 10 from balanced research: real wearer reviews, notes and performance. It never changes between videos.</p></div>
<div><span class="big">!</span><h3>Honest heads-up</h3><p>Loud, smoky, fades fast? I say it. A high score never hides a catch.</p></div>
<div><span class="big">S·A·B</span><h3>Tiers</h3><p>S is 9.5 and up, A is 9.0 to 9.4, B is 8.5 to 8.9. Below 7.9 never makes the list.</p></div>
</div>
<p class="how-note">The Showcase is different: it's everything I link on TikTok. Unless a product shows a Brett score, I haven't scored it, and nothing on this site is a review of it.</p>
</div>
</section>

<section class="closer" aria-labelledby="closer-h">
<div class="wrap">
<p class="kicker">New scores every week</p>
<h2 id="closer-h">Watch me test them <em>on TikTok.</em></h2>
<a class="btn" href="${SHOWCASE}" rel="noopener">Follow @${HANDLE}</a>
</div>
</section>`;

const home = layout({
  title: 'Brett Approved | Smell expensive. Pay smart.',
  description: `Honest fragrance scores for men: the affordable TikTok Shop bottles worth buying, each with one locked score out of 10. Plus all ${inStock.length} picks in my TikTok Shop Showcase.`,
  canonical: `${SITE}/`,
  home: true,
  head: `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n`,
  body: homeBody,
});

// ---------------------------------------------------------------- text pages

const page = (h1, inner) => `<article class="wrap page"><p class="kicker">Brett Approved</p><h1>${h1}</h1>${inner}<p><a class="btn ghost" href="./">Back to the scores</a></p></article>`;

const disclosure = layout({
  title: 'Affiliate disclosure | Brett Approved',
  description: 'How Brett Approved earns money and keeps scores honest.',
  canonical: `${SITE}/disclosure.html`,
  body: page('Affiliate <em>disclosure</em>', `
<p>Brett Approved is a TikTok Shop affiliate and may partner with fragrance retailers. When you buy through a link on this site or in my videos, I may earn a commission at no extra cost to you.</p>
<p>Commissions never change a score. Each fragrance gets one score out of 10, locked before any video is made, and it stays the same no matter which seller, price or partner shows up.</p>
<h2>Scored vs. in my Showcase</h2>
<p>Only the bottles shown with a Brett score have been scored by me. The rest of this site lists what's in my TikTok Shop Showcase. Those items carry no score, rating or review from me, and being listed is not an endorsement of them.</p>
<h2>What the links do</h2>
<p>Every shop link here goes out to the product's page on TikTok Shop. This site is not a store: there is no cart or checkout, and prices, stock and shipping are set by the seller on TikTok Shop. Shop links are marked as sponsored in the page code.</p>
<h2>Photos</h2>
<p>Photos of my scored bottles are AI-assisted renders made from the real bottle, styled in a scene. Thumbnails for other Showcase products are the seller's own listing images from TikTok Shop, resized and served from this site. TikTok videos that use AI shots carry TikTok's AI-generated label. Items without a photo show a simple placeholder.</p>`),
});

const privacy = layout({
  title: 'Privacy | Brett Approved',
  description: 'What Brett Approved collects: nothing.',
  canonical: `${SITE}/privacy.html`,
  body: page('Privacy', `
<p>This site has no accounts, no forms and no tracking cookies. There are no analytics or advertising scripts, and fonts and images are served from this site, so nothing on these pages loads from a third party.</p>
<p>The site is hosted on GitHub Pages, which may keep standard server logs (such as IP addresses) for security. See GitHub's privacy statement for details.</p>
<p>Links to TikTok and TikTok Shop take you to TikTok, which follows its own privacy policy once you're there.</p>`),
});

const notFound = layout({
  title: 'Not found | Brett Approved',
  description: 'That page does not exist.',
  noindex: true,
  body: page('Nothing <em>here.</em>', '<p>That page doesn\'t exist, but the scores do.</p>'),
});
// 404 is served from any path depth, so make its relative links absolute.
const notFoundAbs = notFound.replace(/(href|src)="(?!https?:|data:|#|\/)(\.\/)?([^"]*)"/g, '$1="/$3"').replace(/url\(fonts\//g, 'url(/fonts/');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', '/disclosure.html', '/privacy.html'].map((u) => `<url><loc>${SITE}${u}</loc><lastmod>${data.showcase_read}</lastmod></url>`).join('\n')}
</urlset>
`;

const outputs = { 'index.html': home, 'disclosure.html': disclosure, 'privacy.html': privacy, '404.html': notFoundAbs, 'sitemap.xml': sitemap };

// ---------------------------------------------------------------- output guards

// No prices, discounts or commission figures may ever reach a page.
const banned = [
  [/\$\s?\d/, 'a $ price'],
  [/\d\s?%/, 'a percentage (discount or commission rate)'],
  [/\b(USD|price[ds]?\s*(at|from)|on sale|% off|discount code|coupon)\b/i, 'price or discount wording'],
];
const guardErrors = [];
for (const [file, html] of Object.entries(outputs)) {
  const text = html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/g, '');
  for (const [re, what] of banned) { const m = text.match(re); if (m) guardErrors.push(`${file}: contains ${what}: "${m[0]}"`); }
  // Every outbound TikTok Shop / Showcase link must be marked sponsored.
  for (const a of html.matchAll(/<a [^>]*href="https:\/\/(shop\.tiktok\.com|www\.tiktok\.com)[^"]*"[^>]*>/g)) {
    const isShop = a[0].includes('shop.tiktok.com') || a[0].includes('class="it"');
    if (isShop && !/rel="sponsored noopener"/.test(a[0])) guardErrors.push(`${file}: shop link without rel="sponsored noopener": ${a[0].slice(0, 120)}`);
  }
}
const rendered = (home.match(/<ul class="items" id="items">([\s\S]*?)<\/ul>/)[1].match(/<li /g) || []).length;
if (rendered !== inStock.length) guardErrors.push(`index.html: grid renders ${rendered} items but ${inStock.length} are in stock`);
if (guardErrors.length) {
  console.error('\n✗ Output guard failed:\n' + guardErrors.map((e) => '  - ' + e).join('\n') + '\n');
  process.exit(1);
}

// ---------------------------------------------------------------- write / check

if (CHECK) {
  const stale = Object.entries(outputs).filter(([f, c]) => !exists(f) || fs.readFileSync(path.join(ROOT, f), 'utf8') !== c).map(([f]) => f);
  if (stale.length) {
    console.error(`✗ Out of date: ${stale.join(', ')}. Run \`node build.mjs\` and commit the result.`);
    process.exit(1);
  }
  console.log(`✓ products.json valid and pages up to date (${products.length} products, ${inStock.length} in stock, ${scored.length} scored).`);
} else {
  for (const [f, c] of Object.entries(outputs)) fs.writeFileSync(path.join(ROOT, f), c);
  const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(1) + ' KB';
  console.log(`✓ Built ${Object.keys(outputs).join(', ')}`);
  console.log(`  ${products.length} products · ${inStock.length} in stock in the grid · ${outOfStock.length} out of stock · ${scored.length} scored`);
  console.log(`  index.html ${kb(home)}`);
}

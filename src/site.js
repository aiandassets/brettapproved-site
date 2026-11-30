(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const swap = (fn) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(fn) : fn());

  // Mood filter for the scored bottles.
  const scored = $('#scored');
  const moodBtns = $$('[data-mood-btn]');
  moodBtns.forEach((b) => b.addEventListener('click', () => swap(() => {
    const m = b.dataset.moodBtn;
    moodBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    scored.dataset.filter = m;
    for (const li of scored.children) li.hidden = !(m === 'all' || li.dataset.mood === m);
  })));

  // Showcase: search + category + show more. Everything is already in the HTML; this only hides.
  const q = $('#q'), list = $('#items'), more = $('#more'), count = $('#count'), empty = $('#empty'), oos = $('#oos'), oosN = $('#oos-n');
  const catBtns = $$('[data-cat-btn]');
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9#]+/g, ' ');
  const index = (li) => { li._s = ' ' + norm([...li.querySelectorAll('.it-cat,.it-n,.it-d,.it-s')].map((e) => e.textContent).join(' ')); return li; };
  const items = [...list.children].map(index);
  const gone = $$('#oos-items>li').map(index);
  const STEP = 24;
  let cat = 'all', limit = STEP;

  function apply() {
    const terms = norm(q.value).split(' ').filter(Boolean);
    const hit = (li) => (cat === 'all' || li.dataset.cat === cat) && terms.every((t) => li._s.includes(t));
    const matches = items.filter(hit);
    const n = matches.length;
    for (const li of items) li.hidden = true;
    matches.forEach((li, i) => { li.hidden = i >= limit; });
    let g = 0;
    for (const li of gone) { const h = hit(li); if (h) g++; li.hidden = !h; }
    oos.hidden = g === 0; oosN.textContent = g;
    const left = n - limit;
    more.hidden = left <= 0;
    more.textContent = `Show ${Math.min(STEP, left)} more · ${left} left`;
    empty.hidden = n > 0;
    const label = cat === 'all' ? '' : ' in ' + catBtns.find((b) => b.dataset.catBtn === cat).firstChild.textContent.trim();
    count.textContent = n ? `${n} ${n === 1 ? 'pick' : 'picks'}${label}${terms.length ? ` matching “${q.value.trim()}”` : ''}` : 'No matches';
    const u = new URL(location.href);
    q.value.trim() ? u.searchParams.set('q', q.value.trim()) : u.searchParams.delete('q');
    cat !== 'all' ? u.searchParams.set('cat', cat) : u.searchParams.delete('cat');
    history.replaceState(null, '', u);
    return matches;
  }
  const setCat = (c) => { cat = c; catBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.catBtn === c))); };
  catBtns.forEach((b) => b.addEventListener('click', () => { setCat(b.dataset.catBtn); limit = STEP; apply(); }));
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { limit = STEP; apply(); }, 80); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { q.value = ''; limit = STEP; apply(); } if (e.key === 'Enter') q.blur(); });
  more.addEventListener('click', () => {
    const next = apply()[limit];
    limit += STEP; apply();
    if (next) next.querySelector('a').focus({ preventScroll: true });
  });

  const p = new URLSearchParams(location.search);
  if (p.get('q')) q.value = p.get('q');
  if (p.get('cat') && catBtns.some((b) => b.dataset.catBtn === p.get('cat'))) setCat(p.get('cat'));
  apply();
  list.classList.add('ready');
  if ((p.get('q') || p.get('cat')) && !location.hash) $('#showcase').scrollIntoView();
})();

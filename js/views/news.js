// News page: the latest headlines about the favourite teams and every competition.
import { get } from '../api.js';
import { html, ic, mount, newsBlock, errorState, skeleton } from '../ui.js';

export async function render(el, _params, ctx) {
  let items = [];
  let filter = 'all';
  const load = async (force = false) => { items = await get('/api/news', { maxAgeMs: 5 * 60_000, force }); };

  mount(el, html`<div class="page-head"><h1>${ic('news')}الأخبار</h1></div>${skeleton(3)}`);
  try {
    await load();
  } catch (err) {
    if (ctx.alive()) mount(el, errorState(err));
    return null;
  }
  if (!ctx.alive()) return null;

  // Filters: the favourite teams, then each group of competitions that has headlines.
  const groupOf = (n) => (n.about?.kind === 'team' ? 'fav' : ctx.league(n.about?.id)?.group || 'other');
  function chips() {
    const present = new Set(items.map(groupOf));
    const list = [['all', 'الكل'], ['fav', 'فرقي المفضلة'], ...ctx.groups.map((g) => [g.id, g.ar])].filter(([k]) => k === 'all' || present.has(k));
    if (!list.some(([k]) => k === filter)) filter = 'all';
    return list.length > 2 ? html`<div class="chips" id="newsChips">${list.map(([k, label]) => html`<button class="chip ${k === filter ? 'on' : ''}" data-f="${k}">${label}</button>`)}</div>` : '';
  }

  function draw() {
    const shown = filter === 'all' ? items : items.filter((n) => groupOf(n) === filter);
    mount(el, html`<div class="page-head"><h1>${ic('news')}الأخبار</h1><span class="sub">آخر العناوين من 365Scores · تفتح في نافذة جديدة</span></div>
      ${chips()}
      ${newsBlock(shown, { about: true })}`);
    el.querySelector('#newsChips')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (b) { filter = b.dataset.f; draw(); }
    });
  }
  draw();

  return {
    async refresh() {
      try { await load(true); if (ctx.alive()) draw(); } catch { /* keep what is shown */ }
    },
  };
}

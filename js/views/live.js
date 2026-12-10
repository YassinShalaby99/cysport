// Live now.
import { get, fmtDay } from '../api.js';
import { html, mount, leagueGroup, matchRow, emptyState, skeleton, errorState, ic } from '../ui.js';

export async function render(el, _params, ctx) {
  mount(el, skeleton(2));
  async function load(force = false) {
    const d = await get('/api/live', { force, maxAgeMs: 5000 });
    if (!ctx.alive()) return;
    mount(el, html`
      <div class="page-head"><h1><span class="dot"></span>مباشر الآن</h1>
        <span class="sub">${d.count ? `${d.count} مباراة جارية · تحديث تلقائي` : 'لا توجد مباريات جارية'}</span></div>
      ${d.count ? d.groups.map((g) => leagueGroup({ ...ctx.league(g.league.id), ...g.league }, g.matches))
        : html`${emptyState('live', 'لا توجد مباريات مباشرة الآن', 'ستظهر هنا تلقائياً عند انطلاق أي مباراة.')}
          ${d.next.length ? html`<div class="page-head" style="margin-top:22px"><h1 style="font-size:18px">${ic('clock')}المباريات القادمة</h1></div>
          <section class="group">${d.next.map((m) => matchRow(m, { showLeague: true, showDate: true, league: ctx.league(m.leagueId) }))}</section>` : ''}`}`);
  }
  try { await load(); } catch (err) { mount(el, errorState(err)); return null; }
  const t = setInterval(() => load(true).catch(() => {}), 20_000);
  return { refresh: () => load(true).catch(() => {}), destroy: () => clearInterval(t) };
}

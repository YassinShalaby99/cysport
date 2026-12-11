// Live now.
import { get, fmtDay } from '../api.js';
import { html, mount, leagueGroup, matchRow, emptyState, skeleton, errorState, ic } from '../ui.js';

export async function render(el, _params, ctx) {
  mount(el, skeleton(2));
  async function load(force = false) {
    const d = await get('/api/live', { force, maxAgeMs: 5000 });
    if (!ctx.alive()) return;
    const allLive = d.groups.flatMap((g) => g.matches);
    const impLive = allLive.filter((m) => m.importance).sort((a, b) => b.importance.score - a.importance.score);
    const impNext = d.importantNext || [];
    mount(el, html`
      <div class="page-head"><h1><span class="dot"></span>مباشر الآن</h1>
        <span class="sub">${d.count ? `${d.count} مباراة جارية · تحديث تلقائي` : 'لا توجد مباريات جارية'}</span></div>
      ${d.count ? html`
        ${impLive.length ? html`<section class="group spotlight" style="--lg:var(--live)">
          <div class="group-head">${ic('bolt')}<div class="t">أهم المباريات المباشرة<small>القمم والبطولات الكبرى وفرقك المفضلة</small></div></div>
          ${impLive.map((m) => matchRow(m, { showLeague: true, showBadge: true, league: ctx.league(m.leagueId) }))}
        </section>` : ''}
        ${d.groups.map((g) => leagueGroup({ ...ctx.league(g.league.id), ...g.league }, g.matches))}`
        : html`${emptyState('live', 'لا توجد مباريات مباشرة الآن', 'ستظهر هنا تلقائياً عند انطلاق أي مباراة، مع متابعة فورية وبث المنصات الرسمية.')}
          ${impNext.length ? html`<div class="page-head" style="margin-top:22px"><h2 style="font-size:18px;margin:0;display:flex;align-items:center;gap:8px">${ic('bolt')}أهم المباريات القادمة</h2></div>
          <section class="group spotlight" style="--lg:var(--accent)">${impNext.map((m) => matchRow(m, { showLeague: true, showDate: true, showBadge: true, league: ctx.league(m.leagueId) }))}</section>` : ''}
          ${d.next.length ? html`<div class="page-head" style="margin-top:22px"><h2 style="font-size:18px;margin:0;display:flex;align-items:center;gap:8px">${ic('clock')}أقرب المباريات انطلاقاً</h2></div>
          <section class="group">${d.next.map((m) => matchRow(m, { showLeague: true, showDate: true, league: ctx.league(m.leagueId) }))}</section>` : ''}`}`);
  }
  try { await load(); } catch (err) { if (ctx.alive()) mount(el, errorState(err)); return null; }
  const t = setInterval(() => load(true).catch(() => {}), 20_000);
  return { refresh: () => load(true).catch(() => {}), destroy: () => clearInterval(t) };
}

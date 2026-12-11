// Favorite teams: each team's live/next match and last result.
import { get } from '../api.js';
import { html, ic, img, mount, matchRow, emptyState, skeleton, toast } from '../ui.js';
import { favList, toggleFav } from '../prefs.js';
import { STANDALONE } from '../runtime.js';

export async function render(el, _params, ctx) {
  async function draw(force = false) {
    const favs = favList();
    if (!favs.length) {
      mount(el, html`<div class="page-head"><h1>${ic('star')}المفضلة</h1></div>
        ${emptyState('star', 'لم تضف أي فريق بعد', 'افتح صفحة أي فريق واضغط "أضف للمفضلة" لترى مبارياته هنا وفي أعلى صفحة المباريات.',
          html`<a class="btn primary" href="#/search">${ic('search')}تصفح الفرق</a>`)}`);
      return;
    }
    if (!el.querySelector('.fav-team')) mount(el, skeleton(2));
    const data = await Promise.all(favs.map((t) => get(`/api/team/${t.id}`, { force, maxAgeMs: 30_000 }).catch(() => null)));
    if (!ctx.alive()) return;
    const opts = (m) => ({ showDate: true, showLeague: true, league: ctx.league(m.leagueId) });
    mount(el, html`<div class="page-head"><h1>${ic('star')}المفضلة</h1><span class="sub">${favs.length} فريق${STANDALONE ? '' : html` · <a href="#/settings">${ic('bell')}التنبيهات</a>`}</span></div>
      ${favs.map((f, i) => {
        const d = data[i];
        const team = d?.team || f;
        const next = d?.matches.find((m) => m.status === 'live' || m.status === 'suspended') || d?.matches.find((m) => m.status === 'scheduled');
        const last = d ? [...d.matches].reverse().find((m) => m.status === 'finished') : null;
        return html`<section class="group fav-team">
          <div class="group-head">${img(team.logo, team.name)}<div class="t">${team.name}<small>${d ? d.leagues.map((l) => l.ar).join(' · ') : ''}</small></div>
            <div class="links"><a class="keep" href="#/team/${team.id}">الصفحة</a><a class="keep" href="#" data-unfav="${team.id}">إزالة</a></div></div>
          ${next ? matchRow(next, opts(next)) : ''}
          ${last ? matchRow(last, opts(last)) : ''}
          ${!next && !last ? html`<p class="side-foot" style="padding:12px 16px">لا توجد مباريات مسجلة.</p>` : ''}
        </section>`;
      })}`);
    el.querySelectorAll('[data-unfav]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const f = favs.find((x) => String(x.id) === a.dataset.unfav);
      if (!f) return;
      toggleFav(f);
      toast(`تمت إزالة ${f.name}`);
      draw();
    }));
  }
  await draw();
  return { refresh: () => draw(true) };
}

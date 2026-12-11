// All competitions, one section per group.
import { get } from '../api.js';
import { html, ic, img, mount, skeleton, errorState } from '../ui.js';

const GROUP_ICON = { leagues: 'table', continental: 'trophy', cups: 'trophy', national: 'flag' };

export async function render(el, _params, ctx) {
  mount(el, skeleton(2));
  let leagues; let groups;
  try {
    [leagues, groups] = await Promise.all([get('/api/leagues', { maxAgeMs: 30_000 }), get('/api/groups', { maxAgeMs: 3600_000 })]);
  } catch (err) { if (ctx.alive()) mount(el, errorState(err)); return null; }
  if (!ctx.alive()) return null;
  const total = leagues.reduce((s, l) => s + l.count, 0);
  const card = (l) => html`<a class="league-card ${l.count ? '' : 'empty'}" href="#/league/${l.id}" style="--lg:${l.accent}">
    ${img(l.logo, l.ar)}
    <span class="t"><b>${l.ar}</b><small>${l.en}</small><em>${l.count ? `${l.count} مباراة` : 'لم تُعلن المباريات بعد'} · ${l.country}</em></span>
    <span class="code">${l.code || ''}</span>
    ${l.live ? html`<span class="lv"><span class="dot"></span>${l.live} مباشر</span>` : ''}
  </a>`;
  mount(el, html`
    <div class="page-head"><h1>البطولات</h1><span class="sub">${leagues.length} بطولة · ${total} مباراة هذا الموسم</span></div>
    ${groups.map((g) => {
      const list = leagues.filter((l) => l.group === g.id);
      return list.length ? html`<section class="league-section">
        <div class="sec-title">${ic(GROUP_ICON[g.id] || 'trophy')}${g.ar} <span class="muted">(${list.length})</span></div>
        <div class="league-grid">${list.map(card)}</div>
      </section>` : '';
    })}`);
  return null;
}

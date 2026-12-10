// Search teams, leagues and players; with an empty query, browse every team by league.
import { get } from '../api.js';
import { html, ic, img, mount, emptyState, skeleton } from '../ui.js';
import { isFav } from '../prefs.js';

const teamItem = (t, ctx) => html`<a class="team-item" href="#/team/${t.id}">${img(t.logo, t.name)}
  <span><b>${t.name}</b><small>${t.leagues.map((l) => (typeof l === 'object' ? l.ar : ctx.league(l).ar)).join(' · ')}</small></span>
  ${isFav(t.id) ? html`<span class="star">${ic('star')}</span>` : ''}</a>`;

const playerItem = (p) => html`<a class="team-item pitem" href="#/player/${p.id}">${img(p.photo, p.name)}
  <span><b>${p.name}</b><small>${[p.club?.name, p.age ? `${p.age} سنة` : null].filter(Boolean).join(' · ')}</small></span></a>`;

export async function render(el, params, ctx) {
  mount(el, html`<div class="page-head"><h1>${ic('search')}بحث</h1><span class="sub">فرق وبطولات ولاعبون، بالعربية أو الإنجليزية</span></div>
    <div class="search-box">${ic('search')}<input id="q" type="search" placeholder="اسم فريق أو بطولة أو لاعب… مثال: الأهلي، ريال، صلاح" autocomplete="off" value="${params.q || ''}"></div>
    <div id="results"></div>`);
  const input = el.querySelector('#q');
  const out = el.querySelector('#results');
  let allTeams = null;
  let seq = 0;

  async function browse() {
    if (!allTeams) {
      mount(out, skeleton(2));
      try { allTeams = await get('/api/teams', { maxAgeMs: 300_000 }); } catch { allTeams = []; }
    }
    if (!ctx.alive() || input.value.trim()) return;
    const byLeague = new Map();
    for (const t of allTeams) {
      const l = t.leagues[0];
      if (!byLeague.has(l)) byLeague.set(l, []);
      byLeague.get(l).push(t);
    }
    mount(out, html`${[...byLeague.entries()].map(([l, ts]) => html`<div class="sec-title">${img(ctx.league(l).logo, '', '')}${ctx.league(l).ar} <span class="muted">(${ts.length})</span></div>
      <div class="team-list">${ts.map((t) => teamItem(t, ctx))}</div>`)}`);
  }

  async function run() {
    const q = input.value.trim();
    history.replaceState(null, '', q ? `#/search/${encodeURIComponent(q)}` : '#/search');
    if (!q) return browse();
    const my = ++seq;
    const askPlayers = q.length >= 2;
    // Players come from the data source and may be slow: start now, show teams first.
    const players = askPlayers
      ? get(`/api/search/players?q=${encodeURIComponent(q)}`, { maxAgeMs: 300_000 }).catch(() => [])
      : Promise.resolve([]);
    const r = await get(`/api/search?q=${encodeURIComponent(q)}`, { maxAgeMs: 30_000 }).catch(() => null);
    if (my !== seq || !ctx.alive()) return;
    const hasLocal = Boolean(r && (r.teams.length || r.leagues.length));
    mount(out, html`
      ${r?.leagues.length ? html`<div class="sec-title">${ic('trophy')}البطولات</div><div class="league-grid">${r.leagues.map((l) => html`<a class="league-card" href="#/league/${l.id}" style="--lg:${l.accent}">${img(l.logo, l.ar)}<span class="t"><b>${l.ar}</b><small>${l.en}</small></span></a>`)}</div>` : ''}
      ${r?.teams.length ? html`<div class="sec-title">${ic('shirt')}الفرق (${r.teams.length})</div><div class="team-list">${r.teams.map((t) => teamItem(t, ctx))}</div>` : ''}
      <div id="players">${askPlayers ? html`<p class="side-foot searching">${ic('users')}جارٍ البحث عن لاعبين…</p>` : ''}</div>`);
    const ps = await players;
    if (my !== seq || !ctx.alive()) return;
    if (ps.length) {
      mount(out.querySelector('#players'), html`<div class="sec-title">${ic('users')}اللاعبون (${ps.length})</div><div class="team-list">${ps.map(playerItem)}</div>`);
    } else if (!hasLocal) {
      mount(out, emptyState('search', 'لا توجد نتائج', `لم نجد فرقاً أو بطولات أو لاعبين تطابق "${q}".`));
    } else {
      mount(out.querySelector('#players'), '');
    }
  }

  let timer;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  input.focus();
  run();
  return { destroy: () => clearTimeout(timer) };
}

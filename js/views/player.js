// Player page: profile, this season's stats per competition, recent games, career.
// A coach gets the same page: their team's results instead of stats, their appointments and titles.
import { get, fmtDay, MONTHS } from '../api.js';
import { html, ic, img, mount, matchRow, emptyState, errorState, skeleton, newsBlock, formPills, scrollActiveTab } from '../ui.js';
import { ratingClass } from '../pitch.js';

const TABS = [['stats', 'الإحصائيات', 'chart'], ['matches', 'المباريات', 'calendar'], ['career', 'المسيرة', 'trophy'], ['news', 'الأخبار', 'news']];

/** "2022-07-01" → "يوليو 2022". */
const monthYear = (iso) => {
  const [y, m] = String(iso || '').split('-').map(Number);
  return y && m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : '';
};

export async function render(el, params, ctx) {
  let tab = params.tab;
  let d;
  mount(el, skeleton(3));
  try {
    d = await get(`/api/player/${params.id}`, { maxAgeMs: 60_000 });
  } catch (err) {
    if (!ctx.alive()) return null;
    mount(el, /not found/.test(err.message)
      ? emptyState('users', 'اللاعب غير موجود', 'ربما تغيّر رقمه في مصدر البيانات.', html`<a class="btn" href="#/search">ابحث عن لاعب</a>`)
      : errorState(err));
    return null;
  }
  if (!ctx.alive()) return null;

  let p = d.player;
  ctx.setTitle(p.name);
  // No season stats (always so for a coach): no stats tab.
  const tabs = () => TABS.filter(([k]) => k !== 'stats' || d.player.seasons.length);
  const leagueOf = (id) => (ctx.leagueById.has(id) ? ctx.league(id) : null);

  // ---------- hero ----------
  function heroHtml() {
    const next = d.next;
    const team = (t) => (t ? html`<a href="#/team/${t.id}">${img(t.logo, t.name)}${t.name}</a>` : '');
    return html`<section class="tm-hero pl-hero">
      <div class="pl-photo">${img(p.photo, p.name)}${p.number != null ? html`<span class="no">${p.number}</span>` : ''}</div>
      <div class="pl-id">
        <h1>${p.name}</h1>
        <p>${(p.coach ? ['المدير الفني', p.club?.name, p.age ? `${p.age} سنة` : null]
          : [p.role, p.position !== p.role ? p.position : null, p.age ? `${p.age} سنة` : null]).filter(Boolean).join(' · ')}</p>
        <div class="leagues">${team(p.club)}${p.national && p.national.id !== p.club?.id ? team(p.national) : ''}</div>
      </div>
      ${next ? html`<a class="pl-next" href="#/match/${next.id}">
        <span class="lbl">${ic(next.status === 'live' ? 'live' : 'clock')}${next.status === 'live' ? (p.coach ? 'فريقه يلعب الآن' : 'يلعب الآن') : 'المباراة القادمة'}</span>
        <b>${next.home.name} × ${next.away.name}</b>
        <small>${fmtDay(next.start)}${leagueOf(next.leagueId) ? ` · ${leagueOf(next.leagueId).ar}` : ''}</small>
      </a>` : ''}
    </section>`;
  }

  // ---------- stats ----------
  function statsPane() {
    if (!p.seasons.length) return emptyState('chart', 'لا توجد إحصائيات لهذا الموسم', 'تظهر هنا أرقام اللاعب في كل بطولة بعد مشاركته.');
    return html`${p.seasons.map((s) => {
      const top = s.stats.filter((x) => x.top);
      const more = s.stats.filter((x) => !x.top);
      const known = ctx.leagueById.has(s.competition.id);
      const head = html`${img(s.competition.logo, s.competition.name)}<span>${known ? ctx.league(s.competition.id).ar : s.competition.name}</span>`;
      return html`<section class="card-block season">
        <h3>${known ? html`<a href="#/league/${s.competition.id}">${head}</a>` : head}</h3>
        <div class="tiles">${top.map((x) => html`<div class="tile"><b><span class="ltr">${x.value}</span>${x.note ? html`<small>(${x.note})</small>` : ''}</b><span>${x.name}</span></div>`)}</div>
        ${more.length ? html`<details class="more"><summary>${ic('list')}كل الأرقام (${more.length})</summary>
          <dl>${more.map((x) => html`<div><dt>${x.name}</dt><dd><span class="ltr">${x.value}</span>${x.note ? html` <small>(${x.note})</small>` : ''}</dd></div>`)}</dl></details>` : ''}
      </section>`;
    })}`;
  }

  // ---------- matches ----------
  function gameStats(g) {
    if (!g.played) return html`<div class="pg-stats out">${ic('x')}لم يشارك</div>`;
    const bits = [];
    if (g.minutes != null) bits.push(html`<span>${ic('clock')}<b class="ltr">${g.minutes}'</b></span>`);
    if (g.goals) bits.push(html`<span title="أهداف"><i class="pe goal"></i><b>${g.goals}</b></span>`);
    if (g.assists) bits.push(html`<span title="صناعة"><i class="pe as">A</i><b>${g.assists}</b></span>`);
    if (g.saves) bits.push(html`<span title="تصدى لركلة جزاء">${ic('shirt')}تصدى لجزاء <b>${g.saves}</b></span>`);
    if (g.yellow) bits.push(html`<span title="بطاقة صفراء"><i class="pe yc"></i></span>`);
    if (g.red) bits.push(html`<span title="بطاقة حمراء"><i class="pe rc"></i></span>`);
    return html`<div class="pg-stats">${bits}${g.rating != null ? html`<b class="rt ${ratingClass(g.rating)}" title="التقييم">${g.rating.toFixed(1)}</b>` : ''}</div>`;
  }

  /** W, D or L for the coach's team; '-' before the end. */
  function resultOf(g) {
    if (g.status !== 'finished' || !g.winner) return '-';
    if (g.winner === 'draw') return 'D';
    return (g.winner === 'home') === (g.home.id === g.teamId) ? 'W' : 'L';
  }

  function coachMatchesPane() {
    const done = d.games.map((g) => ({ g, r: resultOf(g) })).filter((x) => x.r !== '-');
    const n = (r) => done.filter((x) => x.r === r).length;
    const goals = (mine) => done.reduce((s, { g }) => s + ((g.home.id === g.teamId) === mine ? g.homeScore || 0 : g.awayScore || 0), 0);
    const label = { W: 'فوز', D: 'تعادل', L: 'خسارة' };
    return html`
      ${d.next ? html`<div class="next-card"><div class="lbl">${ic('clock')}${d.next.status === 'live' ? 'مباشر الآن' : 'المباراة القادمة'}</div>
        <section class="group">${matchRow(d.next, { showDate: true, showLeague: Boolean(leagueOf(d.next.leagueId)), league: leagueOf(d.next.leagueId) })}</section></div>` : ''}
      ${d.games.length ? html`
        <div class="summary">
          <div class="stat-card acc"><b>${n('W')}</b><span>فوز</span></div>
          <div class="stat-card"><b>${n('D')}</b><span>تعادل</span></div>
          <div class="stat-card live"><b>${n('L')}</b><span>خسارة</span></div>
          <div class="stat-card"><b class="ltr">${goals(true)}:${goals(false)}</b><span>الأهداف (له:عليه)</span></div>
        </div>
        <div class="sec-title">${ic('list')}آخر ${d.games.length} مباراة لفريقه</div>
        <section class="group pgames">${d.games.map((g) => {
          const r = resultOf(g);
          return html`<div class="pg">${matchRow(g, { showDate: true, showLeague: Boolean(leagueOf(g.leagueId)), league: leagueOf(g.leagueId) })}
            ${r !== '-' ? html`<div class="pg-stats">${formPills([r])}<span>${label[r]}</span></div>` : ''}</div>`;
        })}</section>`
        : emptyState('calendar', 'لا توجد مباريات مسجلة', '')}`;
  }

  function matchesPane() {
    if (p.coach) return coachMatchesPane();
    const played = d.games.filter((g) => g.played);
    const sum = (k) => played.reduce((s, g) => s + (g[k] || 0), 0);
    const rated = played.filter((g) => g.rating != null);
    const avg = rated.length ? (rated.reduce((s, g) => s + g.rating, 0) / rated.length).toFixed(1) : '—';
    return html`
      ${d.next ? html`<div class="next-card"><div class="lbl">${ic('clock')}${d.next.status === 'live' ? 'مباشر الآن' : 'المباراة القادمة'}</div>
        <section class="group">${matchRow(d.next, { showDate: true, showLeague: Boolean(leagueOf(d.next.leagueId)), league: leagueOf(d.next.leagueId) })}</section></div>` : ''}
      ${d.games.length ? html`
        <div class="summary">
          <div class="stat-card"><b>${played.length}</b><span>مباراة لعبها</span></div>
          <div class="stat-card acc"><b>${sum('goals')}</b><span>هدف</span></div>
          <div class="stat-card"><b>${sum('assists')}</b><span>صناعة</span></div>
          <div class="stat-card"><b>${avg}</b><span>متوسط التقييم</span></div>
        </div>
        <div class="sec-title">${ic('list')}آخر ${d.games.length} مباراة لفرقه</div>
        <section class="group pgames">${d.games.map((g) => html`<div class="pg ${g.played ? '' : 'dnp'}">
          ${matchRow(g, { showDate: true, showLeague: Boolean(leagueOf(g.leagueId)), league: leagueOf(g.leagueId) })}${gameStats(g)}
        </div>`)}</section>`
        : emptyState('calendar', 'لا توجد مباريات مسجلة', '')}`;
  }

  // ---------- career ----------
  function careerPane() {
    const info = [
      ...p.details.map((x) => [x.label === 'الطول' ? 'chart' : x.label === 'تاريخ الميلاد' ? 'calendar' : 'info', x.label, x.label === 'الطول' ? `${x.value} م` : x.value]),
      p.nationality ? ['flag', 'الجنسية', p.nationality] : null,
      p.number != null ? ['shirt', 'الرقم', String(p.number)] : null,
      p.contractUntil ? ['clock', 'العقد حتى', monthYear(p.contractUntil)] : null,
      p.national?.statsText ? ['users', `مع ${p.national.name}`, p.national.statsText] : null,
    ].filter(Boolean);
    return html`
      ${p.bio ? html`<p class="pl-bio">${p.bio}</p>` : ''}
      ${info.length ? html`<div class="info-grid">${info.map(([i, k, v]) => html`<div class="info"><span class="k">${ic(i)}${k}</span><span class="v">${v}</span></div>`)}</div>` : ''}
      ${p.transfers.length ? html`<div class="card-block"><h3>${ic('swap')}${p.coach ? 'المسيرة' : 'الانتقالات'}</h3>
        <ol class="xfers">${p.transfers.map((t) => html`<li class="${t.active ? 'now' : ''}">
          <span class="when">${monthYear(t.date)}</span>
          <a href="#/team/${t.team.id}">${img(t.team.logo, t.team.name)}<b>${t.team.name}</b></a>
          <span class="muted">${t.type || ''}${t.price ? html` · <span class="ltr">${t.price}</span>` : ''}${t.active ? ' · الحالي' : ''}</span>
        </li>`)}</ol></div>` : ''}
      ${p.trophies.map((c) => html`<div class="card-block"><h3>${ic('trophy')}الألقاب · ${c.name} <small class="muted">${c.items.reduce((s, t) => s + t.count, 0)} لقب</small></h3>
        <div class="trophies">${c.items.map((t) => html`<div class="trophy">${img(t.logo, t.name)}<span>${t.name}${t.wins?.length
          ? html`<small>${t.wins.map((w) => `${w.season || ''} ${w.team.name}`.trim()).join(' · ')}</small>` : ''}</span><b class="ltr">×${t.count}</b></div>`)}</div></div>`)}
      ${!info.length && !p.transfers.length && !p.trophies.length ? emptyState('trophy', p.coach ? 'لا توجد بيانات عن مسيرة المدرب' : 'لا توجد بيانات عن مسيرة اللاعب', '') : ''}`;
  }

  // ---------- news ----------
  let news = null;
  const newsPane = () => (news ? newsBlock(news) : skeleton(1));

  const PANES = { stats: statsPane, matches: matchesPane, career: careerPane, news: newsPane };
  const pick = (t) => (tabs().some(([k]) => k === t) ? t : tabs()[0][0]);
  tab = pick(tab);
  const tabsHtml = () => html`<nav class="tabs" id="ptabs">${tabs().map(([k, label, i]) => html`<a href="#/player/${p.id}/${k}" class="${k === tab ? 'on' : ''}">${ic(i)}<span>${label}</span></a>`)}</nav>`;

  /** Draw the current tab; the news loads the first time it's shown. */
  function fill() {
    mount(el.querySelector('#pbody'), PANES[tab]());
    if (tab === 'news' && !news) {
      get(`/api/news?player=${p.id}`, { maxAgeMs: 5 * 60_000 }).catch(() => []).then((list) => {
        news = list;
        if (ctx.alive() && tab === 'news') fill();
      });
    }
  }
  function drawAll() {
    mount(el, html`${heroHtml()}${tabsHtml()}<div id="pbody" class="pane"></div>`);
    scrollActiveTab(el);
    fill();
  }
  drawAll();

  return {
    update(next) {
      tab = pick(next.tab);
      el.querySelectorAll('#ptabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href').endsWith(`/${tab}`)));
      scrollActiveTab(el);
      fill();
    },
    async refresh() {
      try { d = await get(`/api/player/${params.id}`, { force: true }); p = d.player; if (ctx.alive()) drawAll(); } catch { /* keep */ }
    },
  };
}

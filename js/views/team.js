// Team page: next match, fixtures, results, standings, squad.
import { get } from '../api.js';
import { html, ic, img, mount, matchRow, emptyState, errorState, skeleton, toast, formPills, newsBlock, scrollActiveTab } from '../ui.js';
import { isFav, toggleFav } from '../prefs.js';
import { standingsTable } from '../tables.js';
import { STANDALONE } from '../runtime.js';

const TABS = [['fixtures', 'المباريات القادمة', 'calendar'], ['results', 'النتائج', 'list'], ['table', 'الترتيب', 'table'], ['squad', 'اللاعبون', 'users'], ['news', 'الأخبار', 'news']];

export async function render(el, params, ctx) {
  let tab = params.tab || 'fixtures';
  let d;
  mount(el, skeleton(3));
  try {
    d = await get(`/api/team/${params.id}`, { maxAgeMs: 30_000 });
  } catch (err) {
    if (ctx.alive()) mount(el, /not found/.test(err.message) ? emptyState('shirt', 'الفريق غير موجود', '', html`<a class="btn" href="#/search">ابحث عن فريق</a>`) : errorState(err));
    return null;
  }
  if (!ctx.alive()) return null;

  let t = d.team;
  ctx.setTitle(t.name);
  const upcoming = () => d.matches.filter((m) => m.status === 'scheduled' || m.status === 'live' || m.status === 'suspended');
  const results = () => d.matches.filter((m) => m.status === 'finished' || m.status === 'postponed' || m.status === 'cancelled').reverse();
  const opts = (m) => ({ showDate: true, showLeague: true, league: ctx.league(m.leagueId) });
  // Competitions with a standings table: the domestic league first, then the app's competition order.
  const order = (l) => { const i = ctx.leagues.findIndex((x) => x.id === l.id); return (l.group === 'leagues' ? 0 : 100) + (i < 0 ? 99 : i); };
  const tableLeagues = d.leagues.filter((l) => l.table).sort((a, b) => order(a) - order(b));
  const tabs = TABS.filter(([k]) => k !== 'table' || tableLeagues.length);
  const pick = (x) => (tabs.some(([k]) => k === x) ? x : 'fixtures');
  tab = pick(tab);
  let standings = null; // [{ league, tables }] once loaded

  function heroHtml() {
    const fav = isFav(t.id);
    const live = d.matches.find((m) => m.status === 'live');
    return html`<section class="tm-hero" style="--tc:${t.color || 'var(--accent)'}">
      ${img(t.logo, t.name)}
      <div>
        <h1>${t.name}</h1>
        <div class="leagues">${d.leagues.map((l) => html`<a href="#/league/${l.id}">${img(l.logo)}${l.ar}</a>`)}</div>
      </div>
      <div class="act">
        <button class="btn fav ${fav ? 'on' : ''}" id="favBtn">${ic('star')}${fav ? 'في المفضلة' : 'أضف للمفضلة'}</button>
        ${d.form.length ? html`<div title="آخر 5 مباريات">${formPills(d.form.map((f) => f.result))}</div>` : ''}
        ${live ? html`<a class="st live" href="#/match/${live.id}"><span class="dot"></span>يلعب الآن</a>` : ''}
      </div>
    </section>`;
  }

  function fixturesPane() {
    const list = upcoming();
    if (!list.length) return emptyState('calendar', 'لا توجد مباريات قادمة مسجلة', 'سيظهر جدول المباريات فور إعلانه.');
    const [next, ...rest] = list;
    return html`<div class="next-card"><div class="lbl">${ic('clock')}${next.status === 'live' ? 'مباشر الآن' : 'المباراة القادمة'}</div>
        <section class="group">${matchRow(next, opts(next))}</section></div>
      ${rest.length ? html`<div class="sec-title">${ic('calendar')}باقي المباريات (${rest.length})</div>
        <section class="group">${rest.map((m) => matchRow(m, opts(m)))}</section>` : ''}`;
  }

  function resultsPane() {
    const list = results();
    if (!list.length) return emptyState('list', 'لا توجد نتائج بعد هذا الموسم', '');
    const w = list.filter((m) => m.status === 'finished' && (m.home.id === t.id ? m.winner === 'home' : m.winner === 'away')).length;
    const dr = list.filter((m) => m.status === 'finished' && m.winner === 'draw').length;
    const l = list.filter((m) => m.status === 'finished' && (m.home.id === t.id ? m.winner === 'away' : m.winner === 'home')).length;
    const gf = list.reduce((s, m) => s + (m.home.id === t.id ? m.homeScore || 0 : m.awayScore || 0), 0);
    const ga = list.reduce((s, m) => s + (m.home.id === t.id ? m.awayScore || 0 : m.homeScore || 0), 0);
    return html`<div class="summary">
        <div class="stat-card acc"><b>${w}</b><span>فوز</span></div>
        <div class="stat-card"><b>${dr}</b><span>تعادل</span></div>
        <div class="stat-card live"><b>${l}</b><span>خسارة</span></div>
        <div class="stat-card"><b class="ltr">${gf}:${ga}</b><span>الأهداف (له:عليه)</span></div>
      </div>
      <section class="group">${list.map((m) => matchRow(m, opts(m)))}</section>`;
  }

  function squadPane() {
    const sq = d.squad;
    if (!sq || !sq.groups.length) return emptyState('users', 'قائمة اللاعبين غير متاحة', '');
    return html`${sq.coach ? html`<div class="sec-title">${ic('whistle')}المدرب</div>
        <div class="squad-grid"><a class="sq-card" href="#/player/${sq.coach.id}">${img(sq.coach.photo, sq.coach.name, 'ph')}<div><b>${sq.coach.name}</b><small>المدير الفني</small></div></a></div>` : ''}
      ${sq.groups.map((g) => html`<div class="sec-title">${ic('shirt')}${g.title} <span class="muted">(${g.players.length})</span></div>
        <div class="squad-grid">${g.players.map((p) => html`<a class="sq-card" href="#/player/${p.id}">${img(p.photo, p.name, 'ph')}
          <div><b>${p.name}</b><small>${p.role || ''}${p.age ? ` · ${p.age} سنة` : ''}</small></div>${p.number != null ? html`<span class="no">${p.number}</span>` : ''}</a>`)}</div>`)}`;
  }

  // ----- standings: the group that holds this team, in each competition with a table -----
  async function loadStandings(force = false) {
    standings = await Promise.all(tableLeagues.map((l) => get(`/api/league/${l.id}/standings`, { maxAgeMs: 60_000, force })
      .then((s) => ({ league: l, tables: s.tables.filter((x) => x.rows.some((r) => r.team.id === t.id)) }))
      .catch(() => ({ league: l, tables: [] }))));
  }

  function tablePane() {
    if (!standings) return skeleton(2);
    const shown = standings.filter((s) => s.tables.length);
    if (!shown.length) return emptyState('table', 'لا يظهر الفريق في جداول الترتيب الآن', 'قد تكون البطولة في الأدوار الإقصائية، أو تعذر تحميل الجدول.');
    return html`${shown.map((s) => html`<div class="sec-title">${img(s.league.logo, s.league.ar)}${ctx.league(s.league.id).ar || s.league.ar}
        <a class="sec-link" href="#/league/${s.league.id}/table">الترتيب الكامل ${ic('chevL')}</a></div>
      ${s.tables.map((x) => standingsTable(x, { highlight: [t.id] }))}`)}`;
  }

  let news = null;
  const newsPane = () => (news ? newsBlock(news) : skeleton(1));

  const PANES = { fixtures: fixturesPane, results: resultsPane, table: tablePane, squad: squadPane, news: newsPane };
  const tabsHtml = () => html`<nav class="tabs" id="ttabs">${tabs.map(([k, label, i]) => html`<a href="#/team/${t.id}/${k}" class="${k === tab ? 'on' : ''}">${ic(i)}<span>${label}</span></a>`)}</nav>`;

  /** Draw the current tab; the standings load the first time they're shown. */
  function drawPane() {
    const body = el.querySelector('#tbody');
    mount(body, (PANES[tab] || fixturesPane)());
    if (tab === 'table' && !standings) {
      loadStandings().then(() => { if (ctx.alive() && tab === 'table') mount(el.querySelector('#tbody'), tablePane()); });
    }
    if (tab === 'news' && !news) {
      get(`/api/news?team=${t.id}`, { maxAgeMs: 5 * 60_000 }).catch(() => []).then((list) => {
        news = list;
        if (ctx.alive() && tab === 'news') mount(el.querySelector('#tbody'), newsPane());
      });
    }
  }

  function drawAll() {
    mount(el, html`${heroHtml()}${tabsHtml()}<div id="tbody" class="pane"></div>`);
    scrollActiveTab(el);
    drawPane();
    el.querySelector('#favBtn').addEventListener('click', () => {
      const on = toggleFav(t);
      toast(on ? (STANDALONE ? `تمت إضافة ${t.name} للمفضلة` : `تمت إضافة ${t.name} للمفضلة، وستصلك تنبيهات مبارياته`) : `تمت إزالة ${t.name} من المفضلة`);
      drawAll();
    });
  }
  drawAll();

  return {
    update(p) {
      tab = pick(p.tab || 'fixtures');
      el.querySelectorAll('#ttabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href').endsWith(`/${tab}`)));
      scrollActiveTab(el);
      drawPane();
    },
    async refresh() {
      try {
        d = await get(`/api/team/${params.id}`, { force: true });
        t = d.team;
        if (tab === 'table') await loadStandings(true); else standings = null;
        if (ctx.alive()) drawAll();
      } catch { /* keep */ }
    },
  };
}

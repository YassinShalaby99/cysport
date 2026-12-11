// League page: matches by round, knockout bracket, standings, scorers.
import { get, fmtDay, dayKey } from '../api.js';
import { html, ic, img, mount, matchRow, emptyState, errorState, skeleton, playerLink, newsBlock, scrollActiveTab } from '../ui.js';
import { standingsTable } from '../tables.js';
import { bracketView, scrollToCurrent } from '../bracket.js';

const TABS = [['matches', 'المباريات', 'calendar'], ['bracket', 'الأدوار الإقصائية', 'bracket'], ['table', 'الترتيب', 'table'], ['scorers', 'الهدافون', 'goal'], ['news', 'الأخبار', 'news']];

export async function render(el, params, ctx) {
  const id = params.id;
  let tab = params.tab || 'matches';
  let matchesData = null; let standings = null; let stats = null;
  let roundKey = null; let statCat = null;
  const errs = {};
  const lg = () => ({ ...ctx.league(id), ...(matchesData?.league || {}) });

  mount(el, skeleton(3));
  // The bracket loads alongside: its tab appears once the feed says the competition has one.
  let bracket = null;
  const loadBracket = (force = false) => get(`/api/league/${id}/bracket`, { maxAgeMs: 60_000, force })
    .then((b) => { bracket = b; }).catch(() => {});
  const bracketP = loadBracket();
  try {
    matchesData = await get(`/api/league/${id}/matches`, { maxAgeMs: 30_000 });
  } catch (err) { if (ctx.alive()) mount(el, errorState(err)); return null; }
  if (tab === 'bracket') await bracketP;
  if (!ctx.alive()) return null;
  roundKey = matchesData.current;
  ctx.setTitle(lg().ar);
  // Knockout cups have no standings: no table tab for them. No bracket in the feed: no bracket tab.
  const tabList = () => TABS.filter(([k]) => (k !== 'table' || lg().table !== false) && (k !== 'bracket' || bracket?.stages?.length));
  let tabs = tabList();
  const pick = (t) => (tabs.some(([k]) => k === t) ? t : 'matches');
  tab = pick(tab);

  function heroHtml() {
    const all = matchesData.rounds.flatMap((r) => r.matches);
    const played = all.filter((m) => m.status === 'finished').length;
    const live = all.filter((m) => m.status === 'live').length;
    const goals = all.reduce((s, m) => s + (m.status === 'finished' ? (m.homeScore || 0) + (m.awayScore || 0) : 0), 0);
    const L = lg();
    return html`<section class="lg-hero" style="--lg:${L.accent || 'var(--accent)'}">
      ${img(L.logo, L.ar)}
      <div><h1>${L.ar}</h1><p>${L.en}${L.country ? ` · ${L.country}` : ''}${all.length ? ` · موسم ${seasonLabel(all)}` : ''}</p></div>
      <div class="lg-stats">
        <div><b>${all.length}</b><span>مباراة</span></div>
        <div><b>${played}</b><span>انتهت</span></div>
        <div><b>${played ? (goals / played).toFixed(2) : '0'}</b><span>هدف/مباراة</span></div>
        ${live ? html`<div><b style="color:var(--live)">${live}</b><span>مباشر</span></div>` : ''}
      </div>
    </section>`;
  }

  function seasonLabel(all) {
    if (!all.length) return '';
    const a = new Date(all[0].start).getFullYear();
    const b = new Date(all[all.length - 1].start).getFullYear();
    return a === b ? `${a}` : `${a}/${String(b).slice(2)}`;
  }

  const tabsHtml = () => html`<nav class="tabs" id="ltabs">${tabs.map(([k, label, i]) => html`<a href="#/league/${id}/${k}" class="${k === tab ? 'on' : ''}">${ic(i)}<span>${label}</span></a>`)}</nav>`;

  // ----- matches -----
  function matchesPane() {
    const rounds = matchesData.rounds;
    if (!rounds.length) return emptyState('calendar', 'لا توجد مباريات', 'لم يُنشر جدول هذا الموسم بعد.');
    const idx = Math.max(0, rounds.findIndex((r) => r.key === roundKey));
    const r = rounds[idx];
    const byDay = new Map();
    for (const m of r.matches) {
      const k = dayKey(new Date(m.start));
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(m);
    }
    return html`<div class="round-nav">
        <button class="icon-btn" data-step="-1" ${idx === 0 ? 'disabled' : ''} aria-label="الجولة السابقة">${ic('chevR')}</button>
        <select id="roundSel" aria-label="اختر الجولة">${rounds.map((x) => html`<option value="${x.key}" ${x.key === r.key ? 'selected' : ''}>${x.label}${x.key === matchesData.current ? ' (الحالية)' : ''}</option>`)}</select>
        <button class="icon-btn" data-step="1" ${idx === rounds.length - 1 ? 'disabled' : ''} aria-label="الجولة التالية">${ic('chevL')}</button>
      </div>
      ${[...byDay.entries()].map(([k, ms]) => html`<section class="group">
        <div class="group-head">${ic('calendar')}<div class="t">${fmtDay(ms[0].start)}<small>${ms.length} مباراة</small></div></div>
        ${ms.map((m) => matchRow(m))}
      </section>`)}`;
  }

  // ----- bracket -----
  function bracketPane() {
    if (!bracket?.stages?.length) return emptyState('bracket', 'لا توجد أدوار إقصائية بعد', '');
    return bracketView(bracket);
  }

  // ----- table -----
  async function ensureStandings() {
    if (standings || errs.table) return;
    try { standings = await get(`/api/league/${id}/standings`, { maxAgeMs: 60_000 }); } catch { errs.table = true; }
  }
  function tablePane() {
    if (errs.table) return emptyState('table', 'الترتيب غير متاح الآن', 'تعذر تحميل جدول الترتيب، حاول بعد قليل.');
    if (!standings) return skeleton(1);
    if (!standings.tables.length) return emptyState('table', 'لا يوجد جدول ترتيب', '');
    return html`${standings.tables.map((t) => standingsTable(t))}`;
  }

  // ----- scorers -----
  async function ensureStats() {
    if (stats || errs.stats) return;
    try { stats = await get(`/api/league/${id}/stats`, { maxAgeMs: 300_000 }); } catch { errs.stats = true; }
  }
  function scorersPane() {
    if (errs.stats) return emptyState('goal', 'الإحصائيات غير متاحة الآن', '');
    if (!stats) return skeleton(1);
    const cats = [...stats.players.map((c) => ({ ...c, kind: 'p' })), ...stats.teams.map((c) => ({ ...c, kind: 't' }))];
    if (!cats.length) return emptyState('goal', 'لا توجد إحصائيات بعد', '');
    const cur = cats.find((c) => `${c.kind}${c.id}` === statCat) || cats[0];
    statCat = `${cur.kind}${cur.id}`;
    return html`<div class="chips scorer-tabs" id="catChips">${cats.map((c) => html`<button class="chip ${`${c.kind}${c.id}` === statCat ? 'on' : ''}" data-cat="${c.kind}${c.id}">${c.kind === 't' ? ic('shirt') : ''}${c.name}</button>`)}</div>
      <div class="leaders">${cur.rows.map((r, i) => (cur.kind === 'p'
        ? html`<div class="leader"><span class="rk">${i + 1}</span>${playerLink(r.player.id, img(r.player.photo, r.player.name, 'ph'))}
            <span class="who"><b>${playerLink(r.player.id, r.player.name)}</b><small><a href="#/team/${r.team.id}" style="display:inline-flex;gap:6px;align-items:center">${img(r.team.logo)}${r.team.name}</a>${r.player.position ? html`<span class="pos"> · ${r.player.position}</span>` : ''}</small></span>
            <span class="val">${r.value}${r.secondary ? html`<small>${r.secondary}</small>` : ''}</span></div>`
        : html`<a class="leader" href="#/team/${r.team.id}"><span class="rk">${i + 1}</span>${img(r.team.logo, r.team.name, 'ph')}
            <span class="who"><b>${r.team.name}</b></span><span class="val">${r.value}</span></a>`))}</div>`;
  }

  // ----- news -----
  let news = null;
  async function ensureNews() {
    if (news) return;
    try { news = await get(`/api/news?league=${id}`, { maxAgeMs: 5 * 60_000 }); } catch { news = []; }
  }
  const newsPane = () => (news ? newsBlock(news) : skeleton(1));

  const PANES = { matches: matchesPane, bracket: bracketPane, table: tablePane, scorers: scorersPane, news: newsPane };

  async function drawBody() {
    const want = tab;
    const body = el.querySelector('#lbody');
    if (want === 'table') { if (!standings) mount(body, skeleton(1)); await ensureStandings(); }
    if (want === 'scorers') { if (!stats) mount(body, skeleton(1)); await ensureStats(); }
    if (want === 'news') { if (!news) mount(body, skeleton(1)); await ensureNews(); }
    if (!ctx.alive() || tab !== want) return;
    mount(body, (PANES[want] || matchesPane)());
    if (want === 'bracket') scrollToCurrent(body);
    wire();
  }

  function wire() {
    const sel = el.querySelector('#roundSel');
    if (sel) {
      sel.addEventListener('change', () => { roundKey = sel.value; drawBody(); });
      el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
        const rounds = matchesData.rounds;
        const i = rounds.findIndex((r) => r.key === roundKey) + Number(b.dataset.step);
        if (rounds[i]) { roundKey = rounds[i].key; drawBody(); }
      }));
    }
    el.querySelector('#catChips')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (b) { statCat = b.dataset.cat; drawBody(); }
    });
  }

  mount(el, html`${heroHtml()}${tabsHtml()}<div id="lbody" class="pane"></div>`);
  scrollActiveTab(el);
  await drawBody();
  bracketP.then(() => {
    if (!ctx.alive() || tabList().length === tabs.length) return;
    tabs = tabList();
    el.querySelector('#ltabs').outerHTML = String(tabsHtml());
    scrollActiveTab(el);
  });

  return {
    update(p) {
      tab = pick(p.tab || 'matches');
      el.querySelectorAll('#ltabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href').endsWith(`/${tab}`)));
      scrollActiveTab(el);
      drawBody();
    },
    async refresh() {
      try {
        matchesData = await get(`/api/league/${id}/matches`, { force: true });
        if (tab === 'bracket') await loadBracket(true);
        standings = null; errs.table = false;
        if (!ctx.alive()) return;
        const hero = el.querySelector('.lg-hero');
        if (hero) hero.outerHTML = String(heroHtml());
        if (tab !== 'scorers' && tab !== 'news') drawBody();
      } catch { /* keep current */ }
    },
  };
}

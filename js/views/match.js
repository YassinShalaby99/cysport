// Match page: hero + tabs (details, events, lineups, stats, h2h, table).
import { get, fmtTime, fmtDay, pad } from '../api.js';
import { html, ic, img, mount, matchRow, emptyState, errorState, skeleton, toast, formPills, statusBadge, playerLink, newsList, scrollActiveTab } from '../ui.js';
import { isFav, toggleFav } from '../prefs.js';
import { STANDALONE } from '../runtime.js';
import { pitch, squadLists, kitColors } from '../pitch.js';
import { standingsTable } from '../tables.js';
import { highlightsBlock, openPlayer } from '../highlights.js';
import { watchBlock, wireWatchBlock } from '../broadcast.js';
import { liveTrackerCard, wireLiveTracker, shotTrackerBlock, wireShotTracker } from '../tracker.js';

const TABS = [
  ['summary', 'التفاصيل', 'info'],
  ['events', 'الأحداث', 'list'],
  ['lineups', 'التشكيل', 'shirt'],
  ['stats', 'الإحصائيات', 'chart'],
  ['h2h', 'المواجهات', 'swap'],
  ['table', 'الترتيب', 'table'],
];

const EVENT_AR = {
  Woodwork: 'ارتطام بالقائم', Substitution: 'تبديل', 'Penalty missed': 'ركلة جزاء ضائعة', 'Missed Penalty': 'ركلة جزاء ضائعة',
  VAR: 'تقنية الفيديو', 'Goal Disallowed': 'هدف ملغي', 'Penalty Awarded': 'احتساب ركلة جزاء',
};

function bigCountdown(iso) {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0 || ms > 7 * 24 * 3600_000) return null;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${d ? `${d} يوم · ` : ''}${pad(h)}:${pad(m)}:${pad(sec)}`;
}

/** Score read from the team's point of view: own goals on the right. */
function ownScore(x) {
  const [h, a] = x.score.split('-').map(Number);
  const mine = x.home ? h : a;
  const theirs = x.home ? a : h;
  return `${theirs} - ${mine}`;
}

function goalsList(d, side) {
  const evs = d.events.filter((e) => e.side === side && (e.kind === 'goal' || e.kind === 'red'));
  if (!evs.length) return '';
  return html`<ul class="scorers">${evs.map((e) => html`<li>${e.kind === 'red' ? html`<i class="card rc"></i>` : ic('ball')}
    <span>${playerLink(e.athleteId, e.player || '—')}</span><b class="ltr">${e.minute}</b>${e.own ? html`<small>(عكسي)</small>` : ''}${e.penalty ? html`<small>(جزاء)</small>` : ''}</li>`)}</ul>`;
}

export async function render(el, params, ctx) {
  let d = null;
  let tab = params.tab;
  let standings = null;
  let standingsErr = false;
  let hasYtKey = false;

  mount(el, skeleton(3));
  const load = async (force = false) => { d = await get(`/api/match/${params.id}`, { force, maxAgeMs: 8000 }); };
  try {
    const [prefsInfo] = await Promise.all([
      get('/api/prefs', { maxAgeMs: 60_000 }).catch(() => null),
      load(),
    ]);
    hasYtKey = Boolean(prefsInfo?.youtube?.set);
    if (ctx.alive()) ctx.setTitle(`${d.home.name} × ${d.away.name}`);
  } catch (err) {
    if (ctx.alive()) mount(el, /not found/.test(err.message) ? emptyState('ball', 'المباراة غير موجودة', 'ربما تم حذفها أو تغيير رقمها.', html`<a class="btn" href="#/">العودة للمباريات</a>`) : errorState(err));
    return null;
  }
  if (!ctx.alive()) return null;

  const defaultTab = () => (d.status === 'scheduled' || d.status === 'postponed' || (!d.events.length && !d.stats.length) ? 'summary' : 'events');
  const league = () => ({ ...ctx.league(d.leagueId), ...(d.league || {}) });
  const visibleTabs = () => TABS.filter(([k]) => k !== 'table' || league().table !== false);
  const pickTab = (t) => (visibleTabs().some(([k]) => k === t) ? t : defaultTab());
  tab = pickTab(tab);

  // ---------- hero ----------
  function hero() {
    const lg = league();
    const kit = kitColors(d.home, d.away);
    const scored = d.homeScore !== null && ['live', 'finished', 'suspended'].includes(d.status);
    const teamBlock = (t, side) => html`<div class="h-team ${side}">
      <a href="#/team/${t.id}">${img(t.logo, t.name, 'h-logo')}</a>
      <a class="h-name" href="#/team/${t.id}">${t.name}</a>
      <button class="fav-btn ${isFav(t.id) ? 'on' : ''}" data-fav="${side}" title="${isFav(t.id) ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}">${ic('star')}</button>
      ${goalsList(d, side)}
    </div>`;
    const cd = d.status === 'scheduled' ? bigCountdown(d.start) : null;
    return html`<section class="hero" style="--hc:${kit.home.bg};--ac:${kit.away.bg}">
      <div class="h-top">
        <a href="#/league/${lg.id}" class="h-league">${img(lg.logo, lg.ar)}<span>${lg.ar}${d.roundLabel ? html` · <small>${d.roundLabel}</small>` : ''}</span></a>
        <span class="h-date">${ic('calendar')}${fmtDay(d.start)} · <span class="ltr">${fmtTime(d.start)}</span></span>
      </div>
      <div class="h-main">
        ${teamBlock(d.home, 'home')}
        <div class="h-mid">
          ${scored ? html`<div class="h-score ltr"><span>${d.awayScore}</span><i>-</i><span>${d.homeScore}</span></div>`
            : html`<div class="h-kick ltr">${fmtTime(d.start)}</div>`}
          ${statusBadge(d)}
          ${d.pens ? html`<div class="h-sub">ركلات الترجيح <span class="ltr">${d.pens.away} - ${d.pens.home}</span></div>` : ''}
          ${d.agg ? html`<div class="h-sub">مجموع المباراتين <span class="ltr">${d.agg.away} - ${d.agg.home}</span></div>` : ''}
          ${d.ht && d.status !== 'scheduled' ? html`<div class="h-sub">الشوط الأول <span class="ltr">${d.ht.away} - ${d.ht.home}</span></div>` : ''}
          ${cd ? html`<div class="h-count" id="countdown">${cd}</div>` : ''}
        </div>
        ${teamBlock(d.away, 'away')}
      </div>
      <div class="h-info">
        ${d.channels.length ? html`<span class="ch">${ic('tv')}${d.channels.join(' · ')}</span>` : ''}
        ${d.venue ? html`<span>${ic('stadium')}${d.venue}</span>` : ''}
        ${d.officials.length ? html`<span>${ic('whistle')}${d.officials[0]}</span>` : ''}
        <button class="share" id="share">${ic('refresh')}<span>تحديث</span></button>
      </div>
      ${d.winDescription && d.status === 'finished' ? html`<div class="h-desc">${d.winDescription}</div>` : ''}
    </section>`;
  }

  // ---------- tabs ----------
  const has = {
    summary: true,
    events: d.events.length > 0,
    lineups: Boolean(d.lineups),
    stats: d.stats.length > 0 || (d.shots?.length > 0),
    h2h: d.h2h.length > 0 || d.form.home.length > 0,
    table: true,
  };
  function tabsBar() {
    return html`<nav class="tabs" id="tabs">${visibleTabs().map(([k, label, i]) => html`<a href="#/match/${d.id}/${k}" class="${k === tab ? 'on' : ''} ${has[k] ? '' : 'na'}">${ic(i)}<span>${label}</span></a>`)}</nav>`;
  }

  // ---------- panes ----------
  function summaryPane() {
    const lg = league();
    const info = [
      ['trophy', 'البطولة', html`<a href="#/league/${lg.id}">${lg.ar}</a>`],
      ['flag', 'الجولة', d.roundLabel || '—'],
      ['calendar', 'الموعد', html`${fmtDay(d.start)} · <span class="ltr">${fmtTime(d.start)}</span>`],
      ['stadium', 'الملعب', d.venue ? `${d.venue}${d.venueCapacity ? ` · ${Number(d.venueCapacity).toLocaleString('en')} متفرج` : ''}` : '—'],
      ['whistle', 'الحكم', d.officials.length ? d.officials.join('، ') : '—'],
      ['tv', 'القنوات الناقلة', d.channels.length ? html`<span class="chips-inline">${d.channels.map((c) => html`<span class="tvchip">${c}</span>`)}</span>` : 'غير معلنة'],
    ];
    if (d.ht && d.status !== 'scheduled') info.push(['clock', 'نتيجة الشوط الأول', html`${d.home.name} <span class="ltr">${d.ht.away} - ${d.ht.home}</span> ${d.away.name}`]);
    if (d.playTime) info.push(['clock', 'وقت اللعب الفعلي', d.playTime.replace(/^.*?-\s*#?/, '')]);
    const p = d.prediction;
    return html`
      <div class="info-grid">${info.map(([i, k, v]) => html`<div class="info"><span class="k">${ic(i)}${k}</span><span class="v">${v}</span></div>`)}</div>
      ${p && p.options.length === 3 ? html`<div class="card-block">
        <h3>${ic('vote')}${p.title || 'توقعات الجماهير'} <small class="muted">${p.total.toLocaleString('en')} صوت</small></h3>
        <div class="pred-bar"><span style="flex:${p.options[0].pct || 1}" class="ph">${p.options[0].pct}%</span><span style="flex:${p.options[1].pct || 1}" class="pd">${p.options[1].pct}%</span><span style="flex:${p.options[2].pct || 1}" class="pa">${p.options[2].pct}%</span></div>
        <div class="pred-legend"><span><i class="ph"></i>${p.options[0].name}</span><span><i class="pd"></i>${p.options[1].name}</span><span><i class="pa"></i>${p.options[2].name}</span></div>
      </div>` : ''}
      ${formBlock()}
      ${d.topPerformers.length ? html`<div class="card-block"><h3>${ic('bolt')}أفضل اللاعبين</h3>
        ${d.topPerformers.map((c) => html`<div class="perf"><div class="perf-cat">${c.name}</div><div class="perf-row">
          ${[c.home, c.away].map((pl) => (pl ? html`<div class="perf-pl">${playerLink(pl.id, img(pl.photo, pl.name, 'ph'))}<div><b>${playerLink(pl.id, pl.name)}</b><small>${pl.position || ''}</small>
            <div class="perf-stats">${pl.stats.map((s) => html`<span>${s.name}: <b>${s.value}</b></span>`)}</div></div></div>` : html`<div></div>`))}
        </div></div>`)}
      </div>` : ''}
      ${news?.length ? html`<div class="card-block"><h3>${ic('news')}أخبار المباراة</h3>${newsList(news)}</div>` : ''}`;
  }

  // Headlines about the game: loaded once, shown under the summary when there are any.
  let news = null;
  function ensureNews() {
    if (news) return;
    news = [];
    get(`/api/news?match=${d.id}`, { maxAgeMs: 5 * 60_000 }).then((list) => {
      news = list;
      if (list.length && ctx.alive() && tab === 'summary') drawBody();
    }).catch(() => {});
  }

  function formBlock() {
    if (!d.form.home.length && !d.form.away.length) return '';
    const col = (t, f) => html`<div class="form-col"><h4>${img(t.logo)}${t.name} ${formPills(f.map((x) => x.result))}</h4>
      <ul class="form-list">${[...f].reverse().map((x) => html`<li><a href="#/match/${x.id}"><i class="f-${x.result}"></i>
        <span class="muted">${fmtDay(x.start)}</span><span>${x.home ? 'ضد' : 'في ضيافة'} ${x.opponent.name}</span><b class="ltr">${ownScore(x)}</b></a></li>`)}</ul></div>`;
    return html`<div class="card-block"><h3>${ic('chart')}آخر النتائج</h3><div class="form-cols">${col(d.home, d.form.home)}${col(d.away, d.form.away)}</div></div>`;
  }

  function eventsPane() {
    if (!d.events.length) {
      return d.status === 'scheduled' ? emptyState('clock', 'لم تبدأ المباراة بعد', 'ستظهر الأهداف والبطاقات والتبديلات هنا مباشرة.')
        : emptyState('list', 'لا توجد أحداث متاحة', 'لم يتم توفير أحداث هذه المباراة من المصدر.');
    }
    const rows = [];
    const evs = [...d.events].sort((a, b) => b.time - a.time);
    if (d.status === 'finished') rows.push(html`<div class="tl-mark">${ic('flag')}نهاية المباراة <b class="ltr">${d.awayScore} - ${d.homeScore}</b></div>`);
    let htDone = false;
    for (const e of evs) {
      if (!htDone && e.time <= 45.99 && evs.some((x) => x.time > 45.99) && d.ht) {
        rows.push(html`<div class="tl-mark">${ic('clock')}الاستراحة <b class="ltr">${d.ht.away} - ${d.ht.home}</b></div>`);
        htDone = true;
      }
      rows.push(eventRow(e));
    }
    rows.push(html`<div class="tl-mark">${ic('whistle')}بداية المباراة</div>`);
    return html`<div class="timeline">${rows}</div>`;
  }

  function eventRow(e) {
    let iconHtml; let title; let sub = '';
    switch (e.kind) {
      case 'goal':
        iconHtml = html`<span class="ev-ic goal ${e.own ? 'own' : ''}">${ic('ball')}</span>`;
        title = e.own ? 'هدف عكسي' : e.penalty ? 'هدف من ركلة جزاء' : 'هدف';
        sub = e.assist ? html`صناعة: ${playerLink(e.assistAthleteId, e.assist)}` : '';
        break;
      case 'yellow': iconHtml = html`<span class="ev-ic"><i class="card yc"></i></span>`; title = 'بطاقة صفراء'; break;
      case 'red': iconHtml = html`<span class="ev-ic"><i class="card rc"></i></span>`; title = e.label || 'بطاقة حمراء'; break;
      case 'sub':
        iconHtml = html`<span class="ev-ic sub">${ic('swap')}</span>`;
        title = 'تبديل';
        sub = e.playerOut ? html`خروج: ${playerLink(e.playerOutAthleteId, e.playerOut)}` : '';
        break;
      case 'miss': iconHtml = html`<span class="ev-ic miss">${ic('x')}</span>`; title = EVENT_AR[e.label] || e.label || 'فرصة ضائعة'; break;
      case 'var': iconHtml = html`<span class="ev-ic var">VAR</span>`; title = EVENT_AR[e.label] || e.label; break;
      default: iconHtml = html`<span class="ev-ic other">${ic('flag')}</span>`; title = EVENT_AR[e.label] || e.label;
    }
    const who = e.kind === 'sub' ? e.playerIn : e.player;
    const extraDetail = e.detail && ((e.kind === 'goal' && !e.own && !e.penalty && e.detail !== 'هدف ميداني')
      || ((e.kind === 'var' || e.kind === 'other') && e.detail !== title && e.detail !== e.label));
    const subtitle = [
      who ? title : '',
      sub,
      extraDetail ? (EVENT_AR[e.detail] || e.detail) : '',
    ].filter(Boolean);
    const content = html`<div class="ev-card">${iconHtml}<div><b>${who ? playerLink(e.athleteId, who) : title}</b>
      ${subtitle.length ? html`<small>${subtitle.map((part, idx) => (idx ? html` · ${part}` : part))}</small>` : ''}</div></div>`;
    return html`<div class="tl-row ${e.kind === 'goal' ? 'is-goal' : ''}">
      <div class="tl-side home">${e.side === 'home' ? content : ''}</div>
      <div class="tl-min ltr">${e.minute}</div>
      <div class="tl-side away">${e.side === 'away' ? content : ''}</div>
    </div>`;
  }

  function lineupsPane() {
    if (!d.lineups) return emptyState('shirt', 'التشكيل غير متوفر بعد', d.status === 'scheduled' ? 'يُعلن التشكيل عادة قبل المباراة بساعة.' : 'لم يتوفر تشكيل هذه المباراة من المصدر.');
    const confirmed = d.lineups.home?.confirmed || d.lineups.away?.confirmed;
    return html`
      ${!confirmed ? html`<div class="notice">${ic('info')}التشكيل المتوقع — لم يُعلن التشكيل الرسمي بعد.</div>` : ''}
      ${pitch(d.lineups, d.home, d.away)}
      ${squadLists(d.lineups, d.home, d.away)}`;
  }

  function statsPane() {
    if (!d.stats.length && !d.shots?.length) return emptyState('chart', 'الإحصائيات غير متوفرة', d.status === 'scheduled' ? 'تظهر الإحصائيات بعد انطلاق المباراة.' : 'لم تتوفر إحصائيات هذه المباراة من المصدر.');
    const kit = kitColors(d.home, d.away);
    const numv = (v) => parseFloat(String(v ?? '').match(/\d+(?:\.\d+)?/)?.[0] || '0') || 0;
    const poss = d.stats.find((s) => s.id === 10);
    const cats = new Map();
    for (const s of d.stats) {
      if (s.id === 10) continue;
      const c = s.category || 'عام';
      if (!cats.has(c)) cats.set(c, []);
      cats.get(c).push(s);
    }
    const row = (s) => {
      const h = numv(s.home); const a = numv(s.away);
      const tot = h + a || 1;
      const hasPct = s.homePct != null && s.awayPct != null;
      const hp = hasPct ? s.homePct : h / tot;
      const ap = hasPct ? s.awayPct : a / tot;
      const hLead = hasPct ? hp > ap : h > a;
      const aLead = hasPct ? ap > hp : a > h;
      return html`<div class="st-row">
        <div class="st-vals"><b class="${hLead ? 'lead' : ''}">${s.home ?? '-'}</b><span>${s.name}</span><b class="${aLead ? 'lead' : ''}">${s.away ?? '-'}</b></div>
        <div class="st-bars"><div class="bar home"><i style="width:${Math.round(hp * 100)}%"></i></div><div class="bar away"><i style="width:${Math.round(ap * 100)}%"></i></div></div>
      </div>`;
    };
    return html`${shotTrackerBlock(d)}
      ${d.stats.length ? html`<div class="stats" style="--hc:${kit.home.bg};--ac:${kit.away.bg}">
        <div class="st-teams">${img(d.home.logo)}<b>${d.home.name}</b><span></span><b>${d.away.name}</b>${img(d.away.logo)}</div>
        ${poss ? html`<div class="poss"><div class="poss-label">الاستحواذ</div><div class="poss-bar"><span style="flex:${numv(poss.home) || 1}" class="h">${poss.home}</span><span style="flex:${numv(poss.away) || 1}" class="a">${poss.away}</span></div></div>` : ''}
        ${[...cats.entries()].map(([c, list]) => html`<div class="st-cat"><h4>${c}</h4>${list.map(row)}</div>`)}
      </div>` : ''}`;
  }

  function h2hPane() {
    const games = d.h2h.filter((m) => m.status === 'finished');
    let hw = 0; let dr = 0; let aw = 0;
    for (const m of games) {
      if (m.homeScore === m.awayScore && !m.pens) { dr++; continue; }
      const winnerId = m.winner === 'home' ? m.home.id : m.winner === 'away' ? m.away.id : null;
      if (winnerId === d.home.id) hw++; else if (winnerId === d.away.id) aw++; else dr++;
    }
    const tot = hw + dr + aw;
    return html`
      ${tot ? html`<div class="card-block h2h-sum">
        <div class="h2h-teams"><div>${img(d.home.logo)}<b>${d.home.name}</b><span class="big">${hw}</span><small>فوز</small></div>
          <div><span class="big muted">${dr}</span><small>تعادل</small></div>
          <div>${img(d.away.logo)}<b>${d.away.name}</b><span class="big">${aw}</span><small>فوز</small></div></div>
        <div class="pred-bar"><span style="flex:${hw || 0.0001}" class="ph"></span><span style="flex:${dr || 0.0001}" class="pd"></span><span style="flex:${aw || 0.0001}" class="pa"></span></div>
        <p class="muted center">آخر ${tot} مواجهات بين الفريقين</p>
      </div>` : ''}
      ${d.h2h.length ? html`<section class="group"><div class="group-head">${ic('swap')}<div class="t">المواجهات المباشرة</div></div>
        ${d.h2h.map((m) => matchRow(m, { showDate: true }))}</section>` : emptyState('swap', 'لا توجد مواجهات سابقة مسجلة', '')}
      ${formBlock()}`;
  }

  function tablePane() {
    if (standingsErr) return emptyState('table', 'الترتيب غير متاح', 'هذه البطولة لا تحتوي جدول ترتيب أو تعذر تحميله.');
    if (!standings) return skeleton(1);
    if (!standings.tables.length) return emptyState('table', 'لا يوجد جدول ترتيب', '');
    const ids = [d.home.id, d.away.id];
    const tables = standings.tables.filter((t) => t.rows.some((r) => ids.includes(r.team.id)));
    return html`${(tables.length ? tables : standings.tables).map((t) => standingsTable(t, { highlight: ids }))}
      <p class="center"><a class="btn" href="#/league/${d.leagueId}/table">الترتيب الكامل ${ic('chevL')}</a></p>`;
  }

  const PANES = { summary: summaryPane, events: eventsPane, lineups: lineupsPane, stats: statsPane, h2h: h2hPane, table: tablePane };

  async function ensureStandings() {
    if (tab !== 'table' || standings || standingsErr) return;
    try {
      standings = await get(`/api/league/${d.leagueId}/standings`, { maxAgeMs: 60_000 });
    } catch { standingsErr = true; }
    if (ctx.alive() && tab === 'table') drawBody();
  }

  function drawBody() {
    const body = el.querySelector('#paneBody');
    if (!body) return;
    mount(body, (PANES[tab] || summaryPane)());
    if (tab === 'stats') wireShotTracker(body, d);
  }

  // Keep playing videos or an open 2D live tracker alive across 15s background score refreshes.
  const playing = () => Boolean(el.querySelector('#hl iframe, #trackerBox iframe'));

  function wireHero() {
    el.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.fav === 'home' ? d.home : d.away;
      const on = toggleFav(t);
      toast(on ? (STANDALONE ? `تمت إضافة ${t.name} للمفضلة` : `تمت إضافة ${t.name} للمفضلة، وستصلك تنبيهات مبارياته`) : `تمت إزالة ${t.name} من المفضلة`);
      b.classList.toggle('on', on);
      b.title = on ? 'إزالة من المفضلة' : 'إضافة للمفضلة';
    }));
    el.querySelector('#share')?.addEventListener('click', () => refresh(true));
  }

  function drawAll() {
    mount(el, html`<div id="matchHero">${hero()}</div>${watchBlock(d, { hasYtKey })}${liveTrackerCard(d)}${highlightsBlock(d)}${tabsBar()}<div id="paneBody" class="pane"></div>`);
    scrollActiveTab(el);
    el.querySelector('.hl-play')?.addEventListener('click', (e) => openPlayer(e.currentTarget));
    wireWatchBlock(el, d);
    wireLiveTracker(el);
    drawBody();
    ensureStandings();
    ensureNews();
    wireHero();
  }

  async function refresh(manual = false) {
    try {
      const before = `${d.status}|${d.homeScore}|${d.awayScore}|${d.events.length}`;
      await load(true);
      if (!ctx.alive()) return;
      has.events = d.events.length > 0; has.lineups = Boolean(d.lineups); has.stats = d.stats.length > 0 || (d.shots?.length > 0); has.h2h = d.h2h.length > 0 || d.form.home.length > 0;
      const after = `${d.status}|${d.homeScore}|${d.awayScore}|${d.events.length}`;
      // While commentary audio, highlights or the 2D pitch is open, update only the hero & active tab
      // so the live score, clock and shot map stay fresh without interrupting playback.
      if (!manual && playing()) {
        const heroWrap = el.querySelector('#matchHero');
        if (heroWrap) { mount(heroWrap, hero()); wireHero(); }
        drawBody();
        if (before !== after && d.homeScore !== null) el.querySelector('.h-score')?.classList.add('flash');
        return;
      }
      const y = window.scrollY;
      drawAll();
      window.scrollTo({ top: y });
      if (manual) toast('تم التحديث');
      else if (before !== after && d.homeScore !== null) el.querySelector('.h-score')?.classList.add('flash');
    } catch {
      if (manual) toast('تعذر التحديث');
    }
  }

  drawAll();

  const timers = [
    setInterval(() => { if (d.status === 'live' || (d.status === 'scheduled' && Date.parse(d.start) - Date.now() < 10 * 60_000)) refresh(); }, 15_000),
    setInterval(() => {
      const c = el.querySelector('#countdown');
      if (c) c.textContent = bigCountdown(d.start) || '';
    }, 1000),
  ];

  return {
    update(p) {
      tab = pickTab(p.tab);
      el.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href').endsWith(`/${tab}`)));
      scrollActiveTab(el);
      drawBody();
      ensureStandings();
    },
    refresh: () => refresh(false),
    destroy: () => timers.forEach(clearInterval),
  };
}

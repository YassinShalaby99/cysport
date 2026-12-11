// Matches by day (home screen).
import { get, dayKey, addDays, dayRange, parseDay, relDay, MONTHS, state } from '../api.js';
import { html, ic, img, mount, leagueGroup, matchRow, emptyState, skeleton, errorState, sig, toast } from '../ui.js';
import { getPrefs, setLeagueFilter, isFav, favList } from '../prefs.js';

export async function render(el, params, ctx) {
  const today = dayKey();
  const validDate = (k) => Boolean(k && /^\d{4}-\d{2}-\d{2}$/.test(k) && dayKey(parseDay(k)) === k);
  const key = validDate(params.date) ? params.date : today;
  const { from, to } = dayRange(key);
  let data = null;
  let calendar = {};
  let liveOnly = false;
  let importantOnly = false;
  let filter = new Set((getPrefs().leagueFilter || []).map(Number));

  mount(el, html`<div id="dateBar"></div><div id="dayBody">${skeleton(3)}</div>`);
  const $ = (s) => el.querySelector(s);

  // ----- date strip -----
  const winFrom = addDays(key, -4);
  const winTo = addDays(key, 8);
  function renderDates() {
    const days = [];
    for (let i = -4; i <= 8; i++) days.push(addDays(key, i));
    mount($('#dateBar'), html`<div class="datebar">
      <div class="days" id="days">
        ${days.map((k) => {
          const d = parseDay(k);
          const c = calendar[k];
          return html`<a class="day ${k === key ? 'on' : ''} ${k === today ? 'today' : ''}" href="${k === today ? '#/' : `#/day/${k}`}" data-k="${k}">
            ${c?.live ? html`<span class="live-mark"><span class="dot"></span></span>` : ''}
            <b>${relDay(k)}</b><span>${d.getDate()} ${MONTHS[d.getMonth()]}</span>
            <span class="cnt ${c?.total ? '' : 'zero'}">${c?.total || 0}</span>
          </a>`;
        })}
      </div>
      <label class="cal-btn" title="اختر تاريخاً">${ic('calendar')}<input type="date" id="pick" value="${key}" aria-label="اختر تاريخاً"></label>
    </div>`);
    const on = $('#days .day.on');
    if (on) {
      const strip = $('#days');
      // Center the selected day (RTL-safe: work from bounding boxes, not scrollLeft math).
      const delta = (on.getBoundingClientRect().left + on.offsetWidth / 2) - (strip.getBoundingClientRect().left + strip.clientWidth / 2);
      strip.scrollLeft += delta;
    }
    $('#pick').addEventListener('change', (e) => {
      if (e.target.value) location.hash = e.target.value === today ? '#/' : `#/day/${e.target.value}`;
    });
    // A click anywhere on the button opens the calendar (desktop browsers open it only from their own small icon).
    $('#pick').addEventListener('click', (e) => {
      try { e.target.showPicker(); } catch { /* already open, or not supported */ }
    });
  }

  async function loadCalendar() {
    const a = dayRange(winFrom).from;
    const b = dayRange(winTo).to;
    try {
      const c = await get(`/api/calendar?from=${a}&to=${b}&offset=${new Date().getTimezoneOffset()}`, { maxAgeMs: 60_000 });
      calendar = c.days;
    } catch { /* counts are optional */ }
    if (ctx.alive()) renderDates();
  }

  // ----- list -----
  function nearestDayWithGames(dir) {
    const keys = Object.keys(calendar).filter((k) => calendar[k].total && (dir > 0 ? k > key : k < key)).sort();
    return dir > 0 ? keys[0] : keys[keys.length - 1];
  }

  function renderList(flashChanges = false) {
    const before = new Map([...el.querySelectorAll('.match[data-id]')].map((a) => [a.dataset.id, a.dataset.sig]));
    const groups = data.groups;
    const all = groups.flatMap((g) => g.matches);
    const counts = Object.fromEntries(groups.map((g) => [g.league.id, g.matches.length]));
    const liveN = all.filter((m) => m.status === 'live').length;
    if (!liveN && liveOnly) liveOnly = false;
    const impAll = all.filter((m) => m.importance);
    if (!impAll.length && importantOnly) importantOnly = false;
    const doneN = all.filter((m) => m.status === 'finished').length;
    const upN = all.filter((m) => m.status === 'scheduled').length;
    const keep = (m) => (!filter.size || filter.has(m.leagueId)) && (!liveOnly || m.status === 'live') && (!importantOnly || Boolean(m.importance));
    const shown = groups.map((g) => ({ ...g, matches: g.matches.filter(keep) })).filter((g) => g.matches.length);
    const favMatches = all.filter((m) => keep(m) && (isFav(m.home.id) || isFav(m.away.id)));
    const favIds = new Set(favMatches.map((m) => m.id));
    // Spotlight the top important clashes of the day when browsing all matches on a busy day.
    const spotlight = !filter.size && !importantOnly && !liveOnly && all.length >= 6
      ? [...impAll].filter((m) => !favIds.has(m.id)).sort((a, b) => b.importance.score - a.importance.score).slice(0, 5)
      : [];
    const chipLeagues = ctx.leagues.filter((l) => counts[l.id] || filter.has(l.id));
    const d = parseDay(key);

    const body = html`
      ${state.stale ? html`<div class="notice">${ic('wifiOff')}مصدر البيانات غير متاح حالياً — تعرض آخر نسخة محفوظة.</div>` : ''}
      <div class="page-head">
        <h1>${key === today ? 'مباريات اليوم' : `مباريات ${relDay(key)}`}
          <span class="sub">${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}</span></h1>
        <span class="sub">${all.length} مباراة${liveN ? ` · ${liveN} مباشر` : ''}${doneN ? ` · ${doneN} انتهت` : ''}${upN ? ` · ${upN} لم تبدأ` : ''}</span>
      </div>
      ${all.length ? html`<div class="toolbar">
        <div class="chips" id="chips">
          <button class="chip ${filter.size || importantOnly ? '' : 'on'}" data-lg="all">الكل <span class="n">${all.length}</span></button>
          ${impAll.length ? html`<button class="chip imp-chip ${importantOnly ? 'on' : ''}" id="impOnly">${ic('bolt')}أهم المباريات<span class="n">${impAll.length}</span></button>` : ''}
          ${chipLeagues.map((l) => html`<button class="chip ${filter.has(l.id) ? 'on' : ''}" data-lg="${l.id}">${img(l.logo)}${l.ar}<span class="n">${counts[l.id] || 0}</span></button>`)}
        </div>
        ${liveN ? html`<button class="toggle ${liveOnly ? 'on' : ''}" id="liveOnly"><span class="dot"></span>مباشر فقط</button>` : ''}
      </div>` : ''}
      ${favMatches.length ? html`<section class="group" style="--lg:var(--gold)">
        <div class="group-head">${ic('star')}<div class="t">فرقي المفضلة<small>مباريات الفرق التي تتابعها</small></div></div>
        ${favMatches.map((m) => matchRow(m, { showLeague: true, league: ctx.league(m.leagueId) }))}
      </section>` : ''}
      ${spotlight.length ? html`<section class="group spotlight" style="--lg:var(--accent)">
        <div class="group-head">${ic('bolt')}<div class="t">أهم مباريات ${key === today ? 'اليوم' : relDay(key)}<small>أبرز المواجهات والقمم</small></div></div>
        ${spotlight.map((m) => matchRow(m, { showLeague: true, showBadge: true, league: ctx.league(m.leagueId) }))}
      </section>` : ''}
      ${shown.map((g) => leagueGroup({ ...ctx.league(g.league.id), ...g.league, accent: ctx.league(g.league.id).accent }, g.matches, { showBadge: importantOnly }))}
      ${!all.length ? emptyState('calendar', 'لا توجد مباريات في هذا اليوم', 'لا تلعب أي من البطولات التي يتابعها CySport في هذا التاريخ.',
        html`<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          ${nearestDayWithGames(-1) ? html`<a class="btn" href="#/day/${nearestDayWithGames(-1)}">${ic('chevR')}السابق: ${relDay(nearestDayWithGames(-1))}</a>` : ''}
          ${nearestDayWithGames(1) ? html`<a class="btn primary" href="#/day/${nearestDayWithGames(1)}">التالي: ${relDay(nearestDayWithGames(1))}${ic('chevL')}</a>` : html`<a class="btn" href="#/day/${addDays(key, 1)}">اليوم التالي${ic('chevL')}</a>`}
        </div>`) : ''}
      ${all.length && !shown.length ? emptyState('list', 'لا توجد مباريات بهذا الفلتر', 'غيّر البطولة المختارة أو ألغِ الفلتر لعرض كل مباريات هذا اليوم.',
        html`<button class="btn primary" id="clearFilter">عرض كل المباريات (${all.length})</button>`) : ''}`;
    mount($('#dayBody'), body);

    if (flashChanges) {
      for (const a of el.querySelectorAll('.match[data-id]')) {
        const old = before.get(a.dataset.id);
        if (old && old !== a.dataset.sig) a.classList.add('flash');
      }
    }

    $('#chips')?.addEventListener('click', (e) => {
      if (e.target.closest('#impOnly')) { importantOnly = !importantOnly; renderList(); return; }
      const b = e.target.closest('[data-lg]');
      if (!b) return;
      if (b.dataset.lg === 'all') { filter.clear(); importantOnly = false; }
      else {
        const id = Number(b.dataset.lg);
        if (filter.has(id)) filter.delete(id); else filter.add(id);
      }
      setLeagueFilter([...filter]);
      renderList();
    });
    $('#liveOnly')?.addEventListener('click', () => { liveOnly = !liveOnly; renderList(); });
    $('#clearFilter')?.addEventListener('click', () => { filter.clear(); liveOnly = false; importantOnly = false; setLeagueFilter([]); renderList(); });
  }

  async function load(force = false) {
    data = await get(`/api/matches?from=${from}&to=${to}`, { force, maxAgeMs: 10_000 });
    if (!ctx.alive()) return;
    renderList(force);
  }

  renderDates();
  loadCalendar();
  try {
    await load();
  } catch (err) {
    if (ctx.alive()) mount($('#dayBody'), errorState(err));
    return null;
  }

  // Countdown labels tick every minute even without new data.
  const tick = setInterval(() => { if (data) renderList(); }, 60_000);

  return {
    refresh: () => load(true).then(loadCalendar).catch(() => toast('تعذر التحديث')),
    destroy: () => clearInterval(tick),
  };
}

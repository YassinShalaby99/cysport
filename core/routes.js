// JSON routes, answered without HTTP: the PC server sends the results over the network and the
// phone app calls them inside the page. No Node imports.
import { LEAGUES, GROUPS, matchImportance } from './leagues.js';
import {
  normDetail, normStandings, normCompStats, normSquad, normMatch, leagueLogo, teamLogo, normPlayer, normPlayerGame, normPlayerSearch,
  normBracket, normNews,
} from './normalize.js';
import { fetchGameRaw, enrichWindow, isExcludedGame } from './sync.js';

const TASHKEEL = /[ً-ْٰـ]/g;

/** Arabic-aware search key: drops diacritics/tatweel and folds letter variants. */
export function normAr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[-_.'’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DAY = 24 * 3600_000;

/**
 * prefs: { favTeams(), setFav(team, on), save(), settings() } or null.
 * prefsExtra(ctx): what the runtime adds to /api/prefs (on the PC: who is asking).
 */
export function createRoutes({
  store, fetchJson, health, live = null, now = () => Date.now(), newsWaitMs = 6000, prefs = null, prefsExtra = async () => ({}),
  build = null, findVideo = null, findLive = null,
}) {
  const leagueById = new Map(LEAGUES.map((l) => [l.id, l]));
  const leagueInfo = (id) => {
    const l = leagueById.get(id);
    return l ? { ...l, logo: leagueLogo(l.id) } : { id, ar: '', en: '', logo: leagueLogo(id) };
  };

  const ok = (data, stale = false) => ({ status: 200, body: { ok: true, stale: Boolean(stale), updatedAt: store.updatedAt, version: store.version, data } });
  const fail = (status, error) => ({ status, body: { ok: false, error } });

  const group = (matches) => {
    const by = new Map();
    for (const m of matches) {
      if (!by.has(m.leagueId)) by.set(m.leagueId, []);
      by.get(m.leagueId).push(m);
    }
    const order = (id) => { const i = LEAGUES.findIndex((l) => l.id === id); return i < 0 ? 99 : i; };
    return [...by.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([id, ms]) => ({ league: leagueInfo(id), matches: ms }));
  };

  const isSuperseded = (m, list) => m.status === 'postponed'
    && list.some((o) => o.id !== m.id && o.status !== 'postponed' && o.home?.id === m.home?.id && o.away?.id === m.away?.id);

  const currentLeagueGames = (id) => {
    const all = store.byLeague(id);
    const cur = store.meta[id]?.season;
    const inSeason = cur != null ? all.filter((m) => m.season == null || m.season === cur) : all;
    return inSeason.filter((m) => !isSuperseded(m, inSeason));
  };

  function teamForm(teamId, beforeIso) {
    return store.byTeam(teamId)
      .filter((m) => m.status === 'finished' && m.homeScore !== null && (!beforeIso || m.start < beforeIso))
      .slice(-5)
      .map((m) => {
        const home = m.home.id === teamId;
        const mine = home ? m.homeScore : m.awayScore;
        const theirs = home ? m.awayScore : m.homeScore;
        let r = mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
        if (r === 'D' && m.pens) r = (home ? m.pens.home > m.pens.away : m.pens.away > m.pens.home) ? 'W' : 'L';
        return { id: m.id, result: r, score: `${m.homeScore}-${m.awayScore}`, opponent: home ? m.away : m.home, home, start: m.start, leagueId: m.leagueId };
      });
  }

  const favIdSet = () => new Set((prefs ? prefs.favTeams() : []).map((t) => t.id));
  const tagImportance = (list) => {
    const favs = favIdSet();
    return list.map((m) => ({ ...m, importance: matchImportance(m, favs) }));
  };

  // ---------- handlers ----------
  async function matches(_p, url) {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return fail(400, 'from and to are required ISO times');
    const leagues = url.searchParams.get('leagues')?.split(',').map(Number).filter(Boolean) || null;
    const near = Math.abs(Date.parse(from) - now()) < 10 * DAY;
    if (near) {
      // Fill in TV channels / stadium for this window, but never make the user wait long.
      await Promise.race([enrichWindow(store, from, to, { fetchJson }).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
    }
    const list = tagImportance(store.between(from, to, leagues));
    return ok({ groups: group(list), count: list.length, live: list.filter((m) => m.status === 'live').length });
  }

  async function liveNow() {
    const favs = favIdSet();
    const list = tagImportance(store.live());
    const t = new Date(now()).toISOString();
    const horizon = new Date(now() + 14 * DAY).toISOString();
    const upcoming = store.all().filter((m) => m.status === 'scheduled' && m.start > t)
      .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    const next = upcoming.slice(0, 8).map((m) => ({ ...m, importance: matchImportance(m, favs) }));
    const importantNext = upcoming
      .filter((m) => m.start <= horizon)
      .map((m) => ({ ...m, importance: matchImportance(m, favs) }))
      .filter((m) => m.importance)
      .sort((a, b) => b.importance.score - a.importance.score || (a.start < b.start ? -1 : 1))
      .slice(0, 8)
      .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    return ok({ groups: group(list), count: list.length, next, importantNext }, !health().ok);
  }

  /** Games per local day (offset = the browser's getTimezoneOffset() in minutes). */
  async function calendar(_p, url) {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const offset = Number(url.searchParams.get('offset') || 0);
    if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return fail(400, 'from and to are required ISO times');
    const days = {};
    for (const m of store.between(from, to)) {
      const key = new Date(Date.parse(m.start) - offset * 60_000).toISOString().slice(0, 10);
      const d = (days[key] ||= { total: 0, live: 0, leagues: {} });
      d.total++;
      if (m.status === 'live') d.live++;
      d.leagues[m.leagueId] = (d.leagues[m.leagueId] || 0) + 1;
    }
    return ok({ days });
  }

  async function leagues() {
    const liveIds = store.live().map((m) => m.leagueId);
    return ok(LEAGUES.map((l) => {
      const games = currentLeagueGames(l.id);
      return {
        ...leagueInfo(l.id),
        season: store.meta[l.id]?.season ?? null,
        count: games.length || (store.meta[l.id]?.count ?? 0),
        syncedAt: store.meta[l.id]?.syncedAt ?? null,
        live: liveIds.filter((x) => x === l.id).length,
      };
    }));
  }

  async function groups() {
    return ok(GROUPS);
  }

  async function match(p) {
    const id = Number(p.id);
    const known = store.get(id);
    let raw = null; let stale = false;
    try {
      const r = await fetchGameRaw(id, known?.status, { fetchJson });
      raw = r.data?.game || null;
      stale = r.stale;
    } catch { /* fall back to the store */ }
    if (!raw) {
      if (!known) return fail(404, 'match not found');
      return ok({
        ...known, events: [], lineups: null, stats: [], h2h: [], officials: [], topPerformers: [], prediction: null,
        league: leagueInfo(known.leagueId), form: { home: teamForm(known.home.id, known.start), away: teamForm(known.away.id, known.start) },
      }, true);
    }
    const base = normMatch(raw);
    const lg = leagueById.get(base.leagueId);
    const curSeason = store.meta[base.leagueId]?.season;
    const sameSeason = curSeason == null || base.season == null || base.season === curSeason;
    // Never pollute the current-season store with a past-season match (e.g. opened from H2H) or an excluded youth game.
    if (known || (lg && sameSeason && !isExcludedGame(base, lg))) {
      store.upsert([{ ...base, detailAt: new Date(now()).toISOString() }]);
    }
    const statTtl = base.status === 'live' ? 10_000 : base.status === 'finished' ? DAY : 10 * 60_000;
    const [st, h2h] = await Promise.allSettled([
      base.status === 'live' || base.status === 'finished' ? fetchJson('/web/game/stats/', { games: id }, { ttlMs: statTtl }) : Promise.resolve(null),
      fetchJson('/web/games/h2h/', { gameId: id }, { ttlMs: 6 * 3600_000 }),
    ]);
    const d = normDetail(raw, st.value?.data || null, h2h.value?.data || null);
    d.league = leagueInfo(d.leagueId);
    d.form = { home: teamForm(d.home.id, d.start), away: teamForm(d.away.id, d.start) };
    // YouTube highlights fallback for a finished game the feed has no video for (when the user added their key).
    if (findVideo && !d.video && d.status === 'finished') {
      let timer;
      const late = new Promise((r) => { timer = setTimeout(() => r(null), 4000); });
      d.video = await Promise.race([findVideo(d), late]).catch(() => null);
      clearTimeout(timer);
    }
    return ok(d, stale);
  }

  /** On-demand official YouTube Live or live Arabic commentary check for a currently live match. */
  async function matchLiveVideo(p, url) {
    const id = Number(p.id);
    const known = store.get(id);
    if (!known) return fail(404, 'match not found');
    const mode = url.searchParams.get('mode') === 'commentary' ? 'commentary' : 'official';
    if (known.status !== 'live') return ok({ video: null, mode, reason: 'not-live' });
    if (!findLive) return ok({ video: null, mode, reason: 'no-key' });
    let timer;
    const late = new Promise((r) => { timer = setTimeout(() => r(null), 6000); });
    const video = await Promise.race([findLive(known, { mode }), late]).catch(() => null);
    clearTimeout(timer);
    return ok({ video: video || null, mode });
  }

  async function standings(p) {
    const id = Number(p.id);
    const hot = store.byLeague(id).some((m) => m.status === 'live');
    try {
      const r = await fetchJson('/web/standings/', { competitions: id }, { ttlMs: hot ? 30_000 : 10 * 60_000 });
      return ok({ league: leagueInfo(id), ...normStandings(r.data) }, r.stale);
    } catch {
      return fail(503, 'standings unavailable');
    }
  }

  async function bracket(p) {
    const id = Number(p.id);
    const games = store.byLeague(id);
    const hot = games.some((m) => m.status === 'live');
    const logos = new Map(games.flatMap((m) => [m.home, m.away]).filter((t) => t?.id).map((t) => [t.id, t.logo]));
    try {
      const r = await fetchJson('/web/brackets/', { competitions: id }, { ttlMs: hot ? 30_000 : 10 * 60_000 });
      return ok({ league: leagueInfo(id), ...normBracket(r.data, (t) => logos.get(t)) }, r.stale);
    } catch {
      return fail(503, 'bracket unavailable');
    }
  }

  async function leagueMatches(p) {
    const id = Number(p.id);
    const list = currentLeagueGames(id);
    const rounds = new Map();
    for (const m of list) {
      const hasNum = m.round != null && m.round > 0;
      const key = hasNum ? `${m.stageNum ?? 0}-${m.round}` : `${m.stageNum ?? 0}-0-${m.stage || ''}`;
      if (!rounds.has(key)) rounds.set(key, { key, stageNum: m.stageNum ?? 0, round: hasNum ? m.round : null, stages: new Set(), matches: [] });
      const r = rounds.get(key);
      if (m.stage) r.stages.add(m.stage);
      r.matches.push(m);
    }
    const sorted = [...rounds.values()]
      .map(({ key, stageNum, round, stages, matches: ms }) => {
        const singleStage = stages.size === 1 ? [...stages][0] : null;
        const label = round != null
          ? (singleStage ? `${singleStage} · الجولة ${round}` : `الجولة ${round}`)
          : (singleStage || ms[0]?.roundLabel || 'مباريات');
        return { key, stageNum, round, label, matches: ms };
      })
      .sort((a, b) => {
        if (a.stageNum !== b.stageNum) return a.stageNum - b.stageNum;
        if (a.round != null && b.round != null && a.round !== b.round) return a.round - b.round;
        return a.matches[0].start < b.matches[0].start ? -1 : a.matches[0].start > b.matches[0].start ? 1 : 0;
      })
      .map(({ key, label, matches: ms }) => ({ key, label, matches: ms }));
    const current = sorted.find((r) => r.matches.some((m) => m.status !== 'finished' && m.status !== 'postponed' && m.status !== 'cancelled'))
      || sorted[sorted.length - 1];
    return ok({ league: leagueInfo(id), rounds: sorted, current: current?.key ?? null, season: store.meta[id]?.season ?? null });
  }

  async function leagueStats(p) {
    const id = Number(p.id);
    try {
      const r = await fetchJson('/web/stats/', { competitions: id }, { ttlMs: 3600_000 });
      return ok({ league: leagueInfo(id), ...normCompStats(r.data) }, r.stale);
    } catch {
      return fail(503, 'stats unavailable');
    }
  }

  async function team(p) {
    const id = Number(p.id);
    const list = store.byTeam(id);
    let squad = null; let stale = false;
    try {
      const r = await fetchJson('/web/squads/', { competitors: id }, { ttlMs: 12 * 3600_000 });
      squad = normSquad(r.data);
      stale = r.stale;
      if (!list.length && !r.data?.competitors?.length) return fail(404, 'team not found');
      const info = list.length ? null : r.data.competitors.find((c) => c.id === id);
      if (!list.length && !info) return fail(404, 'team not found');
      const t = list.length ? (list[list.length - 1].home.id === id ? list[list.length - 1].home : list[list.length - 1].away) : normMatch({ homeCompetitor: info, awayCompetitor: {}, startTime: 0 }).home;
      return ok({ team: t, leagues: [...new Set(list.map((m) => m.leagueId))].map(leagueInfo), matches: list, squad, form: teamForm(id) }, stale);
    } catch {
      if (!list.length) return fail(404, 'team not found');
      const last = list[list.length - 1];
      return ok({ team: last.home.id === id ? last.home : last.away, leagues: [...new Set(list.map((m) => m.leagueId))].map(leagueInfo), matches: list, squad, form: teamForm(id) }, true);
    }
  }

  async function search(_p, url) {
    const q = normAr(url.searchParams.get('q'));
    if (!q) return ok({ teams: [], leagues: [] });
    const slugQ = q.replace(/\s+/g, '-');
    const rank = (t) => {
      const i = normAr(t.name).indexOf(q);
      if (i >= 0) return i;
      const j = normAr(t.short).indexOf(q);
      if (j >= 0) return 100 + j;
      const k = (t.slug || '').indexOf(slugQ);
      return k >= 0 ? 200 + k : 999;
    };
    const teams = store.teams()
      .filter((t) => normAr(t.name).includes(q) || normAr(t.short).includes(q) || (t.slug || '').includes(slugQ))
      .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length)
      .slice(0, 40)
      .map((t) => ({ ...t, leagues: t.leagues.map(leagueInfo) }));
    const leaguesHit = LEAGUES.filter((l) => normAr(l.ar).includes(q) || normAr(l.en).includes(q) || normAr(l.country).includes(q) || (l.code && l.code.toLowerCase() === q)).map((l) => leagueInfo(l.id));
    return ok({ teams, leagues: leaguesHit });
  }

  async function player(p) {
    const id = Number(p.id);
    let full;
    try {
      full = await fetchJson('/web/athletes/', { athletes: id, fullDetails: true }, { ttlMs: 6 * 3600_000 });
    } catch {
      return fail(503, 'player unavailable');
    }
    const info = normPlayer(full.data);
    if (!info) return fail(404, 'player not found');
    let stale = full.stale;
    let entries;
    try {
      const r = await fetchJson('/web/athletes/games/', { athleteId: id }, { ttlMs: 30 * 60_000 });
      entries = r.data?.games;
      stale = stale || r.stale;
    } catch { /* the profile carries the last five */ }
    if (!entries?.length) entries = full.data.athletes[0].lastMatches?.games || [];
    const games = entries.filter((e) => e?.game).map(normPlayerGame).sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
    // The club's or national team's next game, from the season store.
    const since = new Date(now() - 3 * 3600_000).toISOString();
    const next = [info.club?.id, info.national?.id].filter(Boolean)
      .flatMap((t) => store.byTeam(t))
      .filter((m) => (m.status === 'scheduled' || m.status === 'live') && m.start >= since)
      .sort((a, b) => (a.start < b.start ? -1 : 1))[0] || null;
    return ok({ player: info, games, next }, stale);
  }

  async function searchPlayers(_p, url) {
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
    if (q.length < 2) return ok([]);
    let timer;
    try {
      const r = await Promise.race([
        fetchJson('/web/search/', { query: q, filter: 'all' }, { ttlMs: 30 * 60_000 }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 5000); }),
      ]);
      return ok(normPlayerSearch(r.data).slice(0, 20), r.stale);
    } catch {
      return ok([], true); // team search still works; only the players section stays empty
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- news: three headlines per subject from the source ----------
  const NEWS_FILTER = { team: 'competitors', league: 'competitions', match: 'games', player: 'athletes' };

  /** Headlines about one subject; a failure or a slow source gives none, never an error. */
  async function newsAbout(filter, id) {
    let timer;
    try {
      const r = await Promise.race([
        fetchJson('/web/news/', { [filter]: id }, { ttlMs: 15 * 60_000 }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), newsWaitMs); }),
      ]);
      return { items: normNews(r.data), stale: r.stale };
    } catch {
      return { items: [], stale: true };
    } finally {
      clearTimeout(timer);
    }
  }

  async function news(_p, url) {
    const given = Object.keys(NEWS_FILTER).filter((k) => url.searchParams.has(k));
    if (given.length > 1) return fail(400, 'one filter at most');
    if (given.length === 1) {
      const id = Number(url.searchParams.get(given[0]));
      if (!Number.isInteger(id) || id <= 0) return fail(400, 'bad id');
      const r = await newsAbout(NEWS_FILTER[given[0]], id);
      return ok(r.items, r.stale);
    }
    // The news page: favourite teams first (they keep a shared headline), then every competition.
    const subjects = [
      ...(prefs ? prefs.favTeams() : []).map((t) => ({
        kind: 'team', id: t.id, name: t.name, logo: /^\/img\/team\/\d+(\?v=\d+)?$/.test(t.logo) ? t.logo : teamLogo(t.id),
      })),
      ...LEAGUES.map((l) => ({ kind: 'league', id: l.id, name: l.ar, logo: leagueLogo(l.id) })),
    ];
    const results = await Promise.all(subjects.map((s) => newsAbout(s.kind === 'team' ? 'competitors' : 'competitions', s.id)));
    const seen = new Set();
    const items = [];
    results.forEach((r, i) => {
      for (const n of r.items) if (!seen.has(n.id)) { seen.add(n.id); items.push({ ...n, about: subjects[i] }); }
    });
    items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    // One slow competition is not "offline": stale only when nothing fresh came back.
    return ok(items.slice(0, 60), results.every((r) => r.stale));
  }

  async function teams() {
    const order = (id) => { const i = LEAGUES.findIndex((l) => l.id === id); return i < 0 ? 99 : i; };
    const list = store.teams()
      .map((t) => ({ ...t, leagues: [...t.leagues].sort((a, b) => order(a) - order(b)) }))
      .sort((a, b) => order(a.leagues[0]) - order(b.leagues[0]) || a.name.localeCompare(b.name, 'ar'));
    return ok(list);
  }

  async function status() {
    const h = health();
    return ok({
      upstream: h,
      store: { matches: store.matches.size, version: store.version, updatedAt: store.updatedAt, meta: store.meta },
      live: live ? { lastTick: live.state.lastTick, hot: live.state.hot } : null,
      liveCount: store.live().length,
    }, !h.ok);
  }

  // ---------- preferences: favourites here, the rest from the runtime ----------
  async function getPrefs(_p, _url, _body, ctx) {
    return ok({ favTeams: prefs ? prefs.favTeams() : [], settings: prefs ? prefs.settings() : null, ...(await prefsExtra(ctx)) });
  }

  async function postFavorite(_p, _url, body) {
    const { id, name, logo, on } = body || {};
    if (!prefs) return fail(503, 'prefs unavailable');
    if (!Number.isInteger(id) || id <= 0 || typeof on !== 'boolean'
      || (on && (typeof name !== 'string' || name.length > 120 || (logo != null && (typeof logo !== 'string' || logo.length > 200))))) {
      return fail(400, 'bad favourite');
    }
    prefs.setFav({ id, name, logo }, on);
    prefs.save();
    return ok(prefs.favTeams());
  }

  async function version() {
    // build: the PC server's page-files fingerprint (see build-id.js); the phone apps have none.
    return { status: 200, body: { ok: true, version: store.version, live: store.live().length, stale: !health().ok, build: build?.() ?? undefined } };
  }

  const routes = [
    [/^\/api\/leagues$/, leagues],
    [/^\/api\/groups$/, groups],
    [/^\/api\/prefs$/, getPrefs],
    [/^\/api\/matches$/, matches],
    [/^\/api\/live$/, liveNow],
    [/^\/api\/calendar$/, calendar],
    [/^\/api\/match\/(?<id>\d+)$/, match],
    [/^\/api\/match\/(?<id>\d+)\/live-video$/, matchLiveVideo],
    [/^\/api\/league\/(?<id>\d+)\/standings$/, standings],
    [/^\/api\/league\/(?<id>\d+)\/matches$/, leagueMatches],
    [/^\/api\/league\/(?<id>\d+)\/stats$/, leagueStats],
    [/^\/api\/league\/(?<id>\d+)\/bracket$/, bracket],
    [/^\/api\/team\/(?<id>\d+)$/, team],
    [/^\/api\/search$/, search],
    [/^\/api\/search\/players$/, searchPlayers],
    [/^\/api\/player\/(?<id>\d+)$/, player],
    [/^\/api\/news$/, news],
    [/^\/api\/teams$/, teams],
    [/^\/api\/status$/, status],
    [/^\/api\/version$/, version],
  ];
  const postRoutes = [
    [/^\/api\/favorites$/, postFavorite],
  ];

  /** Answers one request: path with its query string. Never throws. */
  async function handle(path, { method = 'GET', body = null, ctx = null } = {}) {
    let url;
    try {
      url = new URL(path, 'http://localhost'); // throws on paths like "//"
    } catch {
      return fail(400, 'bad request');
    }
    const table = method === 'POST' ? postRoutes : method === 'GET' || method === 'HEAD' ? routes : null;
    if (!table) return fail(405, 'method not allowed');
    try {
      for (const [re, fn] of table) {
        const m = re.exec(url.pathname);
        if (m) return await fn(m.groups || {}, url, body, ctx);
      }
    } catch (err) {
      return fail(500, String(err.message || err));
    }
    return method === 'POST' ? fail(405, 'method not allowed') : fail(404, 'unknown endpoint');
  }

  return { handle };
}

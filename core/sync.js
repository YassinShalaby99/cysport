// Season sync (every fixture and result of the current season per league)
// and the live loop that keeps today's scores fresh.
// No Node imports: the phone app runs this too. Every function takes the feed's fetchJson.
import { LEAGUES, LEAGUE_IDS, TIMING } from './leagues.js';
import { normMatch, statusOf } from './normalize.js';

const MAX_PAGES = 60;
const seasonMax = (games) => games.reduce((s, g) => Math.max(s, g.seasonNum ?? -1), -1);

const DAY = 86_400_000;
const YOUTH = /تحت\s*\d+|\bU-?\d{2}\b/i;
const LEAGUE_BY_ID = new Map(LEAGUES.map((l) => [l.id, l]));

/** True when a competition accepts only senior teams and this game has a youth team. */
export function isExcludedGame(g, league = LEAGUE_BY_ID.get(g?.competitionId ?? g?.leagueId)) {
  if (!league?.seniorOnly) return false;
  const h = g.homeCompetitor?.name || g.home?.name || '';
  const a = g.awayCompetitor?.name || g.away?.name || '';
  return YOUTH.test(h) || YOUTH.test(a);
}

/**
 * Pull the whole current season of one competition. Returns { season, matches }.
 * Competitions without seasons (friendlies) use the league's `window` instead.
 */
export async function syncLeague(leagueId, {
  fetchJson,
  now = Date.now,
  league = LEAGUES.find((l) => l.id === leagueId),
} = {}) {
  const opts = { ttlMs: 5 * 60_000 };
  const win = league?.window;
  const t = now();
  const from = win ? t - win.pastDays * DAY : -Infinity;
  const to = win ? t + win.futureDays * DAY : Infinity;
  const when = (g) => Date.parse(g.startTime);

  const fx = (await fetchJson('/web/games/fixtures/', { competitions: leagueId }, opts)).data || {};
  const rs = (await fetchJson('/web/games/results/', { competitions: leagueId }, opts)).data || {};
  const season = win ? null : Math.max(seasonMax(fx.games || []), seasonMax(rs.games || []));
  const inScope = (g) => {
    if (g.competitionId !== leagueId) return false;
    if (win ? !(when(g) >= from && when(g) <= to) : g.seasonNum !== season) return false;
    if (isExcludedGame(g, league)) return false;
    return true;
  };
  const seen = new Map();
  const keep = (games) => {
    let added = 0;
    for (const g of games || []) {
      if (seen.has(g.id) || !inScope(g)) continue;
      seen.set(g.id, g);
      added++;
    }
    return added;
  };

  // Forward through upcoming fixtures.
  keep(fx.games);
  let next = fx.paging?.nextPage;
  for (let i = 0; next && i < MAX_PAGES; i++) {
    const page = (await fetchJson(next, {}, opts)).data || {};
    if (!page.games?.length) break;
    const added = keep(page.games);
    if (win ? page.games.every((g) => when(g) > to) : !added && !page.games.some((g) => g.seasonNum === season)) break;
    next = page.paging?.nextPage;
  }

  // Back through results until the previous season (or the window start).
  keep(rs.games);
  let prev = rs.paging?.previousPage;
  for (let i = 0; prev && i < MAX_PAGES; i++) {
    const page = (await fetchJson(prev, {}, opts)).data || {};
    if (!page.games?.length) break;
    keep(page.games);
    if (win ? page.games.every((g) => when(g) < from) : !page.games.some((g) => g.seasonNum === season)) break;
    prev = page.paging?.previousPage;
  }

  // The last few days sit only in the "current" feed: results skips them.
  const cur = (await fetchJson('/web/games/current/', { competitions: leagueId }, opts)).data || {};
  keep(cur.games);

  return { season, matches: [...seen.values()].map(normMatch) };
}

/** True when the season store should be refetched on start. */
export function needsSync(store, now = Date.now()) {
  if (!store.matches.size || store.outdated) return true;
  const synced = LEAGUE_IDS.map((id) => Date.parse(store.meta[id]?.syncedAt || ''));
  if (synced.some((x) => !Number.isFinite(x))) return true;
  return now - Math.min(...synced) > TIMING.resyncMs;
}

/** Sync every league into the store; one failing league does not stop the others. */
export async function syncAll(store, { fetchJson, log = console.log } = {}) {
  for (const lg of LEAGUES) {
    try {
      const t0 = Date.now();
      const { season, matches } = await syncLeague(lg.id, { fetchJson });
      store.pruneLeagueSeason(lg.id, season);
      store.upsert(matches);
      store.setMeta(lg.id, { season, count: matches.length, syncedAt: new Date().toISOString(), error: null });
      log(`[sync] ${lg.en.padEnd(18)} season ${season}: ${matches.length} matches (${Date.now() - t0} ms)`);
    } catch (err) {
      store.setMeta(lg.id, { error: String(err.message || err), failedAt: new Date().toISOString() });
      log(`[sync] ${lg.en} failed: ${err.message || err}`);
    }
  }
  store.save();
}

/** Raw game detail with a TTL that fits its state. */
export async function fetchGameRaw(id, status, { fetchJson, now = Date.now() } = {}) {
  const ttlMs = status === 'live' ? 10_000 : status === 'finished' ? 24 * 3600_000 : 30 * 60_000;
  const r = await fetchJson('/web/game/', { gameId: id }, { ttlMs });
  // Highlights arrive hours after full-time: a recent finished game without one is asked again every 20 minutes.
  const g = r.data?.game;
  if (!g || g.video || statusOf(g) !== 'finished' || now - Date.parse(g.startTime) > 2 * 24 * 3600_000) return r;
  if (now - r.fetchedAt < 20 * 60_000) return r;
  try {
    const again = await fetchJson('/web/game/', { gameId: id }, { ttlMs: 20 * 60_000 });
    return again.stale ? r : again;
  } catch { return r; }
}

/**
 * Fill in TV channels and stadium for games in a time window (list feeds omit them).
 * Skips games enriched within the last few hours.
 */
export async function enrichWindow(store, fromIso, toIso, { fetchJson, maxAgeMs = 3 * 3600_000 } = {}) {
  const now = Date.now();
  const todo = store.between(fromIso, toIso).filter((m) => !m.detailAt || now - Date.parse(m.detailAt) > maxAgeMs);
  await Promise.all(todo.map(async (m) => {
    try {
      const { data } = await fetchGameRaw(m.id, m.status, { fetchJson });
      if (!data?.game) return;
      store.upsert([{ ...normMatch(data.game), detailAt: new Date().toISOString() }]);
    } catch { /* keep what we have */ }
  }));
  return todo.length;
}

const dayMs = 24 * 3600_000;

/** True while something is live or about to kick off: poll fast. */
export function isHot(store, now = Date.now()) {
  return store.all().some((m) => {
    if (m.status === 'live') return true;
    if (m.status !== 'scheduled') return false;
    const t = Date.parse(m.start);
    return t - now < TIMING.soonMs && now - t < 3 * 3600_000;
  });
}

/**
 * Keeps the store fresh. Returns { state, tick, stop, pause, resume }.
 * resyncMs: how often the whole season is fetched again; enrichMs: how often TV channels and
 * stadiums are filled for the coming days (the phone app turns both off: its sync queue resyncs).
 */
export function startLive(store, {
  fetchJson, log = console.log, onTick = null, resyncMs = TIMING.resyncMs, enrichMs = 15 * 60_000,
} = {}) {
  const state = {
    lastTick: null, lastResync: Date.now(), lastSave: Date.now(), lastEnrich: 0,
    timer: null, stopped: false, paused: false, running: false, hot: false,
  };

  async function tick() {
    if (state.running) return; // the tick in flight schedules the next one
    state.running = true;
    try {
      const { data } = await fetchJson('/web/games/current/', { competitions: LEAGUE_IDS.join(',') }, { ttlMs: 5000 });
      const games = (data?.games || []).filter((g) => {
        const lg = LEAGUE_BY_ID.get(g.competitionId);
        if (!lg || isExcludedGame(g, lg)) return false;
        const curSeason = store.meta[lg.id]?.season;
        if (curSeason != null && g.seasonNum != null && g.seasonNum !== curSeason) return false;
        return true;
      }).map(normMatch);
      store.upsert(games);
      state.lastTick = new Date().toISOString();
      if (onTick) {
        try { await onTick(); } catch (err) { log(`[alerts] ${err.message || err}`); }
      }

      const now = Date.now();
      if (now - state.lastEnrich > enrichMs) {
        state.lastEnrich = now;
        enrichWindow(store, new Date(now - dayMs).toISOString(), new Date(now + 3 * dayMs).toISOString(), { fetchJson })
          .catch(() => {});
      }
      if (now - state.lastResync > resyncMs) {
        state.lastResync = now;
        syncAll(store, { fetchJson, log }).catch((e) => log(`[sync] ${e.message}`));
      }
      if (now - state.lastSave > 60_000) {
        state.lastSave = now;
        store.save();
      }
    } catch (err) {
      log(`[live] ${err.message || err}`);
    } finally {
      state.running = false;
      state.hot = isHot(store);
      clearTimeout(state.timer);
      state.timer = state.stopped || state.paused ? null : setTimeout(tick, state.hot ? TIMING.liveMs : TIMING.idleMs);
    }
  }

  state.timer = setTimeout(tick, 0);
  return {
    state,
    tick,
    stop() { state.stopped = true; clearTimeout(state.timer); state.timer = null; },
    /** No more ticks until resume() (the phone app pauses while it is in the background). */
    pause() { state.paused = true; clearTimeout(state.timer); state.timer = null; },
    /** Ticks at once, then carries on as before. */
    resume() {
      if (state.stopped || !state.paused) return;
      state.paused = false;
      clearTimeout(state.timer);
      state.timer = setTimeout(tick, 0);
    },
  };
}

// The phone app's runtime. The pages ask for /api/... as on the PC; here the answers come from the
// same route code the PC server runs (www/core/, copied by scripts/build-mobile.js), over a season
// kept in IndexedDB and filled straight from 365Scores. Nothing runs while the app is hidden.
import { FEED, LEAGUE_IDS, cdnImage } from '../../core/leagues.js';
import { setImageUrl } from '../../core/normalize.js';
import { Season } from '../../core/season.js';
import { syncLeague, startLive } from '../../core/sync.js';
import { createRoutes } from '../../core/routes.js';
import { createFeed } from './feed.js';
import { createLocalPrefs } from './prefs.js';
import { createSyncQueue } from './queue.js';
import { createLocalVideoFinder } from './youtube.js';
import { openKv } from './db.js';

const SAVE_EVERY_MS = 60_000;
const KEEP_COPIES_MS = 3 * 24 * 3600_000;
const QUEUE_EVERY_MS = 10 * 60_000;
const FIRST_TICK_WAIT_MS = 8000;
const NEEDS_TICK = /^\/api\/(matches|live|calendar|teams|search)$/;
const LEAGUE_MATCHES = /^\/api\/league\/(\d+)\/matches$/;
const log = (...a) => console.debug('[cysport]', ...a);

export async function start() {
  setImageUrl(cdnImage);

  let cache = null;
  try { cache = await caches.open('cysport-feed'); } catch { /* no Cache Storage: memory only */ }
  const feed = createFeed({ base: FEED.base, params: FEED.params, cache });
  feed.prune(KEEP_COPIES_MS).catch(() => {});

  // ---------- the season, saved at most once a minute and whenever the app goes to the background ----------
  const kv = openKv();
  const store = new Season();
  try {
    const saved = await kv.get('season');
    if (saved && !store.fromJSON(JSON.parse(saved))) log('saved season not usable, starting fresh');
  } catch (err) {
    log('saved season unreadable, starting fresh', err);
  }
  let savedVersion = store.version;
  let lastSave = 0;
  let saveTimer = null;
  const flush = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (store.version === savedVersion) return Promise.resolve();
    savedVersion = store.version;
    lastSave = Date.now();
    return kv.set('season', JSON.stringify(store.toJSON())).catch((err) => log('could not save the season', err));
  };
  store.save = () => {
    if (!saveTimer) saveTimer = setTimeout(flush, Math.max(0, lastSave + SAVE_EVERY_MS - Date.now()));
  };

  // ---------- live scores, the season queue, YouTube finder and the routes ----------
  const prefs = createLocalPrefs(localStorage);
  const videoFinder = createLocalVideoFinder(localStorage, { log });
  let firstTick;
  const ticked = new Promise((r) => { firstTick = r; });
  const live = startLive(store, {
    fetchJson: feed.fetchJson, log, resyncMs: Infinity, enrichMs: Infinity, onTick: async () => firstTick(),
  });
  const queue = createSyncQueue({
    store, leagues: LEAGUE_IDS, syncLeague: (id) => syncLeague(id, { fetchJson: feed.fetchJson }),
  });
  const health = () => {
    const h = feed.health();
    return navigator.onLine === false ? { ...h, ok: false } : h;
  };
  const routes = createRoutes({
    store, fetchJson: feed.fetchJson, health, live, prefs,
    findVideo: (m) => videoFinder.find(m),
    findLive: (m, opts) => videoFinder.findLive(m, opts),
    prefsExtra: async () => ({ canEdit: true, autostart: null, lanUrls: [], app: true, youtube: videoFinder.status() }),
  });

  // Save as soon as a pass ends, so a finished season never waits on the once-a-minute save.
  const kick = () => queue.start().then(flush, (err) => log('season sync', err));
  kick();
  setInterval(() => { if (!document.hidden) kick(); }, QUEUE_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      live.pause();
      queue.pause();
      flush();
    } else {
      live.resume();
      queue.resume().then(flush, (err) => log('season sync', err));
    }
  });
  window.addEventListener('pagehide', flush);
  // Back online: update now, not at the next idle tick (up to 3 minutes away when no game is live),
  // and retry the competitions that failed while offline instead of waiting out their retry delay.
  window.addEventListener('online', () => {
    if (document.hidden) return;
    live.tick().catch((err) => log('live', err));
    queue.retryNow().then(flush, (err) => log('season sync', err));
  });

  /** Same answers as the PC server, copied as the network would, so pages never touch the store. */
  async function handle(path, { method = 'GET', body = null } = {}) {
    const pathname = path.split('?')[0];
    if (method === 'POST' && pathname === '/api/sync') {
      queue.refreshAll();
      kick();
      return { status: 200, body: { ok: true, data: queue.progress() } };
    }
    if (method === 'POST' && pathname === '/api/settings') {
      if (typeof body?.youtubeKey === 'string') {
        const res = await videoFinder.setKey(body.youtubeKey);
        if (!res.ok) return { status: 400, body: { ok: false, error: `youtube: ${res.error}` } };
      }
      const r = await routes.handle('/api/prefs');
      return { status: r.status, body: JSON.parse(JSON.stringify(r.body)) };
    }
    // First launch: today's games come with the first live update (a second or so), so only match-list
    // routes wait for it; prefs, settings, status and direct match/team/player pages open at once.
    if (!store.matches.size && method === 'GET' && NEEDS_TICK.test(pathname)) {
      await Promise.race([ticked, new Promise((r) => setTimeout(r, FIRST_TICK_WAIT_MS))]);
    }
    const lm = method === 'GET' && LEAGUE_MATCHES.exec(pathname);
    if (lm && LEAGUE_IDS.includes(Number(lm[1]))) await queue.ensure(Number(lm[1]));
    const r = await routes.handle(path, { method, body });
    const out = JSON.parse(JSON.stringify(r.body));
    if (pathname === '/api/version') out.sync = queue.progress();
    if (pathname === '/api/status' && out.data) out.data.sync = queue.progress();
    return { status: r.status, body: out };
  }

  return { handle };
}

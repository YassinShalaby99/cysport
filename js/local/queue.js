// The phone app's season sync: one competition at a time, in display order, only what is due.
// A competition is due when it has never synced, its last sync is older than maxAgeMs, or the user
// (or a saved season in an older format) asked for everything again. A failed one waits retryMs,
// unless its page is opened, the user asks for everything, or the network comes back (retryNow).
// ensure(id) moves a competition to the front and waits for it, so its page never shows empty.

export function createSyncQueue({
  store, syncLeague, leagues, now = Date.now,
  maxAgeMs = 24 * 3600_000, retryMs = 10 * 60_000, ensureWaitMs = 20_000,
}) {
  const forced = new Set(); // due whatever their age
  const front = []; // asked for by ensure(), first come first served
  const waiters = new Map(); // id -> [resolve]
  let pass = null;
  let paused = false;
  let running = null;
  let tried = new Set(); // this pass: never sync one competition twice in a row
  // Failures before these times no longer wait retryMs: the network came back, or someone asked.
  let retryFrom = -Infinity;
  const retryFor = new Map(); // id -> time

  const at = (iso) => Date.parse(iso || '');
  const fresh = (id) => {
    const t = at(store.meta[id]?.syncedAt);
    return !forced.has(id) && Number.isFinite(t) && now() - t < maxAgeMs;
  };
  const coolingDown = (id) => {
    const f = at(store.meta[id]?.failedAt);
    return Number.isFinite(f) && f >= Math.max(retryFrom, retryFor.get(id) ?? -Infinity) && now() - f < retryMs;
  };
  const due = (id) => !fresh(id) && !coolingDown(id) && !tried.has(id);
  const next = () => front.find(due) ?? leagues.find(due) ?? null;

  function settle(id, value) {
    for (const resolve of waiters.get(id) || []) resolve(value);
    waiters.delete(id);
  }

  async function run() {
    tried = new Set();
    while (!paused) {
      const id = next();
      if (id == null) break;
      tried.add(id);
      running = id;
      try {
        const { season, matches } = await syncLeague(id);
        store.pruneLeagueSeason(id, season);
        store.upsert(matches);
        forced.delete(id);
        store.setMeta(id, { season, count: matches.length, syncedAt: new Date(now()).toISOString(), error: null });
        store.save();
      } catch (err) {
        store.setMeta(id, { error: String(err?.message || err), failedAt: new Date(now()).toISOString() });
      } finally {
        running = null;
        const i = front.indexOf(id);
        if (i >= 0) front.splice(i, 1);
        settle(id, fresh(id));
      }
    }
    for (const id of [...waiters.keys()]) settle(id, fresh(id)); // paused, failed or cooling down
  }

  function start() {
    if (store.outdated) {
      for (const id of leagues) forced.add(id);
      store.outdated = false;
    }
    if (!pass) pass = run().finally(() => { pass = null; });
    return pass;
  }

  function ensure(id) {
    if (fresh(id)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ensureWaitMs);
      const done = (v) => { clearTimeout(timer); resolve(v); };
      if (!waiters.has(id)) waiters.set(id, []);
      waiters.get(id).push(done);
      if (!front.includes(id)) front.push(id);
      tried.delete(id);
      retryFor.set(id, now()); // its page is open: try now even if it just failed
      if (!pass) start(); // a running pass picks it up next
    });
  }

  return {
    start,
    ensure,
    pause() { paused = true; },
    resume() { paused = false; return start(); },
    refreshAll() {
      for (const id of leagues) forced.add(id);
      tried = new Set();
      retryFrom = now();
    },
    /** Tries the competitions that failed recently, now, instead of after retryMs (the network is back). */
    retryNow() {
      retryFrom = now();
      tried = new Set();
      return start();
    },
    progress: () => ({ done: leagues.filter(fresh).length, total: leagues.length, running }),
  };
}

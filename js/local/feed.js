// The phone app's link to the 365Scores feed: a small request queue, retries, a memory cache and
// the last good copy of every reply in Cache Storage, served (marked stale) when the network fails.
// Mirrors server/upstream.js, which does the same on the PC with files.

export function createFeed({
  base, params = {}, fetchImpl = globalThis.fetch, cache = null, now = Date.now,
  concurrency = 4, timeoutMs = 15000, retries = 2, retryDelayMs = 400,
} = {}) {
  const mem = new Map(); // url -> { t, data }
  const inflight = new Map(); // url -> Promise
  const state = { ok: true, lastOkAt: null, lastErrorAt: null, lastError: null, requests: 0 };
  let active = 0;
  const waiting = [];
  const acquire = () => new Promise((res) => {
    if (active < concurrency) { active++; res(); } else waiting.push(res);
  });
  const release = () => {
    const next = waiting.shift();
    if (next) next(); else active--;
  };

  const buildUrl = (p, query) => {
    const u = new URL(p, base);
    for (const [k, v] of Object.entries({ ...params, ...query })) {
      if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    }
    return u.toString();
  };

  async function readCopy(url) {
    if (!cache) return null;
    try {
      const res = await cache.match(url);
      if (!res) return null;
      return { t: Number(res.headers.get('x-fetched-at')) || 0, data: await res.json() };
    } catch {
      return null;
    }
  }

  async function writeCopy(url, entry, text) {
    if (!cache) return;
    try {
      await cache.put(url, new Response(text, { headers: { 'content-type': 'application/json', 'x-fetched-at': String(entry.t) } }));
    } catch { /* storage full: memory still works */ }
  }

  /** One request with a hard time limit, even if fetch ignores the abort signal. */
  async function once(url) {
    const ctrl = new AbortController();
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => { ctrl.abort(); reject(new Error(`timeout after ${timeoutMs} ms`)); }, timeoutMs);
    });
    try {
      const res = await Promise.race([
        fetchImpl(url, { headers: { accept: 'application/json', 'accept-language': 'ar' }, signal: ctrl.signal }),
        limit,
      ]);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const text = await Promise.race([res.text(), limit]);
      return { text, data: JSON.parse(text) }; // a login page or other HTML throws here
    } finally {
      clearTimeout(timer);
    }
  }

  async function rawFetch(url) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      await acquire();
      state.requests++;
      try {
        const out = await once(url);
        state.ok = true;
        state.lastOkAt = new Date(now()).toISOString();
        return out;
      } catch (err) {
        lastErr = err;
      } finally {
        release();
      }
      if (attempt < retries && retryDelayMs) await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
    }
    state.ok = false;
    state.lastErrorAt = new Date(now()).toISOString();
    state.lastError = String(lastErr?.message || lastErr);
    throw lastErr;
  }

  /** GET JSON. Resolves { data, stale, fetchedAt }; rejects only when there is no copy at all. */
  async function fetchJson(p, query = {}, { ttlMs = 60_000 } = {}) {
    const url = buildUrl(p, query);
    const hit = mem.get(url);
    if (hit && now() - hit.t < ttlMs) return { data: hit.data, stale: false, fetchedAt: hit.t };
    if (inflight.has(url)) return inflight.get(url);
    const job = (async () => {
      if (!hit) {
        const copy = await readCopy(url);
        if (copy) {
          mem.set(url, copy);
          if (now() - copy.t < ttlMs) return { data: copy.data, stale: false, fetchedAt: copy.t };
        }
      }
      try {
        const { text, data } = await rawFetch(url);
        const entry = { t: now(), data };
        mem.set(url, entry);
        await writeCopy(url, entry, text);
        return { data, stale: false, fetchedAt: entry.t };
      } catch (err) {
        const last = mem.get(url);
        if (last) return { data: last.data, stale: true, fetchedAt: last.t };
        throw err;
      }
    })().finally(() => inflight.delete(url));
    inflight.set(url, job);
    return job;
  }

  /** Deletes kept copies older than maxAgeMs. Resolves how many went. */
  async function prune(maxAgeMs) {
    if (!cache) return 0;
    let n = 0;
    for (const req of await cache.keys()) {
      const res = await cache.match(req.url);
      const t = Number(res?.headers.get('x-fetched-at')) || 0;
      if (now() - t > maxAgeMs && await cache.delete(req)) n++;
    }
    return n;
  }

  return { fetchJson, prune, health: () => ({ ...state }) };
}

// Shared YouTube highlights & official live-stream finder core (no Node imports: runs on PC, Android APK, and iPhone PWA).
// Uses the user's own Google API key stored locally on their device, progressive post-match retries,
// Arabic + English team matching, and official channel preference.

const MIN = 60_000;
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const API = 'https://www.googleapis.com/youtube/v3';

const SUMMARY_WORDS = ['ملخص', 'اهداف', 'هدف', 'highlights', 'goals', 'extended'];
const REJECT_WORDS = [
  'توقعات', 'قبل المباراه', 'مؤتمر صحفي', 'مؤتمر', 'بث مباشر', 'لايف', 'live stream',
  'prediction', 'preview', 'press conference', 'fifa', 'fc 24', 'fc 25', 'fc 26', 'efootball', 'pes ', 'gameplay', 'reaction', 'رده فعل',
];
const LIVE_WORDS = ['مباشر', 'بث', 'live', 'مباراه', 'match', 'vs', 'ضد'];
const COMMENTARY_WORDS = [
  'تعليق', 'صوتي', 'راديو', 'اذاعه', 'معلق', 'استوديو', 'تحليل', 'رده فعل', 'بث مباشر',
  'watchalong', 'watch along', 'commentary', 'radio',
];
const GAMING_RE = /fifa|fc 2[456]|efootball|pes |gameplay|ps5|xbox|فيفا|بيس/i;
const OFFICIAL_CHANNELS = [
  'bein', 'on sport', 'ontime', 'on time', 'اون سبورت', 'اون تايم', 'ثمانيه', 'thmanyah', 'ssc',
  'premier league', 'laliga', 'la liga', 'bundesliga', 'serie a', 'ligue 1', 'uefa', 'caf', 'afc', 'fifa',
  'kora plus', 'كوره بلس', 'alkass', 'الكاس', 'ابوظبي الرياضيه', 'دبي الرياضيه', 'الرياضيه', 'shahid', 'شاهد',
  'sky sports', 'tnt sports', 'espn', 'cbs sports', 'dazn', 'bbc sport', 'nbc sports', 'optus sport',
];
const STOP_WORDS = new Set([
  'نادي', 'فريق', 'اتحاد', 'شباب', 'الرياضي', 'لكره', 'القدم', 'fc', 'sc', 'cf', 'ac', 'as', 'sv', 'cd', 'ud', 'rc', 'al', 'el', 'the', 'de', 'la', 'le', 'club', 'sporting', 'united', 'city', 'real', 'inter',
]);

/** Arabic + English text for comparing: no marks or tatweel, folded alef/ya/ta-marbuta, normalized punctuation. */
export function normalizeAr(s) {
  return String(s || '')
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .toLowerCase().replace(/[-_.'’/|:]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export const decodeHtml = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Distinct tokens for a team from its Arabic name, short name, and English URL slug. */
function teamNames(team) {
  if (!team) return [];
  const raw = typeof team === 'string' ? [team] : [team.name, team.short, team.slug];
  const out = new Set();
  for (const r of raw) {
    const n = normalizeAr(r);
    if (!n) continue;
    out.add(n);
    const words = n.split(' ').filter((w) => w.length >= 3);
    const nonStop = words.filter((w) => !STOP_WORDS.has(w));
    const pool = nonStop.length ? nonStop : words;
    if (pool.length) {
      const longest = pool.reduce((a, b) => (b.length > a.length ? b : a), '');
      if (longest.length >= 3) {
        out.add(longest);
        if (longest.startsWith('ال') && longest.length >= 5) out.add(longest.slice(2));
      }
    }
  }
  return [...out];
}

function matchesTeam(title, team) {
  const candidates = teamNames(team);
  return candidates.some((c) => title.includes(c));
}

function isOfficialChannel(channelTitle) {
  const ch = normalizeAr(decodeHtml(channelTitle));
  return Boolean(ch && OFFICIAL_CHANNELS.some((k) => ch.includes(k)));
}

/**
 * Picks the best highlights video from YouTube search items.
 * Prefers official sports channels while keeping YouTube's relevance order within the same tier.
 */
export function pickVideo(items, m) {
  let fallback = null;
  for (const it of items || []) {
    const id = it?.id?.videoId;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) continue;
    const title = normalizeAr(decodeHtml(it.snippet?.title));
    if (!SUMMARY_WORDS.some((w) => title.includes(w))) continue;
    if (REJECT_WORDS.some((w) => title.includes(w))) continue;
    if (!matchesTeam(title, m.home) || !matchesTeam(title, m.away)) continue;
    if (isOfficialChannel(it.snippet?.channelTitle)) return id;
    if (!fallback) fallback = id;
  }
  return fallback;
}

/**
 * Picks an official live YouTube broadcast matching both teams (prefers official channels).
 */
export function pickLiveVideo(items, m) {
  let fallback = null;
  for (const it of items || []) {
    const id = it?.id?.videoId;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) continue;
    const title = normalizeAr(decodeHtml(it.snippet?.title));
    if (GAMING_RE.test(title)) continue;
    if (!matchesTeam(title, m.home) || !matchesTeam(title, m.away)) continue;
    if (!LIVE_WORDS.some((w) => title.includes(w)) && it.snippet?.liveBroadcastContent !== 'live') continue;
    const channel = decodeHtml(it.snippet?.channelTitle || '');
    const rawTitle = decodeHtml(it.snippet?.title || '');
    if (isOfficialChannel(it.snippet?.channelTitle)) return { id, channel, title: rawTitle, mode: 'official', official: true };
    if (!fallback) fallback = { id, channel, title: rawTitle, mode: 'official', official: false };
  }
  return fallback;
}

/**
 * Picks a live Arabic commentary / radio / watch-along YouTube stream matching both teams.
 * Prefers explicit commentary/radio/watch-along streams and official sports/radio channels,
 * while rejecting FIFA/PES gaming streams.
 */
export function pickCommentaryVideo(items, m) {
  let best = null;
  let bestRank = -1;
  for (const it of items || []) {
    const id = it?.id?.videoId;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) continue;
    const title = normalizeAr(decodeHtml(it.snippet?.title));
    if (GAMING_RE.test(title)) continue;
    if (!matchesTeam(title, m.home) || !matchesTeam(title, m.away)) continue;
    const isLive = it.snippet?.liveBroadcastContent === 'live'
      || LIVE_WORDS.some((w) => title.includes(w))
      || COMMENTARY_WORDS.some((w) => title.includes(w));
    if (!isLive) continue;
    const hasComm = COMMENTARY_WORDS.some((w) => title.includes(w));
    const official = isOfficialChannel(it.snippet?.channelTitle);
    const rank = (hasComm ? 2 : 0) + (official ? 1 : 0);
    if (rank > bestRank) {
      bestRank = rank;
      best = {
        id,
        channel: decodeHtml(it.snippet?.channelTitle || ''),
        title: decodeHtml(it.snippet?.title || ''),
        mode: 'commentary',
        official,
      };
      if (rank === 3) return best;
    }
  }
  return best;
}

/**
 * Shared YouTube finder engine with pluggable storage:
 * storage = { readKey(), writeKey(k), removeKey(), readCache(), writeCache(obj) }
 */
export function createVideoFinderCore({
  storage, fetchFn = fetch, now = () => Date.now(), dailyLimit = 90, log = () => {}, initialKey,
} = {}) {
  let key = initialKey !== undefined ? initialKey : (storage?.readKey?.() || null);
  const cache = { games: {}, live: {}, day: null, count: 0, ...(storage?.readCache?.() || {}) };
  if (!cache.games) cache.games = {};
  if (!cache.live) cache.live = {};
  const inflight = new Map();
  const liveInflight = new Map();

  // Google's quota day runs on Pacific time.
  const today = () => new Date(now() - 8 * HOUR).toISOString().slice(0, 10);
  function rollDay() {
    if (cache.day !== today()) { cache.day = today(); cache.count = 0; }
  }
  function save() {
    try { storage?.writeCache?.(cache); } catch { /* memory still works */ }
  }

  function timedFetch(url, timeoutMs = 10_000) {
    let timer;
    return Promise.race([
      fetchFn(url),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); }),
    ]).finally(() => clearTimeout(timer));
  }

  async function runSearch(params) {
    rollDay();
    if (cache.count >= dailyLimit) return { items: null, limited: true };
    cache.count++;
    const u = new URL(`${API}/search`);
    for (const [k, v] of Object.entries({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '10', key, ...params })) {
      if (v != null) u.searchParams.set(k, String(v));
    }
    let res;
    try { res = await timedFetch(u.toString()); } catch (err) { save(); log(`[youtube] search failed: ${err.message || err}`); return { items: null, error: true }; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = body?.error?.errors?.[0]?.reason || res.status;
      if (res.status === 403 && /quota|limit/i.test(String(reason))) cache.count = dailyLimit;
      log(`[youtube] search refused: ${reason}`);
      save();
      return { items: null, error: true };
    }
    return { items: body.items || [], error: false };
  }

  async function searchHighlights(m, kickoff) {
    const r = await runSearch({
      q: `ملخص ${m.home.name} ${m.away.name}`,
      publishedAfter: new Date(kickoff).toISOString(),
      publishedBefore: new Date(kickoff + 4 * DAY).toISOString(),
      relevanceLanguage: 'ar',
      regionCode: 'EG',
    });
    if (r.items === null) return null;
    const id = pickVideo(r.items, m);
    cache.games[m.id] = { id, at: now() };
    save();
    return id ? { id } : null;
  }

  /**
   * Automatic highlights lookup for a finished game without a 365Scores video.
   * Retries every 15 minutes during the first 5 hours after kickoff (right after full-time),
   * then every 3 hours for up to 4 days.
   */
  async function find(m) {
    if (!key || !m || m.status !== 'finished' || m.video) return null;
    const kickoff = Date.parse(m.start);
    if (!Number.isFinite(kickoff)) return null;
    const hit = cache.games[m.id];
    if (hit?.id) return { id: hit.id };
    if (hit) {
      const sinceKickoff = now() - kickoff;
      if (sinceKickoff > 4 * DAY) return null;
      const retryAfter = sinceKickoff <= 4.5 * HOUR ? 15 * MIN : 3 * HOUR;
      if (now() - hit.at < retryAfter) return null;
    }
    if (inflight.has(m.id)) return inflight.get(m.id);
    const job = searchHighlights(m, kickoff).finally(() => inflight.delete(m.id));
    inflight.set(m.id, job);
    return job;
  }

  /**
   * On-demand lookup for a currently live YouTube broadcast or live Arabic commentary stream (cached 15 min per mode).
   */
  async function findLive(m, { mode = 'official' } = {}) {
    if (!key || !m || m.status !== 'live') return null;
    const kind = mode === 'commentary' ? 'commentary' : 'official';
    const cacheKey = `${m.id}:${kind}`;
    const hit = cache.live[cacheKey] || (kind === 'official' ? cache.live[m.id] : null);
    if (hit && now() - hit.at < 15 * MIN) return hit.video || null;
    if (liveInflight.has(cacheKey)) return liveInflight.get(cacheKey);
    const job = (async () => {
      const q = kind === 'commentary'
        ? `بث مباشر تعليق ${m.home.name} ${m.away.name}`
        : `بث مباشر ${m.home.name} ${m.away.name}`;
      const r = await runSearch({
        q,
        eventType: 'live',
        relevanceLanguage: 'ar',
        regionCode: 'EG',
      });
      if (r.items === null) return null;
      const video = kind === 'commentary' ? pickCommentaryVideo(r.items, m) : pickLiveVideo(r.items, m);
      cache.live[cacheKey] = { video, at: now() };
      save();
      return video;
    })().finally(() => liveInflight.delete(cacheKey));
    liveInflight.set(cacheKey, job);
    return job;
  }

  async function setKey(raw) {
    const k = String(raw || '').trim();
    if (!k) {
      key = null;
      try { storage?.removeKey?.(); } catch { /* already gone */ }
      return { ok: true };
    }
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(k)) return { ok: false, error: 'format' };
    // A 1-unit call: does Google accept this key for the YouTube Data API?
    const u = new URL(`${API}/videos`);
    u.searchParams.set('part', 'id');
    u.searchParams.set('id', 'GS6lpBFoaK0');
    u.searchParams.set('key', k);
    let res;
    try { res = await timedFetch(u.toString()); } catch { return { ok: false, error: 'offline' }; }
    if (!res.ok) return { ok: false, error: 'rejected' };
    key = k;
    storage?.writeKey?.(k);
    return { ok: true };
  }

  function status() {
    rollDay();
    return { set: Boolean(key), today: cache.count, limit: dailyLimit };
  }

  return { find, findLive, setKey, status };
}

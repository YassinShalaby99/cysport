// Client data access + date helpers.
import { STANDALONE } from './runtime.js';

const cache = new Map(); // path -> { t, body }

export const state = { stale: false, online: true, version: null };

// In the phone app there is no server: /api/... is answered inside the page (js/local/).
let local = null;
async function request(path, method = 'GET', payload = undefined) {
  if (STANDALONE) {
    local ||= import('./local/index.js').then((m) => m.start()).catch((err) => { local = null; throw err; });
    const r = await (await local).handle(path, { method, body: payload ?? null });
    return { ok: r.status < 400, status: r.status, body: r.body };
  }
  const res = await fetch(path, method === 'GET'
    ? { headers: { accept: 'application/json' } }
    : { method, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload ?? {}) });
  const body = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  return { ok: res.ok, status: res.status, body };
}

/** GET /api/... → the response body ({ ok, stale, data }). Throws on network error. */
export async function getRaw(path, { maxAgeMs = 8000, force = false } = {}) {
  const hit = cache.get(path);
  if (!force && hit && Date.now() - hit.t < maxAgeMs) return hit.body;
  const res = await request(path);
  const body = res.body;
  if (res.ok && body.ok) {
    cache.set(path, { t: Date.now(), body });
    state.stale = Boolean(body.stale);
  } else if (body && typeof body === 'object' && body.status == null) {
    return { ...body, status: res.status };
  }
  return body;
}

/** GET and unwrap .data, or throw with the server's message. */
export async function get(path, opts) {
  const body = await getRaw(path, opts);
  if (!body.ok) {
    const err = new Error(body.error || 'request failed');
    err.status = body.status;
    throw err;
  }
  return body.data;
}

/** POST JSON to /api/... and unwrap .data, or throw with the server's message. */
export async function post(path, body) {
  const res = await request(path, 'POST', body ?? {});
  const j = res.body;
  if (!res.ok || !j.ok) {
    const err = new Error(j.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return j.data;
}

export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
/** Local midnight → next local midnight, as ISO instants. */
export function dayRange(key) {
  const a = parseDay(key);
  const b = parseDay(key);
  b.setDate(b.getDate() + 1);
  return { from: a.toISOString(), to: b.toISOString() };
}

export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const fmtTime = (iso) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fmtDay = (iso) => {
  const d = typeof iso === 'string' && iso.length === 10 ? parseDay(iso) : new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtDayShort = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export function relDay(key) {
  const today = dayKey();
  if (key === today) return 'اليوم';
  if (key === addDays(today, 1)) return 'غداً';
  if (key === addDays(today, -1)) return 'أمس';
  return DAYS[parseDay(key).getDay()];
}
/** "منذ 5 د" / "منذ 3 س" / "منذ يومين" for recent times, the date after a week. */
export function ago(iso, now = Date.now()) {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const min = Math.max(0, Math.round((now - ts) / 60_000));
  if (min < 1) return 'الآن';
  if (min < 60) return `منذ ${min} د`;
  const h = Math.floor(min / 60);
  if (h < 24) return `منذ ${h} س`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'أمس';
  if (days === 2) return 'منذ يومين';
  if (days < 7) return `منذ ${days} أيام`;
  return fmtDayShort(iso);
}
/** "بعد 45 د" / "بعد 2 س" for kickoffs in the next few hours. */
export function countdown(iso, now = Date.now(), withinMs = 3 * 3600_000) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0 || ms > withinMs) return null;
  const min = Math.round(ms / 60_000);
  if (min < 60) return `بعد ${min} د`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `بعد ${h} س ${m} د` : `بعد ${h} س`;
}

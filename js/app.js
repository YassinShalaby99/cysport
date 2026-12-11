// App shell: router, sidebar, live rail, polling.
import { get, getRaw, state } from './api.js';
import { icon } from './icons.js';
import { html, img, ic, mount, matchRow, pageContext } from './ui.js';
import { getPrefs, setTheme, favList, onPrefs, syncFavs } from './prefs.js';
import { STANDALONE, HOSTED } from './runtime.js';

const view = document.getElementById('view');
const ctx = {
  leagues: [],
  groups: [],
  leagueById: new Map(),
  league: (id) => ctx.leagueById.get(Number(id)) || { id, ar: '', en: '', logo: STANDALONE ? '' : `/img/league/${id}` },
  alive: () => true,
  setTitle: (t) => { pageTitle = t || 'CySport'; drawTitle(); },
};

const TITLES = { day: 'مباريات اليوم', live: 'مباشر الآن', leagues: 'البطولات', favorites: 'المفضلة', settings: 'الإعدادات', search: 'بحث', league: 'البطولات', team: 'فريق', match: 'مباراة', player: 'لاعب', news: 'الأخبار' };
let pageTitle = TITLES.day;
let liveN = 0;
const drawTitle = () => { document.title = `${liveN ? `(${liveN}) ` : ''}${pageTitle} · CySport`; };

const safeDecode = (s) => { try { return decodeURIComponent(s || ''); } catch { return s || ''; } };

const ROUTES = [
  [/^#?\/?$/, 'day', () => ({})],
  [/^#\/day\/(\d{4}-\d{2}-\d{2})$/, 'day', (m) => ({ date: m[1] })],
  [/^#\/live$/, 'live', () => ({})],
  [/^#\/leagues$/, 'leagues', () => ({})],
  [/^#\/league\/(\d+)(?:\/(\w+))?$/, 'league', (m) => ({ id: Number(m[1]), tab: m[2] || null })],
  [/^#\/match\/(\d+)(?:\/(\w+))?$/, 'match', (m) => ({ id: Number(m[1]), tab: m[2] || null })],
  [/^#\/team\/(\d+)(?:\/(\w+))?$/, 'team', (m) => ({ id: Number(m[1]), tab: m[2] || null })],
  [/^#\/player\/(\d+)(?:\/(\w+))?$/, 'player', (m) => ({ id: Number(m[1]), tab: m[2] || null })],
  [/^#\/favorites$/, 'favorites', () => ({})],
  [/^#\/news$/, 'news', () => ({})],
  [/^#\/settings$/, 'settings', () => ({})],
  [/^#\/search(?:\/(.*))?$/, 'search', (m) => ({ q: safeDecode(m[1]) })],
];

let current = null;

function resolve(hash) {
  for (const [re, name, fn] of ROUTES) {
    const m = re.exec(hash);
    if (m) return { name, params: fn(m) };
  }
  return { name: 'day', params: {} };
}

function setNav(name) {
  const nav = name === 'match' || name === 'team' || name === 'player' ? null : name === 'league' ? 'leagues' : name;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
  document.getElementById('settingsBtn').classList.toggle('on', name === 'settings');
  document.querySelectorAll('#sidebar [data-league]').forEach((a) => {
    const on = name === 'league' && Number(a.dataset.league) === current?.params?.id;
    a.classList.toggle('on', on);
    if (on) a.closest('details')?.setAttribute('open', '');
  });
}

async function route() {
  const next = resolve(location.hash || '#/');
  // Same page, different tab: let the view switch in place without refetching.
  if (current && current.name === next.name && current.params.id === next.params.id && current.instance?.update && next.params.id) {
    current.params = next.params;
    current.instance.update(next.params);
    return;
  }
  current?.instance?.destroy?.();
  const token = {};
  current = { ...next, token, instance: null };
  const page = pageContext(ctx, () => current.token === token);
  setNav(next.name);
  ctx.setTitle(TITLES[next.name]);
  window.scrollTo({ top: 0 });
  try {
    const mod = await import(`./views/${next.name}.js`);
    if (current.token !== token) return;
    const inst = await mod.render(view, next.params, page);
    if (current.token === token) current.instance = inst || null;
  } catch (err) {
    console.error(err);
    if (current.token === token) {
      const { errorState } = await import('./ui.js');
      mount(view, errorState(err));
    }
  }
}

// ---------- shell ----------
// Sidebar groups the user opened or closed; leagues start open.
const openGroups = new Set(['leagues']);

function renderSidebar() {
  const favs = favList();
  const activeId = current?.name === 'league' ? current.params.id : null;
  const sections = ctx.groups
    .map((g) => ({ ...g, items: ctx.leagues.filter((l) => l.group === g.id && (l.count > 0 || l.id === activeId)) }))
    .filter((g) => g.items.length);
  mount(document.getElementById('sidebar'), html`
    <div class="panel">
      <h3>البطولات <a href="#/leagues">الكل</a></h3>
      ${sections.map((g) => {
        const live = g.items.reduce((s, l) => s + (l.live || 0), 0);
        const open = openGroups.has(g.id) || live > 0 || g.items.some((l) => l.id === activeId);
        return html`<details class="nav-group" data-group="${g.id}" ${open ? 'open' : ''}>
          <summary><span>${g.ar}</span>${live ? html`<span class="tag"><span class="dot"></span>${live}</span>` : html`<span class="n">${g.items.length}</span>`}</summary>
          <div class="nav-list">
            ${g.items.map((l) => html`<a href="#/league/${l.id}" data-league="${l.id}">
              ${img(l.logo, l.ar)}
              <span>${l.ar}<small>${l.en}</small></span>
              ${l.live ? html`<span class="tag"><span class="dot"></span>${l.live}</span>` : ''}
            </a>`)}
          </div>
        </details>`;
      })}
    </div>
    <div class="panel">
      <h3>فرقي المفضلة ${favs.length ? html`<a href="#/favorites">عرض</a>` : ''}</h3>
      ${favs.length ? html`<div class="nav-list">${favs.map((t) => html`<a href="#/team/${t.id}">${img(t.logo, t.name)}<span>${t.name}</span></a>`)}</div>`
        : html`<p class="side-foot">اضغط ${ic('star')} في صفحة أي فريق لإضافته هنا ومتابعة مبارياته أولاً.</p>`}
    </div>
    <p class="side-foot" id="syncInfo"></p>`);
  setNav(current?.name);
}

async function renderRail() {
  const rail = document.getElementById('rail');
  if (getComputedStyle(rail).display === 'none') return;
  try {
    const d = await get('/api/live', { maxAgeMs: 5000 });
    const live = d.groups.flatMap((g) => g.matches);
    const list = live.length ? live : d.next;
    mount(rail, html`<div class="panel">
      <h3>${live.length ? html`<span style="display:flex;align-items:center;gap:8px;color:var(--live)"><span class="dot"></span>مباشر الآن</span>` : 'المباريات القادمة'}
        <a href="#/live">الكل</a></h3>
      ${list.length ? list.slice(0, 10).map((m) => html`<div class="mini"><a href="#/match/${m.id}">
        <span class="tm">${img(m.home.logo)}<span>${m.home.name}</span></span><span class="sc">${m.status === 'live' ? m.homeScore : ''}</span>
        <span class="tm">${img(m.away.logo)}<span>${m.away.name}</span></span><span class="sc">${m.status === 'live' ? m.awayScore : ''}</span>
        <span class="mn ${m.status === 'live' ? '' : 'up'}">${m.status === 'live' ? html`<span class="dot"></span>${m.minute || 'مباشر'}` : html`${ic('clock')}${new Date(m.start).toLocaleString('ar-EG-u-nu-latn', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}`} · ${ctx.league(m.leagueId).ar}</span>
      </a></div>`) : html`<p class="side-foot">لا توجد مباريات.</p>`}
    </div>
    <div class="panel"><h3>اختصارات</h3><div class="nav-list">
      <a href="#/league/7/table">${ic('table')}<span>ترتيب الدوري الإنجليزي</span></a>
      <a href="#/league/552/table">${ic('table')}<span>ترتيب الدوري المصري</span></a>
      <a href="#/league/572/table">${ic('table')}<span>ترتيب أبطال أوروبا</span></a>
      <a href="#/league/7/scorers">${ic('goal')}<span>هدافو الدوري الإنجليزي</span></a>
    </div></div>`);
  } catch { /* rail is optional */ }
}

function setLive(n) {
  const pill = document.getElementById('livePill');
  pill.hidden = !n;
  document.getElementById('liveCount').textContent = n;
  const tab = document.getElementById('tabLive');
  tab.hidden = !n;
  tab.textContent = n;
  liveN = n || 0;
  drawTitle();
}

function setStale(stale) {
  const el = document.getElementById('net');
  el.hidden = !stale;
  el.innerHTML = `${icon('wifiOff')}<span>غير متصل</span>`;
}

// The phone app downloads the season itself: say so while it is not all there yet.
function setSync(sync) {
  const el = document.getElementById('seasonNote');
  const on = Boolean(sync && sync.done < sync.total);
  el.hidden = !on;
  if (on) el.innerHTML = `${icon('refresh')}<span class="lbl">تحميل الموسم</span><b>${sync.done} من ${sync.total}</b>`;
}

function applyTheme() {
  const t = getPrefs().theme || 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#eef2f7' : '#080c13';
  document.getElementById('themeBtn').innerHTML = icon(t === 'light' ? 'moon' : 'sun');
  // Android app: the status bar's icons must stay readable. From WebView 140 Capacitor draws the page under
  // the bars, so they follow the theme; older WebViews keep the bars on the app's dark window colour.
  const underBars = Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]) >= 140;
  if (STANDALONE) window.Capacitor?.Plugins?.SystemBars?.setStyle({ style: underBars && t === 'light' ? 'LIGHT' : 'DARK' }).catch(() => {});
}

async function loadLeagues(force = false) {
  [ctx.leagues, ctx.groups] = await Promise.all([
    get('/api/leagues', { maxAgeMs: 30_000, force }),
    ctx.groups.length ? ctx.groups : get('/api/groups', { maxAgeMs: 3600_000 }),
  ]);
  ctx.leagueById = new Map(ctx.leagues.map((l) => [l.id, l]));
  renderSidebar();
  setLive(ctx.leagues.reduce((s, l) => s + (l.live || 0), 0));
}

// ---------- polling ----------
let lastVersion = null;
// The PC server sends a fingerprint of the page files: when it changes, CySport was updated and this page
// reloads, but not while a highlights video plays or something is being typed. The phone apps send none.
let pageBuild = null;
const busy = () => Boolean(document.querySelector('#hl iframe, #trackerBox iframe')) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
async function poll() {
  if (document.hidden) return;
  try {
    const v = await getRaw('/api/version', { force: true });
    setStale(v.stale);
    setLive(v.live);
    setSync(v.sync);
    if (v.build) {
      pageBuild ??= v.build;
      if (v.build !== pageBuild && !busy()) { location.reload(); return; }
    }
    if (lastVersion !== null && v.version !== lastVersion) {
      current?.instance?.refresh?.();
      loadLeagues(true).catch(() => {});
      renderRail();
    }
    lastVersion = v.version;
  } catch {
    setStale(true);
  }
}

// ---------- boot ----------
document.getElementById('searchBtn').innerHTML = icon('search');
document.getElementById('settingsBtn').innerHTML = icon('gear');
document.querySelectorAll('[data-icon]').forEach((s) => { s.outerHTML = icon(s.dataset.icon); });
document.getElementById('themeBtn').addEventListener('click', () => {
  setTheme((getPrefs().theme || 'dark') === 'dark' ? 'light' : 'dark');
  applyTheme();
});
applyTheme();
onPrefs(() => renderSidebar());
window.addEventListener('hashchange', route);
document.getElementById('sidebar').addEventListener('toggle', (e) => {
  const g = e.target.closest?.('details.nav-group')?.dataset.group;
  if (g) { if (e.target.open) openGroups.add(g); else openGroups.delete(g); }
}, true);
// Favourites are kept on the server (shared with the phone): refresh them on start and on return.
const pullFavs = () => syncFavs().then((r) => { if (r.changed && current?.name !== 'settings') current?.instance?.refresh?.(); }).catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); pullFavs(); } });
window.addEventListener('offline', () => setStale(true));
window.addEventListener('online', () => { poll(); pullFavs(); });

loadLeagues().catch(() => setStale(true)).finally(() => { route(); renderRail(); pullFavs(); });
setInterval(poll, 15_000);
setInterval(renderRail, 60_000);
poll();

// Service workers need a secure context: localhost on the PC, HTTPS for the iPhone version. The Android app
// has its files inside, so it needs none. A relative path: the iPhone version lives in a sub-folder.
if ((!STANDALONE || HOSTED) && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// The phone app has no goal alerts.
if (STANDALONE) {
  const btn = document.getElementById('settingsBtn');
  btn.title = 'الإعدادات';
  btn.setAttribute('aria-label', 'الإعدادات');
}

export { ctx, matchRow };

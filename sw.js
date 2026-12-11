// CySport's service worker for the iPhone version (the phone build on GitHub Pages). scripts/build-mobile.js
// (buildWeb) copies this file to sw.js and fills in VERSION, FILES (every file of the build) and FONT_CSS.
// The app's own files come from the cache, so it opens without a connection. A new version downloads in the
// background and takes over the next time the app starts, so a running app never mixes old and new files.
// Google Fonts: the page's stylesheet and its font files are saved at install (the first visit loads them
// before this worker is in control) and on use. The 365Scores feed and logos pass through (the page keeps feed
// copies itself, in the 'cysport-feed' cache, which this worker never touches).
const VERSION = '5b43b035914d';
const FILES = ["./","core/leagues.js","core/normalize.js","core/routes.js","core/season.js","core/sync.js","core/youtube-core.js","css/app.css","css/pages.css","icons/apple-touch-icon.png","icons/cysport.ico","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","icons/maskable-192.png","icons/maskable-512.png","index.html","js/api.js","js/app.js","js/bracket.js","js/broadcast.js","js/highlights.js","js/icons.js","js/local/db.js","js/local/feed.js","js/local/index.js","js/local/prefs.js","js/local/queue.js","js/local/youtube.js","js/pitch.js","js/prefs.js","js/runtime.js","js/tables.js","js/tracker.js","js/ui.js","js/views/day.js","js/views/favorites.js","js/views/league.js","js/views/leagues.js","js/views/live.js","js/views/match.js","js/views/news.js","js/views/player.js","js/views/search.js","js/views/settings.js","js/views/team.js","manifest.webmanifest"];
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap";
const SHELL = `cysport-web-${VERSION}`;
const FONTS = 'cysport-web-fonts';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// Best effort: without the font the app still works, in the phone's own Arabic font.
async function keepFonts() {
  if (!FONT_CSS) return;
  const cache = await caches.open(FONTS);
  const css = await fetch(FONT_CSS, { mode: 'cors' }); // Google answers CORS; the CSS fits this browser
  if (!css.ok) return;
  await cache.put(FONT_CSS, css.clone());
  const urls = [...(await css.text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
  await Promise.all(urls.map((u) => fetch(u, { mode: 'cors' }).then((r) => (r.ok ? cache.put(u, r) : null))));
}

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's HTTP cache, which could still hold the previous version's files.
  e.waitUntil(Promise.all([
    caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
    keepFonts().catch(() => {}),
  ]));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cysport-web-') && k !== SHELL && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function own(req) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req, { ignoreSearch: true })
    || (req.mode === 'navigate' ? await cache.match('./') : undefined);
  return hit || fetch(req);
}

async function font(req) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(req, { ignoreVary: true }); // saved at install by a CORS request
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(own(req));
  else if (FONT_HOSTS.includes(url.hostname)) e.respondWith(font(req));
});

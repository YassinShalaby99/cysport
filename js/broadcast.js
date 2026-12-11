// Official broadcaster links and legal YouTube Live lookup for live/upcoming matches.
import { get } from './api.js';
import { html, ic, mount } from './ui.js';
import { watchUrl, playerSrc } from './highlights.js';

const BROADCASTERS = [
  { re: /bein\s*sports?/i, label: 'TOD · beIN', url: 'https://www.tod.tv/ar' },
  { re: /أون\s*(تايم\s*)?سبورت|on\s*(time\s*)?sports?/i, label: 'أون سبورت (يوتيوب)', url: 'https://www.youtube.com/@ONTimeSports/streams' },
  { re: /ثمانية|thmanyah/i, label: 'تطبيق ثمانية', url: 'https://thmanyah.com' },
  { re: /شاهد|shahid|\bssc\b/i, label: 'شاهد الرياضي', url: 'https://shahid.mbc.net/ar/sports' },
  { re: /starzplay/i, label: 'STARZPLAY', url: 'https://starzplay.com/ar/sports' },
  { re: /الكأس|الكاس|alkass/i, label: 'قنوات الكأس', url: 'https://www.alkass.net/alkass/live.aspx' },
  { re: /شاشا|shasha/i, label: 'شاشا', url: 'https://shasha.com' },
  { re: /أبو\s*ظبي|ابو\s*ظبي|ad\s*sports/i, label: 'أبوظبي الرياضية', url: 'https://adsports.ae/live' },
  { re: /\bmbc\b/i, label: 'شاهد · MBC', url: 'https://shahid.mbc.net/ar/live' },
];

/** Official legal streaming platform matching a TV channel name, or null. */
export function broadcasterFor(channelName) {
  const s = String(channelName || '');
  return BROADCASTERS.find((b) => b.re.test(s)) || null;
}

/** YouTube search URL filtered to live broadcasts (sp=EgJAAQ%3D%3D). */
export const liveSearchUrl = (d) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`بث مباشر مباراة ${d.home.name} و ${d.away.name}`)}&sp=EgJAAQ%3D%3D`;

/**
 * Where-to-watch card for live and scheduled matches: official TV/streaming platform links,
 * plus an on-demand official YouTube Live check for currently live games.
 */
export function watchBlock(d, { hasYtKey = false } = {}) {
  if (d.status !== 'live' && d.status !== 'scheduled') return html``;
  const channels = d.channels || [];
  const platforms = [];
  const seenUrls = new Set();
  for (const ch of channels) {
    const b = broadcasterFor(ch);
    if (b && !seenUrls.has(b.url)) {
      seenUrls.add(b.url);
      platforms.push({ ...b, channel: ch });
    }
  }
  if (d.status === 'scheduled' && !platforms.length) return html``;

  return html`<div class="card-block watch-card" id="watchCard">
    <h3>${ic('tv')}${d.status === 'live' ? 'مشاهدة المباراة مباشرة' : 'القنوات والمنصات الرسمية'}</h3>
    ${platforms.length ? html`<div class="watch-links">${platforms.map((p) => html`<a class="watch-pill" href="${p.url}" target="_blank" rel="noopener noreferrer">
      ${ic('play')}<span><b>${p.label}</b><small>${p.channel}</small></span></a>`)}</div>` : ''}
    ${d.status === 'live' ? html`<div class="watch-yt" id="watchYt">
      ${hasYtKey
        ? html`<button type="button" class="btn primary" id="ytLiveCheck">${ic('live')}فحص البث الرسمي على يوتيوب</button>`
        : ''}
      <a class="btn" href="${liveSearchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('search')}بحث عن بث مباشر في يوتيوب</a>
    </div>` : ''}
  </div>`;
}

/** Wires the on-demand official YouTube Live check button inside watchBlock. */
export function wireWatchBlock(root, d) {
  const btn = root.querySelector('#ytLiveCheck');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'جارٍ البحث عن بث رسمي…';
    const box = root.querySelector('#watchYt');
    try {
      const r = await get(`/api/match/${d.id}/live-video`, { force: true });
      if (r?.video?.id) {
        mount(box, html`<div class="watch-live-wrap" id="hl">
          <div class="watch-live-bar"><span><span class="dot"></span>بث مباشر عبر يوتيوب${r.video.channel ? ` · ${r.video.channel}` : ''}</span>
            <a class="hl-yt" href="${watchUrl(r.video.id)}" target="_blank" rel="noopener noreferrer">فتح في يوتيوب</a></div>
          <div class="hl-player"><iframe src="${playerSrc(r.video.id)}" title="بث مباشر" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        </div>`);
      } else {
        mount(box, html`<span class="muted" style="font-size:13px">لا يوجد بث مباشر رسمي متاح على يوتيوب لهذه المباراة حالياً.</span>
          <a class="btn" href="${liveSearchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('search')}بحث في يوتيوب</a>`);
      }
    } catch {
      btn.disabled = false;
      btn.innerHTML = `${ic('live')}فحص البث الرسمي على يوتيوب`;
    }
  });
}

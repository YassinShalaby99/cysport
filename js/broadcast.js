// Official broadcaster links (including free-to-air hubs & Universal/App Links)
// and on-demand YouTube Live official broadcast + live Arabic commentary audio paired with the 2D pitch.
import { get } from './api.js';
import { html, ic, mount } from './ui.js';
import { watchUrl, playerSrc } from './highlights.js';
import { openLiveWidget } from './tracker.js';

// Standard https:// Universal Links / Android App Links automatically open the installed official app
// on iOS and Android, and fall back smoothly to the official website when the app is not installed.
const BROADCASTERS = [
  { re: /bein\s*sports?/i, label: 'TOD · beIN', url: 'https://www.tod.tv/ar/sports', free: false },
  { re: /أون\s*(تايم\s*)?سبورت|on\s*(time\s*)?sports?/i, label: 'أون سبورت (يوتيوب)', url: 'https://www.youtube.com/@ONTimeSports/streams', free: true },
  { re: /كورة\s*بلس|kora\s*plus/i, label: 'كورة بلس (يوتيوب)', url: 'https://www.youtube.com/@KoraPlusTV/streams', free: true },
  { re: /ثمانية|thmanyah/i, label: 'تطبيق ثمانية', url: 'https://thmanyah.com', free: true },
  { re: /شاهد|shahid|\bssc\b/i, label: 'شاهد الرياضي', url: 'https://shahid.mbc.net/ar/sports', free: false },
  { re: /starzplay|ستارز\s*بلاي/i, label: 'STARZPLAY', url: 'https://www.starzplay.com/ar/sports', free: false },
  { re: /الكأس|الكاس|alkass/i, label: 'شوف · قنوات الكأس', url: 'https://shoof.alkass.net', free: true },
  { re: /أبو\s*ظبي|ابو\s*ظبي|ad\s*sports/i, label: 'أبوظبي الرياضية', url: 'https://www.adsports.ae', free: true },
  { re: /دبي\s*الرياض|dubai\s*sports/i, label: 'دبي الرياضية · Dubai+', url: 'https://www.dubaiplus.net', free: true },
  { re: /شاشا|shasha/i, label: 'شاشا', url: 'https://shasha.com', free: false },
  { re: /\bmbc\b/i, label: 'شاهد · MBC', url: 'https://shahid.mbc.net/ar/live', free: true },
  { re: /fifa\s*\+/i, label: 'FIFA+', url: 'https://www.fifa.com/fifaplus/ar', free: true },
  { re: /uefa\.tv/i, label: 'UEFA.tv', url: 'https://www.uefa.tv/', free: true },
];

// Official free/regional competition hubs shown when channels are missing (or always for FTA regional cups/leagues).
const LEAGUE_HUBS = [
  { ids: [552, 553, 7808, 5595], label: 'أون سبورت (يوتيوب)', url: 'https://www.youtube.com/@ONTimeSports/streams', channel: 'البث الرسمي المجاني', free: true },
  { ids: [649, 5501, 6164], label: 'تطبيق ثمانية', url: 'https://thmanyah.com', channel: 'الناقل الرسمي', free: true, fallbackOnly: true },
  { ids: [624, 627, 5581, 167, 588], label: 'CAF TV (يوتيوب)', url: 'https://www.youtube.com/@CAFTV/streams', channel: 'التغطية الرسمية للاتحاد الأفريقي', free: true },
  { ids: [623, 568, 6196], label: 'AFC Hub (يوتيوب)', url: 'https://www.youtube.com/@TheAFCHub/streams', channel: 'البث والتغطية الرسمية لآسيا', free: true },
  { ids: [8268, 570], label: 'FIFA+', url: 'https://www.fifa.com/fifaplus/ar', channel: 'منصة FIFA الرسمية', free: true },
  { ids: [572, 573, 7685, 472, 7016, 6071], label: 'UEFA.tv', url: 'https://www.uefa.tv/', channel: 'منصة UEFA الرسمية', free: true, fallbackOnly: true },
];

/** Official legal streaming platform matching a TV channel name, or null. */
export function broadcasterFor(channelName) {
  const s = String(channelName || '');
  return BROADCASTERS.find((b) => b.re.test(s)) || null;
}

/** Resolves deduplicated official platforms (channel matches + competition official free hubs) for a match. */
export function platformsFor(d) {
  const platforms = [];
  const seenUrls = new Set();
  for (const ch of d?.channels || []) {
    const b = broadcasterFor(ch);
    if (b && !seenUrls.has(b.url)) {
      seenUrls.add(b.url);
      platforms.push({ label: b.label, url: b.url, free: Boolean(b.free), channel: ch });
    }
  }
  const lid = Number(d?.leagueId);
  for (const hub of LEAGUE_HUBS) {
    if (!hub.ids.includes(lid)) continue;
    if (hub.fallbackOnly && platforms.length > 0) continue;
    if (!seenUrls.has(hub.url)) {
      seenUrls.add(hub.url);
      platforms.push({ label: hub.label, url: hub.url, free: Boolean(hub.free), channel: hub.channel });
    }
  }
  return platforms;
}

/** YouTube search URL filtered to live broadcasts (sp=EgJAAQ%3D%3D). */
export const liveSearchUrl = (d) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`بث مباشر مباراة ${d.home.name} و ${d.away.name}`)}&sp=EgJAAQ%3D%3D`;

/** YouTube search URL filtered to live Arabic commentary / watch-along streams (sp=EgJAAQ%3D%3D). */
export const commentarySearchUrl = (d) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`بث مباشر تعليق مباراة ${d.home.name} و ${d.away.name}`)}&sp=EgJAAQ%3D%3D`;

function ytActionButtons(d, hasYtKey) {
  if (hasYtKey) {
    return html`
      <button type="button" class="btn primary" data-yt-live="commentary">${ic('headphones')}تعليق مباشر صوتي (يوتيوب)</button>
      <button type="button" class="btn" data-yt-live="official">${ic('live')}فحص البث الرسمي (يوتيوب)</button>
      <a class="btn" href="${commentarySearchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('search')}بحث تعليق في يوتيوب</a>
    `;
  }
  return html`
    <a class="btn primary" href="${commentarySearchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('headphones')}تعليق مباشر على يوتيوب</a>
    <a class="btn" href="${liveSearchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('live')}بحث عن بث مباشر</a>
    <a class="watch-hint" href="#/settings">أضف مفتاح YouTube في الإعدادات للتشغيل داخل الصفحة</a>
  `;
}

/**
 * Where-to-watch & live audio commentary card for live and scheduled matches:
 * official TV/free-to-air streaming hubs, plus on-demand live Arabic commentary & official YouTube Live.
 */
export function watchBlock(d, { hasYtKey = false } = {}) {
  const isLive = d.status === 'live' || d.status === 'suspended';
  if (!isLive && d.status !== 'scheduled') return html``;
  const platforms = platformsFor(d);
  if (d.status === 'scheduled' && !platforms.length) return html``;

  return html`<div class="card-block watch-card" id="watchCard" data-yt-key="${hasYtKey ? '1' : '0'}">
    <h3>${ic(isLive ? 'headphones' : 'tv')}${isLive ? 'المشاهدة والتعليق المباشر' : 'القنوات والمنصات الرسمية'}
      ${isLive ? html`<small class="muted">روابط رسمية · تعليق صوتي مع الملعب 2D</small>` : ''}</h3>
    ${platforms.length ? html`<div class="watch-links">${platforms.map((p) => html`<a class="watch-pill ${p.free ? 'free' : ''}" href="${p.url}" target="_blank" rel="noopener noreferrer">
      ${ic('play')}<span><b>${p.label}${p.free ? html`<em class="free-tag">مجاني</em>` : ''}</b><small>${p.channel}</small></span></a>`)}</div>` : ''}
    ${isLive ? html`<div class="watch-yt" id="watchYt">${ytActionButtons(d, hasYtKey)}</div>` : ''}
  </div>`;
}

/** Wires on-demand official YouTube Live & live Arabic commentary audio (paired with 2D live pitch). */
export function wireWatchBlock(root, d) {
  const card = root.querySelector('#watchCard');
  const box = root.querySelector('#watchYt');
  if (!card || !box) return;
  const hasYtKey = card.dataset.ytKey === '1';

  function bindButtons() {
    box.querySelectorAll('[data-yt-live]').forEach((btn) => btn.addEventListener('click', () => runCheck(btn.dataset.ytLive)));
  }

  function restoreButtons(notice = '') {
    mount(box, html`${notice ? html`<span class="watch-msg">${notice}</span>` : ''}${ytActionButtons(d, hasYtKey)}`);
    bindButtons();
  }

  async function runCheck(mode) {
    const isComm = mode === 'commentary';
    box.querySelectorAll('[data-yt-live]').forEach((b) => { b.disabled = true; });
    const active = box.querySelector(`[data-yt-live="${mode}"]`);
    if (active) active.textContent = isComm ? 'جارٍ البحث عن تعليق مباشر…' : 'جارٍ البحث عن بث رسمي…';

    try {
      const r = await get(`/api/match/${d.id}/live-video?mode=${mode}`, { force: true });
      if (r?.video?.id) {
        const hasTracker = Boolean(root.querySelector('#trackerCard'));
        const startCompact = isComm;
        const label = isComm ? 'تعليق مباشر صوتي' : 'بث مباشر عبر يوتيوب';
        mount(box, html`<div class="watch-live-wrap" id="hl">
          <div class="watch-live-bar">
            <span><span class="dot"></span>${label}${r.video.channel ? ` · ${r.video.channel}` : ''}</span>
            <div class="watch-live-ctrls">
              ${hasTracker ? html`<button type="button" class="btn-mini primary" id="ytPairPitch">${ic('pitch')}فتح الملعب 2D معه</button>` : ''}
              <button type="button" class="btn-mini" id="ytSizeToggle">${startCompact ? 'تكبير الفيديو' : 'وضع صوتي مصغّر'}</button>
              <a class="hl-yt" href="${watchUrl(r.video.id)}" target="_blank" rel="noopener noreferrer">يوتيوب</a>
              <button type="button" class="btn-mini" id="ytClose" aria-label="إغلاق">×</button>
            </div>
          </div>
          <div class="hl-player ${startCompact ? 'audio-bar' : ''}" id="ytLiveFrame">
            <iframe src="${playerSrc(r.video.id)}" title="${label}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
          </div>
        </div>`);

        const frame = box.querySelector('#ytLiveFrame');
        const toggleBtn = box.querySelector('#ytSizeToggle');
        toggleBtn?.addEventListener('click', () => {
          const compact = frame.classList.toggle('audio-bar');
          toggleBtn.textContent = compact ? 'تكبير الفيديو' : 'وضع صوتي مصغّر';
        });
        box.querySelector('#ytPairPitch')?.addEventListener('click', (e) => {
          frame.classList.add('audio-bar');
          if (toggleBtn) toggleBtn.textContent = 'تكبير الفيديو';
          if (openLiveWidget(root, 'lmt')) {
            e.currentTarget.remove();
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
        box.querySelector('#ytClose')?.addEventListener('click', () => restoreButtons());
      } else {
        restoreButtons(isComm
          ? 'لم يُعثر على بث تعليق صوتي مباشر حالياً — يمكنك البحث مباشرة في يوتيوب:'
          : 'لا يوجد بث مباشر رسمي متاح على يوتيوب لهذه المباراة حالياً.');
      }
    } catch {
      restoreButtons('تعذر الاتصال بيوتيوب حالياً، حاول مرة أخرى.');
    }
  }

  bindButtons();
}

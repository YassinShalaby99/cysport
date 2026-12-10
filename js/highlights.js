// Match highlights: the card on a finished game's page, and the YouTube player it opens on a tap.
// Nothing from YouTube loads before the tap; the card shows the teams and the score.
import { html, img, ic } from './ui.js';

export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
export const playerSrc = (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
export const searchUrl = (d) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`ملخص مباراة ${d.home.name} و ${d.away.name}`)}`;

/** The summary tab's first block: the video card, a YouTube search when there is no video, or nothing before full-time. */
export function highlightsBlock(d) {
  if (d.status !== 'finished') return html``;
  if (!d.video) {
    return html`<a class="hl-search" href="${searchUrl(d)}" target="_blank" rel="noopener noreferrer">${ic('search')}ابحث عن الملخص في يوتيوب</a>`;
  }
  const { id } = d.video;
  return html`<div class="card-block hl" id="hl">
    <h3>${ic('play')}ملخص المباراة <a class="hl-yt" href="${watchUrl(id)}" target="_blank" rel="noopener noreferrer">فتح في يوتيوب</a></h3>
    <button type="button" class="hl-play" data-video="${id}" aria-label="تشغيل ملخص المباراة">
      <span class="hl-teams">${img(d.home.logo, d.home.name)}<b class="ltr">${d.awayScore} - ${d.homeScore}</b>${img(d.away.logo, d.away.name)}</span>
      <span class="hl-btn">${ic('play')}</span>
    </button>
  </div>`;
}

/** Swaps the card's button for the playing video. */
export function openPlayer(button) {
  const frame = document.createElement('iframe');
  frame.src = playerSrc(button.dataset.video);
  frame.title = 'ملخص المباراة';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  // YouTube refuses to play without the page's origin as referrer.
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  const box = document.createElement('div');
  box.className = 'hl-player';
  box.append(frame);
  button.replaceWith(box);
}

// Lineups drawn on a vertical pitch: home in the bottom half attacking up,
// away in the top half attacking down.
import { html, img, raw, playerLink } from './ui.js';

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Shirt colors for both teams, kept distinguishable. */
export function kitColors(home, away) {
  let h = hexToRgb(home?.color) || [23, 227, 162];
  let a = hexToRgb(away?.color) || [76, 141, 255];
  if (dist(h, a) < 90) a = lum(h) > 0.6 ? [30, 41, 59] : [245, 247, 250];
  const css = (c) => `rgb(${c.join(',')})`;
  const ink = (c) => (lum(c) > 0.62 ? '#0b1220' : '#ffffff');
  return { home: { bg: css(h), ink: ink(h) }, away: { bg: css(a), ink: ink(a) } };
}

export const ratingClass = (r) => (r >= 8 ? 'r-top' : r >= 7 ? 'r-good' : r >= 6 ? 'r-ok' : 'r-low');

function eventIcons(p) {
  const out = [];
  for (const e of p.events) {
    if (e === 'goal') out.push(html`<i class="pe goal" title="هدف"></i>`);
    else if (e === 'own') out.push(html`<i class="pe own" title="هدف عكسي"></i>`);
    else if (e === 'yellow') out.push(html`<i class="pe yc" title="بطاقة صفراء"></i>`);
    else if (e === 'red') out.push(html`<i class="pe rc" title="بطاقة حمراء"></i>`);
    else if (e === 'assist') out.push(html`<i class="pe as" title="صناعة">A</i>`);
  }
  return out;
}

function player(p, side, kit) {
  if (p.x == null || p.y == null) return '';
  // y: 0 = own goal line, 100 = attacking line. Keep players inside their half with comfortable vertical breathing room.
  const top = side === 'home' ? 93.5 - p.y * 0.37 : 6.5 + p.y * 0.37;
  const left = side === 'home' ? p.x : 100 - p.x;
  const l = Math.min(92, Math.max(8, left));
  const href = p.athleteId ? raw(` href="#/player/${Number(p.athleteId)}"`) : '';
  return html`<a class="pl"${href} style="top:${top}%;left:${l}%;--kit:${kit.bg};--ink:${kit.ink}" title="${p.name}${p.position ? ` · ${p.position}` : ''}">
    <span class="shirt">${p.number ?? ''}${p.rating ? html`<b class="rt ${ratingClass(p.rating)}">${p.rating.toFixed(1)}</b>` : ''}${p.subOut ? html`<b class="so" title="خرج">↓${p.subOut}</b>` : ''}</span>
    <span class="nm">${p.short || p.name}</span>
    ${p.events.length ? html`<span class="evs">${eventIcons(p)}</span>` : ''}
  </a>`;
}

export function pitch(lineups, home, away) {
  const kit = kitColors(home, away);
  const H = lineups.home; const A = lineups.away;
  return html`<div class="pitch-wrap">
    <div class="pitch-head away">${img(away.logo, away.name)}<b>${away.name}</b><span class="fm ltr">${A?.formation || ''}</span></div>
    <div class="pitch">
      <div class="lines">
        <i class="half"></i><i class="circle"></i><i class="spot c"></i>
        <i class="box top"></i><i class="six top"></i><i class="spot top"></i><i class="arc top"></i>
        <i class="box bot"></i><i class="six bot"></i><i class="spot bot"></i><i class="arc bot"></i>
      </div>
      ${A ? A.starters.map((p) => player(p, 'away', kit.away)) : ''}
      ${H ? H.starters.map((p) => player(p, 'home', kit.home)) : ''}
    </div>
    <div class="pitch-head home">${img(home.logo, home.name)}<b>${home.name}</b><span class="fm ltr">${H?.formation || ''}</span></div>
  </div>`;
}

/** Bench / missing / coach columns under the pitch. */
export function squadLists(lineups, home, away) {
  const col = (lu, t) => {
    if (!lu) return html`<div class="sq-col"><h4>${img(t.logo)}${t.name}</h4><p class="muted">غير متوفر</p></div>`;
    return html`<div class="sq-col">
      <h4>${img(t.logo)}${t.name}</h4>
      ${lu.coach ? html`<div class="coach"><span class="muted">المدرب</span><b>${playerLink(lu.coachId, lu.coach)}</b></div>` : ''}
      ${lu.bench.length ? html`<h5>البدلاء</h5>
      <ul class="plist">${lu.bench.map((p) => html`<li>
        ${p.photo ? playerLink(p.athleteId, img(p.photo, p.name, 'ph')) : ''}<span class="no">${p.number ?? ''}</span>
        <span class="pn">${playerLink(p.athleteId, p.name)}${p.subIn ? html`<small class="in">↑ ${p.subIn.minute}${p.subIn.added ? `+${p.subIn.added}` : ''}' بدلاً من ${p.subIn.for}</small>` : html`<small>${p.position || ''}</small>`}</span>
        ${p.rating ? html`<b class="rt ${ratingClass(p.rating)}">${p.rating.toFixed(1)}</b>` : ''}
      </li>`)}</ul>` : ''}
      ${lu.missing.length ? html`<h5>الغائبون</h5><ul class="plist miss">${lu.missing.map((p) => html`<li>
        ${p.photo ? playerLink(p.athleteId, img(p.photo, p.name, 'ph')) : ''}<span class="pn">${playerLink(p.athleteId, p.name)}<small>${p.reason}${p.expectedReturn ? ` · العودة: ${p.expectedReturn}` : ''}</small></span>
      </li>`)}</ul>` : ''}
    </div>`;
  };
  return html`<div class="sq-cols">${col(lineups.home, home)}${col(lineups.away, away)}</div>`;
}

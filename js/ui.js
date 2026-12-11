// Safe HTML templating + shared components.
import { icon } from './icons.js';
import { fmtTime, countdown, fmtDay, ago } from './api.js';
import { isFav } from './prefs.js';
import { STANDALONE } from './runtime.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
const render = (v) => {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
};
/** Tagged template: interpolations are escaped unless wrapped in raw() or produced by html``. */
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new Raw(out);
}
export const ic = (name, cls) => raw(icon(name, cls));

/** Content wrapped in a link to the player page, when the athlete id is known. */
export const playerLink = (id, content, cls = '') => (id ? html`<a class="plink ${cls}" href="#/player/${id}">${content}</a>` : content);

export function img(src, alt = '', cls = '') {
  if (!src) return html`<span class="img-ph ${cls}" aria-hidden="true"></span>`;
  return html`<img src="${src}" alt="${alt}" class="${cls}" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`;
}

/** Status line under the score/time. */
export function statusBadge(m) {
  switch (m.status) {
    case 'live': return html`<span class="st live"><span class="dot"></span>${m.minute || 'مباشر'}</span>`;
    case 'finished': return html`<span class="st done">${m.statusText && m.statusText !== 'انتهت' ? m.statusText : 'انتهت'}</span>`;
    case 'postponed': return html`<span class="st warn">تأجلت</span>`;
    case 'cancelled': return html`<span class="st warn">ألغيت</span>`;
    case 'suspended': return html`<span class="st warn">${m.statusText || 'متوقفة'}</span>`;
    default: {
      const cd = countdown(m.start);
      return cd ? html`<span class="st soon">${cd}</span>` : html`<span class="st">لم تبدأ</span>`;
    }
  }
}

export function scoreBlock(m) {
  const scored = m.homeScore !== null && m.homeScore !== undefined && ['live', 'finished', 'suspended'].includes(m.status);
  if (!scored) {
    return html`<div class="kick">${fmtTime(m.start)}</div>`;
  }
  // LTR block: home score is on the right in RTL layout, so print away first.
  return html`<div class="score"><span class="num">${m.awayScore}</span><i>-</i><span class="num">${m.homeScore}</span></div>
    ${m.pens ? html`<div class="pens">ترجيح <span class="ltr">${m.pens.away}-${m.pens.home}</span></div>` : ''}
    ${m.agg ? html`<div class="agg">مجموع <span class="ltr">${m.agg.away}-${m.agg.home}</span></div>` : ''}`;
}

/** One match row (a link to the match page). */
export function matchRow(m, { showLeague = false, showDate = false, showBadge = false, league = null } = {}) {
  const fav = isFav(m.home.id) || isFav(m.away.id);
  const lose = (side) => m.status === 'finished' && m.winner && m.winner !== 'draw' && m.winner !== side ? 'lose' : '';
  const meta = [];
  if (showBadge && m.importance?.badge) meta.push(html`<span class="imp-tag">${ic('bolt')}${m.importance.badge}</span>`);
  if (showDate) meta.push(html`<span>${ic('calendar')}${fmtDay(m.start)}</span>`);
  if (showLeague && league) meta.push(html`<span>${img(league.logo, '', '')}${league.ar}</span>`);
  if (m.channels?.length) meta.push(html`<span class="ch">${ic('tv')}${m.channels.slice(0, 2).join(' · ')}</span>`);
  if (m.venue) meta.push(html`<span>${ic('stadium')}${m.venue}</span>`);
  if (m.roundLabel) meta.push(html`<span>${ic('flag')}${m.roundLabel}</span>`);
  return html`<a class="match st-${m.status} ${fav ? 'fav' : ''}" href="#/match/${m.id}" data-id="${m.id}" data-sig="${sig(m)}">
    <div class="team home ${lose('home')}"><span class="name">${m.home.name}</span>${img(m.home.logo, m.home.name)}</div>
    <div class="mid">${scoreBlock(m)}${statusBadge(m)}</div>
    <div class="team away ${lose('away')}">${img(m.away.logo, m.away.name)}<span class="name">${m.away.name}</span></div>
    ${meta.length ? html`<div class="meta">${meta}</div>` : ''}
  </a>`;
}

/** Signature of the parts that change during a game, used to flash updated rows. */
export const sig = (m) => `${m.status}|${m.homeScore}|${m.awayScore}|${m.minute || ''}`;

export function leagueGroup(league, matches, opts = {}) {
  return html`<section class="group" style="--lg:${league.accent || 'var(--accent)'}">
    <div class="group-head">
      ${img(league.logo, league.ar)}
      <div class="t">${league.ar}<small>${league.en || ''}${league.country ? ` · ${league.country}` : ''}</small></div>
      <div class="links">
        ${league.table !== false ? html`<a href="#/league/${league.id}/table">الترتيب</a>` : ''}
        <a class="keep" href="#/league/${league.id}">${ic('chevL')}</a>
      </div>
    </div>
    ${matches.map((m) => matchRow(m, opts))}
  </section>`;
}

/**
 * Headlines. Articles live on the source's site: they open in a new tab, and neither the link
 * nor the image is sent this page's address.
 */
export function newsList(items, { about = false } = {}) {
  return html`<div class="news-list">${items.map((n) => html`<a class="news-item" href="${n.url}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">
    ${n.image ? html`<img class="news-img" src="${n.image}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.removeAttribute('src')">`
      : html`<span class="news-img ph"></span>`}
    <span class="news-body"><b>${n.title}</b>
      <small>${about && n.about ? html`<span class="about">${img(n.about.logo, '')}${n.about.name}</span>` : ''}${n.source ? html`<span>${n.source}</span>` : ''}${n.date ? html`<span>${ago(n.date)}</span>` : ''}</small>
    </span>
  </a>`)}</div>`;
}

/** Headlines, or a word that there are none right now. */
export const newsBlock = (items, opts) => (items?.length ? newsList(items, opts)
  : emptyState('news', 'لا توجد أخبار الآن', 'تظهر هنا آخر العناوين من 365Scores.'));

export function emptyState(iconName, title, text = '', action = '') {
  return html`<div class="empty"><div class="ico">${ic(iconName)}</div><h4>${title}</h4>${text ? html`<p>${text}</p>` : ''}${action}</div>`;
}

export function skeleton(rows = 3) {
  return html`${Array.from({ length: rows }, (_, i) => html`<div class="skel" style="height:${i === 0 ? 64 : 150}px;margin-bottom:14px"></div>`)}`;
}

export function errorState(err, retryHash = location.hash) {
  const msg = err?.message === 'Failed to fetch'
    ? (STANDALONE ? 'تحقق من اتصالك بالإنترنت وحاول مرة أخرى.' : 'الخادم غير متاح. تأكد أن CySport يعمل.')
    : 'حاول مرة أخرى بعد قليل.';
  return emptyState('wifiOff', 'تعذر تحميل البيانات', msg,
    html`<a class="btn" href="${retryHash}" onclick="location.reload()">${ic('refresh')}إعادة المحاولة</a>`);
}

/** Center the active tab inside a horizontally scrollable .tabs strip (RTL-safe, no vertical scroll). */
export function scrollActiveTab(root) {
  const bar = root?.querySelector('.tabs');
  const on = bar?.querySelector('a.on');
  if (!bar || !on) return;
  const delta = (on.getBoundingClientRect().left + on.offsetWidth / 2) - (bar.getBoundingClientRect().left + bar.clientWidth / 2);
  bar.scrollLeft += delta;
}

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2200);
}

export function formPills(form = []) {
  const label = { W: 'ف', D: 'ت', L: 'خ', '-': '-' };
  return html`<span class="form">${form.map((r) => html`<i class="f-${r}">${label[r] || r}</i>`)}</span>`;
}

/** Replace the view's HTML. */
export const mount = (el, content) => { el.innerHTML = String(content); };

/**
 * The context the router gives one page: the shared one (leagues and the rest, read live) with this page's
 * own alive(). A page that was left keeps answering false, so its late replies and timers cannot draw over
 * the page that replaced it.
 */
export function pageContext(shared, alive) {
  const page = Object.create(shared);
  page.alive = alive;
  return page;
}

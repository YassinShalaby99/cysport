// Knockout bracket: one column per round, right to left; connected rounds are joined as a tree.
import { fmtDayShort, fmtTime } from './api.js';
import { html, ic, img } from './ui.js';
import { isFav } from './prefs.js';

/** The team's goals in a game, whichever side it played on. */
const goalsOf = (g, teamId) => (g.home.id === teamId ? g.homeScore : g.awayScore);
const pensOf = (g, teamId) => (g.pens ? (g.home.id === teamId ? g.pens.home : g.pens.away) : null);

function sideRow(t, tie, side, g0) {
  if (!t) return html`<div class="tie-team tbd"><span class="ph"></span><span class="nm">لم يتحدد</span></div>`;
  const res = tie.winner ? (tie.winner === side ? 'win' : 'lose') : '';
  let score = tie.score ? tie.score[side === 'home' ? 0 : 1] : null;
  if (score === null && g0 && (g0.status === 'live' || g0.status === 'finished')) score = goalsOf(g0, t.id);
  return html`<div class="tie-team ${res}" title="${t.name}">${img(t.logo, t.name)}<span class="nm">${t.name}</span>${score !== null ? html`<b class="sc">${score}</b>` : ''}</div>`;
}

function footer(tie) {
  const [g0, g1] = tie.games;
  if (g1) {
    // Two legs: each its own link, with its score from the first-named side.
    return html`<div class="tie-foot legs">${tie.games.map((g, i) => {
      const scored = g.homeScore != null && g.awayScore != null && (g.status === 'live' || g.status === 'finished' || g.status === 'suspended');
      const tail = scored
        ? html`<span class="ltr">${goalsOf(g, tie.home?.id)}-${goalsOf(g, tie.away?.id)}</span>`
        : g.status === 'postponed' ? html`<span class="warn">تأجلت</span>`
          : g.status === 'cancelled' ? html`<span class="warn">ألغيت</span>`
            : html`<span>${fmtDayShort(g.start)}</span>`;
      return html`<a href="#/match/${g.id}" class="${g.status === 'live' ? 'live' : ''}">${i ? 'إياب' : 'ذهاب'} ${tail}</a>`;
    })}</div>`;
  }
  if (g0?.status === 'live') return html`<div class="tie-foot live"><span class="dot"></span>${g0.minute || 'مباشر'}</div>`;
  if (g0?.status === 'finished') {
    const p = Array.isArray(tie.pens) && tie.pens.length === 2
      ? tie.pens
      : (tie.home && tie.away ? [pensOf(g0, tie.home.id), pensOf(g0, tie.away.id)] : [null, null]);
    if (p[0] !== null && p[1] !== null) return html`<div class="tie-foot">ترجيح <span class="ltr">${p[0]}-${p[1]}</span></div>`;
    if (g0.statusText && g0.statusText !== 'انتهت') return html`<div class="tie-foot">${g0.statusText}</div>`;
    return html`<div class="tie-foot">${fmtDayShort(g0.start)}</div>`;
  }
  if (g0?.status === 'postponed') return html`<div class="tie-foot warn">تأجلت</div>`;
  if (tie.start) return html`<div class="tie-foot">${fmtDayShort(tie.start)} · <span class="ltr">${fmtTime(tie.start)}</span></div>`;
  return html`<div class="tie-foot muted">لم يحدد الموعد</div>`;
}

function tieCard(tie) {
  const g0 = tie.games.length === 1 ? tie.games[0] : null;
  const fav = [tie.home, tie.away].some((t) => t && isFav(t.id));
  const teams = html`${sideRow(tie.home, tie, 'home', g0)}${sideRow(tie.away, tie, 'away', g0)}`;
  // One game: the card opens it. Two legs: the footer holds a link per leg (no links inside links).
  return html`<div class="tie ${fav ? 'fav' : ''} ${g0?.status === 'live' ? 'is-live' : ''}">
    ${g0 ? html`<a class="tie-main" href="#/match/${g0.id}">${teams}</a>` : html`<div class="tie-main">${teams}</div>`}
    ${footer(tie)}
  </div>`;
}

/** The whole bracket. Connected rounds line up as a tree; rounds drawn one at a time are plain columns. */
export function bracketView(b) {
  const tree = b.stages.some((s) => s.connected);
  const finalStage = b.stages.find((s) => s.final);
  const third = finalStage && finalStage.ties.length > 1;
  return html`<div class="bracket-wrap" id="bracketWrap">
    <div class="bracket ${tree ? 'tree' : 'list'} ${third ? 'has-third' : ''}">
      ${b.stages.map((s, i) => {
        const fed = i > 0 && b.stages[i - 1].connected;
        const [main, ...extra] = s.final ? s.ties : [null];
        const ties = s.final ? [main] : s.ties;
        return html`<section class="br-col ${s.connected ? 'conn' : ''} ${fed ? 'fed' : ''} ${s.num === b.current ? 'cur' : ''}" data-stage="${s.num}">
          <h4>${s.final ? ic('trophy') : ''}${s.name}${s.ties.length > 1 && !s.final ? html`<small>${s.ties.length}</small>` : ''}</h4>
          <div class="br-ties">${ties.map((t) => html`<div class="br-slot">${tieCard(t)}</div>`)}</div>
          ${extra.length ? html`<div class="br-extra">${extra.map((t) => html`<div class="lbl">${t.label || ''}</div>${tieCard(t)}`)}</div>` : ''}
        </section>`;
      })}
    </div>
  </div>`;
}

/** Bring the current round into view. */
export function scrollToCurrent(root) {
  const col = root.querySelector('.br-col.cur');
  const wrap = root.querySelector('#bracketWrap');
  if (!col || !wrap) return;
  // RTL: line the round's right edge up with the box's right edge (scrollLeft runs negative to the left).
  wrap.scrollLeft += col.getBoundingClientRect().right - wrap.getBoundingClientRect().right;
}

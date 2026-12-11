// Live match tracker: interactive 2D live pitch / momentum widget (loaded on tap only)
// plus a 100% native SVG Shot Map & Cumulative xG Momentum Timeline (works offline on all devices).
import { html, ic, img, raw } from './ui.js';

function withTheme(url) {
  if (!url) return null;
  const dark = document.documentElement.dataset.theme !== 'light';
  try {
    const u = new URL(url);
    if (u.searchParams.has('them')) u.searchParams.set('them', dark ? 'dark' : 'light');
    return u.toString();
  } catch { return url; }
}

/**
 * Interactive 2D Live Match Tracker card (above tabs on live games, or compact toggle on finished games).
 * Never loads third-party iframes until the user explicitly taps to open.
 */
export function liveTrackerCard(d) {
  if (!d.tracker || (!d.tracker.lmt && !d.tracker.momentum)) return html``;
  if (d.status !== 'live' && d.status !== 'suspended') return html``;
  return html`<div class="card-block tracker-live" id="trackerCard">
    <h3>${ic('pitch')}المتابع المباشر للمباراة <small class="muted">حركة الكرة والزخم لحظة بلحظة</small></h3>
    <div class="tracker-actions">
      ${d.tracker.lmt ? html`<button type="button" class="btn primary" data-widget="lmt" data-url="${d.tracker.lmt}">${ic('pitch')}فتح الملعب التفاعلي 2D</button>` : ''}
      ${d.tracker.momentum ? html`<button type="button" class="btn" data-widget="momentum" data-url="${d.tracker.momentum}">${ic('chart')}موجة الزخم المباشر</button>` : ''}
    </div>
    <div id="trackerBox"></div>
  </div>`;
}

/** Opens a specific live tracker widget ('lmt' or 'momentum') inside #trackerCard if available. */
export function openLiveWidget(root, kind = 'lmt') {
  const card = root.querySelector('#trackerCard');
  if (!card) return false;
  const btn = card.querySelector(`[data-widget="${kind}"]`) || card.querySelector('[data-widget]');
  if (!btn) return false;
  const url = withTheme(btn.dataset.url);
  const box = card.querySelector('#trackerBox');
  if (!url || !box) return false;
  card.querySelectorAll('[data-widget]').forEach((b) => b.classList.toggle('primary', b === btn));
  box.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = `tracker-frame ${btn.dataset.widget === 'momentum' ? 'mom' : 'lmt'}`;
  const iframe = document.createElement('iframe');
  iframe.src = url;
  iframe.title = btn.dataset.widget === 'momentum' ? 'موجة الزخم المباشر' : 'الملعب التفاعلي المباشر';
  iframe.referrerPolicy = 'no-referrer';
  iframe.loading = 'eager';
  wrap.append(iframe);
  box.append(wrap);
  return true;
}

/** Wires tap-to-open for the 2D live pitch and momentum widgets. */
export function wireLiveTracker(root) {
  const card = root.querySelector('#trackerCard');
  if (!card) return;
  card.querySelectorAll('[data-widget]').forEach((btn) => btn.addEventListener('click', () => {
    openLiveWidget(root, btn.dataset.widget);
  }));
}

// ---------- Native SVG Shot Map & Cumulative xG Momentum Timeline ----------

const OUTCOME_CLASS = { 0: 'goal', 2: 'saved', 3: 'post', 1: 'off', 4: 'blocked' };

function buildXgCurve(shots, side, maxMin, maxXg) {
  const W = 540; const H = 130; const L = 36; const T = 14;
  const xAt = (m) => L + (Math.min(maxMin, Math.max(0, m)) / maxMin) * W;
  const yAt = (v) => T + H - (v / maxXg) * H;

  let acc = 0;
  let d = `M ${xAt(0).toFixed(1)} ${yAt(0).toFixed(1)}`;
  const goals = [];
  for (const s of shots) {
    if (s.side !== side) continue;
    const x = xAt(s.time);
    d += ` L ${x.toFixed(1)} ${yAt(acc).toFixed(1)}`;
    acc += s.xg;
    d += ` L ${x.toFixed(1)} ${yAt(acc).toFixed(1)}`;
    if (s.outcome === 0) goals.push({ x, y: yAt(acc), minute: s.minute, player: s.player });
  }
  const endX = xAt(maxMin);
  d += ` L ${endX.toFixed(1)} ${yAt(acc).toFixed(1)}`;
  const area = `${d} L ${endX.toFixed(1)} ${yAt(0).toFixed(1)} L ${xAt(0).toFixed(1)} ${yAt(0).toFixed(1)} Z`;
  return { d, area, total: acc, goals };
}

function xgSvg(shots, home, away) {
  const maxMin = Math.max(90, ...shots.map((s) => Math.ceil(s.time)));
  const homeSum = shots.filter((s) => s.side === 'home').reduce((a, s) => a + s.xg, 0);
  const awaySum = shots.filter((s) => s.side === 'away').reduce((a, s) => a + s.xg, 0);
  const maxXg = Math.max(1, Math.ceil(Math.max(homeSum, awaySum) * 1.15 * 4) / 4);
  const h = buildXgCurve(shots, 'home', maxMin, maxXg);
  const a = buildXgCurve(shots, 'away', maxMin, maxXg);
  const W = 540; const H = 130; const L = 36; const T = 14;
  const xAt = (m) => L + (m / maxMin) * W;
  const yAt = (v) => T + H - (v / maxXg) * H;
  const yTicks = [0, maxXg / 2, maxXg];
  const xTicks = [0, 15, 30, 45, 60, 75, 90];

  const svg = `<svg class="xg-svg" viewBox="0 0 596 172" role="img" aria-label="تطور الأهداف المتوقعة xG">
    ${yTicks.map((v) => `<line class="grid" x1="${L}" y1="${yAt(v).toFixed(1)}" x2="${L + W}" y2="${yAt(v).toFixed(1)}"/>
      <text class="ax" x="${L - 6}" y="${(yAt(v) + 4).toFixed(1)}" text-anchor="end">${v.toFixed(1)}</text>`).join('')}
    <line class="ht" x1="${xAt(45).toFixed(1)}" y1="${T}" x2="${xAt(45).toFixed(1)}" y2="${T + H}"/>
    ${xTicks.map((m) => `<text class="ax" x="${xAt(m).toFixed(1)}" y="${T + H + 18}" text-anchor="middle">${m}'</text>`).join('')}
    <path class="area home" d="${h.area}"/>
    <path class="area away" d="${a.area}"/>
    <path class="line home" d="${h.d}"/>
    <path class="line away" d="${a.d}"/>
    ${h.goals.map((g) => `<circle class="gdot home" cx="${g.x.toFixed(1)}" cy="${g.y.toFixed(1)}" r="5"><title>${home.name} · ${g.player} ${g.minute}</title></circle>`).join('')}
    ${a.goals.map((g) => `<circle class="gdot away" cx="${g.x.toFixed(1)}" cy="${g.y.toFixed(1)}" r="5"><title>${away.name} · ${g.player} ${g.minute}</title></circle>`).join('')}
  </svg>`;
  return { svg, homeXg: h.total, awayXg: a.total };
}

function shotMapSvg(shots) {
  // Horizontal full pitch (600x310): home attacks RIGHT goal (x=588), away attacks LEFT goal (x=12).
  // Sort so goals draw on top of non-goals.
  const ordered = shots.map((s, idx) => ({ s, idx })).sort((a, b) => (a.s.outcome === 0 ? 1 : 0) - (b.s.outcome === 0 ? 1 : 0));
  const dots = ordered.map(({ s, idx }) => {
    const px = s.side === 'home' ? 12 + (s.y / 100) * 576 : 588 - (s.y / 100) * 576;
    const py = s.side === 'home' ? 12 + (s.x / 100) * 286 : 298 - (s.x / 100) * 286;
    const r = Math.min(12.5, Math.max(4.5, 4 + Math.sqrt(Math.max(0, s.xg)) * 9.5));
    const cls = OUTCOME_CLASS[s.outcome] || 'off';
    const tip = `${s.minute} · ${s.player || 'تسديدة'} · ${s.outcomeName || ''} · xG ${s.xg.toFixed(2)}`;
    return `<circle class="shot-dot ${s.side} ${cls}" data-shot="${idx}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r.toFixed(1)}" tabindex="0" role="button" aria-label="${tip.replace(/"/g, '&quot;')}"><title>${tip.replace(/[<>&]/g, '')}</title></circle>`;
  }).join('');

  return `<svg class="shot-svg" viewBox="0 0 600 310" role="img" aria-label="خريطة التسديدات">
    <rect class="turf" x="0" y="0" width="600" height="310" rx="14"/>
    <g class="mark" fill="none">
      <rect x="12" y="12" width="576" height="286"/>
      <line x1="300" y1="12" x2="300" y2="298"/>
      <circle cx="300" cy="155" r="42"/>
      <circle cx="300" cy="155" r="2.5" fill="currentColor"/>
      <rect x="12" y="65" width="90" height="180"/>
      <rect x="12" y="109" width="32" height="92"/>
      <rect x="4" y="131" width="8" height="48"/>
      <rect x="498" y="65" width="90" height="180"/>
      <rect x="556" y="109" width="32" height="92"/>
      <rect x="588" y="131" width="8" height="48"/>
    </g>
    ${dots}
  </svg>`;
}

/** Native SVG Shot Map & Cumulative xG Momentum block for live and finished matches. */
export function shotTrackerBlock(d) {
  const shots = d.shots || [];
  if (!shots.length) return html``;
  const { svg, homeXg, awayXg } = xgSvg(shots, d.home, d.away);
  const count = (side, fn) => shots.filter((s) => s.side === side && fn(s)).length;
  const hTotal = count('home', () => true);
  const aTotal = count('away', () => true);
  const hOn = count('home', (s) => s.outcome === 0 || s.outcome === 2);
  const aOn = count('away', (s) => s.outcome === 0 || s.outcome === 2);

  return html`<div class="card-block xg-card" id="shotTracker">
    <h3>${ic('chart')}خريطة التسديدات وتطور الخطورة (xG)</h3>
    <div class="xg-head">
      <div class="xg-side home">${img(d.home.logo, d.home.name)}<div><b>${d.home.name}</b><small>${hTotal} تسديدة · ${hOn} على المرمى</small></div><span class="xg-val ltr">${homeXg.toFixed(2)}</span></div>
      <div class="xg-side away"><span class="xg-val ltr">${awayXg.toFixed(2)}</span><div><b>${d.away.name}</b><small>${aTotal} تسديدة · ${aOn} على المرمى</small></div>${img(d.away.logo, d.away.name)}</div>
    </div>
    <div class="xg-chart">${raw(svg)}</div>
    <div class="shot-map-wrap">
      <div class="shot-dirs" dir="ltr"><span>← <bdi>هجوم ${d.away.name}</bdi></span><span><bdi>هجوم ${d.home.name}</bdi> →</span></div>
      ${raw(shotMapSvg(shots))}
      <div class="shot-legend">
        <span><i class="sl goal"></i>هدف</span>
        <span><i class="sl saved"></i>على المرمى</span>
        <span><i class="sl off"></i>خارج/مُعترضة</span>
        <span class="muted">اضغط أي تسديدة للتفاصيل</span>
      </div>
      <div class="shot-readout" id="shotReadout"></div>
    </div>
  </div>`;
}

/** Wires interactive shot-dot inspection inside shotTrackerBlock. */
export function wireShotTracker(root, d) {
  const box = root.querySelector('#shotTracker');
  const out = root.querySelector('#shotReadout');
  const shots = d.shots || [];
  if (!box || !out || !shots.length) return;
  const show = (idx, el) => {
    const s = shots[idx];
    if (!s) return;
    box.querySelectorAll('.shot-dot.sel').forEach((c) => c.classList.remove('sel'));
    el?.classList.add('sel');
    const tm = s.side === 'home' ? d.home : d.away;
    const parts = [
      s.minute ? `${s.minute}` : '',
      s.player || tm.name,
      s.outcomeName || '',
      s.bodyPart || '',
      `xG ${s.xg.toFixed(2)}`,
    ].filter(Boolean);
    out.textContent = `${tm.name} · ${parts.join(' · ')}`;
    out.className = `shot-readout show ${s.side}`;
  };
  box.addEventListener('click', (e) => {
    const dot = e.target.closest?.('.shot-dot');
    if (dot) show(Number(dot.dataset.shot), dot);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const dot = e.target.closest?.('.shot-dot');
    if (dot) { e.preventDefault(); show(Number(dot.dataset.shot), dot); }
  });
}

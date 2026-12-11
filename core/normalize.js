// Turns raw 365Scores JSON into the small, stable shapes the UI uses.

let imageUrl = null;
/** Where logos and photos point: the PC's own /img copies by default; the phone app passes cdnImage. */
export function setImageUrl(fn) { imageUrl = fn || null; }
const imgAt = (kind, id, v) => (imageUrl ? imageUrl(kind, id, v ?? 1) : `/img/${kind}/${id}?v=${v ?? 1}`);
export const teamLogo = (id, v) => imgAt('team', id, v);
export const playerPhoto = (athleteId, v) => imgAt('player', athleteId, v);
export const leagueLogo = (id, v) => imgAt('league', id, v);

const TASHKEEL = /[ً-ْٰ]/g;
const plain = (s) => String(s || '').replace(TASHKEEL, '');

/** Upstream uses -1 for "no value". */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);

export function team(c = {}) {
  return {
    id: c.id,
    name: c.name || '',
    short: c.shortName || c.name || '',
    code: c.symbolicName || null,
    slug: c.nameForURL || null,
    color: c.color || null,
    logo: teamLogo(c.id, c.imageVersion),
  };
}

export function statusOf(g) {
  const t = plain(g.statusText);
  if (/تأجل|تاجل|مؤجل/.test(t)) return 'postponed';
  if (/الغي|ألغي|إلغاء|الغاء|ملغا/.test(t)) return 'cancelled';
  if (/ستستكمل|معلق|أوقفت|اوقفت/.test(t)) return 'suspended';
  if (g.statusGroup === 3) return 'live';
  if (g.statusGroup === 4) return 'finished';
  return 'scheduled';
}

function stageLabel(g) {
  const name = g.competitionDisplayName || '';
  const i = name.indexOf(' - ');
  return i > 0 ? name.slice(i + 3).trim() : null;
}

function pensOf(g) {
  const h = num(g.homeCompetitor?.penaltyScore);
  const a = num(g.awayCompetitor?.penaltyScore);
  if (h !== null && a !== null) return { home: h, away: a };
  const st = (g.stages || []).find((s) => s.id === 11);
  if (st && num(st.homeCompetitorScore) !== null) {
    return { home: num(st.homeCompetitorScore), away: num(st.awayCompetitorScore) };
  }
  return null;
}

/** Match = the list-level view of a game. */
export function normMatch(g) {
  const status = statusOf(g);
  const hasScore = status === 'live' || status === 'finished' || status === 'suspended';
  const hs = hasScore ? num(g.homeCompetitor?.score) : null;
  const as = hasScore ? num(g.awayCompetitor?.score) : null;
  let winner = null;
  if (status === 'finished') {
    if (g.homeCompetitor?.isWinner) winner = 'home';
    else if (g.awayCompetitor?.isWinner) winner = 'away';
    else if (g.winner === 1) winner = 'home';
    else if (g.winner === 2) winner = 'away';
    else if (hs !== null && hs === as) winner = 'draw';
    else if (hs !== null && as !== null) winner = hs > as ? 'home' : 'away';
  }
  const aggH = num(g.homeCompetitor?.aggregatedScore);
  const aggA = num(g.awayCompetitor?.aggregatedScore);
  const agg = aggH !== null && aggA !== null && (aggH !== hs || aggA !== as) && aggH + aggA > 0
    ? { home: aggH, away: aggA } : null;
  const stage = stageLabel(g);
  const parsedStart = Date.parse(g.startTime);
  const start = Number.isFinite(parsedStart) ? new Date(parsedStart).toISOString() : new Date(0).toISOString();
  return {
    id: g.id,
    leagueId: g.competitionId,
    season: g.seasonNum ?? null,
    stageNum: g.stageNum ?? null,
    round: num(g.roundNum),
    stage,
    roundLabel: stage || (num(g.roundNum) ? `الجولة ${g.roundNum}` : null),
    start,
    status,
    statusText: g.statusText || '',
    minute: status === 'live' ? (g.gameTimeDisplay || g.shortStatusText || g.statusText || '') : null,
    home: team(g.homeCompetitor),
    away: team(g.awayCompetitor),
    homeScore: hs,
    awayScore: as,
    pens: status === 'finished' || status === 'live' ? pensOf(g) : null,
    agg,
    winner,
    channels: [...new Set((g.tvNetworks || []).map((n) => n.name).filter(Boolean))],
    venue: g.venue?.name || null,
    hasLineups: Boolean(g.hasLineups),
    hasStats: Boolean(g.hasStats),
  };
}

function eventKind(e) {
  const id = e.eventType?.id;
  const name = plain(e.eventType?.name);
  const sub = plain(e.eventType?.subTypeName);
  if (id === 1000 || /تبديل|Substitution/i.test(name)) return 'sub';
  if (id === 1) return 'goal';
  if (/حمراء|Red/i.test(name) || id === 3) return 'red';
  if (/صفراء|Yellow/i.test(name) || id === 2) return 'yellow';
  if (/ضائع|إضاعة|اضاعة|أهدر|اهدر|Missed/i.test(name + sub)) return 'miss';
  if (/VAR|فار/i.test(`${name} ${sub}`)) return 'var';
  return 'other';
}

function lineupOf(c, members, events) {
  const lu = c?.lineups;
  if (!lu || !Array.isArray(lu.members) || !lu.members.length) return null;
  const info = (id) => members.get(id) || {};
  const perPlayer = new Map();
  for (const e of events) {
    for (const [pid, tag] of [[e.playerId, e.kind], [e.assistId, 'assist']]) {
      if (!pid) continue;
      if (!perPlayer.has(pid)) perPlayer.set(pid, []);
      if (['goal', 'yellow', 'red', 'assist'].includes(tag)) perPlayer.get(pid).push(e.own && tag === 'goal' ? 'own' : tag);
    }
  }
  const subOut = new Map();
  for (const e of events) if (e.kind === 'sub' && e.playerOutId) subOut.set(e.playerOutId, e.minute);

  const player = (m) => {
    const mi = info(m.id);
    const yf = m.yardFormation;
    return {
      id: m.id,
      athleteId: mi.athleteId ?? null,
      name: mi.name || '',
      short: mi.shortName || mi.name || '',
      number: num(mi.jerseyNumber),
      photo: mi.athleteId ? playerPhoto(mi.athleteId, mi.imageVersion) : null,
      position: m.formation?.name || m.position?.name || null,
      rating: typeof m.ranking === 'number' && m.ranking > 0 ? m.ranking : null,
      x: yf && typeof yf.fieldSide === 'number' ? yf.fieldSide : null,
      y: yf && typeof yf.fieldLine === 'number' ? yf.fieldLine : null,
      events: perPlayer.get(m.id) || [],
      subOut: subOut.get(m.id) || null,
      subIn: m.substitution ? {
        minute: m.substitution.time,
        added: m.substitution.addedTime > 0 ? m.substitution.addedTime : null,
        for: info(m.substitution.playerId).name || '',
      } : null,
    };
  };
  const by = (s) => lu.members.filter((m) => m.status === s);
  const coach = by(4)[0];
  return {
    formation: lu.formation || null,
    confirmed: /^مؤكد/.test(plain(lu.status)) || lu.status === 'Confirmed',
    statusText: lu.status || null,
    starters: by(1).map(player),
    bench: by(2).map(player),
    missing: by(3).map((m) => ({
      ...player(m),
      reason: m.injury?.reason || m.suspension?.reason || m.statusText || '',
      expectedReturn: m.injury?.expectedReturn || null,
    })),
    coach: coach ? info(coach.id).name || '' : null,
    coachId: coach ? info(coach.id).athleteId ?? null : null,
  };
}

function statsPairs(json, homeId) {
  const list = json?.statistics;
  if (!Array.isArray(list)) return [];
  const byId = new Map();
  for (const s of list) {
    if (!byId.has(s.id)) {
      byId.set(s.id, { id: s.id, name: s.name, category: s.categoryName || null, home: null, away: null, homePct: null, awayPct: null, major: Boolean(s.isMajor) });
    }
    const row = byId.get(s.id);
    const side = s.competitorId === homeId ? 'home' : 'away';
    row[side] = s.value;
    row[`${side}Pct`] = typeof s.valuePercentage === 'number' ? s.valuePercentage : null;
  }
  return [...byId.values()];
}

function performer(p) {
  if (!p) return null;
  return {
    id: p.athleteId ?? null,
    name: p.name,
    short: p.shortName || p.name,
    position: p.positionName || null,
    photo: p.athleteId ? playerPhoto(p.athleteId, p.imageVersion) : null,
    stats: (p.stats || []).map((s) => ({ name: s.name, value: s.value })),
  };
}

/** MatchDetail = Match + everything the match page shows. */
/** The feed's highlights video, when it is a YouTube video with a well-formed id. */
function youtubeVideo(v) {
  if (!v || !/^[A-Za-z0-9_-]{11}$/.test(v.id || '')) return null;
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(v.url || '')) return null;
  return { id: v.id };
}

/** Allowed 365Scores live-tracker widget URLs (SportRadar LMT / Momentum). */
const widgetUrl = (u) => {
  try {
    const p = new URL(u);
    return p.protocol === 'https:' && /^(lmtsrcf|momentumsrcf)\.365scores\.com$/.test(p.hostname) ? p.toString() : null;
  } catch { return null; }
};

const parseShotMin = (s) => {
  const m = /(\d+)(?:\+(\d+))?/.exec(String(s || ''));
  if (!m) return 0;
  return Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0);
};

function normShots(chartEvents, nameOf, athleteOf) {
  const list = chartEvents?.events;
  if (!Array.isArray(list) || !list.length) return [];
  return list
    .filter((e) => typeof e?.line === 'number' && typeof e?.side === 'number')
    .map((e) => ({
      minute: e.time || '',
      time: parseShotMin(e.time),
      side: e.competitorNum === 1 ? 'home' : 'away',
      x: e.line,
      y: e.side,
      xg: Number.parseFloat(e.xg) || 0,
      xgot: Number.parseFloat(e.xgot) || 0,
      outcome: typeof e.outcome?.id === 'number' ? e.outcome.id : null,
      outcomeName: e.outcome?.name || '',
      bodyPart: e.bodyPart || null,
      goalDescription: e.goalDescription || null,
      player: nameOf(e.playerId) || '',
      athleteId: athleteOf(e.playerId),
    }))
    .sort((a, b) => a.time - b.time);
}

function normTracker(widgets) {
  if (!Array.isArray(widgets) || !widgets.length) return null;
  let lmt = null;
  let momentum = null;
  for (const w of widgets) {
    const url = widgetUrl(w?.widgetUrl);
    if (!url) continue;
    if (w.widgetType === 'LMT' && !lmt) lmt = url;
    else if (w.widgetType === 'Momentum' && !momentum) momentum = url;
  }
  return lmt || momentum ? { lmt, momentum } : null;
}

export function normDetail(g, statsJson = null, h2hJson = null) {
  const base = normMatch(g);
  const members = new Map((g.members || []).map((m) => [m.id, m]));
  const homeId = g.homeCompetitor?.id;
  const name = (id) => (id ? members.get(id)?.name || '' : '');
  // Events name lineup members; player pages are keyed by athlete id.
  const athlete = (id) => (id ? members.get(id)?.athleteId ?? null : null);

  const events = [...(g.events || [])]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((e) => {
      const kind = eventKind(e);
      const sub = plain(e.eventType?.subTypeName);
      const extra = (e.extraPlayers || [])[0] || null;
      const ev = {
        kind,
        minute: e.gameTimeDisplay || (e.gameTime != null ? `${e.gameTime}'` : ''),
        time: (e.gameTime || 0) + (e.addedTime || 0) / 100,
        side: e.competitorId === homeId ? 'home' : 'away',
        label: e.eventType?.name || '',
        detail: e.eventType?.subTypeName || null,
        playerId: e.playerId || null,
        athleteId: athlete(e.playerId),
        player: name(e.playerId),
      };
      if (kind === 'goal') {
        ev.assistId = extra;
        ev.assistAthleteId = athlete(extra);
        ev.assist = name(extra) || null;
        ev.own = /عكسي|Own/i.test(sub);
        ev.penalty = /جزاء|Penalty/i.test(sub);
      }
      if (kind === 'sub') {
        ev.playerIn = name(e.playerId);
        ev.playerOutId = extra;
        ev.playerOutAthleteId = athlete(extra);
        ev.playerOut = name(extra);
      }
      return ev;
    });

  const home = lineupOf(g.homeCompetitor, members, events);
  const away = lineupOf(g.awayCompetitor, members, events);
  const pred = g.promotedPredictions?.predictions?.[0];
  const half = (g.stages || []).find((s) => s.id === 7);
  const ht = half && num(half.homeCompetitorScore) !== null && num(half.awayCompetitorScore) !== null
    ? { home: num(half.homeCompetitorScore), away: num(half.awayCompetitorScore) } : null;

  return {
    ...base,
    events,
    lineups: home || away ? { home, away } : null,
    stats: statsPairs(statsJson, homeId),
    officials: (g.officials || []).map((o) => o.name).filter(Boolean),
    venueCapacity: g.venue?.capacity || null,
    prediction: pred ? {
      title: pred.title,
      total: pred.totalVotes || 0,
      options: (pred.options || []).map((o) => ({ name: o.name, pct: o.vote?.percentage ?? 0 })),
    } : null,
    topPerformers: (g.topPerformers?.categories || []).map((c) => ({
      name: c.name, home: performer(c.homePlayer), away: performer(c.awayPlayer),
    })),
    h2h: (h2hJson?.game?.h2hGames || []).map(normMatch),
    ht,
    winDescription: g.winDescription || null,
    video: youtubeVideo(g.video),
    shots: normShots(g.chartEvents, name, athlete),
    tracker: normTracker(g.widgets),
    playTime: g.actualPlayTime?.title || null,
  };
}

function formOf(row) {
  const teamId = row.competitor?.id;
  return [...(row.detailedRecentForm || [])].reverse().map((x) => {
    const hs = num(x.homeCompetitor?.score);
    const as = num(x.awayCompetitor?.score);
    if (hs === null || as === null) return '-';
    const mine = x.homeCompetitor?.id === teamId ? hs : as;
    const theirs = x.homeCompetitor?.id === teamId ? as : hs;
    if (mine === theirs) {
      if (x.homeCompetitor?.isWinner || x.awayCompetitor?.isWinner) {
        const won = (x.homeCompetitor?.id === teamId && x.homeCompetitor?.isWinner) || (x.awayCompetitor?.id === teamId && x.awayCompetitor?.isWinner);
        return won ? 'W' : 'L';
      }
      return 'D';
    }
    return mine > theirs ? 'W' : 'L';
  });
}

export function normStandings(json) {
  const tables = [];
  for (const s of json?.standings || []) {
    const zones = new Map((s.destinations || []).map((d) => [d.num, { name: d.name, color: d.color }]));
    const rows = (s.rows || []).map((r) => ({
      position: r.position,
      team: team(r.competitor),
      played: r.gamePlayed ?? 0,
      won: r.gamesWon ?? 0,
      drawn: r.gamesEven ?? 0,
      lost: r.gamesLost ?? 0,
      gf: r.for ?? 0,
      ga: r.against ?? 0,
      gd: (r.for ?? 0) - (r.against ?? 0),
      points: r.points ?? 0,
      form: formOf(r),
      zone: zones.get(r.destinationNum) || null,
      group: r.groupNum ?? null,
      trend: r.trend ?? 0,
      deducted: Boolean(r.hasPointsDeduction),
    }));
    const groups = Array.isArray(s.groups) && s.groups.length > 1 ? s.groups : null;
    if (groups) {
      for (const gr of groups) {
        tables.push({ name: gr.name, rows: rows.filter((r) => r.group === gr.num), zones: [...zones.values()] });
      }
    } else {
      tables.push({ name: s.displayName || null, rows, zones: [...zones.values()] });
    }
  }
  return { tables };
}

export function normCompStats(json) {
  const comps = new Map((json?.competitors || []).map((c) => [c.id, c]));
  const teamRef = (id) => (comps.has(id) ? team(comps.get(id)) : { id, name: '', logo: teamLogo(id) });
  const st = json?.stats || {};
  const tables = (x) => (Array.isArray(x) ? x : Array.isArray(x?.tables) ? x.tables : []);
  return {
    players: tables(st.athletesStats).map((c) => ({
      id: c.id,
      name: c.name,
      rows: (c.rows || []).map((r) => ({
        player: {
          id: r.entity?.id,
          name: r.entity?.name || '',
          short: r.entity?.shortName || r.entity?.name || '',
          position: r.entity?.positionName || null,
          photo: playerPhoto(r.entity?.id, r.entity?.imageVersion),
        },
        team: teamRef(r.entity?.competitorId),
        value: r.stats?.[0]?.value ?? '',
        secondary: r.secondaryStatName || null,
      })),
    })),
    teams: tables(st.competitorsStats).map((c) => ({
      id: c.id,
      name: c.name,
      rows: (c.rows || []).map((r) => ({ team: teamRef(r.entity?.id), value: r.stats?.[0]?.value ?? '' })),
    })),
  };
}

export function normSquad(json) {
  const sq = json?.squads?.[0];
  if (!sq) return { coach: null, groups: [] };
  const athletes = sq.athletes || [];
  const isCoach = (a) => a.formationPosition?.id === 16 || (a.position?.id === 0 && /مدرب/.test(a.formationPosition?.name || ''));
  const c = athletes.find(isCoach);
  const groups = (sq.positions || [])
    .filter((p) => !p.isStaff)
    .map((p) => ({
      id: p.id,
      title: p.title || p.name,
      players: athletes.filter((a) => a.position?.id === p.id && !isCoach(a)).map((a) => ({
        id: a.id,
        name: a.name,
        short: a.shortName || a.name,
        number: num(a.jerseyNum),
        age: num(a.age),
        role: a.formationPosition?.name || null,
        photo: playerPhoto(a.id, a.imageVersion),
      })),
    }))
    .filter((g) => g.players.length);
  return { coach: c ? { id: c.id, name: c.name, photo: playerPhoto(c.id, c.imageVersion) } : null, groups };
}

// ---------- knockout brackets ----------

/**
 * The current season's knockout bracket: stages of ties, each tie two sides (null = not decided yet),
 * the aggregate score in side order, the winner and its legs. logoOf(id) is a fallback logo source.
 */
export function normBracket(json, logoOf = () => null) {
  const b = json?.brackets?.[0];
  if (!b) return { title: null, current: null, stages: [] };
  // Logo versions come with the games' competitors; the bracket's participants carry none.
  const version = new Map();
  for (const s of b.stages || []) {
    for (const g of s.groups || []) {
      for (const x of g.games || []) {
        for (const c of [x.game?.homeCompetitor, x.game?.awayCompetitor]) if (c?.id) version.set(c.id, c.imageVersion);
      }
    }
  }
  const side = (p) => (p?.competitorId > 0 ? {
    id: p.competitorId,
    name: p.name || '',
    logo: version.has(p.competitorId) ? teamLogo(p.competitorId, version.get(p.competitorId)) : logoOf(p.competitorId) || teamLogo(p.competitorId),
  } : null);
  const tie = (g) => {
    const [p1, p2] = g.participants;
    const score = Array.isArray(g.score) && g.score.length === 2 && g.score.every((x) => num(x) !== null) ? g.score : null;
    const rawPens = Array.isArray(g.penaltiesScore) ? g.penaltiesScore
      : Array.isArray(g.games?.[0]?.penaltyScore) ? g.games[0].penaltyScore : null;
    const pens = Array.isArray(rawPens) && rawPens.length === 2 && rawPens.every((x) => num(x) !== null) ? rawPens : null;
    let winner = null;
    if (p1.isQualified) winner = 'home';
    else if (p2.isQualified) winner = 'away';
    else if (g.toQualify === 1 || g.toQualify === 2) winner = g.toQualify === 1 ? 'home' : 'away';
    const starts = (g.games || []).map((x) => Date.parse(x.game?.startTime || x.startTime)).filter(Number.isFinite);
    return {
      num: g.num,
      label: g.useName && g.name ? g.name : null,
      home: side(p1),
      away: side(p2),
      score,
      pens,
      winner,
      start: starts.length ? new Date(Math.min(...starts)).toISOString() : null,
      games: (g.games || []).filter((x) => x.game?.id).map((x) => normMatch(x.game)),
    };
  };
  // Knockout stages only: the ones whose every group is a two-team tie.
  const stages = (b.stages || [])
    .filter((s) => s.groups?.length && s.groups.every((g) => g.participants?.length === 2))
    .map((s) => ({
      num: s.num,
      name: s.name || '',
      final: Boolean(s.isFinal),
      connected: Boolean(s.connectedToNextStage),
      marked: Boolean(s.isCurrentStage),
      ties: s.groups.map(tie),
    }));
  const current = (stages.find((s) => s.marked) || stages.find((s) => s.ties.some((t) => !t.winner)) || stages[stages.length - 1])?.num ?? null;
  return { title: b.title || null, current, stages: stages.map(({ marked, ...s }) => s) };
}

// ---------- news ----------

const httpsUrl = (u) => {
  try { return new URL(u).protocol === 'https:' ? String(u) : null; } catch { return null; }
};

/** Headlines: the article itself lives on the source's site, so only https links are kept. */
export function normNews(json) {
  const sources = new Map((json?.newsSources || []).map((s) => [s.id, s.name]));
  return (json?.news || [])
    .map((n) => ({
      id: n.id,
      title: String(n.title || '').trim(),
      url: httpsUrl(n.url),
      image: httpsUrl(n.image),
      date: Number.isFinite(Date.parse(n.publishDate)) ? new Date(n.publishDate).toISOString() : null,
      source: sources.get(n.sourceId) || null,
    }))
    .filter((n) => n.id && n.title && n.url);
}

// ---------- players ----------

const DATE_DMY = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

/** Player = the athlete feed's profile, this season's stats, trophies and transfers. */
export function normPlayer(json) {
  const a = json?.athletes?.[0];
  if (!a) return null;
  const competitors = new Map((json.competitors || []).map((c) => [c.id, c]));
  const competitions = new Map((json.competitions || []).map((c) => [c.id, c]));
  const teamRef = (id, fallbackName = '') => {
    if (!(id > 0)) return null;
    const c = competitors.get(id);
    return { id, name: c?.name || fallbackName, logo: teamLogo(id, c?.imageVersion) };
  };
  const compRef = (id, name = '') => ({ id, name: competitions.get(id)?.name || name, logo: leagueLogo(id, competitions.get(id)?.imageVersion) });

  // A coach's club is the team they coach (a national team included); their "national team" is only their nationality.
  const coach = a.formationPosition?.id === 16 || /مدرب/.test(plain(a.formationPosition?.name));
  const club = teamRef(a.clubId);
  const national = coach ? null : teamRef(a.nationalTeamId, a.nationalityName || '');
  if (national) national.statsText = a.nationalTeamStatsText || null;

  return {
    id: a.id,
    name: a.name || '',
    short: a.shortName || a.name || '',
    photo: playerPhoto(a.id, a.imageVersion),
    number: num(a.jerseyNum),
    age: num(a.age),
    position: a.position?.name || null,
    role: a.formationPosition?.name || null,
    coach,
    nationality: a.nationalityName || null,
    bio: a.shortBio || null,
    // The first detail is titled with the birth date itself ("21/07/00") and valued with the age.
    details: (a.playerDetails || []).map((d) => (DATE_DMY.test(d.title || '')
      ? { label: 'تاريخ الميلاد', value: d.title }
      : { label: d.title || '', value: d.value || '' })).filter((d) => d.label && d.value),
    contractUntil: a.contractUntil ? String(a.contractUntil).slice(0, 10) : null,
    club,
    national,
    seasons: (a.highlightStats || []).map((h) => {
      const stats = (h.stats || [])
        .filter((s) => s.value != null && s.value !== '' && s.value !== '-')
        .map((s) => {
          // "12(1ر.ج.)" = 12, one of them a penalty: split so the number and the note each read in their own direction.
          const m = /^([^()]+?)\s*\((.+)\)$/.exec(String(s.value));
          return {
            name: s.name,
            value: m ? m[1] : String(s.value),
            note: m ? m[2].replace(/^(\d+)\s*(?=\D)/, '$1 ') : null,
            top: Boolean(s.isTop),
          };
        });
      return { competition: compRef(h.competitionId, h.name), season: h.seasonNum ?? null, stats: [...stats.filter((s) => s.top), ...stats.filter((s) => !s.top)] };
    }).filter((s) => s.stats.length),
    trophies: (a.trophies?.categories || []).map((c) => ({
      name: c.name,
      items: (c.trophies || []).map((t) => ({
        competitionId: t.competitionId, name: t.displayName || t.name, count: t.count ?? 1, logo: leagueLogo(t.competitionId, competitions.get(t.competitionId)?.imageVersion),
        // Each title's team and season, when the feed lists them.
        wins: t.stats?.rowEntityType === 'Competitor'
          ? (t.stats.rows || []).map((r) => ({ team: teamRef(r.entityId, r.title || ''), season: r.secondaryTitle || null })).filter((w) => w.team)
          : [],
      })),
    })).filter((c) => c.items.length),
    transfers: (a.transfers || []).map((t) => ({
      date: t.date ? String(t.date).slice(0, 10) : null,
      team: teamRef(t.competitorId),
      type: t.transferTitle || null,
      price: t.price || null,
      active: Boolean(t.active),
    })).filter((t) => t.team),
  };
}

// Per-game stat slots in the athlete games feed, checked against match events.
const GAME_STAT = { 229: 'minutes', 226: 'goals', 225: 'assists', 1: 'yellow', 2: 'red', 233: 'saves', 0: 'rating' };

/** One game from the player's point of view. */
export function normPlayerGame(entry) {
  const out = { minutes: null, goals: 0, assists: 0, yellow: 0, red: 0, saves: 0, rating: null, ratingColor: null };
  for (const s of entry?.athleteStats || []) {
    const key = GAME_STAT[s?.type];
    if (!key || s.value == null || s.value === '') continue;
    const v = Number.parseFloat(s.value);
    if (!Number.isFinite(v)) continue;
    out[key] = v;
    if (key === 'rating') out.ratingColor = s.bgColor || null;
  }
  return { ...normMatch(entry.game), played: Boolean(entry.played), teamId: entry.relatedCompetitor ?? null, ...out };
}

/** Footballers from the site-wide search. */
export function normPlayerSearch(json) {
  return (json?.athletes || [])
    .filter((a) => a.sportId === 1)
    .map((a) => ({
      id: a.id,
      name: a.name || '',
      short: a.shortName || a.name || '',
      age: num(a.age),
      photo: playerPhoto(a.id, a.imageVersion),
      club: a.clubId > 0 ? { id: a.clubId, name: a.clubName || '', logo: teamLogo(a.clubId) } : null,
    }));
}

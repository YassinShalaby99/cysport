// The season store: every match CySport follows, with queries. No Node imports: the phone app
// runs this too. server/store.js adds saving to a file on the PC.
import { LEAGUE_IDS } from './leagues.js';

// Fields a lighter upstream copy may omit; keep the richer value we already have.
const STICKY = ['channels', 'venue'];
const leagueOrder = (id) => {
  const i = LEAGUE_IDS.indexOf(id);
  return i < 0 ? 99 : i;
};
const byKickoff = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : leagueOrder(a.leagueId) - leagueOrder(b.leagueId) || a.id - b.id);

/** Bump when the saved match shape changes, so the server refetches the season on start. */
export const SCHEMA = 2;

export class Season {
  constructor() {
    this.matches = new Map();
    this.meta = {};
    this.updatedAt = null;
    this.outdated = false;
    this.version = 0; // bumps on every change, lets clients cheaply ask "anything new?"
  }

  upsert(list) {
    let changed = 0;
    for (const m of list) {
      if (!m || m.id == null) continue;
      const old = this.matches.get(m.id);
      const next = old ? { ...old, ...m } : { ...m };
      if (old) {
        for (const k of STICKY) {
          const empty = next[k] == null || (Array.isArray(next[k]) && next[k].length === 0);
          if (empty && old[k] != null && !(Array.isArray(old[k]) && old[k].length === 0)) next[k] = old[k];
        }
        if (old.status === next.status && old.homeScore === next.homeScore && old.awayScore === next.awayScore
          && old.minute === next.minute && old.start === next.start && old.statusText === next.statusText
          && old.venue === next.venue && old.channels?.length === next.channels?.length
          && old.pens?.home === next.pens?.home && old.pens?.away === next.pens?.away) {
          this.matches.set(m.id, next);
          continue;
        }
      }
      this.matches.set(m.id, next);
      changed++;
    }
    if (changed) {
      this.version++;
      this.updatedAt = new Date().toISOString();
    }
    return changed;
  }

  get(id) { return this.matches.get(Number(id)) || null; }

  all() { return [...this.matches.values()]; }

  between(fromIso, toIso, leagueIds = null) {
    const from = new Date(fromIso).toISOString();
    const to = new Date(toIso).toISOString();
    return this.all()
      .filter((m) => m.start >= from && m.start < to && (!leagueIds || leagueIds.includes(m.leagueId)))
      .sort(byKickoff);
  }

  byLeague(id) { return this.all().filter((m) => m.leagueId === Number(id)).sort(byKickoff); }

  byTeam(id) {
    const t = Number(id);
    return this.all().filter((m) => m.home?.id === t || m.away?.id === t).sort(byKickoff);
  }

  live() { return this.all().filter((m) => m.status === 'live').sort(byKickoff); }

  teams() {
    const out = new Map();
    for (const m of this.matches.values()) {
      for (const t of [m.home, m.away]) {
        if (!t?.id) continue;
        if (!out.has(t.id)) out.set(t.id, { ...t, leagues: new Set() });
        out.get(t.id).leagues.add(m.leagueId);
      }
    }
    return [...out.values()].map((t) => ({ ...t, leagues: [...t.leagues] }));
  }

  setMeta(leagueId, info) {
    this.meta[leagueId] = { ...(this.meta[leagueId] || {}), ...info };
  }

  /** Drops stale matches of an older/other season for one competition (e.g. an H2H game from last season). */
  pruneLeagueSeason(leagueId, season) {
    if (season == null) return 0;
    const lg = Number(leagueId);
    let removed = 0;
    for (const [id, m] of this.matches) {
      if (m.leagueId === lg && m.season != null && m.season !== season) {
        this.matches.delete(id);
        removed++;
      }
    }
    if (removed) {
      this.version++;
      this.updatedAt = new Date().toISOString();
    }
    return removed;
  }

  /** Persists the store; the PC and the phone app each override this. */
  save() {}

  /** The saved form of the store. */
  toJSON() {
    return { schema: SCHEMA, savedAt: new Date().toISOString(), meta: this.meta, matches: this.all() };
  }

  /** Loads a saved form. False (and nothing changed) when it is not one. */
  fromJSON(j) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.matches)) return false;
    this.meta = j.meta && typeof j.meta === 'object' ? j.meta : {};
    this.matches = new Map(j.matches.filter((m) => m && m.id != null).map((m) => [m.id, m]));
    this.updatedAt = j.savedAt || null;
    this.outdated = (j.schema || 1) < SCHEMA;
    this.version++;
    return true;
  }
}

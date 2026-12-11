// Preferences. Favourite teams live on the CySport server (shared by the PC and the phone, and
// used for goal alerts); this device keeps a copy for instant display. Theme and the day filter
// stay on this device only.
import { getRaw, post } from './api.js';
import { STANDALONE } from './runtime.js';

const KEY = 'cysport.prefs.v1';
const listeners = new Set();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
const prefs = { favTeams: {}, theme: null, leagueFilter: [], favsMerged: false, ...load() };

function save(notify = true) {
  localStorage.setItem(KEY, JSON.stringify(prefs));
  if (notify) for (const fn of listeners) fn(prefs);
}

export const onPrefs = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getPrefs = () => prefs;

export const isFav = (teamId) => Boolean(prefs.favTeams[teamId]);
export const favList = () => Object.values(prefs.favTeams);
const entry = (t) => ({ id: t.id, name: t.name, logo: t.logo || '' });

/** team = { id, name, logo }. Updates at once, saves to the server, and undoes it if that fails. */
export function toggleFav(team) {
  const on = !prefs.favTeams[team.id];
  const apply = (state) => {
    if (state) prefs.favTeams[team.id] = entry(team);
    else delete prefs.favTeams[team.id];
    save();
  };
  apply(on);
  post('/api/favorites', { ...entry(team), on }).catch(async () => {
    apply(!on);
    const { toast } = await import('./ui.js');
    toast(STANDALONE ? 'تعذر حفظ المفضلة' : 'تعذر حفظ المفضلة، تحقق من اتصالك بالكمبيوتر');
  });
  return on;
}

/**
 * Takes the favourites from the server. The first time on this device, favourites saved here
 * before they moved to the server are sent up first, so none are lost.
 * Resolves { changed, prefs } where prefs is the /api/prefs payload.
 */
export async function syncFavs() {
  const body = await getRaw('/api/prefs', { force: true });
  if (!body.ok) throw new Error(body.error || 'prefs unavailable');
  let server = body.data.favTeams;
  if (!prefs.favsMerged) {
    for (const t of Object.values(prefs.favTeams)) {
      if (!server.some((s) => s.id === t.id)) server = await post('/api/favorites', { ...entry(t), on: true });
    }
    prefs.favsMerged = true;
  }
  const next = Object.fromEntries(server.map((t) => [t.id, entry(t)]));
  const changed = JSON.stringify(next) !== JSON.stringify(prefs.favTeams);
  prefs.favTeams = next;
  save(changed);
  return { changed, prefs: { ...body.data, favTeams: server } };
}

export function setTheme(t) { prefs.theme = t; save(); }
export function setLeagueFilter(ids) { prefs.leagueFilter = ids; save(); }

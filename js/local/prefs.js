// Favourite teams kept on the phone (the PC keeps its own in data/prefs.json).
// Same shape as server/prefs.js, so the shared routes can use either.

const pick = (t) => ({ id: t.id, name: String(t.name || ''), logo: String(t.logo || '') });

export function createLocalPrefs(storage, key = 'cysport.app.favs.v1') {
  const favs = {};
  try {
    const j = JSON.parse(storage.getItem(key) || '{}');
    for (const t of Object.values(j && typeof j === 'object' ? j : {})) if (Number.isInteger(t?.id)) favs[t.id] = pick(t);
  } catch { /* damaged: start empty */ }

  return {
    favTeams: () => Object.values(favs).map((t) => ({ ...t })),
    setFav(team, on) {
      if (on) favs[team.id] = pick(team);
      else delete favs[team.id];
    },
    save() {
      try { storage.setItem(key, JSON.stringify(favs)); } catch { /* storage full: kept for this session */ }
    },
    settings: () => null,
  };
}

// Phone app (Android APK & iPhone PWA) YouTube finder: keeps the user's own Google API key and
// search cache strictly in localStorage on this phone (never baked into the build or sent to a third server).
import { createVideoFinderCore } from '../../core/youtube-core.js';

const KEY_STORAGE = 'cysport.yt.key.v1';
const CACHE_STORAGE = 'cysport.yt.cache.v1';

export function createLocalVideoFinder(store = globalThis.localStorage, opts = {}) {
  const storage = {
    readKey: () => {
      try { return store?.getItem(KEY_STORAGE) || null; } catch { return null; }
    },
    writeKey: (k) => {
      try { store?.setItem(KEY_STORAGE, k); } catch { /* storage full */ }
    },
    removeKey: () => {
      try { store?.removeItem(KEY_STORAGE); } catch { /* ignore */ }
    },
    readCache: () => {
      try { return JSON.parse(store?.getItem(CACHE_STORAGE) || '{}') || {}; } catch { return {}; }
    },
    writeCache: (data) => {
      try { store?.setItem(CACHE_STORAGE, JSON.stringify(data)); } catch { /* storage full */ }
    },
  };
  return createVideoFinderCore({ storage, ...opts });
}

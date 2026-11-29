const P = 'turborush.';

export function load(key, def) {
  try {
    const v = localStorage.getItem(P + key);
    return v == null ? def : JSON.parse(v);
  } catch (e) { return def; }
}

export function save(key, value) {
  try { localStorage.setItem(P + key, JSON.stringify(value)); return true; } catch (e) { return false; }
}

export const bestLap = (trackId) => load('best.' + trackId, null);
export const ghostFor = (trackId) => load('ghost.' + trackId, null);

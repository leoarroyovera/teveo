// Estado guardado en el navegador y vistas compartidas por link.

const KEY = 'teveo:v1';
export const MAX_CHANNELS = 16;
export const BAR_VIEWS = 4;

const cleanRef = (r) => (r && typeof r.id === 'string' && typeof r.name === 'string'
  ? { id: r.id.slice(0, 200), name: r.name.slice(0, 120) }
  : null);
const cleanRefs = (list) => (Array.isArray(list) ? list.map(cleanRef).filter(Boolean) : []);

export function loadState(storage = globalThis.localStorage) {
  let data = {};
  try {
    data = JSON.parse(storage.getItem(KEY)) || {};
  } catch {
    // Sin almacenamiento o datos dañados: se parte de cero.
  }
  return {
    current: Array.isArray(data.current) ? cleanRefs(data.current) : null,
    views: (Array.isArray(data.views) ? data.views : [])
      .filter((v) => v && typeof v.name === 'string')
      .map((v) => ({ id: String(v.id), name: v.name, channels: cleanRefs(v.channels) })),
    favorites: (Array.isArray(data.favorites) ? data.favorites : []).filter((f) => typeof f === 'string'),
    featured: data.featured === true,
  };
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function encodeShare(name, refs) {
  const bytes = new TextEncoder().encode(JSON.stringify([name, refs.map((r) => [r.id, r.name])]));
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Devuelve { name, channels } o null si el link no es válido. */
export function decodeShare(code) {
  try {
    const binary = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const [name, list] = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    const channels = cleanRefs(list.map(([id, n]) => ({ id, name: n }))).slice(0, MAX_CHANNELS);
    return channels.length ? { name: String(name).slice(0, 40), channels } : null;
  } catch {
    return null;
  }
}

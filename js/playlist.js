// Descarga y normaliza las listas M3U. Sin dependencias del DOM.

export const SOURCES = [
  { name: 'jsDelivr', url: 'https://cdn.jsdelivr.net/gh/iptv-org/iptv@refs/heads/master/streams/cl.m3u' },
  { name: 'GitHub', url: 'https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/cl.m3u' },
  { name: 'RadiosTV', url: 'https://raw.githubusercontent.com/leoarroyovera/CMF/refs/heads/main/RadiosTV.m3u', backup: true },
];

export const NO_CATEGORY = 'Sin categoría';

const CATEGORY_NAMES = {
  animation: 'Animación', auto: 'Autos', business: 'Negocios', classic: 'Clásicos',
  comedy: 'Comedia', cooking: 'Cocina', culture: 'Cultura', documentary: 'Documentales',
  education: 'Educación', entertainment: 'Entretención', family: 'Familia', general: 'General',
  kids: 'Infantil', legislative: 'Legislativo', lifestyle: 'Estilo de vida', movies: 'Películas',
  music: 'Música', news: 'Noticias', outdoor: 'Aire libre', relax: 'Relajo', religious: 'Religión',
  science: 'Ciencia', series: 'Series', shop: 'Compras', sports: 'Deportes', travel: 'Viajes',
  weather: 'El tiempo', interactive: 'Interactivo', public: 'Servicio público', xxx: 'Adultos',
};

export function slug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function parseM3U(text) {
  const entries = [];
  let pending = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF')) {
      const attrs = {};
      for (const [, key, value] of line.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[key.toLowerCase()] = value;
      // El nombre va después de la primera coma que no esté entre comillas.
      const bare = line.replace(/"[^"]*"/g, (q) => '_'.repeat(q.length));
      const comma = bare.indexOf(',');
      const title = comma >= 0 ? line.slice(comma + 1).trim() : (attrs['tvg-name'] || '');
      pending = { attrs, title };
    } else if (line && !line.startsWith('#')) {
      if (pending && /^https?:\/\//i.test(line)) {
        const { attrs, title } = pending;
        const name = title
          .replace(/\s*\[[^\]]*\]/g, '')
          .replace(/\s*\(\d{3,4}[pi]\)/gi, '')
          .trim() || attrs['tvg-name'] || 'Canal sin nombre';
        entries.push({
          tvgId: attrs['tvg-id'] || '',
          name,
          url: line,
          group: (attrs['group-title'] || '').trim(),
          logo: attrs['tvg-logo'] || '',
        });
      }
      pending = null;
    }
  }
  return entries;
}

export function categoryLabel(id) {
  return CATEGORY_NAMES[id] || NO_CATEGORY;
}

const STATUS_RANK = { ok: 0, unknown: 1, cors: 2, down: 3 };

/** Une las fuentes repetidas de un mismo canal y le agrega categoría, logo y estado. */
export function buildChannels(entries, meta = {}, status = {}) {
  const byId = new Map();
  for (const entry of entries) {
    const nameKey = slug(entry.name);
    const groupKey = slug(entry.group);
    let id = entry.tvgId || `n:${nameKey}`;
    let channel = byId.get(id);
    if (channel && (channel.nameKey !== nameKey || channel.groupKey !== groupKey)) {
      id = `${id}#${groupKey ? `${groupKey}-` : ''}${nameKey}`;
      channel = byId.get(id);
    }
    if (!channel) {
      const info = meta[entry.tvgId.split('@')[0]] || {};
      channel = {
        id,
        name: entry.name,
        nameKey,
        groupKey,
        category: entry.group || categoryLabel(info.c),
        logo: entry.logo || info.l || '',
        radio: /radio/i.test(entry.group) && !/tv/i.test(entry.group),
        sources: [],
      };
      byId.set(id, channel);
    }
    if (!channel.sources.some((s) => s.url === entry.url)) {
      channel.sources.push({ url: entry.url, status: status[entry.url] || 'unknown' });
    }
  }
  const channels = [...byId.values()];
  for (const channel of channels) {
    channel.sources.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);
    channel.down = channel.sources.every((s) => s.status === 'down' || s.status === 'cors');
  }
  return channels;
}

/** Agrupa por categoría: orden alfabético, con General y Sin categoría al final. */
export function groupByCategory(channels) {
  const groups = new Map();
  for (const channel of channels) {
    if (!groups.has(channel.category)) groups.set(channel.category, []);
    groups.get(channel.category).push(channel);
  }
  const weight = (name) => (name === NO_CATEGORY ? 2 : name === 'General' ? 1 : 0);
  return [...groups.entries()]
    .sort(([a], [b]) => weight(a) - weight(b) || a.localeCompare(b, 'es'))
    .map(([name, list]) => ({
      name,
      channels: list.sort((a, b) => Number(a.down) - Number(b.down) || a.name.localeCompare(b.name, 'es', { numeric: true })),
    }));
}

/** Busca un canal guardado: por id y, si la lista cambió, por nombre. */
export function resolveRefs(refs, channels) {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const found = [];
  for (const ref of refs) {
    const channel = byId.get(ref.id) || channels.find((c) => c.nameKey === slug(ref.name));
    if (channel && !found.includes(channel)) found.push(channel);
  }
  return found;
}

/** Prueba cada fuente en orden y devuelve la primera que entregue canales. */
export async function loadPlaylist(fetchFn = fetch, sources = SOURCES, timeoutMs = 9000) {
  const errors = [];
  for (const source of sources) {
    try {
      const response = await fetchFn(source.url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const entries = parseM3U(await response.text());
      if (!entries.length) throw new Error('lista vacía');
      return { entries, source };
    } catch (error) {
      errors.push(`${source.name}: ${error.message}`);
    }
  }
  throw new Error(errors.join(' · '));
}

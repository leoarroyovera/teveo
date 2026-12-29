// Descarga y normaliza las listas M3U. Sin dependencias del DOM.

// De las listas de terceros solo se toman señales alojadas por los propios canales: traen además
// retransmisiones de TV de pago y direcciones con cuentas ajenas, que no se publican.
export const OFFICIAL_HOSTS = [
  'mdstrm.com', 'vmf.edge-online.chv.cl', 'fast-channels.atresmedia.com', 'ztnr.rtve.es',
  'rtvelivestream.akamaized.net', 'static.france24.com', 'multimedia.eitb.eus', 'streaming-live.rtp.pt',
  'directes-tv-int.ccma.cat', 'news.files.bbci.co.uk', 'live-hls-web-aje.akamaized.net', 'ntv1.akamaized.net',
  'tagesschau.akamaized.net', 'mcdn.daserste.de', 'dwamdstream104.akamaized.net', 'congresodirecto.akamaized.net',
  'ott.tv5monde.com', 'www.bloomberg.com',
];

// Nombres de listas extra que corresponden al mismo canal de la lista principal.
const NAME_ALIASES = {
  'tvn-24-horas': '24-horas',
  'tvn-24-horas-2': '24-horas',
};

// Canales cuyo reproductor oficial va antes que las demás fuentes, porque las otras no funcionan.
const PREFER_EMBED = ['tvn'];

// Reproductores oficiales embebidos que se inyectan como fuente extra.
const EMBED_ENTRIES = [
  { tvgId: '', name: 'TVN', url: 'https://mdstrm.com/live-stream/533adcc949386ce765657d7c', group: 'General', logo: '', mergeByName: true },
];

export const SOURCES = [
  { name: 'jsDelivr', url: 'https://cdn.jsdelivr.net/gh/iptv-org/iptv@refs/heads/master/streams/cl.m3u' },
  { name: 'GitHub', url: 'https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/cl.m3u' },
  // Se suma a la principal: agrega canales, logos y categorías.
  { name: 'iptv-org Chile', url: 'https://iptv-org.github.io/iptv/countries/cl.m3u', extra: true },
  {
    name: 'Eghost1',
    url: 'https://gist.githubusercontent.com/Eghost1/cdae6249795e033e7d14c49d41590b26/raw/canales.m3u',
    extra: true,
    mergeByName: true, // no trae tvg-id
    hosts: OFFICIAL_HOSTS,
  },
  { name: 'RadiosTV', url: 'https://raw.githubusercontent.com/leoarroyovera/CMF/refs/heads/main/RadiosTV.m3u', extra: true, mergeByName: true },
  {
    name: 'asiellb',
    url: 'https://gist.githubusercontent.com/asiellb/e1c77c6d65096d0b972083fca4e1c32d/raw/c48de2abe1a02ec685b02648b943424251bb1c8a/IPTVChile1',
    extra: true,
    mergeByName: true,
    hosts: OFFICIAL_HOSTS,
  },
  { name: 'IPTV 108', url: 'http://108.175.13.7/playlist.m3u', extra: true, mergeByName: true },
  { name: 'm3u.cl', url: 'https://m3u.cl/lista/CL.m3u', extra: true, mergeByName: true },
  { name: 'tdcdigital', url: 'https://raw.githubusercontent.com/tdcdigital/iptv/refs/heads/master/streams/cl.m3u', extra: true, mergeByName: true },
  { name: 'iptv-org News', url: 'https://iptv-org.github.io/iptv/categories/news.m3u', extra: true, mergeByName: true },
  { name: 'iptv-org Español', url: 'https://iptv-org.github.io/iptv/languages/spa.m3u', extra: true, mergeByName: true },
  { name: 'hacks.tools News', url: 'https://live.hacks.tools/iptv/categories/news.m3u', extra: true, mergeByName: true },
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

/**
 * Clave con la que se descarta un canal en data/channels.json: el slug del nombre con los alias
 * aplicados, para que coincida con el canal que realmente se ve (p. ej. "TVN 24 Horas" → "24-horas").
 * Es el mismo valor que usa buildChannels para unir fuentes por nombre.
 */
export function channelKey(name) {
  const s = slug(name);
  return NAME_ALIASES[s] || s;
}

/** Reproductor web de un canal: se muestra incrustado, no es un stream. */
export const isEmbed = (url) => /^https:\/\/mdstrm\.com\/live-stream\//i.test(url);

/** Repara textos con la codificación duplicada ("EspaÃ±a" → "España"). */
function fixEncoding(text) {
  if (!/Ã[\u0080-\u00bf]/.test(text) || /[^\u0000-\u00ff]/.test(text)) return text;
  return new TextDecoder().decode(Uint8Array.from(text, (c) => c.charCodeAt(0)));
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
        const name = fixEncoding(title)
          .replace(/\s*\[[^\]]*\]/g, '')
          .replace(/\s*\(\d{3,4}[pi]\)/gi, '')
          .replace(/\s*\(Chile\)/gi, '') // la lista por país lo agrega a canales que ya están sin él
          .trim() || attrs['tvg-name'] || 'Canal sin nombre';
        entries.push({
          tvgId: attrs['tvg-id'] || '',
          name,
          url: line,
          group: fixEncoding((attrs['group-title'] || '').trim()),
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

/**
 * iptv-org escribe las categorías en inglés y separadas por ";". Devuelve null si el grupo es
 * propio de otra lista (como "TV" o "Locales Radio") y '' si no aporta categoría.
 */
function iptvCategory(group) {
  const parts = group.toLowerCase().split(';').filter(Boolean);
  if (!parts.every((p) => p === 'undefined' || CATEGORY_NAMES[p])) return null;
  const known = parts.filter((p) => p !== 'undefined');
  const id = known.find((p) => p !== 'general') || known[0];
  return id ? CATEGORY_NAMES[id] : '';
}

/** Une las fuentes repetidas de un mismo canal y le agrega categoría, logo y estado. */
export function buildChannels(entries, meta = {}, status = {}, excluded = []) {
  const skip = new Set(excluded);
  const byId = new Map();
  const byUrl = new Map();
  const byName = new Map();
  for (const entry of entries) {
    const nameKey = slug(entry.name);
    const radio = /radio/i.test(entry.group) && !/tv/i.test(entry.group);
    const canonical = NAME_ALIASES[nameKey] || nameKey;
    const mergeKey = `${radio ? 'radio' : 'tv'}:${canonical}`; // una radio no se une a un canal de TV homónimo
    const fromIptv = iptvCategory(entry.group);
    // Las categorías de iptv-org no distinguen canales: el mismo canal llega con y sin ellas.
    const groupKey = fromIptv === null ? slug(entry.group) : '';
    let id = entry.tvgId || `n:${nameKey}`;
    // Una misma URL es el mismo canal, aunque otra lista lo nombre distinto.
    const named = entry.mergeByName ? byName.get(mergeKey) : undefined;
    let channel = byUrl.get(entry.url) || named || byId.get(id);
    if (!byUrl.has(entry.url) && !named && channel && (channel.nameKey !== nameKey || channel.groupKey !== groupKey)) {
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
        category: (fromIptv === null ? entry.group : fromIptv) || categoryLabel(info.c),
        logo: entry.logo || info.l || '',
        radio,
        sources: [],
      };
      byId.set(id, channel);
      if (!byName.has(mergeKey)) byName.set(mergeKey, channel);
    }
    if (fromIptv && channel.category === NO_CATEGORY) channel.category = fromIptv;
    channel.logo ||= entry.logo;
    if (!byUrl.has(entry.url)) {
      byUrl.set(entry.url, channel);
      channel.sources.push({ url: entry.url, status: status[entry.url] || 'unknown', embed: isEmbed(entry.url) });
    }
  }
  // Un canal excluido (lo usa el panel #admin) se omite por completo, aquí y en build_data.py.
  const channels = [...byId.values()].filter((c) => !skip.has(channelKey(c.name)));
  for (const channel of channels) {
    // Un reproductor incrustado no permite silenciar al instante: va después de los streams que sirven.
    const embedRank = PREFER_EMBED.includes(channel.nameKey) ? -1 : 0.5;
    const rank = (s) => (s.embed && s.status !== 'down' ? embedRank : STATUS_RANK[s.status]);
    channel.sources.sort((a, b) => rank(a) - rank(b));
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

/**
 * Junta la primera lista principal que responda con las listas extra.
 */
export async function loadPlaylist(fetchFn = fetch, sources = SOURCES, timeoutMs = 9000, { embeds = EMBED_ENTRIES } = {}) {
  const errors = [];
  async function read(source) {
    try {
      const response = await fetchFn(source.url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let entries = parseM3U(await response.text());
      if (source.hosts) entries = entries.filter((e) => source.hosts.includes(new URL(e.url).hostname));
      if (source.mergeByName) entries = entries.map((e) => ({ ...e, mergeByName: true }));
      if (!entries.length) throw new Error('lista vacía');
      return { entries, source };
    } catch (error) {
      errors.push(`${source.name}: ${error.message}`);
      return null;
    }
  }
  async function firstOf(list) {
    for (const source of list) {
      const result = await read(source);
      if (result) return result;
    }
    return null;
  }

  const [main, ...extras] = await Promise.all([
    firstOf(sources.filter((s) => !s.extra)),
    ...sources.filter((s) => s.extra).map(read),
  ]);
  const found = [main, ...extras].filter(Boolean);
  if (!found.length) throw new Error(errors.join(' · '));
  const entries = found.flatMap((r) => r.entries);
  entries.push(...embeds);
  return { entries, source: found[0].source };
}

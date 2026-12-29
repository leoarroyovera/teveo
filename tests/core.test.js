import test from 'node:test';
import assert from 'node:assert/strict';
import { parseM3U, buildChannels, groupByCategory, resolveRefs, loadPlaylist, SOURCES, channelKey } from '../js/playlist.js';
import { computeLayout, computeFeatured, moveItem } from '../js/layout.js';
import { loadState, saveState, encodeShare, decodeShare } from '../js/store.js';

const IPTV = `#EXTM3U
#EXTINF:-1 tvg-id="ADATV.cl@SD",ADA TV (720p)
https://a.example/1.m3u8
#EXTINF:-1 tvg-id="ADATV.cl@SD",ADA TV (720p)
https://a.example/2.m3u8
#EXTINF:-1 tvg-id="24Horas.cl@SD",24 Horas (1080p) [Not 24/7]
#EXTVLCOPT:http-user-agent=Mozilla/5.0
http://b.example/live.m3u8
`;

const RADIOS = `#EXTM3U
#EXTINF:-1 tvg-name="ADN" type="stream" group-title="Radio", ADN
https://c.example/ADN_SC
#EXTINF:-1 tvg-name="ADN" group-title="TV", ADN
https://c.example/adn.m3u8
`;

test('parser: nombres limpios, atributos y líneas de opciones', () => {
  const entries = parseM3U(IPTV);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map((e) => e.name), ['ADA TV', 'ADA TV', '24 Horas']);
  assert.equal(entries[2].url, 'http://b.example/live.m3u8');
  assert.equal(parseM3U(RADIOS)[0].group, 'Radio');
});

test('canales: fuentes repetidas, categorías y estado', () => {
  const channels = buildChannels(
    parseM3U(IPTV),
    { '24Horas.cl': { c: 'news', l: 'https://l.example/x.png' } },
    { 'https://a.example/1.m3u8': 'down', 'https://a.example/2.m3u8': 'ok', 'http://b.example/live.m3u8': 'down' },
  );
  assert.equal(channels.length, 2);
  const [ada, horas] = channels;
  assert.deepEqual(ada.sources.map((s) => s.status), ['ok', 'down']);
  assert.equal(ada.down, false);
  assert.equal(ada.category, 'Sin categoría');
  assert.equal(horas.category, 'Noticias');
  assert.equal(horas.down, true);
  assert.deepEqual(groupByCategory(channels).map((g) => g.name), ['Noticias', 'Sin categoría']);
});

test('lista de respaldo: mismo nombre en grupos distintos son canales distintos', () => {
  const channels = buildChannels(parseM3U(RADIOS));
  assert.equal(channels.length, 2);
  assert.notEqual(channels[0].id, channels[1].id);
  assert.deepEqual(channels.map((c) => c.radio), [true, false]);
});

test('unión por nombre: una radio no se mezcla con el canal de TV homónimo', () => {
  const list = parseM3U(`#EXTM3U
#EXTINF:-1 tvg-id="13C.cl@SD",13C
https://a.example/tv.m3u8
#EXTINF:-1 group-title="Radio",13c
https://a.example/radio.mp3
#EXTINF:-1 group-title="TV",13C
https://a.example/tv2.m3u8
`);
  const channels = buildChannels(list.map((e) => ({ ...e, mergeByName: true })));
  assert.deepEqual(channels.map((c) => [c.radio, c.sources.length]), [[false, 2], [true, 1]]);
});

test('canales descartados: no aparecen en la lista; el alias del nombre vale como clave', () => {
  assert.equal(channelKey('ADA TV'), 'ada-tv');
  assert.equal(channelKey('TVN 24 Horas'), '24-horas'); // alias
  // Excluir "24 Horas" quita también su fuente alias "TVN 24 Horas".
  const entries = [
    ...parseM3U(IPTV),
    ...parseM3U('#EXTM3U\n#EXTINF:-1,TVN 24 Horas\nhttps://mdstrm.com/live-stream/x\n').map((e) => ({ ...e, mergeByName: true })),
  ];
  const names = buildChannels(entries, {}, {}, ['24-horas']).map((c) => c.name);
  assert.deepEqual(names, ['ADA TV']);
  assert.deepEqual(buildChannels(parseM3U(IPTV), {}, {}, ['ada-tv']).map((c) => c.name), ['24 Horas']);
});

test('vistas guardadas se resuelven por id o por nombre', () => {
  const channels = buildChannels(parseM3U(IPTV));
  const found = resolveRefs([{ id: 'x', name: '24 horas' }, { id: 'ADATV.cl@SD', name: '' }, { id: 'no', name: 'no' }], channels);
  assert.deepEqual(found.map((c) => c.name), ['24 Horas', 'ADA TV']);
});

const byName = (name) => SOURCES.find((s) => s.name === name).url;
const answer = (text) => ({ ok: true, text: async () => text });

test('RadiosTV se suma aunque falle la lista principal', async () => {
  const fetchFn = async (url) => {
    if (url === byName('jsDelivr')) throw new Error('sin red');
    if (url === byName('RadiosTV')) return answer(RADIOS);
    return { ok: false, status: 404 };
  };
  const opts = { embeds: [] };
  const { source, entries } = await loadPlaylist(fetchFn, undefined, undefined, opts);
  assert.equal(source.name, 'RadiosTV');
  assert.equal(entries.length, 2);
  await assert.rejects(loadPlaylist(async () => ({ ok: false, status: 500 }), undefined, undefined, opts));
});

test('lista extra: se suma a la principal sin duplicar canales', async () => {
  const extra = `#EXTM3U
#EXTINF:-1 tvg-id="ADATV.cl@SD" tvg-logo="https://l.example/ada.png" group-title="Religious",ADA TV (Chile) (720p)
https://a.example/1.m3u8
#EXTINF:-1 tvg-id="",Otro nombre
https://a.example/2.m3u8
#EXTINF:-1 tvg-id="Nuevo.cl@SD" group-title="Undefined",Nuevo
https://d.example/n.m3u8
`;
  const calls = [];
  const { entries, source } = await loadPlaylist(async (url) => {
    calls.push(url);
    return answer(url === byName('jsDelivr') ? IPTV : extra);
  }, undefined, undefined, { embeds: [] });
  assert.equal(source.name, 'jsDelivr');
  assert.ok(calls.includes(byName('RadiosTV')));
  const channels = buildChannels(entries);
  assert.deepEqual(channels.map((c) => c.name), ['ADA TV', '24 Horas', 'Nuevo']);
  assert.equal(channels[0].category, 'Religión');
  assert.equal(channels[0].logo, 'https://l.example/ada.png');
  assert.equal(channels[0].sources.length, 2);
  assert.equal(channels[2].category, 'Sin categoría');
});

test('lista de terceros: solo dominios oficiales, unida por nombre', async () => {
  const gist = `#EXTM3U
#EXTINF:-1 group-title="Chile",TVN
https://mdstrm.com/live-stream/abc123
#EXTINF:-1 group-title="EspaÃ±a",TVE La 1
https://rtvelivestream.akamaized.net/la1.m3u8
#EXTINF:-1 group-title="Sports",Pago
http://fortv.cc:8080/live/u/c/1.m3u8
`;
  const tvn = `#EXTM3U
#EXTINF:-1 tvg-id="TVN.cl@SD",TVN
https://a.example/tvn.m3u8
`;
  const { entries } = await loadPlaylist(async (url) => answer(url === byName('Eghost1') ? gist : tvn));
  const channels = buildChannels(entries, {}, { 'https://a.example/tvn.m3u8': 'ok' });
  assert.deepEqual(channels.map((c) => c.name), ['TVN', 'TVE La 1']);
  assert.deepEqual(channels[0].sources.map((s) => s.embed), [true, true, false]);
  assert.equal(channels[1].category, 'España');
});

test('alias de nombre: TVN 24 Horas se une al canal 24 Horas', () => {
  const main = parseM3U(`#EXTM3U
#EXTINF:-1 tvg-id="24Horas.cl@SD",24 Horas (1080p)
http://b.example/24h.m3u8
`);
  const extra = parseM3U(`#EXTM3U
#EXTINF:-1,TVN 24 Horas
https://mdstrm.com/live-stream-playlist/57d1a22064f5d85712b20dab.m3u8
#EXTINF:-1,TVN 24 Horas 2
https://mdstrm.com/live-stream-playlist-v/53443c472c6e89675103cc4c.m3u8
`).map((e) => ({ ...e, mergeByName: true }));
  const channels = buildChannels([...main, ...extra], {}, {
    'http://b.example/24h.m3u8': 'down',
    'https://mdstrm.com/live-stream-playlist/57d1a22064f5d85712b20dab.m3u8': 'ok',
    'https://mdstrm.com/live-stream-playlist-v/53443c472c6e89675103cc4c.m3u8': 'ok',
  });
  const ch = channels.find((c) => c.name === '24 Horas');
  assert.ok(ch, '24 Horas debe existir');
  assert.equal(ch.sources.length, 3);
  assert.equal(ch.down, false);
  assert.ok(!channels.find((c) => c.name === 'TVN 24 Horas'), 'TVN 24 Horas no debe ser un canal aparte');
});

test('mosaico: recuadros iguales, 16:9, dentro del área y sin solaparse', () => {
  for (const [width, height] of [[1920, 1030], [390, 780], [1000, 1000]]) {
    for (let n = 1; n <= 16; n++) {
      for (const rects of [computeLayout(n, width, height), computeFeatured(n, n - 1, width, height)]) {
        assert.equal(rects.length, n);
        for (const [i, a] of rects.entries()) {
          assert.ok(a.x >= -0.5 && a.y >= -0.5 && a.x + a.w <= width + 0.5 && a.y + a.h <= height + 0.5, `fuera ${n} ${width}x${height}`);
          assert.ok(Math.abs(a.w / a.h - 16 / 9) < 0.01);
          for (const b of rects.slice(i + 1)) {
            assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `solape ${n}`);
          }
        }
      }
      const widths = new Set(computeLayout(n, width, height).map((r) => r.w.toFixed(3)));
      assert.equal(widths.size, 1);
    }
  }
  const four = computeLayout(4, 1920, 1080);
  assert.equal(new Set(four.map((r) => Math.round(r.y))).size, 2);
});

test('destacado: el elegido es el más grande', () => {
  const rects = computeFeatured(5, 2, 1600, 900);
  assert.equal(Math.max(...rects.map((r) => r.w)), rects[2].w);
});

test('reordenar', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
});

test('estado y link compartido', () => {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  assert.equal(loadState(storage).current, null);
  const refs = [{ id: 'ADATV.cl@SD', name: 'Ñuble TV' }];
  saveState({ current: refs, views: [{ id: '1', name: 'Noche', channels: refs }], favorites: ['a'], featured: true }, storage);
  assert.deepEqual(loadState(storage).views[0].channels, refs);
  assert.deepEqual(decodeShare(encodeShare('Niñez', refs)), { name: 'Niñez', channels: refs });
  assert.equal(decodeShare('basura%%'), null);
});

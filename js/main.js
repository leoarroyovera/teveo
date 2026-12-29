// Arranque y estado de la aplicación.
import { el, icon } from './dom.js';
import { loadPlaylist, buildChannels, resolveRefs, slug } from './playlist.js';
import { computeLayout, computeFeatured, moveItem } from './layout.js';
import { loadState, saveState, encodeShare, decodeShare, BAR_VIEWS, MAX_CHANNELS } from './store.js';
import { Tile } from './player.js';
import { setupDrag } from './drag.js';
import { toast, createPicker, createViewsDialog, setupFullscreen, setupShortcuts, openAdminPanel } from './ui.js';

const $ = (id) => document.getElementById(id);
const stage = $('mosaico');
const notice = $('estado');

const state = loadState();
const tiles = new Map();
let channels = [];
let screen = [];
let rects = [];
let audioId = null;
let ready = false;
// En la primera visita, un canal sin señal se cambia por otro que sí responda.
let autoFill = false;
const discarded = new Set();

const toRefs = (list) => list.map((c) => ({ id: c.id, name: c.name }));
const persist = () => saveState(state);

/* Mosaico */

function layout() {
  const { width, height } = stage.getBoundingClientRect();
  const active = Math.max(0, screen.findIndex((c) => c.id === audioId));
  rects = state.featured
    ? computeFeatured(screen.length, active, width, height)
    : computeLayout(screen.length, width, height);
  screen.forEach((channel, i) => {
    const tile = tiles.get(channel.id);
    tile.setNumber(i);
    if (tile.el.classList.contains('arrastrando')) {
      tile.el.style.width = `${rects[i].w}px`;
      tile.el.style.height = `${rects[i].h}px`;
      return;
    }
    Object.assign(tile.el.style, {
      left: `${rects[i].x}px`, top: `${rects[i].y}px`, width: `${rects[i].w}px`, height: `${rects[i].h}px`,
    });
  });
}

function render() {
  const ids = new Set(screen.map((c) => c.id));
  for (const [id, tile] of tiles) {
    if (!ids.has(id)) {
      tile.destroy();
      tiles.delete(id);
    }
  }
  for (const channel of screen) {
    if (!tiles.has(channel.id)) {
      const tile = new Tile(channel, { onToggle: toggleAudio, onRemove: removeTile, onFavorite: (t) => toggleFavorite(t.channel), onDead: replaceDead, onFeatured: toggleFeatured });
      tile.setFavorite(state.favorites.includes(channel.id));
      tiles.set(channel.id, tile);
      stage.append(tile.el);
    }
  }
  if (audioId && !ids.has(audioId)) audioId = null;
  layout();
  showEmpty();
  renderViewBar();
}

function setScreen(next, { save = true } = {}) {
  screen = next.slice(0, MAX_CHANNELS);
  if (save) {
    autoFill = false;
    state.current = toRefs(screen);
    persist();
  }
  render();
}

function replaceDead(tile) {
  if (!autoFill || discarded.size >= 8) return;
  discarded.add(tile.channel.id);
  const next = initialCandidates().find((c) => !discarded.has(c.id) && !screen.includes(c));
  if (next) setScreen(screen.map((c) => (c === tile.channel ? next : c)), { save: false });
}

function setAudio(id) {
  audioId = id;
  for (const [tileId, tile] of tiles) tile.setAudio(tileId === id);
  if (state.featured) layout();
}

function toggleAudio(tile) {
  setAudio(audioId === tile.channel.id ? null : tile.channel.id);
}

function toggleFeatured(tile) {
  setAudio(tile.channel.id);
  setFeatured(true);
}

function removeTile(tile) {
  setScreen(screen.filter((c) => c.id !== tile.channel.id));
}

function toggleFavorite(channel) {
  const at = state.favorites.indexOf(channel.id);
  if (at >= 0) state.favorites.splice(at, 1);
  else state.favorites.push(channel.id);
  persist();
  tiles.get(channel.id)?.setFavorite(at < 0);
}

function showEmpty() {
  if (!ready || screen.length) {
    if (ready) notice.hidden = true;
    return;
  }
  notice.hidden = false;
  notice.replaceChildren(
    el('div', { class: 'barras', 'aria-hidden': 'true' }),
    el('p', {}, 'No hay canales en pantalla.'),
    el('button', { type: 'button', class: 'primario', onclick: openChannels }, 'Elegir canales'),
  );
}

/* Vistas */

const picker = createPicker($('selector'), { channels: () => channels, favorites: () => state.favorites, toggleFavorite });

function openChannels() {
  picker.open({
    title: 'Canales en pantalla',
    selected: screen,
    withName: false,
    confirmLabel: 'Mostrar',
    onConfirm: ({ channels: chosen }) => setScreen(chosen),
  });
}

function editView(view, preset, name = view?.name) {
  picker.open({
    title: view ? 'Editar vista' : 'Nueva vista',
    selected: view ? resolveRefs(view.channels, channels) : preset,
    name,
    withName: true,
    confirmLabel: 'Guardar vista',
    onConfirm: ({ name, channels: chosen }) => {
      const saved = { id: view?.id || `${Date.now().toString(36)}`, name, channels: toRefs(chosen) };
      const at = state.views.findIndex((v) => v.id === saved.id);
      if (at >= 0) state.views[at] = saved;
      else state.views.push(saved);
      persist();
      setScreen(chosen);
      toast(state.views.indexOf(saved) < BAR_VIEWS ? `Vista “${name}” guardada.` : `Vista “${name}” guardada. Está en “Más”.`);
    },
  });
}

function openView(view) {
  const found = resolveRefs(view.channels, channels);
  if (!found.length) {
    toast(`Los canales de “${view.name}” ya no están en la lista.`);
    return;
  }
  setScreen(found);
}

function isOnScreen(view) {
  const found = resolveRefs(view.channels, channels);
  return found.length === screen.length && found.every((c, i) => c === screen[i]);
}

const viewsDialog = createViewsDialog($('vistas'), {
  views: () => state.views,
  onOpen: openView,
  onEdit: (view) => editView(view),
  onNew: () => editView(null, []),
  onDelete: (view) => {
    state.views = state.views.filter((v) => v.id !== view.id);
    persist();
    renderViewBar();
  },
  onMove: (from, to) => {
    state.views = moveItem(state.views, from, to);
    persist();
    renderViewBar();
  },
});

function renderViewBar() {
  $('barra-vistas').replaceChildren(...state.views.slice(0, BAR_VIEWS).map((view) => el('button', {
    type: 'button', class: 'vista', 'aria-pressed': String(isOnScreen(view)), title: view.name,
    onclick: () => openView(view),
  }, view.name)));
  $('btn-mas-texto').textContent = state.views.length > BAR_VIEWS ? `Más (${state.views.length - BAR_VIEWS})` : 'Vistas';
}

function nextView() {
  if (!state.views.length) return;
  const at = state.views.findIndex(isOnScreen);
  const view = state.views[(at + 1) % state.views.length];
  openView(view);
  toast(`Vista “${view.name}”`);
}

/* Destacado y compartir */

function setFeatured(on) {
  state.featured = on;
  persist();
  $('btn-destacado').setAttribute('aria-pressed', String(on));
  layout();
}

async function share() {
  if (!screen.length) {
    toast('Elige canales antes de compartir.');
    return;
  }
  const name = state.views.find(isOnScreen)?.name || 'Vista compartida';
  const link = `${location.origin}${location.pathname}#v=${encodeShare(name, toRefs(screen))}`;
  try {
    await navigator.clipboard.writeText(link);
    toast('Link copiado.');
  } catch {
    const dialog = $('compartir');
    dialog.querySelector('input').value = link;
    dialog.showModal();
    dialog.querySelector('input').select();
  }
}

/** Aplica el link compartido de la barra de direcciones, si lo hay. */
function openSharedLink() {
  if (!location.hash.startsWith('#v=')) return false;
  const shared = decodeShare(location.hash.slice(3));
  history.replaceState(null, '', location.pathname + location.search);
  const found = shared ? resolveRefs(shared.channels, channels) : [];
  if (!found.length) {
    toast('El link no trae canales disponibles.');
    return false;
  }
  setScreen(found);
  toast(`Abriste “${shared.name}”.`, {
    label: 'Guardar como vista',
    run: () => editView(null, screen.slice(), shared.name),
  });
  return true;
}

/* Arranque */

function initialCandidates() {
  const preferred = ['tvn', 'mega', 'chilevision', 'canal-13', '24-horas'];
  const alive = channels.filter((c) => !c.down && !c.radio); // la vista inicial es de TV
  const first = preferred.map((p) => alive.find((c) => slug(c.name) === p)).filter(Boolean);
  return [...new Set([...first, ...alive])];
}

async function optionalJson(path) {
  try {
    const response = await fetch(path, { cache: 'no-cache' });
    return response.ok ? await response.json() : {};
  } catch {
    return {};
  }
}

async function start() {
  notice.hidden = false;
  notice.replaceChildren(el('p', {}, 'Descargando la lista de canales…'));
  let result;
  let meta;
  let status;
  let config;
  try {
    [result, meta, status, config] = await Promise.all([
      loadPlaylist(), optionalJson('data/meta.json'), optionalJson('data/status.json'), optionalJson('data/channels.json'),
    ]);
  } catch (error) {
    console.error(error);
    notice.replaceChildren(
      el('div', { class: 'barras', 'aria-hidden': 'true' }),
      el('p', {}, 'No se pudo descargar la lista de canales. Revisa tu conexión.'),
      el('button', { type: 'button', class: 'primario', onclick: start }, 'Reintentar'),
    );
    return;
  }
  const excluded = Array.isArray(config.excluded) ? config.excluded : [];
  channels = buildChannels(result.entries, meta.channels, status.urls, excluded);
  ready = true;
  for (const button of document.querySelectorAll('#barra button')) button.disabled = false;

  // Panel de curación (#admin): muestra todos los canales, incluidos los ya descartados.
  if (location.hash === '#admin') {
    openAdminPanel({ allChannels: buildChannels(result.entries, meta.channels, status.urls), excluded });
    return;
  }

  if (!openSharedLink()) {
    if (state.current) setScreen(resolveRefs(state.current, channels), { save: false });
    else {
      autoFill = true;
      setScreen(initialCandidates().slice(0, 4), { save: false });
    }
  }
}

for (const slot of document.querySelectorAll('[data-icon]')) slot.replaceWith(icon(slot.dataset.icon));
$('btn-canales').addEventListener('click', openChannels);
$('btn-mas').addEventListener('click', () => viewsDialog.open());
$('btn-guardar').addEventListener('click', () => {
  if (screen.length) editView(null, screen.slice());
  else toast('Elige canales antes de guardar una vista.');
});
$('btn-destacado').addEventListener('click', () => setFeatured(!state.featured));
$('btn-destacado').setAttribute('aria-pressed', String(state.featured));
$('btn-compartir').addEventListener('click', share);

const toggleFullscreen = setupFullscreen($('btn-pantalla'), $('barra'), $('zona-menu'));

setupDrag(stage, {
  indexOf: (node) => screen.findIndex((c) => c.id === node.dataset.id),
  rects: () => rects,
  reorder: (from, to) => {
    screen = moveItem(screen, from, to);
    layout();
  },
  settle: () => setScreen(screen),
});

setupShortcuts({
  select: (i) => { if (screen[i]) setAudio(screen[i].id); },
  mute: () => setAudio(null),
  fullscreen: toggleFullscreen,
  nextView,
  featured: () => setFeatured(!state.featured),
});

new ResizeObserver(() => layout()).observe(stage);
window.addEventListener('hashchange', () => { if (ready) openSharedLink(); });

start();

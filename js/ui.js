// Selector de canales, vistas, avisos, pantalla completa y atajos.
import { el, icon, iconButton, logoImage } from './dom.js';
import { groupByCategory, slug, channelKey } from './playlist.js';
import { BAR_VIEWS, MAX_CHANNELS } from './store.js';

const WARN_CHANNELS = 9;

export function toast(message, action) {
  const region = document.getElementById('avisos');
  const node = el('div', { class: 'aviso' }, el('span', {}, message));
  if (action) {
    node.append(el('button', { type: 'button', onclick: () => { action.run(); node.remove(); } }, action.label));
  }
  node.append(iconButton('close', 'Cerrar aviso', { onclick: () => node.remove() }));
  region.append(node);
  // Se vuelve a abrir para quedar por encima de un modal abierto.
  if (region.showPopover) {
    if (region.matches(':popover-open')) region.hidePopover();
    region.showPopover();
  }
  setTimeout(() => node.remove(), action ? 15000 : 5000);
}

export function createPicker(dialog, { channels, favorites, toggleFavorite }) {
  const title = dialog.querySelector('[data-title]');
  const nameField = dialog.querySelector('[data-name-field]');
  const nameInput = nameField.querySelector('input');
  const search = dialog.querySelector('[data-search]');
  const tray = dialog.querySelector('[data-tray]');
  const nav = dialog.querySelector('[data-nav]');
  const list = dialog.querySelector('[data-list]');
  const count = dialog.querySelector('[data-count]');
  const confirm = dialog.querySelector('[data-confirm]');
  const toggleDown = dialog.querySelector('[data-toggle-down] input');
  let selected = [];
  let options = null;

  function refresh() {
    const ids = new Set(selected.map((c) => c.id));
    const favs = new Set(favorites());
    for (const item of list.querySelectorAll('.canal')) {
      item.querySelector('.canal-elegir').setAttribute('aria-pressed', String(ids.has(item.dataset.id)));
      item.querySelector('.canal-favorito').setAttribute('aria-pressed', String(favs.has(item.dataset.id)));
    }
    tray.replaceChildren(...selected.map((channel) => el('button', {
      type: 'button', class: 'ficha', title: `Quitar ${channel.name}`, onclick: () => toggle(channel),
    }, el('span', {}, channel.name), icon('close'))));
    if (!selected.length) tray.append(el('p', {}, 'Elige canales de la lista. Se muestran en el orden en que los marques.'));
    count.textContent = `${selected.length} de ${MAX_CHANNELS}`
      + (selected.length > WARN_CHANNELS ? '. Con tantos, puede faltar ancho de banda.' : '');
    count.classList.toggle('alerta', selected.length > WARN_CHANNELS);
    confirm.disabled = options.withName && !selected.length;
  }

  function toggle(channel) {
    const at = selected.findIndex((c) => c.id === channel.id);
    if (at >= 0) selected.splice(at, 1);
    else if (selected.length < MAX_CHANNELS) selected.push(channel);
    else toast(`El máximo es ${MAX_CHANNELS} canales. Quita uno para agregar otro.`);
    refresh();
  }

  function item(channel) {
    return el('div', { class: `canal${channel.down ? ' caido' : ''}`, 'data-id': channel.id, 'data-buscar': slug(channel.name) },
      el('button', { type: 'button', class: 'canal-elegir', onclick: () => toggle(channel) },
        el('span', { class: 'canal-logo' }, logoImage(channel)),
        el('span', { class: 'canal-nombre' }, channel.name),
        channel.down ? el('span', { class: 'canal-estado' }, 'sin señal') : null),
      iconButton('star', `Favorito: ${channel.name}`, {
        class: 'canal-favorito',
        onclick: () => { toggleFavorite(channel); renderList(); },
      }));
  }

  function renderList() {
    const favs = new Set(favorites());
    const groups = groupByCategory(channels());
    const starred = groups.flatMap((g) => g.channels).filter((c) => favs.has(c.id));
    if (starred.length) groups.unshift({ name: 'Favoritos', channels: starred });
    const scroll = list.scrollTop;
    const sections = groups.map((group) => el('section', {},
      el('h3', {}, group.name),
      el('div', { class: 'rejilla' }, ...group.channels.map(item))));
    list.replaceChildren(...sections, el('p', { class: 'sin-resultados', hidden: true }, 'Ningún canal coincide con la búsqueda.'));
    nav.replaceChildren(...groups.map((group, i) => el('button', {
      type: 'button',
      onclick: () => sections[i].scrollIntoView({ block: 'start' }),
    }, el('span', {}, group.name), el('small', {}, String(group.channels.length)))));
    filter();
    list.scrollTop = scroll;
    refresh();
  }

  function filter() {
    const term = slug(search.value);
    const showDown = toggleDown.checked;
    let visible = 0;
    list.querySelectorAll('section').forEach((section, i) => {
      let inSection = 0;
      for (const node of section.querySelectorAll('.canal')) {
        const matchesTerm = node.dataset.buscar.includes(term);
        const isDown = node.classList.contains('caido');
        node.hidden = !matchesTerm || (isDown && !showDown);
        if (!node.hidden) inSection += 1;
      }
      section.hidden = !inSection;
      nav.children[i].hidden = !inSection;
      visible += inSection;
    });
    list.querySelector('.sin-resultados').hidden = visible > 0;
  }

  search.addEventListener('input', filter);
  toggleDown.addEventListener('change', filter);
  // Enter en el buscador no debe guardar ni cerrar el selector.
  search.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); });
  dialog.querySelector('[data-clear]').addEventListener('click', () => { selected = []; refresh(); });
  dialog.querySelector('form').addEventListener('submit', (event) => {
    if (options.withName && !nameInput.value.trim()) {
      event.preventDefault();
      nameInput.focus();
      toast('Ponle un nombre a la vista.');
      return;
    }
    options.onConfirm({ name: nameInput.value.trim(), channels: selected.slice() });
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());

  return {
    open(next) {
      options = next;
      selected = next.selected.slice(0, MAX_CHANNELS);
      title.textContent = next.title;
      confirm.textContent = next.confirmLabel;
      nameField.hidden = !next.withName;
      nameInput.value = next.name || '';
      search.value = '';
      renderList();
      dialog.showModal();
      list.scrollTop = 0;
      (next.withName ? nameInput : search).focus();
    },
  };
}

export function createViewsDialog(dialog, { views, onOpen, onEdit, onDelete, onMove, onNew }) {
  const list = dialog.querySelector('[data-list]');
  let armed = null;

  function render() {
    const all = views();
    list.replaceChildren(...all.map((view, i) => el('li', {},
      el('div', { class: 'vista-datos' },
        el('strong', {}, view.name),
        el('small', {}, `${view.channels.length} ${view.channels.length === 1 ? 'canal' : 'canales'}${i < BAR_VIEWS ? ', en el menú' : ''}`)),
      el('div', { class: 'vista-botones' },
        iconButton('up', `Subir ${view.name}`, { disabled: i === 0, onclick: () => { onMove(i, i - 1); render(); } }),
        iconButton('down', `Bajar ${view.name}`, { disabled: i === all.length - 1, onclick: () => { onMove(i, i + 1); render(); } }),
        el('button', { type: 'button', onclick: () => { dialog.close(); onOpen(view); } }, 'Ver'),
        el('button', { type: 'button', onclick: () => { dialog.close(); onEdit(view); } }, 'Editar'),
        el('button', {
          type: 'button', class: 'peligro',
          onclick: () => {
            if (armed === view.id) onDelete(view);
            armed = armed === view.id ? null : view.id;
            render();
          },
        }, armed === view.id ? 'Confirmar' : 'Eliminar')))));
    if (!all.length) list.append(el('li', { class: 'vacio' }, 'Aún no hay vistas. Crea una con los canales que quieras ver juntos.'));
  }

  dialog.querySelector('[data-new]').addEventListener('click', () => { dialog.close(); onNew(); });
  return {
    open() {
      armed = null;
      render();
      dialog.showModal();
    },
  };
}

/**
 * Panel de curación de canales (#admin). Lista todos los canales agrupados; desmarcar uno lo añade a
 * los excluidos. Descarga data/channels.json para commitearlo: build_data.py y el sitio lo respetan.
 */
export function openAdminPanel({ allChannels, excluded }) {
  const dialog = document.getElementById('admin');
  const list = dialog.querySelector('[data-list]');
  const nav = dialog.querySelector('[data-nav]');
  const search = dialog.querySelector('[data-search]');
  const count = dialog.querySelector('[data-count]');
  // Cada canal queda representado por su clave canónica; varios homónimos comparten una entrada.
  const keep = new Map(); // key -> conservar (bool)
  const byKey = new Map(); // key -> { name, keys:Set }  (solo para contar/buscar)
  for (const channel of allChannels) {
    const key = channelKey(channel.name);
    if (!byKey.has(key)) {
      byKey.set(key, channel);
      keep.set(key, !excluded.includes(key));
    }
  }

  function refresh() {
    const total = keep.size;
    const kept = [...keep.values()].filter(Boolean).length;
    count.textContent = `${kept} de ${total} canales se conservan · ${total - kept} descartados`;
  }

  function download() {
    const out = [...keep.entries()].filter(([, k]) => !k).map(([key]) => key).sort();
    const blob = new Blob([`${JSON.stringify({ excluded: out }, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = el('a', { href: url, download: 'channels.json' });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast('Descargado channels.json. Reemplázalo en data/ y haz commit.');
  }

  function item(channel) {
    const key = channelKey(channel.name);
    const checkbox = el('input', {
      type: 'checkbox', checked: keep.get(key),
      onchange: (e) => { keep.set(key, e.target.checked); refresh(); },
    });
    return el('label', { class: `admin-canal${channel.down ? ' caido' : ''}`, 'data-buscar': slug(channel.name) },
      checkbox,
      el('span', { class: 'canal-logo' }, logoImage(channel)),
      el('span', { class: 'canal-nombre' }, channel.name),
      el('small', {}, `${channel.sources.length} ${channel.sources.length === 1 ? 'fuente' : 'fuentes'}`),
      channel.down ? el('span', { class: 'canal-estado' }, 'sin señal') : null);
  }

  function renderList() {
    // Una sola entrada por clave: homónimos (misma radio/TV distinta) se muestran una vez.
    const seen = new Set();
    const unique = allChannels.filter((c) => { const k = channelKey(c.name); return !seen.has(k) && seen.add(k); });
    const groups = groupByCategory(unique);
    const sections = groups.map((group) => el('section', {},
      el('h3', {}, group.name),
      el('div', { class: 'rejilla' }, ...group.channels.map(item))));
    list.replaceChildren(...sections, el('p', { class: 'sin-resultados', hidden: true }, 'Ningún canal coincide.'));
    nav.replaceChildren(...groups.map((group, i) => el('button', {
      type: 'button', onclick: () => sections[i].scrollIntoView({ block: 'start' }),
    }, el('span', {}, group.name), el('small', {}, String(group.channels.length)))));
    refresh();
  }

  function filter() {
    const term = slug(search.value);
    let visible = 0;
    list.querySelectorAll('section').forEach((section, i) => {
      let inSection = 0;
      for (const node of section.querySelectorAll('.admin-canal')) {
        node.hidden = !node.dataset.buscar.includes(term);
        if (!node.hidden) inSection += 1;
      }
      section.hidden = !inSection;
      nav.children[i].hidden = !inSection;
      visible += inSection;
    });
    list.querySelector('.sin-resultados').hidden = visible > 0;
  }

  search.value = '';
  search.oninput = filter;
  dialog.querySelector('[data-keep-all]').onclick = () => { for (const k of keep.keys()) keep.set(k, true); renderList(); };
  dialog.querySelector('[data-download]').onclick = download;
  renderList();
  dialog.showModal();
}

export function setupFullscreen(button, bar, hotZone) {
  const root = document.documentElement;
  const body = document.body;
  let barTimer;
  let cursorTimer;
  const immersive = () => body.classList.contains('inmersivo');

  function apply(on) {
    body.classList.toggle('inmersivo', on);
    clearTimeout(cursorTimer);
    body.classList.remove('menu-visible', 'sin-cursor');
    const label = on ? 'Salir de pantalla completa' : 'Pantalla completa';
    button.replaceChildren(icon(on ? 'shrink' : 'expand'));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function showBar(ms = 2500) {
    body.classList.add('menu-visible');
    clearTimeout(barTimer);
    barTimer = setTimeout(function hide() {
      if (bar.matches(':hover') || bar.matches(':focus-within:has(:focus-visible)')) barTimer = setTimeout(hide, ms);
      else body.classList.remove('menu-visible');
    }, ms);
  }

  function toggle() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (immersive()) apply(false);
    else if (root.requestFullscreen) root.requestFullscreen().catch(() => apply(true));
    else apply(true); // iPhone: sin API de pantalla completa.
  }

  button.addEventListener('click', toggle);
  document.addEventListener('fullscreenchange', () => apply(Boolean(document.fullscreenElement)));
  document.addEventListener('pointermove', (event) => {
    if (!immersive()) return;
    body.classList.remove('sin-cursor');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => body.classList.add('sin-cursor'), 3000);
    if (event.clientY > window.innerHeight - 80) showBar();
  });
  hotZone.addEventListener('pointerdown', () => showBar(4000));
  bar.addEventListener('focusin', () => { if (immersive()) showBar(); });

  return toggle;
}

export function setupShortcuts({ select, mute, fullscreen, nextView, featured }) {
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector('dialog[open]') || event.target.closest('input, textarea, select')) return;
    const key = event.key.toLowerCase();
    if (/^[1-9]$/.test(key)) select(Number(key) - 1);
    else if (key === 'm') mute();
    else if (key === 'f') fullscreen();
    else if (key === 'v') nextView();
    else if (key === 'd') featured();
  });
}

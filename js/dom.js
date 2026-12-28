// Creación de elementos e íconos. Los textos de las listas entran siempre como texto, nunca como HTML.

const PATHS = {
  move: '<path d="M12 3v18M3 12h18M12 3 9 6m3-3 3 3m-3 15-3-3m3 3 3-3M3 12l3-3m-3 3 3 3m15-3-3-3m3 3-3 3"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  muted: '<path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5m0-5-5 5"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  featured: '<path d="M3 5h12v14H3zM17 5h4v4h-4zM17 11h4v3h-4zM17 16h4v3h-4z"/>',
  share: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  shrink: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  save: '<path d="M6 3h12v18l-6-4-6 4zM12 7v6M9 10h6"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
};

export function icon(name) {
  const span = document.createElement('span');
  span.className = `icono icono-${name}`;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24">${PATHS[name]}</svg>`;
  return span;
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function iconButton(name, label, props = {}) {
  return el('button', { type: 'button', 'aria-label': label, title: label, ...props }, icon(name));
}

export function logoImage(channel) {
  if (!/^https?:\/\//i.test(channel.logo)) return null;
  return el('img', {
    class: 'logo', src: channel.logo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    onerror: (event) => event.target.remove(),
  });
}

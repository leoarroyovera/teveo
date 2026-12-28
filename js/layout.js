// Cálculo de posiciones del mosaico. Funciones puras: devuelven un rectángulo por canal.

const RATIO = 16 / 9;

/** Todos los recuadros iguales, en 16:9 y lo más grandes posible; última fila centrada. */
export function computeLayout(count, width, height, gap = 4) {
  if (count <= 0 || width <= 0 || height <= 0) return [];
  let best = null;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const w = Math.min(
      (width - gap * (cols - 1)) / cols,
      ((height - gap * (rows - 1)) / rows) * RATIO,
    );
    if (!best || w > best.w + 0.01) best = { cols, rows, w };
  }
  const { cols, rows } = best;
  const w = Math.max(0, best.w);
  const h = w / RATIO;
  const top = (height - (rows * h + (rows - 1) * gap)) / 2;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const left = (width - (inRow * w + (inRow - 1) * gap)) / 2;
    return { x: left + (i % cols) * (w + gap), y: top + row * (h + gap), w, h };
  });
}

/** Un canal grande y el resto en una franja: al costado, o abajo si la pantalla es vertical. */
export function computeFeatured(count, featured, width, height, gap = 4) {
  if (count <= 1) return computeLayout(count, width, height, gap);
  const vertical = width / height < 1.2;
  let main;
  let strip;
  if (vertical) {
    const mainH = Math.min(width / RATIO, height * 0.62);
    main = { x: 0, y: 0, w: width, h: mainH };
    strip = { x: 0, y: mainH + gap, w: width, h: height - mainH - gap };
  } else {
    const stripW = Math.max(width * 0.22, width - gap - height * RATIO);
    main = { x: 0, y: 0, w: width - stripW - gap, h: height };
    strip = { x: main.w + gap, y: 0, w: stripW, h: height };
  }
  const [big] = computeLayout(1, main.w, main.h, gap);
  const rest = computeLayout(count - 1, strip.w, strip.h, gap)
    .map((r) => ({ ...r, x: r.x + strip.x, y: r.y + strip.y }));
  rest.splice(featured, 0, { ...big, x: big.x + main.x, y: big.y + main.y });
  return rest;
}

/** Mueve un elemento de una posición a otra sin modificar el arreglo original. */
export function moveItem(list, from, to) {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// Reordenar con el ícono de mover. Los recuadros no cambian de lugar en el DOM, solo de posición.

export function setupDrag(stage, { indexOf, rects, reorder, settle }) {
  let drag = null;

  stage.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-move]');
    if (!handle || event.button !== 0) return;
    event.preventDefault();
    const tile = handle.closest('.tile');
    const box = tile.getBoundingClientRect();
    drag = { tile, handle, dx: event.clientX - box.left, dy: event.clientY - box.top };
    handle.setPointerCapture(event.pointerId);
    tile.classList.add('arrastrando');
  });

  stage.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const area = stage.getBoundingClientRect();
    const x = event.clientX - area.left;
    const y = event.clientY - area.top;
    drag.tile.style.left = `${x - drag.dx}px`;
    drag.tile.style.top = `${y - drag.dy}px`;
    const from = indexOf(drag.tile);
    const to = rects().findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (from >= 0 && to >= 0 && to !== from) reorder(from, to);
  });

  const drop = () => {
    if (!drag) return;
    drag.tile.classList.remove('arrastrando');
    drag = null;
    settle();
  };
  stage.addEventListener('pointerup', drop);
  stage.addEventListener('pointercancel', drop);
  stage.addEventListener('lostpointercapture', drop);

  stage.addEventListener('keydown', (event) => {
    const handle = event.target.closest('[data-move]');
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!handle || !step) return;
    event.preventDefault();
    const from = indexOf(handle.closest('.tile'));
    const to = from + step;
    if (to >= 0 && to < rects().length) {
      reorder(from, to);
      settle();
    }
  });
}

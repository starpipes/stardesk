// Swipe right = finish, swipe left = remind later. Works with touch and mouse.
const LIMIT = 90;
let drag = null;
let dragging = false;
let suppressClick = false;
export const isDragging = () => dragging;

export function initSwipe({ right, left, onEnd }) {
  document.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const card = e.target.closest('[data-swipe]');
    if (!card) return;
    drag = { card, wrap: card.parentElement, id: card.dataset.swipe, x0: e.clientX, y0: e.clientY, dx: 0, active: false, pid: e.pointerId };
  });

  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
      drag.active = true;
      dragging = true;
      drag.card.classList.add('dragging');
      try { drag.card.setPointerCapture(e.pointerId); } catch { /* not needed */ }
    }
    const v = Math.max(-170, Math.min(170, dx));
    drag.dx = v;
    drag.card.style.transform = `translateX(${v}px)`;
    const w = drag.wrap;
    w.classList.toggle('go-done', v > 0);
    w.classList.toggle('go-later', v < 0);
    w.style.setProperty('--l', Math.min(1, Math.max(0, v / 70)));
    w.style.setProperty('--r', Math.min(1, Math.max(0, -v / 70)));
    const armed = Math.abs(v) > LIMIT;
    if (armed && !w.classList.contains('armed')) navigator.vibrate?.(8);
    w.classList.toggle('armed', armed);
  });

  const end = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 60);
    d.card.classList.remove('dragging');
    d.card.style.transform = '';
    d.wrap.classList.remove('go-done', 'go-later', 'armed');
    dragging = false;
    if (e.type !== 'pointercancel') {
      if (d.dx > LIMIT) right(d.id);
      else if (d.dx < -LIMIT) left(d.id);
    }
    onEnd && onEnd();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
}

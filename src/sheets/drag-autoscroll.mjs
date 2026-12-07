// While an item row is dragged, the lower part of the sheet scrolls by itself when the pointer
// comes near its top or bottom edge, or goes a little past it. The browser does this alone only
// in a thin band along the edge and slowly, so a long list could not be crossed in one gesture.

// Band along the inside of the edge where the scroll starts, slow at its inner side.
export const AUTOSCROLL_EDGE_PX = 64;
// Past the edge (over the top of the sheet, its border, the macro bar), the scroll goes on at
// full speed, up to this distance.
export const AUTOSCROLL_OUTSIDE_PX = 72;
export const AUTOSCROLL_MIN_SPEED = 120;
export const AUTOSCROLL_MAX_SPEED = 900;
// No dragover for this long: the pointer left the page, the scroll stops until it comes back.
// Browsers repeat dragover while the pointer stands still, but not always often (up to about
// half a second in some), hence the margin.
const IDLE_PAUSE_MS = 700;
// No dragover for this long: the drag is over even if its end was not seen.
const IDLE_STOP_MS = 4000;

/**
 * Scroll speed in pixels per second for a pointer at (x, y) and the visible box of the scrolling
 * part: negative upwards, positive downwards, 0 outside the bands. The pointer must stay within
 * the width of the box.
 */
export function computeDragAutoscrollSpeed(rect, x, y, {
  edge = AUTOSCROLL_EDGE_PX,
  outside = AUTOSCROLL_OUTSIDE_PX,
  minSpeed = AUTOSCROLL_MIN_SPEED,
  maxSpeed = AUTOSCROLL_MAX_SPEED
} = {}) {
  const left = Number(rect?.left);
  const right = Number(rect?.right);
  const top = Number(rect?.top);
  const bottom = Number(rect?.bottom);
  const px = Number(x);
  const py = Number(y);
  if (![left, right, top, bottom, px, py].every(Number.isFinite)) return 0;
  if (px < left || px > right || bottom <= top) return 0;
  // A short box: the two bands must not overlap.
  const band = Math.max(8, Math.min(edge, (bottom - top) / 3));
  const speedAt = depth => {
    if (depth >= band) return maxSpeed;
    const ratio = Math.max(0, depth) / band;
    return minSpeed + ((maxSpeed - minSpeed) * ratio * ratio);
  };
  if (py < top + band && py >= top - outside) return -speedAt(top + band - py);
  if (py > bottom - band && py <= bottom + outside) return speedAt(py - (bottom - band));
  return 0;
}

export function createDragAutoscroll({
  getDocument = () => globalThis.document,
  requestFrame = callback => globalThis.requestAnimationFrame?.(callback),
  cancelFrame = handle => globalThis.cancelAnimationFrame?.(handle),
  now = () => globalThis.performance?.now?.() ?? Date.now()
} = {}) {
  let active = null;

  function stop() {
    if (!active) return;
    const { doc, listeners, frame } = active;
    for (const [type, handler] of listeners) doc.removeEventListener(type, handler, true);
    if (frame) cancelFrame(frame);
    active = null;
  }

  function tick(time) {
    const state = active;
    if (!state) return;
    state.frame = null;
    const elapsed = Math.min(64, Math.max(0, time - (state.lastFrame ?? time)));
    state.lastFrame = time;
    const quiet = now() - state.lastOver;
    if (quiet > IDLE_STOP_MS) {
      stop();
      return;
    }
    const scroller = state.getScroller();
    if (quiet <= IDLE_PAUSE_MS && scroller?.getBoundingClientRect) {
      const speed = computeDragAutoscrollSpeed(scroller.getBoundingClientRect(), state.x, state.y);
      if (speed) {
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        state.carry += (speed * elapsed) / 1000;
        const step = Math.trunc(state.carry);
        if (step) {
          state.carry -= step;
          scroller.scrollTop = Math.max(0, Math.min(max, scroller.scrollTop + step));
        }
      } else {
        state.carry = 0;
      }
    }
    state.frame = requestFrame(tick);
  }

  return {
    // A drag starts: follow the pointer until the drop or the end of the drag.
    start(getScroller) {
      stop();
      const doc = getDocument();
      if (!doc?.addEventListener || typeof getScroller !== "function") return;
      const state = {
        doc,
        getScroller,
        x: Number.NaN,
        y: Number.NaN,
        lastOver: now(),
        lastFrame: null,
        carry: 0,
        frame: null,
        listeners: []
      };
      const onOver = event => {
        state.x = Number(event?.clientX);
        state.y = Number(event?.clientY);
        state.lastOver = now();
      };
      state.listeners.push(["dragover", onOver], ["drop", stop], ["dragend", stop]);
      for (const [type, handler] of state.listeners) doc.addEventListener(type, handler, true);
      active = state;
      state.frame = requestFrame(tick);
    },
    stop,
    isActive() {
      return Boolean(active);
    }
  };
}

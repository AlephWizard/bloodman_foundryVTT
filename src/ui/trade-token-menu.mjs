// Small menu opened by a right click on the token of another player's character (trade-token.mjs).
// It names the character and offers "Échanger": the proposal leaves only when the player clicks
// it, so they see what they do. A click elsewhere, Escape, the mouse wheel or a second right click
// (which targets the token) closes it.

const MENU_CLASS = "bm-trade-token-menu";
const POINTER_GAP = 6;
const SCREEN_MARGIN = 8;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Where the menu goes: to the right of and below the pointer, on the other side when it would
 * leave the screen, and always fully on screen.
 */
export function placeTradeTokenMenu({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  screenWidth = 0,
  screenHeight = 0,
  gap = POINTER_GAP,
  margin = SCREEN_MARGIN
} = {}) {
  let left = x + gap;
  let top = y + gap;
  if (left + width > screenWidth - margin) left = x - gap - width;
  if (top + height > screenHeight - margin) top = y - gap - height;
  return {
    left: Math.round(clamp(left, margin, screenWidth - margin - width)),
    top: Math.round(clamp(top, margin, screenHeight - margin - height))
  };
}

export function createTradeTokenMenu({
  getDocument = () => globalThis.document,
  getWindow = () => globalThis.window,
  translate = key => key,
  onTrade = () => {},
  setTimer = (callback, delay) => setTimeout(callback, delay),
  clearTimer = handle => clearTimeout(handle)
} = {}) {
  let current = null;

  function close() {
    if (!current) return false;
    const closing = current;
    current = null;
    closing.cleanup();
    closing.element.remove();
    return true;
  }

  function open({ token = null, name = "", x = 0, y = 0 } = {}) {
    close();
    const doc = getDocument();
    const win = getWindow();
    if (!doc?.body || !token) return null;

    const element = doc.createElement("div");
    element.className = MENU_CLASS;
    element.setAttribute("role", "menu");
    element.setAttribute("aria-label", name);

    const head = doc.createElement("div");
    head.className = `${MENU_CLASS}-name`;
    head.textContent = name;
    element.append(head);

    const button = doc.createElement("button");
    button.type = "button";
    button.className = `${MENU_CLASS}-item`;
    button.setAttribute("role", "menuitem");
    button.dataset.tradeMenu = "trade";
    const icon = doc.createElement("i");
    icon.className = "fa-solid fa-right-left";
    icon.setAttribute("aria-hidden", "true");
    const label = doc.createElement("span");
    label.textContent = translate("BLOODMAN.Trade.MenuTrade");
    button.append(icon, label);
    element.append(button);

    // Hidden while measured, then placed by the pointer.
    element.style.visibility = "hidden";
    doc.body.append(element);
    const box = element.getBoundingClientRect();
    const place = placeTradeTokenMenu({
      x,
      y,
      width: box.width,
      height: box.height,
      screenWidth: win?.innerWidth ?? box.width,
      screenHeight: win?.innerHeight ?? box.height
    });
    element.style.left = `${place.left}px`;
    element.style.top = `${place.top}px`;
    element.style.visibility = "";

    const entry = { element, token, cleanup: () => {} };
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      if (current !== entry) return;
      close();
      onTrade(token);
    });
    element.addEventListener("contextmenu", event => event.preventDefault());

    const onPointerDown = event => {
      if (!element.contains(event.target)) close();
    };
    const onKeyDown = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    const onWheel = () => close();
    const onResize = () => close();
    // Listened a moment later: the right click that opened the menu must not close it.
    const listen = setTimer(() => {
      if (current !== entry) return;
      doc.addEventListener("pointerdown", onPointerDown, true);
      doc.addEventListener("keydown", onKeyDown, true);
      doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
      win?.addEventListener?.("resize", onResize);
    }, 0);
    entry.cleanup = () => {
      clearTimer(listen);
      doc.removeEventListener("pointerdown", onPointerDown, true);
      doc.removeEventListener("keydown", onKeyDown, true);
      doc.removeEventListener("wheel", onWheel, { capture: true, passive: true });
      win?.removeEventListener?.("resize", onResize);
    };
    current = entry;
    return element;
  }

  return {
    open,
    close,
    isOpen: () => Boolean(current),
    getToken: () => current?.token || null
  };
}

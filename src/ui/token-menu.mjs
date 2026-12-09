// Small menu opened by a right click on the token of someone else's character (token-right-click.mjs).
// It names the character and offers what the player may do with it: "Échanger" with another
// player (trade-window.mjs), "Fouiller" (search-window.mjs). Nothing leaves before the player
// clicks a choice, so they see what they do. A click elsewhere, Escape, the mouse wheel or a second
// right click (which targets the token) closes it.

const MENU_CLASS = "bm-token-menu";
const POINTER_GAP = 6;
const SCREEN_MARGIN = 8;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Where the menu goes: to the right of and below the pointer, on the other side when it would
 * leave the screen, and always fully on screen.
 */
export function placeTokenMenu({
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

/**
 * The menu itself, in the page.
 * @param {object} options
 * @param {(action: string, token: object) => void} options.onChoose called with the chosen entry
 */
export function createTokenMenu({
  getDocument = () => globalThis.document,
  getWindow = () => globalThis.window,
  onChoose = () => {},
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

  /**
   * @param {object} options
   * @param {{action: string, label: string, icon?: string}[]} options.entries the choices, in order
   */
  function open({ token = null, name = "", x = 0, y = 0, entries = [] } = {}) {
    close();
    const doc = getDocument();
    const win = getWindow();
    const choices = (Array.isArray(entries) ? entries : []).filter(entry => entry?.action);
    if (!doc?.body || !token || !choices.length) return null;

    const element = doc.createElement("div");
    element.className = MENU_CLASS;
    element.setAttribute("role", "menu");
    element.setAttribute("aria-label", name);

    const head = doc.createElement("div");
    head.className = `${MENU_CLASS}-name`;
    head.textContent = name;
    element.append(head);

    const entry = { element, token, cleanup: () => {} };
    for (const choice of choices) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = `${MENU_CLASS}-item`;
      button.setAttribute("role", "menuitem");
      button.dataset.tokenMenu = choice.action;
      const icon = doc.createElement("i");
      icon.className = choice.icon || "fa-solid fa-circle";
      icon.setAttribute("aria-hidden", "true");
      const label = doc.createElement("span");
      label.textContent = choice.label || choice.action;
      button.append(icon, label);
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (current !== entry) return;
        close();
        onChoose(choice.action, token);
      });
      element.append(button);
    }

    // Hidden while measured, then placed by the pointer.
    element.style.visibility = "hidden";
    doc.body.append(element);
    const box = element.getBoundingClientRect();
    const place = placeTokenMenu({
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

/**
 * The actions of the menu: each one says whether it applies to a token and what it does. The menu
 * opens only when at least one applies.
 * @param {object} options
 * @param {{id: string, label: string, icon?: string, isAvailable: (token: object) => boolean, run: (token: object) => void}[]} options.actions
 */
export function createTokenActionMenu({
  actions = [],
  translate = key => key,
  getCanvas = () => globalThis.canvas,
  ...menuOptions
} = {}) {
  const list = Array.isArray(actions) ? actions : [];
  const menu = createTokenMenu({
    ...menuOptions,
    onChoose: (action, token) => list.find(entry => entry.id === action)?.run?.(token)
  });

  function getEntries(token) {
    return list
      .filter(entry => {
        try {
          return Boolean(entry.isAvailable?.(token));
        } catch (_error) {
          return false;
        }
      })
      .map(entry => ({ action: entry.id, label: translate(entry.label), icon: entry.icon }));
  }

  // Where the right click happened on screen, or else the middle of the token.
  function getPointerPosition(token, event) {
    const x = Number(event?.clientX ?? event?.nativeEvent?.clientX);
    const y = Number(event?.clientY ?? event?.nativeEvent?.clientY);
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    const center = token?.center;
    const point = center ? getCanvas()?.clientCoordinatesFromCanvas?.(center) : null;
    return { x: Number(point?.x) || 0, y: Number(point?.y) || 0 };
  }

  function open(token, event) {
    const entries = getEntries(token);
    if (!entries.length) return null;
    const { x, y } = getPointerPosition(token, event);
    return menu.open({ token, name: token?.actor?.name || token?.document?.name || "", x, y, entries });
  }

  return {
    canOpen: token => getEntries(token).length > 0,
    getEntries,
    open,
    close: () => menu.close(),
    isOpen: () => menu.isOpen()
  };
}

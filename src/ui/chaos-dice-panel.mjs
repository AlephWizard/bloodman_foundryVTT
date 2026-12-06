import { applyChaosDelta } from "../rules/chaos-updates.mjs";
import {
  CHAOS_DICE_ICON_FALLBACK_SRC,
  CHAOS_DICE_ICON_SRC,
  SYSTEM_ID,
  SYSTEM_SOCKET
} from "../core/constants.mjs";

export function clampChaosValue(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getVisibleRect(element) {
  if (!element) return null;
  const rect = element.getBoundingClientRect?.();
  if (!rect || rect.width === 0 || rect.height === 0) return null;
  return rect;
}

function getElementClass(windowRef) {
  return windowRef?.Element || globalThis.Element || null;
}

// The value box: how long the number rolls to a new value, and how long a "+1 Peter" bubble floats.
const CHAOS_ROLL_MIN_MS = 180;
const CHAOS_ROLL_STEP_MS = 70;
const CHAOS_ROLL_MAX_MS = 700;
const CHAOS_FLASH_MS = 750;
const CHAOS_BUBBLE_MS = 1800;

function easeOutCubic(progress) {
  return 1 - (1 - progress) ** 3;
}

// What the GM types in the value box: digits only, then 0 to 100. Empty means "no change".
export function parseTypedChaosValue(text) {
  const digits = String(text ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  return clampChaosValue(Number(digits));
}

function createRequestId(foundryRef) {
  return foundryRef?.utils?.randomID
    ? foundryRef.utils.randomID()
    : Math.random().toString(36).slice(2);
}

export function createChaosDicePanelController({
  systemId = SYSTEM_ID,
  systemSocket = SYSTEM_SOCKET,
  chaosDiceValueSetting = "chaosDice",
  chaosDicePanelPositionSetting = "chaosDicePanelPosition",
  chaosRequestChatMarkup = "<span style='display:none'>bloodman-chaos-request</span>",
  iconSrc = CHAOS_DICE_ICON_SRC,
  iconFallbackSrc = CHAOS_DICE_ICON_FALLBACK_SRC,
  isChatTransportFallbackEnabled = false,
  getActiveGMUserIds = () => [],
  hasSocket = () => false,
  socketEmit = () => {},
  translate = (_key, fallback = "") => fallback,
  escapeMarkup = value => String(value ?? ""),
  showVoyageXpGrantDialog = () => {},
  showFullPvRestoreConfirmDialog = () => {},
  showFullPpRestoreConfirmDialog = () => {},
  isSellModeOn = () => false,
  toggleSellMode = async () => false,
  getGame = () => globalThis.game,
  getDocument = () => globalThis.document,
  getWindow = () => globalThis.window,
  getFoundry = () => globalThis.foundry,
  getChatMessage = () => globalThis.ChatMessage,
  prefersReducedMotion = () => Boolean(getWindow()?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  // The number shown in the box (it rolls towards the setting) and the last value of the setting.
  let lastChaosValue = null;
  let shownChaosValue = null;
  let rollFrame = null;
  let flashTimer = null;

  function getChaosValue() {
    const gameRef = getGame();
    try {
      return clampChaosValue(Number(gameRef?.settings?.get?.(systemId, chaosDiceValueSetting)));
    } catch (_error) {
      return 0;
    }
  }

  async function setChaosValue(nextValue) {
    const gameRef = getGame();
    if (!gameRef?.user?.isGM) return;
    const clamped = clampChaosValue(nextValue);
    await gameRef.settings?.set?.(systemId, chaosDiceValueSetting, clamped);
    updateChaosDiceUI(clamped);
  }

  async function requestChaosDelta(delta, { actor = null } = {}) {
    const numeric = Number(delta);
    if (!Number.isFinite(numeric) || numeric === 0) return;

    const gameRef = getGame();
    if (gameRef?.user?.isGM) {
      await applyChaosDelta({ getValue: getChaosValue, setValue: setChaosValue }, numeric);
      return;
    }

    const requestId = createRequestId(getFoundry());
    const payload = {
      type: "adjustChaosDice", delta: numeric, requestId,
      operation: "playerReroll",
      actorId: String(actor?.id || ""),
      actorUuid: String(actor?.uuid || "")
    };
    if (hasSocket()) socketEmit(systemSocket, payload);

    const gmIds = getActiveGMUserIds();
    if (!isChatTransportFallbackEnabled || !gmIds.length) return;

    await getChatMessage()?.create?.({
      content: chaosRequestChatMarkup,
      whisper: gmIds,
      flags: { [systemId]: { chaosDeltaRequest: payload } }
    }).catch(() => null);
  }

  // The GM may be typing in the box: what he types is never overwritten.
  function writeChaosDisplay(display, value) {
    shownChaosValue = value;
    if (!display) return;
    if (display.tagName === "INPUT" || "value" in display) {
      if (getDocument()?.activeElement === display) return;
      display.value = String(value);
      return;
    }
    display.textContent = String(value);
  }

  function stopChaosRoll() {
    if (rollFrame == null) return;
    getWindow()?.cancelAnimationFrame?.(rollFrame);
    rollFrame = null;
  }

  // The number rolls one by one to its new value, like the counters of the sheets.
  function rollChaosDisplay(display, from, to) {
    stopChaosRoll();
    const windowRef = getWindow();
    if (from === to || prefersReducedMotion() || typeof windowRef?.requestAnimationFrame !== "function") {
      writeChaosDisplay(display, to);
      return;
    }
    const duration = Math.min(CHAOS_ROLL_MAX_MS, CHAOS_ROLL_MIN_MS + CHAOS_ROLL_STEP_MS * Math.abs(to - from));
    let start = null;
    const step = time => {
      if (start == null) start = time;
      const progress = Math.min(1, Math.max(0, (time - start) / duration));
      writeChaosDisplay(display, Math.round(from + (to - from) * easeOutCubic(progress)));
      rollFrame = progress < 1 ? windowRef.requestAnimationFrame(step) : null;
    };
    rollFrame = windowRef.requestAnimationFrame(step);
  }

  // Red light when the chaos grows, white light when it falls.
  function flashChaosPanel(root, rising) {
    if (!root?.classList || prefersReducedMotion()) return;
    const windowRef = getWindow();
    root.classList.remove("is-chaos-up", "is-chaos-down");
    void root.offsetWidth;
    root.classList.add(rising ? "is-chaos-up" : "is-chaos-down");
    if (flashTimer) windowRef?.clearTimeout?.(flashTimer);
    flashTimer = windowRef?.setTimeout?.(() => {
      root.classList.remove("is-chaos-up", "is-chaos-down");
      flashTimer = null;
    }, CHAOS_FLASH_MS) ?? null;
  }

  function updateChaosDiceUI(value) {
    const documentRef = getDocument();
    const root = documentRef?.getElementById?.("bm-chaos-dice");
    if (!root) return;
    const chaosValue = clampChaosValue(value);
    const display = root.querySelector?.(".bm-chaos-value");
    root.classList?.toggle?.("is-active", chaosValue > 0);
    const previous = lastChaosValue;
    lastChaosValue = chaosValue;
    if (previous == null) {
      writeChaosDisplay(display, chaosValue);
      return;
    }
    // The same value told twice (by the GM's own change, then by the setting): nothing more to do.
    if (previous === chaosValue) {
      if (rollFrame == null) writeChaosDisplay(display, chaosValue);
      return;
    }
    flashChaosPanel(root, chaosValue > previous);
    rollChaosDisplay(display, shownChaosValue ?? previous, chaosValue);
  }

  // "+1 Peter": a player's reroll added a chaos die. A small bubble rises from the value box.
  function showChaosDeltaBubble(delta, label = "") {
    const documentRef = getDocument();
    const root = documentRef?.getElementById?.("bm-chaos-dice");
    const numeric = Number(delta);
    if (!root || !Number.isFinite(numeric) || numeric === 0) return null;
    const bubble = documentRef.createElement?.("span");
    if (!bubble) return null;
    const name = String(label || "").trim();
    bubble.className = `bm-chaos-bubble ${numeric > 0 ? "is-up" : "is-down"}`;
    bubble.textContent = `${numeric > 0 ? "+" : "−"}${Math.abs(numeric)}${name ? ` ${name}` : ""}`;
    const box = root.querySelector?.(".bm-chaos-icon");
    const waiting = root.querySelectorAll?.(".bm-chaos-bubble")?.length || 0;
    bubble.style.top = `${Math.max(0, Number(box?.offsetTop) || 0) - waiting * 14}px`;
    root.appendChild?.(bubble);
    getWindow()?.setTimeout?.(() => bubble.remove?.(), prefersReducedMotion() ? 1200 : CHAOS_BUBBLE_MS);
    return bubble;
  }

  // Sell mode button: lit while the players can sell.
  function updateSellModeUI(on) {
    const documentRef = getDocument();
    const button = documentRef?.getElementById?.("bm-chaos-dice")?.querySelector?.(".bm-chaos-sell-btn");
    if (!button) return;
    const active = on === true;
    button.classList?.toggle?.("is-active", active);
    button.setAttribute?.("aria-pressed", active ? "true" : "false");
    button.textContent = active
      ? translate("BLOODMAN.Sale.PanelOn", "VENTE OUVERTE")
      : translate("BLOODMAN.Sale.PanelOff", "MODE VENTE");
    button.dataset.tooltip = active
      ? translate("BLOODMAN.Sale.PanelOnTooltip", "Fermer le mode vente pour tous les joueurs")
      : translate("BLOODMAN.Sale.PanelOffTooltip", "Ouvrir le mode vente pour tous les joueurs");
  }

  function clampChaosDicePanelPosition(position, root) {
    const windowRef = getWindow();
    const documentRef = getDocument();
    const rect = root?.getBoundingClientRect?.();
    const width = Math.max(1, Number(rect?.width) || 150);
    const height = Math.max(1, Number(rect?.height) || 106);
    const margin = 8;
    const viewportWidth = windowRef?.innerWidth || documentRef?.documentElement?.clientWidth || width + margin * 2;
    const viewportHeight = windowRef?.innerHeight || documentRef?.documentElement?.clientHeight || height + margin * 2;
    const maxLeft = Math.max(margin, viewportWidth - width - margin);
    const maxTop = Math.max(margin, viewportHeight - height - margin);
    return {
      left: Math.round(Math.max(margin, Math.min(maxLeft, Number(position?.left) || 0))),
      top: Math.round(Math.max(margin, Math.min(maxTop, Number(position?.top) || 0)))
    };
  }

  function getDefaultChaosDicePanelPosition(root) {
    const documentRef = getDocument();
    const windowRef = getWindow();
    const rect = root?.getBoundingClientRect?.();
    const width = Math.max(1, Number(rect?.width) || 150);
    const height = Math.max(1, Number(rect?.height) || 106);
    const viewportHeight = windowRef?.innerHeight || documentRef?.documentElement?.clientHeight || 720;
    const macroStripRect = getVisibleRect(
      documentRef?.querySelector?.("#hotbar #macro-list")
      || documentRef?.querySelector?.("#hotbar ol#macro-list")
      || documentRef?.querySelector?.("#hotbar #action-bar")
      || documentRef?.querySelector?.("#hotbar ol#action-bar")
      || documentRef?.querySelector?.("#hotbar .macro-list")
      || documentRef?.querySelector?.("#hotbar .action-bar")
    );
    const hotbarRect = getVisibleRect(documentRef?.getElementById?.("hotbar"));
    const anchorRect = macroStripRect || hotbarRect || null;
    const oldPanelGap = 72;
    const left = anchorRect ? anchorRect.left - oldPanelGap - width : 18;
    const top = viewportHeight - height - 30;
    return clampChaosDicePanelPosition({ left, top }, root);
  }

  function getSavedChaosDicePanelPosition(root) {
    const gameRef = getGame();
    let saved = {};
    try {
      saved = gameRef?.settings?.get?.(systemId, chaosDicePanelPositionSetting) || {};
    } catch (_error) {
      saved = {};
    }
    const left = Number(saved.left);
    const top = Number(saved.top);
    if (Number.isFinite(left) && Number.isFinite(top)) return clampChaosDicePanelPosition({ left, top }, root);
    return getDefaultChaosDicePanelPosition(root);
  }

  function applyChaosDicePanelPosition(root, position) {
    const next = clampChaosDicePanelPosition(position, root);
    root.style.left = `${next.left}px`;
    root.style.top = `${next.top}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
    root.style.transform = "none";
    return next;
  }

  function positionChaosDiceUI(position = null) {
    const documentRef = getDocument();
    const root = documentRef?.getElementById?.("bm-chaos-dice");
    if (!root) return undefined;
    if (documentRef?.body && root.parentElement !== documentRef.body) {
      documentRef.body.appendChild(root);
    }
    return applyChaosDicePanelPosition(root, position || getSavedChaosDicePanelPosition(root));
  }

  function installChaosDicePanelDrag(root) {
    const windowRef = getWindow();
    const gameRef = getGame();
    if (!root || !windowRef || root.dataset?.bmChaosDragInstalled === "true") return;
    root.dataset.bmChaosDragInstalled = "true";

    let dragState = null;
    const savePosition = async position => {
      await gameRef?.settings?.set?.(systemId, chaosDicePanelPositionSetting, {
        top: Math.round(position.top),
        left: Math.round(position.left)
      });
    };

    const onPointerMove = event => {
      if (!dragState) return;
      event.preventDefault?.();
      root.classList?.add?.("is-dragging");
      const next = applyChaosDicePanelPosition(root, {
        left: dragState.left + event.clientX - dragState.x,
        top: dragState.top + event.clientY - dragState.y
      });
      dragState.lastPosition = next;
      dragState.moved = true;
    };

    const onPointerUp = event => {
      if (!dragState) return;
      event.preventDefault?.();
      windowRef.removeEventListener?.("pointermove", onPointerMove);
      windowRef.removeEventListener?.("pointerup", onPointerUp);
      root.classList?.remove?.("is-dragging");
      const lastPosition = dragState.lastPosition || positionChaosDiceUI();
      const moved = dragState.moved;
      dragState = null;
      if (moved && lastPosition) void savePosition(lastPosition);
    };

    const onPointerDown = event => {
      if (event.button !== 0) return;
      const ElementClass = getElementClass(windowRef);
      const target = ElementClass && event.target instanceof ElementClass ? event.target : null;
      if (target?.closest?.("button, input, select, textarea")) return;
      event.preventDefault?.();
      const rect = root.getBoundingClientRect?.();
      dragState = {
        left: rect?.left || 0,
        top: rect?.top || 0,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        lastPosition: { left: rect?.left || 0, top: rect?.top || 0 }
      };
      windowRef.addEventListener?.("pointermove", onPointerMove);
      windowRef.addEventListener?.("pointerup", onPointerUp);
    };

    root.addEventListener?.("pointerdown", onPointerDown);
    windowRef.__bmChaosDiceDrag = {
      dispose: () => {
        root.removeEventListener?.("pointerdown", onPointerDown);
        windowRef.removeEventListener?.("pointermove", onPointerMove);
        windowRef.removeEventListener?.("pointerup", onPointerUp);
        root.dataset.bmChaosDragInstalled = "";
      }
    };
  }

  function ensureChaosDiceUI() {
    const gameRef = getGame();
    const documentRef = getDocument();
    const windowRef = getWindow();
    if (!gameRef?.user?.isGM) return null;
    if (!documentRef?.body) return null;
    const existing = documentRef.getElementById?.("bm-chaos-dice");
    if (existing) return existing;

    const container = documentRef.createElement?.("div");
    if (!container) return null;
    container.id = "bm-chaos-dice";
    container.className = "bm-chaos-dice";
    const xpAriaLabel = escapeMarkup(translate("BLOODMAN.Dialogs.VoyageXPGrant.Title", "Attribution XP voyage"));
    const fullPvAriaLabel = escapeMarkup(translate("BLOODMAN.Dialogs.FullPVRestore.Title", "Restauration PV"));
    const fullPpAriaLabel = escapeMarkup(translate("BLOODMAN.Dialogs.FullPPRestore.Title", "Restauration PP"));
    const plusAriaLabel = escapeMarkup("Ajouter un dé du chaos");
    const minusAriaLabel = escapeMarkup("Retirer un dé du chaos");
    const valueAriaLabel = escapeMarkup(translate("BLOODMAN.Settings.ChaosDiceName", "Dés du chaos"));
    const tip = text => `data-tooltip="${escapeMarkup(text)}" data-tooltip-direction="UP"`;
    const panelTitle = "Bloodman";
    container.innerHTML = `
    <div class="bm-chaos-panel-header">
      <span>${panelTitle}</span>
    </div>
    <div class="bm-chaos-panel-body">
      <button type="button" class="bm-chaos-xp-btn" aria-label="${xpAriaLabel}" ${tip("Donner de l'XP voyage aux personnages des jetons sélectionnés")}>XP</button>
      <div class="bm-chaos-row">
        <button type="button" class="bm-chaos-btn bm-chaos-plus" aria-label="${plusAriaLabel}" ${tip("Ajouter un dé du chaos")}>+</button>
        <div class="bm-chaos-icon">
          <img src="${iconSrc}" data-fallback-src="${iconFallbackSrc}" alt="" aria-hidden="true" />
          <input type="text" class="bm-chaos-value" value="0" inputmode="numeric" maxlength="3" autocomplete="off" spellcheck="false" aria-label="${valueAriaLabel}" ${tip("Dés du chaos. Clique pour taper une valeur de 0 à 100, puis Entrée.")} />
        </div>
        <button type="button" class="bm-chaos-btn bm-chaos-minus" aria-label="${minusAriaLabel}" ${tip("Retirer un dé du chaos")}>-</button>
      </div>
      <div class="bm-chaos-full-row">
        <button type="button" class="bm-chaos-full-pv-btn" aria-label="${fullPvAriaLabel}" ${tip("Rendre tous leurs PV aux personnages des jetons sélectionnés")}>FULL PV</button>
        <button type="button" class="bm-chaos-full-pp-btn" aria-label="${fullPpAriaLabel}" ${tip("Rendre tous leurs PP aux personnages des jetons sélectionnés")}>FULL PP</button>
      </div>
      <button type="button" class="bm-chaos-sell-btn" aria-pressed="false" data-tooltip-direction="UP">MODE VENTE</button>
    </div>
  `;

    documentRef.body.appendChild(container);

    const xp = container.querySelector?.(".bm-chaos-xp-btn");
    const fullPv = container.querySelector?.(".bm-chaos-full-pv-btn");
    const fullPp = container.querySelector?.(".bm-chaos-full-pp-btn");
    const sell = container.querySelector?.(".bm-chaos-sell-btn");
    const minus = container.querySelector?.(".bm-chaos-minus");
    const plus = container.querySelector?.(".bm-chaos-plus");
    const chaosIconImage = container.querySelector?.(".bm-chaos-icon img");
    const valueInput = container.querySelector?.("input.bm-chaos-value");

    chaosIconImage?.addEventListener?.("error", () => {
      if (chaosIconImage.dataset.fallbackApplied === "true") return;
      const fallbackSrc = String(chaosIconImage.dataset.fallbackSrc || "").trim();
      if (!fallbackSrc) return;
      chaosIconImage.dataset.fallbackApplied = "true";
      chaosIconImage.src = fallbackSrc;
    });

    // The value box: the GM types a number and confirms with Enter (or by leaving the box). Escape gives
    // the box back its value.
    if (valueInput) {
      let cancelled = false;
      const commit = async () => {
        const typed = parseTypedChaosValue(valueInput.value);
        if (cancelled || typed == null) {
          cancelled = false;
          valueInput.value = String(getChaosValue());
          return;
        }
        valueInput.value = String(typed);
        if (typed === getChaosValue()) return;
        // A typed value shows at once: no roll from the old number.
        stopChaosRoll();
        lastChaosValue = typed;
        shownChaosValue = typed;
        await setChaosValue(typed);
      };
      // Selected after the click that gave the focus, so typing replaces the number.
      valueInput.addEventListener?.("focus", () => getWindow()?.setTimeout?.(() => valueInput.select?.(), 0));
      valueInput.addEventListener?.("input", () => {
        const digits = String(valueInput.value || "").replace(/[^0-9]/g, "").slice(0, 3);
        if (digits !== valueInput.value) valueInput.value = digits;
      });
      valueInput.addEventListener?.("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault?.();
          valueInput.blur?.();
        } else if (event.key === "Escape") {
          event.preventDefault?.();
          event.stopPropagation?.();
          cancelled = true;
          valueInput.blur?.();
        }
      });
      valueInput.addEventListener?.("blur", () => {
        void commit();
      });
    }

    minus?.addEventListener?.("click", async () => {
      await requestChaosDelta(-1);
    });

    plus?.addEventListener?.("click", async () => {
      await requestChaosDelta(1);
    });

    xp?.addEventListener?.("click", () => {
      showVoyageXpGrantDialog();
    });

    fullPv?.addEventListener?.("click", () => {
      showFullPvRestoreConfirmDialog();
    });

    fullPp?.addEventListener?.("click", () => {
      showFullPpRestoreConfirmDialog();
    });

    sell?.addEventListener?.("click", async () => {
      await toggleSellMode();
    });

    updateChaosDiceUI(getChaosValue());
    updateSellModeUI(isSellModeOn());
    positionChaosDiceUI();
    installChaosDicePanelDrag(container);

    if (windowRef && !windowRef.__bmChaosDiceResizeHandler) {
      windowRef.__bmChaosDiceResizeHandler = () => positionChaosDiceUI();
      windowRef.addEventListener?.("resize", windowRef.__bmChaosDiceResizeHandler);
    }

    return container;
  }

  return {
    clampChaosValue,
    getChaosValue,
    setChaosValue,
    requestChaosDelta,
    updateChaosDiceUI,
    showChaosDeltaBubble,
    updateSellModeUI,
    positionChaosDiceUI,
    ensureChaosDiceUI
  };
}

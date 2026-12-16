// The shared chest, on the side of the one who opens it: the button beside the bag of a player's
// sheet asks the GM, then the window shows the chest. Items are dropped in it from the sheet and
// taken with "Prendre"; money goes in and out with its box. The GM's client keeps the chest
// (src/hooks/chest-authority.mjs): this window only shows what it sends.
import { CHEST_MESSAGE_TYPES } from "../hooks/chest-authority.mjs";
import { formatTradeMoney, parseTradeMoneyInput } from "../rules/item-trade.mjs";

const CLIENT_BOUND_TYPES = new Set([
  CHEST_MESSAGE_TYPES.state,
  CHEST_MESSAGE_TYPES.closed,
  CHEST_MESSAGE_TYPES.notice
]);

// Notices that are good news; the others are warnings.
const INFO_NOTICES = new Set(["BLOODMAN.Chest.NoticeAsked"]);

function toId(value) {
  return String(value ?? "").trim();
}

export function isChestClientMessage(data) {
  return CLIENT_BOUND_TYPES.has(String(data?.type || ""));
}

/** What the chest window shows: the chest, its money and its room, the character's bag and wallet. */
export function buildChestWindowContext(view, { translate = key => key } = {}) {
  const chest = view?.chest || {};
  const actor = view?.actor || {};
  const chestLoad = chest.load || {};
  const bag = actor.load || {};
  const withHint = item => ({
    ...item,
    takeHint: translate(item.fits ? "BLOODMAN.Chest.TakeHint" : "BLOODMAN.Chest.BagFullHint")
  });
  const items = (Array.isArray(chest.items) ? chest.items : []).map(item => ({
    ...withHint(item),
    children: (Array.isArray(item.children) ? item.children : []).map(withHint)
  }));
  const money = Number(chest.money) || 0;
  return {
    chest: { ...chest, items, hasMoney: money > 0 },
    actor,
    chestLoad: { current: Number(chestLoad.current) || 0, limit: Number(chestLoad.limit) || 0 },
    chestFull: Number(chestLoad.current) >= Number(chestLoad.limit),
    bagLabel: bag.limited ? `${bag.current} / ${bag.limit}` : String(bag.current ?? 0),
    bagFull: Boolean(bag.limited) && Number(bag.current) >= Number(bag.limit),
    canEditCapacity: Boolean(view?.canEditCapacity),
    hasWallet: Number(actor.wallet) > 0
  };
}

export function createChestClient({
  getGame = () => globalThis.game,
  getFoundry = () => globalThis.foundry,
  getUi = () => globalThis.ui,
  emit = () => false,
  // The GM's client that keeps the chest is this one: its messages are handled here, without socket.
  isAuthoritySelf = () => false,
  handleLocally = () => undefined,
  hasActiveAuthority = () => false,
  getDragEventData = () => null,
  resolveUuid = async () => null,
  templatePath = "",
  decorateWindow = () => {},
  translate = key => key,
  logWarn = () => {}
} = {}) {
  const t = (key, data) => translate(key, data);
  let chestWindow = null;
  let ChestWindowClass = null;

  function notify(level, key, data) {
    const notifications = getUi()?.notifications;
    const message = t(key, data);
    if (level === "info") notifications?.info?.(message);
    else notifications?.warn?.(message);
  }

  function getMyUserId() {
    return toId(getGame()?.user?.id);
  }

  function sendToAuthority(payload) {
    const addressed = toId(payload?.authorityId);
    const local = addressed ? addressed === getMyUserId() : isAuthoritySelf();
    if (local) {
      Promise.resolve(handleLocally(payload)).catch(error => logWarn("chest: local message failed", { error }));
      return true;
    }
    return emit(payload);
  }

  function sendFromWindow(view, type, payload = {}) {
    return sendToAuthority({ type, sessionId: view?.sessionId, authorityId: view?.authorityId, ...payload });
  }

  // The button beside the bag of a player's sheet.
  function openFor(actor) {
    if (!actor?.uuid) return false;
    if (chestWindow && toId(chestWindow.actorUuid) === toId(actor.uuid)) {
      chestWindow.bringToFront?.();
      return true;
    }
    if (!getGame()?.user?.isGM && !hasActiveAuthority()) {
      notify("warn", "BLOODMAN.Chest.NoticeNoGM");
      return false;
    }
    return sendToAuthority({ type: CHEST_MESSAGE_TYPES.request, actorUuid: actor.uuid });
  }

  async function onWindowDrop(app, event) {
    event.preventDefault();
    const data = getDragEventData(event);
    if (String(data?.type || "") !== "Item") return;
    const item = data?.uuid ? await resolveUuid(data.uuid) : null;
    if (!item || toId(item.parent?.uuid) !== toId(app.actorUuid)) {
      notify("warn", "BLOODMAN.Chest.NoticeOnlyYours", { name: app.view?.actor?.name || "" });
      return;
    }
    sendFromWindow(app.view, CHEST_MESSAGE_TYPES.deposit, { itemId: item.id });
  }

  function readMoney(app, input) {
    const amount = parseTradeMoneyInput(input?.value);
    if (!Number.isFinite(amount)) {
      notify("warn", "BLOODMAN.Trade.NoticeBadMoney");
      if (input) input.value = "";
      return 0;
    }
    return amount;
  }

  function bindWindow(app) {
    const root = app.element?.querySelector?.(".bm-chest");
    if (!root) return;
    root.addEventListener("dragover", event => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      root.classList.add("is-drop-target");
    });
    root.addEventListener("dragleave", event => {
      if (event.relatedTarget && root.contains(event.relatedTarget)) return;
      root.classList.remove("is-drop-target");
    });
    root.addEventListener("drop", event => {
      root.classList.remove("is-drop-target");
      onWindowDrop(app, event).catch(error => logWarn("chest: drop failed", { error }));
    });
    for (const button of root.querySelectorAll("[data-chest-take]")) {
      button.addEventListener("click", event => {
        event.preventDefault();
        const itemId = toId(button.dataset.chestTake);
        if (itemId) sendFromWindow(app.view, CHEST_MESSAGE_TYPES.take, { itemId });
      });
    }
    const moneyInput = root.querySelector("input[name='chest-money']");
    const moveMoney = direction => {
      const amount = readMoney(app, moneyInput);
      if (!(amount > 0)) return;
      if (moneyInput) moneyInput.value = "";
      sendFromWindow(app.view, CHEST_MESSAGE_TYPES.money, { direction, amount });
    };
    root.querySelector("[data-chest-money-in]")?.addEventListener("click", event => {
      event.preventDefault();
      moveMoney("in");
    });
    root.querySelector("[data-chest-money-out]")?.addEventListener("click", event => {
      event.preventDefault();
      moveMoney("out");
    });
    if (moneyInput && app._keptMoneyInput) {
      moneyInput.value = app._keptMoneyInput.value;
      moneyInput.focus();
      try {
        moneyInput.setSelectionRange(app._keptMoneyInput.start, app._keptMoneyInput.end);
      } catch (_error) {
        // Some inputs refuse a selection: the typing is kept all the same.
      }
    }
    app._keptMoneyInput = null;
    const capacityInput = root.querySelector("input[name='chest-capacity']");
    capacityInput?.addEventListener("change", () => {
      sendFromWindow(app.view, CHEST_MESSAGE_TYPES.capacity, { capacity: capacityInput.value });
    });
    capacityInput?.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      capacityInput.blur();
    });
  }

  function getChestWindowClass() {
    if (ChestWindowClass) return ChestWindowClass;
    const api = getFoundry()?.applications?.api;
    if (typeof api?.HandlebarsApplicationMixin !== "function" || typeof api?.ApplicationV2 !== "function") return null;
    ChestWindowClass = class BloodmanChestWindow extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
      static DEFAULT_OPTIONS = {
        classes: ["bloodman", "bm-dialog", "bm-search-window", "bm-chest-window"],
        tag: "div",
        window: { title: "BLOODMAN.Chest.WindowTitle", icon: "fa-solid fa-box-archive", resizable: false, minimizable: true },
        position: { width: 460, height: "auto", top: 120 }
      };

      static PARTS = { body: { template: templatePath } };

      constructor({ view, actorUuid, ...options } = {}) {
        super({ ...options, id: "bloodman-shared-chest" });
        this.view = view;
        this.sessionId = toId(view?.sessionId);
        this.actorUuid = toId(actorUuid);
      }

      get title() {
        const name = this.view?.actor?.name;
        return name ? `${t("BLOODMAN.Chest.WindowTitle")} · ${name}` : t("BLOODMAN.Chest.WindowTitle");
      }

      async _prepareContext() {
        return buildChestWindowContext(this.view, { translate: t });
      }

      updateView(view) {
        this.view = view;
        const input = this.element?.querySelector?.("input[name='chest-money']");
        this._keptMoneyInput = input && input === globalThis.document?.activeElement
          ? { value: input.value, start: input.selectionStart, end: input.selectionEnd }
          : null;
        return this.render();
      }

      _onRender(context, options) {
        super._onRender?.(context, options);
        decorateWindow(this);
        bindWindow(this);
      }

      // Items come from the sheet: as soon as one is dragged, the window comes in front of it.
      async _onFirstRender(context, options) {
        await super._onFirstRender?.(context, options);
        this._raiseOnDrag = () => this.bringToFront();
        globalThis.document?.addEventListener?.("dragstart", this._raiseOnDrag, true);
      }

      _onClose(options) {
        super._onClose?.(options);
        if (this._raiseOnDrag) globalThis.document?.removeEventListener?.("dragstart", this._raiseOnDrag, true);
        this._raiseOnDrag = null;
      }

      async close(options = {}) {
        if (!options.fromAuthority && !this._leaving) {
          this._leaving = true;
          sendFromWindow(this.view, CHEST_MESSAGE_TYPES.close);
        }
        if (chestWindow === this) chestWindow = null;
        return super.close(options);
      }
    };
    return ChestWindowClass;
  }

  async function showState(view) {
    if (!view?.sessionId) return;
    if (chestWindow && chestWindow.sessionId === toId(view.sessionId)) {
      chestWindow.updateView(view);
      return;
    }
    if (chestWindow) await chestWindow.close({ fromAuthority: true });
    const WindowClass = getChestWindowClass();
    if (!WindowClass) return;
    // The character is the one of the sheet the button was pressed on.
    chestWindow = new WindowClass({ view, actorUuid: view.actor?.uuid });
    Promise.resolve(chestWindow.render({ force: true }))
      .catch(error => logWarn("chest: window did not open", { error }));
  }

  function onClosed(data) {
    if (chestWindow?.sessionId === toId(data.sessionId)) chestWindow.close({ fromAuthority: true });
    if (data.reason === "gone") notify("warn", "BLOODMAN.Chest.NoticeGone");
  }

  function handleMessage(data, sender) {
    if (!isChestClientMessage(data) || !sender?.isGM) return;
    const to = Array.isArray(data.to) ? data.to.map(toId) : [];
    if (!to.includes(getMyUserId())) return;
    switch (data.type) {
      case CHEST_MESSAGE_TYPES.state:
        showState(data.view).catch(error => logWarn("chest: state failed", { error }));
        break;
      case CHEST_MESSAGE_TYPES.closed:
        onClosed(data);
        break;
      case CHEST_MESSAGE_TYPES.notice:
        notify(INFO_NOTICES.has(data.key) ? "info" : "warn", String(data.key || ""), data.data || {});
        break;
      default:
        break;
    }
  }

  // The GM's client that keeps the chest left: the chest closes.
  function onUserDisconnected(userId) {
    if (chestWindow && toId(chestWindow.view?.authorityId) === toId(userId)) {
      chestWindow.close({ fromAuthority: true });
      notify("warn", "BLOODMAN.Chest.NoticeGMLeft");
    }
  }

  return {
    openFor,
    handleMessage,
    onUserDisconnected,
    getChestWindow: () => chestWindow
  };
}

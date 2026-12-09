// The search, on the player's side: the request from the menu of a token, and the window where the
// player takes what the character carries. The GM's client keeps the search and moves the items
// (src/hooks/search-authority.mjs): this window only shows what it sends.
import { SEARCH_MESSAGE_TYPES } from "../hooks/search-authority.mjs";
import { formatTradeMoney, parseTradeMoneyInput } from "../rules/item-trade.mjs";

const CLIENT_BOUND_TYPES = new Set([
  SEARCH_MESSAGE_TYPES.state,
  SEARCH_MESSAGE_TYPES.closed,
  SEARCH_MESSAGE_TYPES.notice
]);

// Notices that are good news; the others are warnings.
const INFO_NOTICES = new Set(["BLOODMAN.Search.NoticeAsked"]);

function toId(value) {
  return String(value ?? "").trim();
}

export function isSearchClientMessage(data) {
  return CLIENT_BOUND_TYPES.has(String(data?.type || ""));
}

/** What the search window shows: the character's items, their money, and the searcher's bag. */
export function buildSearchWindowContext(view, { translate = key => key } = {}) {
  const target = view?.target || {};
  const searcher = view?.searcher || {};
  const load = searcher.load || {};
  const withHint = item => ({
    ...item,
    takeHint: translate(item.fits ? "BLOODMAN.Search.TakeHint" : "BLOODMAN.Search.BagFullHint")
  });
  const items = (Array.isArray(target.items) ? target.items : []).map(item => ({
    ...withHint(item),
    children: (Array.isArray(item.children) ? item.children : []).map(withHint)
  }));
  const money = Number(target.money) || 0;
  return {
    target: { ...target, items, hasMoney: money > 0 },
    searcher,
    bagLabel: load.limited ? `${load.current} / ${load.limit}` : String(load.current ?? 0),
    bagFull: Boolean(load.limited) && Number(load.current) >= Number(load.limit),
    empty: Boolean(view?.empty)
  };
}

export function createSearchClient({
  getGame = () => globalThis.game,
  getFoundry = () => globalThis.foundry,
  getUi = () => globalThis.ui,
  emit = () => false,
  hasActiveAuthority = () => false,
  getMyCharacter = () => null,
  isSearchableActor = actor => ["personnage", "personnage-non-joueur"].includes(actor?.type),
  templatePath = "",
  decorateWindow = () => {},
  translate = key => key,
  closeTokenMenu = () => {},
  logWarn = () => {}
} = {}) {
  const t = (key, data) => translate(key, data);
  let searchWindow = null;
  let SearchWindowClass = null;

  function notify(level, key, data) {
    const notifications = getUi()?.notifications;
    const message = t(key, data);
    if (level === "info") notifications?.info?.(message);
    else notifications?.warn?.(message);
  }

  function getMyUserId() {
    return toId(getGame()?.user?.id);
  }

  // "Fouiller" in the menu of a token: the character of someone else (a NPC or another player).
  function canSearchToken(token) {
    const user = getGame()?.user;
    if (!user || user.isGM) return false;
    const actor = token?.actor;
    if (!actor || !isSearchableActor(actor) || actor.isOwner) return false;
    const mine = getMyCharacter();
    return Boolean(mine) && toId(mine.uuid) !== toId(actor.uuid);
  }

  function requestSearch(token) {
    const mine = getMyCharacter();
    const tokenUuid = toId(token?.document?.uuid);
    if (!mine || !tokenUuid) return false;
    if (searchWindow) {
      notify("warn", "BLOODMAN.Search.NoticeAlreadySearching");
      return false;
    }
    if (!hasActiveAuthority()) {
      notify("warn", "BLOODMAN.Search.NoticeNoGM");
      return false;
    }
    return emit({ type: SEARCH_MESSAGE_TYPES.request, fromActorUuid: mine.uuid, tokenUuid });
  }

  function sendToAuthority(view, type, payload = {}) {
    return emit({ type, searchId: view?.searchId, authorityId: view?.authorityId, ...payload });
  }

  function bindWindow(app) {
    const root = app.element?.querySelector?.(".bm-search");
    if (!root) return;
    for (const button of root.querySelectorAll("[data-search-take]")) {
      button.addEventListener("click", event => {
        event.preventDefault();
        const itemId = toId(button.dataset.searchTake);
        if (itemId) sendToAuthority(app.view, SEARCH_MESSAGE_TYPES.take, { itemId });
      });
    }
    root.querySelector("[data-search-take-all]")?.addEventListener("click", event => {
      event.preventDefault();
      sendToAuthority(app.view, SEARCH_MESSAGE_TYPES.take, { all: true });
    });
    const moneyInput = root.querySelector("input[name='search-money']");
    const takeMoney = () => {
      const amount = parseTradeMoneyInput(moneyInput?.value);
      if (!Number.isFinite(amount)) {
        notify("warn", "BLOODMAN.Trade.NoticeBadMoney");
        if (moneyInput) moneyInput.value = app.view?.target?.moneyLabel ?? "0";
        return;
      }
      if (!(amount > 0)) return;
      sendToAuthority(app.view, SEARCH_MESSAGE_TYPES.take, { money: amount });
    };
    root.querySelector("[data-search-take-money]")?.addEventListener("click", event => {
      event.preventDefault();
      takeMoney();
    });
    if (moneyInput) {
      moneyInput.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        takeMoney();
      });
      // The window was drawn again while the player was typing: their typing is kept.
      if (app._keptMoneyInput) {
        moneyInput.value = app._keptMoneyInput.value;
        moneyInput.focus();
        try {
          moneyInput.setSelectionRange(app._keptMoneyInput.start, app._keptMoneyInput.end);
        } catch (_error) {
          // Some inputs refuse a selection: the typing is kept all the same.
        }
      }
    }
    app._keptMoneyInput = null;
  }

  function getSearchWindowClass() {
    if (SearchWindowClass) return SearchWindowClass;
    const api = getFoundry()?.applications?.api;
    if (typeof api?.HandlebarsApplicationMixin !== "function" || typeof api?.ApplicationV2 !== "function") return null;
    SearchWindowClass = class BloodmanSearchWindow extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
      static DEFAULT_OPTIONS = {
        classes: ["bloodman", "bm-dialog", "bm-search-window"],
        tag: "div",
        window: { title: "BLOODMAN.Search.WindowTitle", icon: "fa-solid fa-magnifying-glass", resizable: false, minimizable: false },
        // Below the notices at the top of the screen ("Demande de fouille envoyée au MJ").
        position: { width: 440, height: "auto", top: 140 }
      };

      static PARTS = { body: { template: templatePath } };

      constructor({ view, ...options } = {}) {
        super({ ...options, id: `bloodman-search-${toId(view?.searchId)}` });
        this.view = view;
        this.searchId = toId(view?.searchId);
      }

      get title() {
        const name = this.view?.target?.name;
        return name ? `${t("BLOODMAN.Search.WindowTitle")} · ${name}` : t("BLOODMAN.Search.WindowTitle");
      }

      async _prepareContext() {
        return buildSearchWindowContext(this.view, { translate: t });
      }

      updateView(view) {
        this.view = view;
        const input = this.element?.querySelector?.("input[name='search-money']");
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

      async close(options = {}) {
        if (!options.fromAuthority && !this._leaving) {
          this._leaving = true;
          sendToAuthority(this.view, SEARCH_MESSAGE_TYPES.close);
        }
        if (searchWindow === this) searchWindow = null;
        return super.close(options);
      }
    };
    return SearchWindowClass;
  }

  function showState(view) {
    if (!view?.searchId) return;
    if (searchWindow && searchWindow.searchId === toId(view.searchId)) {
      searchWindow.updateView(view);
      return;
    }
    if (searchWindow) searchWindow.close({ fromAuthority: true });
    closeTokenMenu();
    const WindowClass = getSearchWindowClass();
    if (!WindowClass) return;
    searchWindow = new WindowClass({ view });
    Promise.resolve(searchWindow.render({ force: true }))
      .catch(error => logWarn("search: window did not open", { error }));
  }

  function onClosed(data) {
    const searchId = toId(data.searchId);
    if (searchWindow?.searchId === searchId) searchWindow.close({ fromAuthority: true });
    // Refused or not answered: the notice already told it.
    if (data.reason === "gone") notify("warn", "BLOODMAN.Search.NoticeTargetGone", { name: data.targetName || "?" });
  }

  function handleMessage(data, sender) {
    if (!isSearchClientMessage(data) || !sender?.isGM) return;
    const to = Array.isArray(data.to) ? data.to.map(toId) : [];
    if (!to.includes(getMyUserId())) return;
    switch (data.type) {
      case SEARCH_MESSAGE_TYPES.state:
        showState(data.view);
        break;
      case SEARCH_MESSAGE_TYPES.closed:
        onClosed(data);
        break;
      case SEARCH_MESSAGE_TYPES.notice:
        notify(INFO_NOTICES.has(data.key) ? "info" : "warn", String(data.key || ""), data.data || {});
        break;
      default:
        break;
    }
  }

  // The GM's client that keeps the search left: the search cannot go on.
  function onUserDisconnected(userId) {
    if (searchWindow && toId(searchWindow.view?.authorityId) === toId(userId)) {
      searchWindow.close({ fromAuthority: true });
      notify("warn", "BLOODMAN.Search.NoticeGMLeft");
    }
  }

  return {
    canSearchToken,
    requestSearch,
    handleMessage,
    onUserDisconnected,
    isSearching: () => Boolean(searchWindow)
  };
}

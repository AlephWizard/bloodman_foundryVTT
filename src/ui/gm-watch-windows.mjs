// What the GM sees of the trades and the searches of the players: a window that follows each one
// live, read only, on the GM's client that keeps them (src/hooks/trade-authority.mjs,
// src/hooks/search-authority.mjs). It opens when the trade or the search starts and closes when it
// ends. Closed by the GM, it stays closed for that trade or that search.
import { formatTradeMoney } from "../rules/item-trade.mjs";

function toId(value) {
  return String(value ?? "").trim();
}

function toItemList(items) {
  return (Array.isArray(items) ? items : []).map(item => ({
    name: String(item?.name || ""),
    img: String(item?.img || ""),
    children: (Array.isArray(item?.children) ? item.children : [])
      .map(child => String(child?.name ?? child ?? ""))
      .filter(Boolean)
  }));
}

/** The trade as the GM sees it: both sides, what each one gives, who agreed, a bag too full. */
export function buildTradeWatchContext(view, { translate = key => key } = {}) {
  const sides = (Array.isArray(view?.sides) ? view.sides : []).map(side => {
    const money = Number(side?.money) || 0;
    return {
      actorName: String(side?.actorName || ""),
      actorImg: String(side?.actorImg || ""),
      userName: String(side?.userName || ""),
      ready: Boolean(side?.ready),
      items: toItemList(side?.items),
      money,
      moneyLabel: formatTradeMoney(money),
      hasMoney: money > 0,
      bagFull: side?.load ? side.load.fits === false : false
    };
  });
  const blockedMessage = (Array.isArray(view?.sides) ? view.sides : [])
    .filter(side => side?.load && side.load.fits === false)
    .map(side => translate("BLOODMAN.Trade.BagFull", { name: side.actorName, after: side.load.after, limit: side.load.limit }))
    .join(" ");
  return { sides, first: sides[0] || {}, second: sides[1] || {}, blockedMessage };
}

/** The search as the GM sees it: what is left on the body, and what the player took so far. */
export function buildSearchWatchContext(view, taken = {}) {
  const target = view?.target || {};
  const money = Number(target.money) || 0;
  const takenMoney = Number(taken?.money) || 0;
  const takenItems = toItemList(taken?.items);
  return {
    searcherName: String(view?.searcher?.name || ""),
    targetName: String(target.name || ""),
    targetImg: String(target.img || ""),
    items: toItemList(target.items),
    moneyLabel: formatTradeMoney(money),
    hasMoney: money > 0,
    takenItems,
    takenMoneyLabel: formatTradeMoney(takenMoney),
    hasTakenMoney: takenMoney > 0,
    hasTaken: takenItems.length > 0 || takenMoney > 0
  };
}

export function createGmWatchWindows({
  getFoundry = () => globalThis.foundry,
  tradeTemplatePath = "",
  searchTemplatePath = "",
  decorateWindow = () => {},
  translate = key => key,
  logWarn = () => {}
} = {}) {
  const t = (key, data) => translate(key, data);
  const windows = new Map();
  // Closed by the GM: not opened again for this trade or this search.
  const dismissed = new Set();
  const windowClasses = new Map();

  // One class per kind: Foundry loads the template of a class before its first window.
  function getWatchWindowClass(kind) {
    if (windowClasses.has(kind)) return windowClasses.get(kind);
    const api = getFoundry()?.applications?.api;
    if (typeof api?.HandlebarsApplicationMixin !== "function" || typeof api?.ApplicationV2 !== "function") return null;
    const templatePath = kind === "trade" ? tradeTemplatePath : searchTemplatePath;
    const WatchWindowClass = class BloodmanGmWatchWindow extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
      static DEFAULT_OPTIONS = {
        classes: ["bloodman", "bm-dialog", "bm-trade-window", "bm-gm-watch"],
        tag: "div",
        window: { resizable: false, minimizable: true },
        position: { width: 520, height: "auto", top: 90 }
      };

      static PARTS = { body: { template: templatePath } };

      constructor({ key, kind, context, title, icon, ...options } = {}) {
        super({
          ...options,
          id: `bloodman-gm-watch-${key.replace(/[^A-Za-z0-9_-]/g, "-")}`,
          window: { title, icon }
        });
        this.watchKey = key;
        this.kind = kind;
        this.watchContext = context;
        this.watchTitle = title;
      }

      get title() {
        return this.watchTitle || super.title;
      }

      async _prepareContext() {
        return this.watchContext || {};
      }

      updateContext(context, title) {
        this.watchContext = context;
        if (title) this.watchTitle = title;
        return this.render();
      }

      _onRender(context, options) {
        super._onRender?.(context, options);
        decorateWindow(this);
      }

      async close(options = {}) {
        if (!options.fromAuthority) dismissed.add(this.watchKey);
        if (windows.get(this.watchKey) === this) windows.delete(this.watchKey);
        return super.close(options);
      }
    };
    windowClasses.set(kind, WatchWindowClass);
    return WatchWindowClass;
  }

  // Beside the sidebar, so the map and the sheets stay free.
  function defaultLeft() {
    const width = Number(globalThis.window?.innerWidth) || 1600;
    return Math.max(10, width - 520 - 330);
  }

  function show(key, kind, context, title, icon) {
    if (!key || dismissed.has(key)) return;
    const open = windows.get(key);
    if (open) {
      Promise.resolve(open.updateContext(context, title)).catch(error => logWarn("watch: refresh failed", { error }));
      return;
    }
    const WindowClass = getWatchWindowClass(kind);
    if (!WindowClass) return;
    const app = new WindowClass({ key, kind, context, title, icon, position: { left: defaultLeft() } });
    windows.set(key, app);
    Promise.resolve(app.render({ force: true })).catch(error => logWarn("watch: window did not open", { error }));
  }

  function close(key) {
    dismissed.delete(key);
    const open = windows.get(key);
    windows.delete(key);
    if (open) Promise.resolve(open.close({ fromAuthority: true })).catch(() => {});
  }

  return {
    showTrade(view) {
      const context = buildTradeWatchContext(view, { translate: t });
      const title = t("BLOODMAN.Watch.TradeTitle", { first: context.first.actorName || "?", second: context.second.actorName || "?" });
      show(`trade-${toId(view?.tradeId)}`, "trade", context, title, "fa-solid fa-right-left");
    },
    closeTrade(tradeId) {
      close(`trade-${toId(tradeId)}`);
    },
    showSearch(view, taken) {
      const context = buildSearchWatchContext(view, taken);
      const title = t("BLOODMAN.Watch.SearchTitle", { searcher: context.searcherName || "?", target: context.targetName || "?" });
      show(`search-${toId(view?.searchId)}`, "search", context, title, "fa-solid fa-magnifying-glass");
    },
    closeSearch(searchId) {
      close(`search-${toId(searchId)}`);
    },
    getOpenKeys: () => [...windows.keys()]
  };
}

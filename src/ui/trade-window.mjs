// The trade between two players, on their side: the right click on the token of another player's
// character, the invitation, and the trade window where each one drops their items. The GM's client
// keeps the trade (src/hooks/trade-authority.mjs): this window only shows what it sends.
import { TRADE_MESSAGE_TYPES } from "../hooks/trade-authority.mjs";
import { formatTradeMoney, normalizeTradeMoney, parseTradeMoneyInput } from "../rules/item-trade.mjs";
import { createTradeTokenMenu } from "./trade-token-menu.mjs";

const CLIENT_BOUND_TYPES = new Set([
  TRADE_MESSAGE_TYPES.invite,
  TRADE_MESSAGE_TYPES.state,
  TRADE_MESSAGE_TYPES.closed,
  TRADE_MESSAGE_TYPES.notice
]);

// Notices that are good news; the others are warnings.
const INFO_NOTICES = new Set(["BLOODMAN.Trade.NoticeSent"]);

function toId(value) {
  return String(value ?? "").trim();
}

function escapeMarkup(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isTradeClientMessage(data) {
  return CLIENT_BOUND_TYPES.has(String(data?.type || ""));
}

/**
 * What the trade window shows to one player: their side ("you give") and the other one ("you
 * receive"), with a line when a bag has no room left.
 */
export function buildTradeWindowContext(view, myUserId, { wallet = 0, translate = key => key } = {}) {
  const sides = Array.isArray(view?.sides) ? view.sides : [];
  const mine = sides.find(side => side.userId === toId(myUserId)) || sides[0] || {};
  const theirs = sides.find(side => side !== mine) || {};
  const fullBags = [mine, theirs].filter(side => side?.load && side.load.fits === false);
  const blockedMessage = fullBags
    .map(side => translate("BLOODMAN.Trade.BagFull", {
      name: side.actorName,
      after: side.load.after,
      limit: side.load.limit
    }))
    .join(" ");
  const empty = Boolean(view?.empty);
  // Pressed already: it stays clickable, to take the agreement back.
  const canAgree = Boolean(mine.ready) || (!empty && !view?.blocked);
  let agreeHint = "BLOODMAN.Trade.AgreeHint";
  if (empty) agreeHint = "BLOODMAN.Trade.AgreeHintEmpty";
  else if (view?.blocked) agreeHint = "BLOODMAN.Trade.AgreeHintBlocked";
  else if (mine.ready) agreeHint = "BLOODMAN.Trade.AgreeHintUndo";
  let statusLine = "";
  if (mine.ready && !theirs.ready) statusLine = translate("BLOODMAN.Trade.WaitingFor", { name: theirs.actorName });
  else if (!mine.ready && theirs.ready) statusLine = translate("BLOODMAN.Trade.OtherAgreed", { name: theirs.actorName });
  return {
    mine: { ...mine, walletLabel: formatTradeMoney(wallet), hasItems: Boolean(mine.items?.length) },
    theirs: { ...theirs, hasItems: Boolean(theirs.items?.length), hasMoney: Number(theirs.money) > 0 },
    blockedMessage,
    canAgree,
    agreeHint,
    statusLine
  };
}

export function createTradeClient({
  getGame = () => globalThis.game,
  getCanvas = () => globalThis.canvas,
  getFoundry = () => globalThis.foundry,
  getUi = () => globalThis.ui,
  emit = () => false,
  hasActiveAuthority = () => false,
  isPlayerCharacter = actor => actor?.type === "personnage",
  isTradeableItemType = () => true,
  getWallet = () => 0,
  getDragEventData = () => null,
  resolveUuid = async () => null,
  templatePath = "",
  decorateWindow = () => {},
  translate = key => key,
  setTimer = (callback, delay) => setTimeout(callback, delay),
  clearTimer = handle => clearTimeout(handle),
  logWarn = () => {}
} = {}) {
  const t = (key, data) => translate(key, data);
  let tradeWindow = null;
  let invitation = null;
  let TradeWindowClass = null;
  const tokenMenu = createTradeTokenMenu({
    translate: t,
    onTrade: token => requestTradeWithToken(token),
    setTimer,
    clearTimer
  });

  function notify(level, key, data) {
    const notifications = getUi()?.notifications;
    const message = t(key, data);
    if (level === "info") notifications?.info?.(message);
    else if (level === "error") notifications?.error?.(message);
    else notifications?.warn?.(message);
  }

  function getMyUserId() {
    return toId(getGame()?.user?.id);
  }

  // The character the player trades with: the one given to them, or a token of theirs they control.
  function getMyCharacter() {
    const user = getGame()?.user;
    if (!user || user.isGM) return null;
    const assigned = user.character;
    if (assigned && isPlayerCharacter(assigned) && assigned.isOwner) return assigned;
    const controlled = getCanvas()?.tokens?.controlled || [];
    return controlled.map(token => token?.actor).find(actor => actor && isPlayerCharacter(actor) && actor.isOwner) || null;
  }

  // A right click on this token proposes a trade: the token of a character played by someone else.
  function canTradeWithToken(token) {
    const user = getGame()?.user;
    if (!user || user.isGM) return false;
    const actor = token?.actor;
    if (!actor || !isPlayerCharacter(actor) || actor.isOwner || !actor.hasPlayerOwner) return false;
    return Boolean(getMyCharacter());
  }

  function requestTradeWithToken(token) {
    const target = token?.actor;
    const mine = getMyCharacter();
    if (!target || !mine) return false;
    if (tradeWindow || invitation) {
      notify("warn", "BLOODMAN.Trade.NoticeAlreadyTrading");
      return false;
    }
    if (!hasActiveAuthority()) {
      notify("warn", "BLOODMAN.Trade.NoticeNoGM");
      return false;
    }
    return emit({ type: TRADE_MESSAGE_TYPES.request, fromActorUuid: mine.uuid, toActorUuid: target.uuid });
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

  // The right click opens a small menu by the pointer; its "Échanger" sends the proposal.
  function openTradeMenu(token, event) {
    if (!canTradeWithToken(token)) return null;
    const { x, y } = getPointerPosition(token, event);
    return tokenMenu.open({ token, name: token.actor?.name || token.document?.name || "", x, y });
  }

  function closeTradeMenu() {
    return tokenMenu.close();
  }

  function sendToAuthority(view, type, payload = {}) {
    return emit({ type, tradeId: view?.tradeId, authorityId: view?.authorityId, ...payload });
  }

  function getMySide(view) {
    return (view?.sides || []).find(side => side.userId === getMyUserId()) || null;
  }

  function sendOffer(view, { itemIds, money } = {}) {
    const side = getMySide(view);
    if (!side) return false;
    return sendToAuthority(view, TRADE_MESSAGE_TYPES.offer, {
      itemIds: itemIds ?? side.items.map(item => item.id),
      money: money ?? side.money
    });
  }

  async function getMyTradeActor(view) {
    const side = getMySide(view);
    const actor = side?.actorUuid ? await resolveUuid(side.actorUuid) : null;
    return actor || getMyCharacter();
  }

  async function onWindowDrop(app, event) {
    event.preventDefault();
    const view = app.view;
    const side = getMySide(view);
    const data = getDragEventData(event);
    if (!side || String(data?.type || "") !== "Item") return;
    const item = data?.uuid ? await resolveUuid(data.uuid) : null;
    const actor = await getMyTradeActor(view);
    if (!item || !actor || toId(item.parent?.uuid) !== toId(actor.uuid)) {
      notify("warn", "BLOODMAN.Trade.NoticeOnlyYours");
      return;
    }
    if (!isTradeableItemType(item.type)) {
      notify("warn", "BLOODMAN.Trade.NoticeNotTradeable", { name: item.name });
      return;
    }
    const itemIds = side.items.map(entry => entry.id);
    if (itemIds.includes(item.id)) return;
    sendOffer(view, { itemIds: [...itemIds, item.id] });
  }

  async function onMoneyChange(app, input) {
    const view = app.view;
    const side = getMySide(view);
    if (!side) return;
    const parsed = parseTradeMoneyInput(input.value);
    if (!Number.isFinite(parsed)) {
      notify("warn", "BLOODMAN.Trade.NoticeBadMoney");
      input.value = formatTradeMoney(side.money);
      return;
    }
    const actor = await getMyTradeActor(view);
    const wallet = getWallet(actor);
    const money = normalizeTradeMoney(parsed, wallet);
    if (money < parsed) notify("warn", "BLOODMAN.Trade.NoticeNotEnoughMoney", { amount: formatTradeMoney(wallet) });
    input.value = formatTradeMoney(money);
    if (money !== side.money) sendOffer(view, { money });
  }

  function bindWindow(app) {
    const root = app.element?.querySelector?.(".bm-trade");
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
      onWindowDrop(app, event).catch(error => logWarn("trade: drop failed", { error }));
    });
    for (const button of root.querySelectorAll("[data-trade-remove]")) {
      button.addEventListener("click", event => {
        event.preventDefault();
        const side = getMySide(app.view);
        const removedId = toId(button.dataset.tradeRemove);
        if (!side || !removedId) return;
        sendOffer(app.view, { itemIds: side.items.map(item => item.id).filter(id => id !== removedId) });
      });
    }
    const moneyInput = root.querySelector("input[name='trade-money']");
    if (moneyInput) {
      moneyInput.addEventListener("change", () => {
        onMoneyChange(app, moneyInput).catch(error => logWarn("trade: money failed", { error }));
      });
      moneyInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          moneyInput.blur();
        }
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
    root.querySelector("[data-trade-agree]")?.addEventListener("click", event => {
      event.preventDefault();
      const side = getMySide(app.view);
      if (!side) return;
      // A money amount typed but not taken yet: it is sent first (leaving the box does it), and the
      // player presses again once both see it. Otherwise the trade could go with the old amount.
      if (moneyInput && !side.ready && parseTradeMoneyInput(moneyInput.value) !== side.money) {
        if (globalThis.document?.activeElement === moneyInput) moneyInput.blur();
        return;
      }
      sendToAuthority(app.view, TRADE_MESSAGE_TYPES.agree, { ready: !side.ready, revision: app.view.revision });
    });
  }

  function getTradeWindowClass() {
    if (TradeWindowClass) return TradeWindowClass;
    const api = getFoundry()?.applications?.api;
    if (typeof api?.HandlebarsApplicationMixin !== "function" || typeof api?.ApplicationV2 !== "function") return null;
    TradeWindowClass = class BloodmanTradeWindow extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
      static DEFAULT_OPTIONS = {
        classes: ["bloodman", "bm-dialog", "bm-trade-window"],
        tag: "div",
        window: { title: "BLOODMAN.Trade.WindowTitle", icon: "fa-solid fa-right-left", resizable: false, minimizable: false },
        // Near the top of the screen: the item lists of the sheet, lower down, stay in sight.
        position: { width: 680, height: "auto", top: 56 }
      };

      static PARTS = { body: { template: templatePath } };

      constructor({ view, ...options } = {}) {
        super({ ...options, id: `bloodman-trade-${toId(view?.tradeId)}` });
        this.view = view;
        this.tradeId = toId(view?.tradeId);
      }

      async _prepareContext() {
        const actor = await getMyTradeActor(this.view);
        return buildTradeWindowContext(this.view, getMyUserId(), { wallet: getWallet(actor), translate: t });
      }

      updateView(view) {
        this.view = view;
        const input = this.element?.querySelector?.("input[name='trade-money']");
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

      // The player takes the items from their sheet: it opens behind the window. As soon as an
      // item is dragged, the window comes back in front of the sheet, ready for the drop.
      async _onFirstRender(context, options) {
        await super._onFirstRender?.(context, options);
        this._raiseOnDrag = () => this.bringToFront();
        globalThis.document?.addEventListener?.("dragstart", this._raiseOnDrag, true);
        try {
          const sheet = (await getMyTradeActor(this.view))?.sheet;
          if (sheet && !sheet.rendered) await sheet.render(true);
        } catch (error) {
          logWarn("trade: sheet did not open", { error });
        }
        if (this.rendered) this.bringToFront();
      }

      _onClose(options) {
        super._onClose?.(options);
        if (this._raiseOnDrag) globalThis.document?.removeEventListener?.("dragstart", this._raiseOnDrag, true);
        this._raiseOnDrag = null;
      }

      async close(options = {}) {
        if (!options.fromAuthority && !this._leaving) {
          this._leaving = true;
          sendToAuthority(this.view, TRADE_MESSAGE_TYPES.cancel);
        }
        if (tradeWindow === this) tradeWindow = null;
        return super.close(options);
      }
    };
    return TradeWindowClass;
  }

  function showState(view) {
    if (!view?.tradeId) return;
    if (tradeWindow && tradeWindow.tradeId === toId(view.tradeId)) {
      tradeWindow.updateView(view);
      return;
    }
    if (tradeWindow) tradeWindow.close({ fromAuthority: true });
    closeTradeMenu();
    const WindowClass = getTradeWindowClass();
    if (!WindowClass) return;
    tradeWindow = new WindowClass({ view });
    tradeWindow.render({ force: true });
  }

  function closeInvitation(tradeId) {
    if (!invitation || (tradeId && invitation.tradeId !== toId(tradeId))) return;
    const current = invitation;
    invitation = null;
    current.answered = true;
    current.dialog?.close?.();
  }

  function showInvitation(data) {
    const DialogV2 = getFoundry()?.applications?.api?.DialogV2;
    const tradeId = toId(data.tradeId);
    const view = { tradeId, authorityId: data.authorityId };
    if (tradeWindow || invitation || typeof DialogV2?.wait !== "function") {
      sendToAuthority(view, TRADE_MESSAGE_TYPES.answer, { accept: false });
      return;
    }
    closeTradeMenu();
    const current = { tradeId, authorityId: toId(data.authorityId), dialog: null, answered: false };
    invitation = current;
    const answer = accept => {
      if (current.answered) return;
      current.answered = true;
      if (invitation === current) invitation = null;
      sendToAuthority(view, TRADE_MESSAGE_TYPES.answer, { accept });
    };
    DialogV2.wait({
      classes: ["bloodman", "bm-dialog", "bm-trade-invite"],
      window: { title: t("BLOODMAN.Trade.InviteTitle"), icon: "fa-solid fa-right-left" },
      content: `<p>${t("BLOODMAN.Trade.InviteText", { name: `<strong>${escapeMarkup(data.fromActorName)}</strong>` })}</p>`,
      buttons: [
        { action: "accept", label: t("BLOODMAN.Trade.Accept"), icon: "fa-solid fa-check", default: true },
        { action: "refuse", label: t("BLOODMAN.Trade.Refuse"), icon: "fa-solid fa-xmark" }
      ],
      render: (_event, dialog) => {
        current.dialog = dialog;
        decorateWindow(dialog);
      },
      rejectClose: false
    }).then(result => answer(result === "accept"), () => answer(false));
  }

  function onClosed(data) {
    const tradeId = toId(data.tradeId);
    const wasInvited = invitation?.tradeId === tradeId;
    closeInvitation(tradeId);
    const hadWindow = tradeWindow?.tradeId === tradeId;
    if (hadWindow) tradeWindow.close({ fromAuthority: true });
    const byMe = toId(data.byUserId) === getMyUserId();
    switch (data.reason) {
      case "done":
        notify("info", "BLOODMAN.Trade.NoticeDone");
        break;
      case "cancelled":
        if (!byMe && (hadWindow || wasInvited)) notify("warn", "BLOODMAN.Trade.NoticeCancelledBy", { name: data.byName || "?" });
        break;
      case "disconnected":
        if (!byMe) notify("warn", "BLOODMAN.Trade.NoticeLeft", { name: data.byName || "?" });
        break;
      case "expired":
        if (wasInvited) notify("info", "BLOODMAN.Trade.NoticeInviteExpired");
        break;
      case "failed":
        notify("error", "BLOODMAN.Trade.NoticeFailed");
        break;
      default:
        break;
    }
  }

  /** A message from the GM's client for this player. */
  function handleMessage(data, sender) {
    if (!isTradeClientMessage(data) || !sender?.isGM) return;
    const to = Array.isArray(data.to) ? data.to.map(toId) : [];
    if (!to.includes(getMyUserId())) return;
    switch (data.type) {
      case TRADE_MESSAGE_TYPES.invite:
        showInvitation(data);
        break;
      case TRADE_MESSAGE_TYPES.state:
        showState(data.view);
        break;
      case TRADE_MESSAGE_TYPES.closed:
        onClosed(data);
        break;
      case TRADE_MESSAGE_TYPES.notice:
        notify(INFO_NOTICES.has(data.key) ? "info" : "warn", String(data.key || ""), data.data || {});
        break;
      default:
        break;
    }
  }

  // The GM's client that keeps the trade left: the trade cannot go on.
  function onUserDisconnected(userId) {
    const id = toId(userId);
    const authorityId = toId(tradeWindow?.view?.authorityId);
    if (tradeWindow && authorityId === id) {
      tradeWindow.close({ fromAuthority: true });
      notify("warn", "BLOODMAN.Trade.NoticeGMLeft");
    }
    if (invitation && invitation.authorityId === id) closeInvitation(invitation.tradeId);
  }

  return {
    canTradeWithToken,
    openTradeMenu,
    closeTradeMenu,
    requestTradeWithToken,
    handleMessage,
    onUserDisconnected,
    getTradeWindow: () => tradeWindow
  };
}

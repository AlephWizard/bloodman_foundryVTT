// The trades between players, kept by the GM's client: a player may not change another player's
// character, so the GM's client checks each step and moves the items and the money at the end.
// Messages from the players: tradeRequest, tradeAnswer, tradeOffer, tradeAgree, tradeCancel.
// Messages to the players: tradeInvite, tradeState, tradeClosed, tradeNotice (see trade-window.mjs).
import {
  TRADE_INVITE_TIMEOUT_MS,
  computeTradeLoad,
  computeTradeWallets,
  createTradeSession,
  formatTradeMoney,
  getTradeSide,
  isTradeAgreed,
  isTradeEmpty,
  isTradeParticipant,
  normalizeTradeMoney,
  normalizeTradeOfferItemIds,
  resetTradeAgreement,
  setTradeAgreement,
  setTradeOffer,
  buildTradeChatContent
} from "../rules/item-trade.mjs";

export const TRADE_MESSAGE_TYPES = Object.freeze({
  request: "tradeRequest",
  answer: "tradeAnswer",
  offer: "tradeOffer",
  agree: "tradeAgree",
  cancel: "tradeCancel",
  invite: "tradeInvite",
  state: "tradeState",
  closed: "tradeClosed",
  notice: "tradeNotice"
});

const AUTHORITY_BOUND_TYPES = new Set([
  TRADE_MESSAGE_TYPES.request,
  TRADE_MESSAGE_TYPES.answer,
  TRADE_MESSAGE_TYPES.offer,
  TRADE_MESSAGE_TYPES.agree,
  TRADE_MESSAGE_TYPES.cancel
]);

export function isTradeAuthorityMessage(data) {
  return AUTHORITY_BOUND_TYPES.has(String(data?.type || ""));
}

function toId(value) {
  return String(value ?? "").trim();
}

export function createTradeAuthority({
  getCurrentUserId = () => "",
  isPrimaryAuthority = () => false,
  getUser = () => null,
  resolveActor = async () => null,
  emit = () => false,
  isPlayerCharacter = actor => actor?.type === "personnage",
  userOwnsActor = () => false,
  pickActorPlayer = () => null,
  isTradeableItem = () => true,
  getItemParentId = () => "",
  getChildItems = () => [],
  getCarryState = () => ({ limited: false, currentSlots: 0, limit: 0 }),
  getOutgoingSlots = () => 0,
  getIncomingSlots = () => 0,
  getWallet = () => 0,
  setWallet = async () => true,
  transferItems = async () => null,
  createChatMessage = async () => null,
  currencyMax = 1_000_000,
  randomId = () => Math.random().toString(36).slice(2, 12),
  setTimer = (callback, delay) => setTimeout(callback, delay),
  clearTimer = handle => clearTimeout(handle),
  // The GM follows each trade in a window of their own (src/ui/gm-watch-windows.mjs).
  observe = () => {},
  logWarn = () => {}
} = {}) {
  const sessions = new Map();
  const inviteTimers = new Map();

  function tellObserver(event) {
    try {
      observe(event);
    } catch (error) {
      logWarn("trade: GM window failed", { error });
    }
  }
  const refreshTimers = new Map();

  function send(type, userIds, payload = {}) {
    const to = [...new Set((userIds || []).map(toId).filter(Boolean))];
    if (!to.length) return false;
    return emit({ type, to, authorityId: getCurrentUserId(), ...payload });
  }

  function notice(userId, key, data = {}) {
    return send(TRADE_MESSAGE_TYPES.notice, [userId], { key, data });
  }

  function participantIds(session) {
    return (session?.sides || []).map(side => side.userId);
  }

  function findSessionOfUser(userId) {
    for (const session of sessions.values()) {
      if (isTradeParticipant(session, userId)) return session;
    }
    return null;
  }

  function userName(userId) {
    return String(getUser(userId)?.name || "").trim();
  }

  async function getSideActor(side) {
    const actor = await resolveActor(side?.actorUuid);
    return actor && isPlayerCharacter(actor) ? actor : null;
  }

  function closeSession(session, reason, { byUserId = "" } = {}) {
    if (!session || !sessions.has(session.id)) return;
    sessions.delete(session.id);
    const timer = inviteTimers.get(session.id);
    if (timer) clearTimer(timer);
    inviteTimers.delete(session.id);
    const refresh = refreshTimers.get(session.id);
    if (refresh) clearTimer(refresh);
    refreshTimers.delete(session.id);
    tellObserver({ kind: "closed", tradeId: session.id, reason });
    // Named by their character, as in the rest of the trade.
    const bySide = getTradeSide(session, byUserId);
    send(TRADE_MESSAGE_TYPES.closed, participantIds(session), {
      tradeId: session.id,
      reason,
      byUserId: toId(byUserId),
      byName: String(bySide?.actorName || userName(byUserId) || "")
    });
  }

  // What is offered, as the items are now: an item given away, sold or put inside another one
  // meanwhile leaves the offer, and the money stays within the wallet.
  function normalizeSideOffer(session, side, actor) {
    const getItem = id => actor?.items?.get?.(toId(id)) || null;
    const itemIds = normalizeTradeOfferItemIds(side.itemIds, {
      getItem,
      isTradeable: isTradeableItem,
      getParentId: item => getItemParentId(item, actor)
    });
    const money = normalizeTradeMoney(side.money, getWallet(actor));
    return setTradeOffer(session, side.userId, { itemIds, money });
  }

  function computeLoads(session, actors) {
    return session.sides.map((side, index) => {
      const actor = actors[index];
      const other = session.sides[1 - index];
      const otherActor = actors[1 - index];
      const state = getCarryState(actor) || {};
      const outgoingSlots = side.itemIds
        .map(id => actor?.items?.get?.(id))
        .reduce((total, item) => total + (item ? Number(getOutgoingSlots(item, actor)) || 0 : 0), 0);
      const incomingSlots = other.itemIds
        .map(id => otherActor?.items?.get?.(id))
        .reduce((total, item) => total + (item ? Number(getIncomingSlots(item, otherActor)) || 0 : 0), 0);
      return computeTradeLoad({
        currentSlots: state.currentSlots,
        outgoingSlots,
        incomingSlots,
        limit: state.limit,
        limited: Boolean(state.limited)
      });
    });
  }

  function buildItemView(item, actor) {
    return {
      id: toId(item.id),
      name: String(item.name || ""),
      img: String(item.img || ""),
      children: (getChildItems(actor, item) || []).map(child => ({ name: String(child.name || ""), img: String(child.img || "") }))
    };
  }

  // What both players see: the two offers, who agreed, and whether each bag has the room.
  async function buildView(session) {
    const actors = await Promise.all(session.sides.map(getSideActor));
    const loads = computeLoads(session, actors);
    const sides = session.sides.map((side, index) => {
      const actor = actors[index];
      return {
        userId: side.userId,
        userName: userName(side.userId),
        actorUuid: side.actorUuid,
        actorName: String(actor?.name || ""),
        actorImg: String(actor?.img || ""),
        items: side.itemIds
          .map(id => actor?.items?.get?.(id))
          .filter(Boolean)
          .map(item => buildItemView(item, actor)),
        money: side.money,
        moneyLabel: formatTradeMoney(side.money),
        ready: side.ready,
        load: loads[index]
      };
    });
    return {
      tradeId: session.id,
      revision: session.revision,
      authorityId: getCurrentUserId(),
      sides,
      empty: isTradeEmpty(session),
      blocked: loads.some(load => !load.fits)
    };
  }

  async function broadcastState(session) {
    if (!sessions.has(session.id)) return;
    const view = await buildView(session);
    if (!sessions.has(session.id)) return;
    send(TRADE_MESSAGE_TYPES.state, participantIds(session), { tradeId: session.id, view });
    tellObserver({ kind: "state", view });
  }

  async function onRequest(data, requester) {
    const requesterId = toId(requester?.id);
    if (!requester || requester.isGM) return;
    const fromActor = await resolveActor(data.fromActorUuid);
    const toActor = await resolveActor(data.toActorUuid);
    if (!fromActor || !toActor || !isPlayerCharacter(fromActor) || !isPlayerCharacter(toActor)) {
      notice(requesterId, "BLOODMAN.Trade.NoticeInvalid");
      return;
    }
    if (!userOwnsActor(fromActor, requester) || userOwnsActor(toActor, requester) || fromActor.id === toActor.id) {
      notice(requesterId, "BLOODMAN.Trade.NoticeInvalid");
      return;
    }
    const target = pickActorPlayer(toActor);
    if (!target) {
      notice(requesterId, "BLOODMAN.Trade.NoticeOffline", { name: toActor.name });
      return;
    }
    if (findSessionOfUser(requesterId)) {
      notice(requesterId, "BLOODMAN.Trade.NoticeAlreadyTrading");
      return;
    }
    if (findSessionOfUser(target.id)) {
      notice(requesterId, "BLOODMAN.Trade.NoticeBusy", { name: toActor.name });
      return;
    }
    const session = createTradeSession({
      id: randomId(),
      requester: { userId: requesterId, actorUuid: fromActor.uuid },
      target: { userId: target.id, actorUuid: toActor.uuid }
    });
    session.sides[0].actorName = String(fromActor.name || "");
    session.sides[1].actorName = String(toActor.name || "");
    sessions.set(session.id, session);
    inviteTimers.set(session.id, setTimer(() => {
      inviteTimers.delete(session.id);
      if (sessions.get(session.id)?.status !== "invited") return;
      notice(requesterId, "BLOODMAN.Trade.NoticeNoAnswer", { name: toActor.name });
      closeSession(session, "expired");
    }, TRADE_INVITE_TIMEOUT_MS));
    send(TRADE_MESSAGE_TYPES.invite, [target.id], {
      tradeId: session.id,
      fromActorName: String(fromActor.name || ""),
      fromUserName: String(requester.name || ""),
      toActorName: String(toActor.name || ""),
      timeoutMs: TRADE_INVITE_TIMEOUT_MS
    });
    notice(requesterId, "BLOODMAN.Trade.NoticeSent", { name: toActor.name });
  }

  async function onAnswer(data, sender) {
    const session = sessions.get(toId(data.tradeId));
    if (!session || session.status !== "invited") return;
    const [requesterSide, targetSide] = session.sides;
    if (targetSide.userId !== toId(sender?.id)) return;
    const timer = inviteTimers.get(session.id);
    if (timer) clearTimer(timer);
    inviteTimers.delete(session.id);
    if (!data.accept) {
      const targetActor = await getSideActor(targetSide);
      notice(requesterSide.userId, "BLOODMAN.Trade.NoticeRefused", { name: targetActor?.name || userName(targetSide.userId) });
      closeSession(session, "refused", { byUserId: targetSide.userId });
      return;
    }
    session.status = "open";
    await broadcastState(session);
  }

  async function onOffer(data, sender) {
    const session = sessions.get(toId(data.tradeId));
    if (!session || session.status !== "open") return;
    const side = getTradeSide(session, sender?.id);
    if (!side) return;
    const actor = await getSideActor(side);
    // Meanwhile both players may have agreed: the items are already changing hands.
    if (!actor || !sessions.has(session.id) || session.status !== "open") return;
    const itemIds = normalizeTradeOfferItemIds(Array.isArray(data.itemIds) ? data.itemIds : side.itemIds, {
      getItem: id => actor.items?.get?.(toId(id)) || null,
      isTradeable: isTradeableItem,
      getParentId: item => getItemParentId(item, actor)
    });
    const money = normalizeTradeMoney(data.money ?? side.money, getWallet(actor));
    setTradeOffer(session, side.userId, { itemIds, money });
    // Sent back even when nothing changed: the player sees the offer as it is kept (a refused
    // item leaves the window, the money goes back within the wallet).
    await broadcastState(session);
  }

  async function onAgree(data, sender) {
    const session = sessions.get(toId(data.tradeId));
    if (!session || session.status !== "open") return;
    const changed = setTradeAgreement(session, sender?.id, data.ready, data.revision);
    if (!changed) {
      await broadcastState(session);
      return;
    }
    if (isTradeAgreed(session)) {
      await carryOut(session);
      return;
    }
    await broadcastState(session);
  }

  function onCancel(data, sender) {
    const session = sessions.get(toId(data.tradeId));
    if (!session || !isTradeParticipant(session, sender?.id)) return;
    // Both agreed and the items are moving: the trade ends, and both are told it is done.
    if (session.status === "running") return;
    closeSession(session, "cancelled", { byUserId: sender.id });
  }

  // Both players agreed: the items and the money change hands, then the chat tells who gave what.
  async function carryOut(session) {
    session.status = "running";
    const actors = await Promise.all(session.sides.map(getSideActor));
    if (actors.some(actor => !actor)) {
      closeSession(session, "failed");
      return;
    }
    // Checked again on the items as they are now.
    session.status = "open";
    const changed = session.sides.map((side, index) => normalizeSideOffer(session, side, actors[index])).some(Boolean);
    if (changed || !isTradeAgreed(session)) {
      if (!changed) resetTradeAgreement(session);
      await broadcastState(session);
      return;
    }
    const loads = computeLoads(session, actors);
    if (loads.some(load => !load.fits)) {
      resetTradeAgreement(session);
      await broadcastState(session);
      return;
    }
    session.status = "running";

    const summary = session.sides.map((side, index) => {
      const actor = actors[index];
      return {
        actorName: String(actor.name || ""),
        items: side.itemIds.map(id => actor.items.get(id)).filter(Boolean).map(item => ({
          name: String(item.name || ""),
          children: (getChildItems(actor, item) || []).map(child => String(child.name || ""))
        })),
        money: side.money
      };
    });
    const [first, second] = session.sides;
    const [firstActor, secondActor] = actors;
    const firstMoney = first.money;
    const secondMoney = second.money;
    try {
      const firstItems = first.itemIds.map(id => firstActor.items.get(id)).filter(Boolean);
      const secondItems = second.itemIds.map(id => secondActor.items.get(id)).filter(Boolean);
      if (firstItems.length) await transferItems({ sourceActor: firstActor, targetActor: secondActor, items: firstItems });
      if (secondItems.length) await transferItems({ sourceActor: secondActor, targetActor: firstActor, items: secondItems });
      if (firstMoney > 0 || secondMoney > 0) {
        const wallets = computeTradeWallets({
          firstWallet: getWallet(firstActor),
          secondWallet: getWallet(secondActor),
          firstGives: firstMoney,
          secondGives: secondMoney,
          max: currencyMax
        });
        await setWallet(firstActor, wallets.first);
        await setWallet(secondActor, wallets.second);
      }
    } catch (error) {
      logWarn("trade: carrying out failed", { tradeId: session.id, error });
      closeSession(session, "failed");
      return;
    }
    try {
      await createChatMessage(summary);
    } catch (error) {
      logWarn("trade: chat message failed", { tradeId: session.id, error });
    }
    closeSession(session, "done");
  }

  /**
   * A message from a player. Only the GM's client that keeps the trade answers: the first one for a
   * new request, then the one named in the trade (another GM who logs in meanwhile does not take it).
   */
  async function handleMessage(data, sender) {
    if (!isTradeAuthorityMessage(data) || !sender) return;
    const addressed = toId(data.authorityId);
    if (addressed ? addressed !== toId(getCurrentUserId()) : !isPrimaryAuthority()) return;
    switch (data.type) {
      case TRADE_MESSAGE_TYPES.request: return onRequest(data, sender);
      case TRADE_MESSAGE_TYPES.answer: return onAnswer(data, sender);
      case TRADE_MESSAGE_TYPES.offer: return onOffer(data, sender);
      case TRADE_MESSAGE_TYPES.agree: return onAgree(data, sender);
      case TRADE_MESSAGE_TYPES.cancel: return onCancel(data, sender);
      default: return undefined;
    }
  }

  // A player who leaves the game ends their trade.
  function onUserDisconnected(userId) {
    const session = findSessionOfUser(userId);
    // Items already moving: the trade ends by itself.
    if (session && session.status !== "running") closeSession(session, "disconnected", { byUserId: userId });
  }

  // An item or the wallet of a trading character changed (given, sold, put in another item): the
  // offers are checked again and both players see the result.
  function onActorChanged(actor) {
    const uuid = toId(actor?.uuid);
    if (!uuid) return;
    for (const session of sessions.values()) {
      if (session.status !== "open") continue;
      if (!session.sides.some(side => side.actorUuid === uuid)) continue;
      if (refreshTimers.has(session.id)) continue;
      refreshTimers.set(session.id, setTimer(async () => {
        refreshTimers.delete(session.id);
        if (!sessions.has(session.id) || session.status !== "open") return;
        const actors = await Promise.all(session.sides.map(getSideActor));
        if (!sessions.has(session.id) || session.status !== "open") return;
        if (actors.some(entry => !entry)) {
          closeSession(session, "failed");
          return;
        }
        session.sides.forEach((side, index) => normalizeSideOffer(session, side, actors[index]));
        await broadcastState(session);
      }, 120));
    }
  }

  return {
    handleMessage,
    onUserDisconnected,
    onActorChanged,
    getSessions: () => [...sessions.values()]
  };
}

export { buildTradeChatContent };

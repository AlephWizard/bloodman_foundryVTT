// The shared chest, kept by the GM's client: a player may not change the chest (a NPC owned by the
// GM), so the GM's client asks the GM, then moves each item and the money.
// Messages from the players: chestRequest, chestDeposit, chestTake, chestMoney, chestCapacity,
// chestClose. Messages to the players: chestState, chestClosed, chestNotice (see chest-window.mjs).
import { formatTradeMoney } from "../rules/item-trade.mjs";
import {
  CHEST_ANSWER_TIMEOUT_MS,
  computeChestLoad,
  normalizeChestCapacity,
  normalizeChestMoney
} from "../rules/shared-chest.mjs";

export const CHEST_MESSAGE_TYPES = Object.freeze({
  request: "chestRequest",
  deposit: "chestDeposit",
  take: "chestTake",
  money: "chestMoney",
  capacity: "chestCapacity",
  close: "chestClose",
  state: "chestState",
  closed: "chestClosed",
  notice: "chestNotice"
});

const AUTHORITY_BOUND_TYPES = new Set([
  CHEST_MESSAGE_TYPES.request,
  CHEST_MESSAGE_TYPES.deposit,
  CHEST_MESSAGE_TYPES.take,
  CHEST_MESSAGE_TYPES.money,
  CHEST_MESSAGE_TYPES.capacity,
  CHEST_MESSAGE_TYPES.close
]);

export function isChestAuthorityMessage(data) {
  return AUTHORITY_BOUND_TYPES.has(String(data?.type || ""));
}

function toId(value) {
  return String(value ?? "").trim();
}

export function createChestAuthority({
  getCurrentUserId = () => "",
  isPrimaryAuthority = () => false,
  resolveActor = async () => null,
  getChest = async () => null,
  emit = () => false,
  // A message for this very client (the GM opening the chest from a sheet): no socket to itself.
  deliverLocal = () => {},
  isPlayerCharacter = actor => actor?.type === "personnage",
  userOwnsActor = () => false,
  askGameMaster = async () => false,
  dismissQuestion = () => {},
  isStorableItem = () => true,
  getItemParentId = () => "",
  getChildItems = () => [],
  getCarryState = () => ({ limited: false, currentSlots: 0, limit: 0 }),
  getChestSlots = () => 0,
  getChestCapacity = () => 0,
  setChestCapacity = async () => true,
  getIncomingSlots = () => 0,
  getWallet = () => 0,
  setWallet = async () => true,
  transferItems = async () => null,
  createChatMessage = async () => null,
  currencyMax = 1_000_000,
  randomId = () => Math.random().toString(36).slice(2, 12),
  setTimer = (callback, delay) => setTimeout(callback, delay),
  clearTimer = handle => clearTimeout(handle),
  logWarn = () => {}
} = {}) {
  const sessions = new Map();
  const answerTimers = new Map();
  let refreshTimer = null;
  // One move at a time on the chest: two players cannot take the same item.
  let chestLock = Promise.resolve();

  function send(type, userIds, payload = {}) {
    const me = toId(getCurrentUserId());
    const to = [...new Set((userIds || []).map(toId).filter(Boolean))];
    if (!to.length) return false;
    const message = { type, to, authorityId: me, ...payload };
    if (to.includes(me)) deliverLocal(message);
    const others = to.filter(id => id !== me);
    return others.length ? emit({ ...message, to: others }) : true;
  }

  function notice(userId, key, data = {}) {
    return send(CHEST_MESSAGE_TYPES.notice, [userId], { key, data });
  }

  function findSessionOfUser(userId) {
    const id = toId(userId);
    for (const session of sessions.values()) {
      if (session.userId === id) return session;
    }
    return null;
  }

  function withChestLock(task) {
    const next = chestLock.then(task, task);
    chestLock = next.catch(() => {});
    return next;
  }

  async function getActors(session) {
    const [actor, chest] = await Promise.all([resolveActor(session.actorUuid), getChest()]);
    return { actor: actor && isPlayerCharacter(actor) ? actor : null, chest: chest || null };
  }

  function sortItems(items) {
    return [...items].sort((a, b) => (Number(a?.sort) || 0) - (Number(b?.sort) || 0));
  }

  // What the chest holds: the items on their own (an item stored in another one is listed under it).
  function getTopItems(chest) {
    const items = Array.from(chest?.items || []).filter(item => isStorableItem(item));
    const ids = new Set(items.map(item => toId(item.id)));
    return sortItems(items.filter(item => {
      const parentId = toId(getItemParentId(item, chest));
      return !parentId || !ids.has(parentId);
    }));
  }

  function getStoredChildren(chest, item) {
    return (getChildItems(chest, item) || []).filter(child => isStorableItem(child));
  }

  function itemSlots(item, owner) {
    return Number(getIncomingSlots(item, owner)) || 0;
  }

  function fitsInBag(carry, item, owner) {
    return computeChestLoad({
      currentSlots: carry.currentSlots,
      incomingSlots: itemSlots(item, owner),
      limit: carry.limit
    }).fits || !carry.limited;
  }

  function buildView(session, { actor, chest }) {
    const carry = getCarryState(actor) || {};
    const chestSlots = Math.max(0, Math.floor(Number(getChestSlots(chest)) || 0));
    const capacity = Math.max(0, Math.floor(Number(getChestCapacity(chest)) || 0));
    const fits = item => fitsInBag(carry, item, chest);
    const items = getTopItems(chest).map(item => ({
      id: toId(item.id),
      name: String(item.name || ""),
      img: String(item.img || ""),
      fits: fits(item),
      children: getStoredChildren(chest, item).map(child => ({
        id: toId(child.id),
        name: String(child.name || ""),
        img: String(child.img || ""),
        fits: fits(child)
      }))
    }));
    const money = Number(getWallet(chest)) || 0;
    const wallet = Number(getWallet(actor)) || 0;
    return {
      sessionId: session.id,
      authorityId: toId(getCurrentUserId()),
      canEditCapacity: session.isGM,
      chest: {
        name: String(chest?.name || ""),
        items,
        money,
        moneyLabel: formatTradeMoney(money),
        load: { current: chestSlots, limit: capacity, full: chestSlots >= capacity }
      },
      actor: {
        uuid: session.actorUuid,
        name: String(actor?.name || session.actorName || ""),
        img: String(actor?.img || ""),
        wallet,
        walletLabel: formatTradeMoney(wallet),
        load: {
          current: Math.max(0, Math.floor(Number(carry.currentSlots) || 0)),
          limit: Math.max(0, Math.floor(Number(carry.limit) || 0)),
          limited: Boolean(carry.limited)
        }
      },
      empty: !items.length && !(money > 0)
    };
  }

  async function broadcastState(session) {
    if (!sessions.has(session.id) || session.status !== "open") return;
    const actors = await getActors(session);
    if (!sessions.has(session.id) || session.status !== "open") return;
    if (!actors.actor || !actors.chest) {
      closeSession(session, "gone");
      return;
    }
    send(CHEST_MESSAGE_TYPES.state, [session.userId], { sessionId: session.id, view: buildView(session, actors) });
  }

  // Everyone who has the chest open sees what is in it now.
  async function broadcastAll() {
    const open = [...sessions.values()].filter(session => session.status === "open");
    await Promise.all(open.map(session => broadcastState(session)));
  }

  function closeSession(session, reason) {
    if (!session || !sessions.has(session.id)) return;
    sessions.delete(session.id);
    const timer = answerTimers.get(session.id);
    if (timer) clearTimer(timer);
    answerTimers.delete(session.id);
    if (session.status === "asking") {
      try {
        dismissQuestion(session.id);
      } catch (error) {
        logWarn("chest: question not closed", { sessionId: session.id, error });
      }
    }
    session.status = "closed";
    send(CHEST_MESSAGE_TYPES.closed, [session.userId], { sessionId: session.id, reason });
  }

  function postChat(entry) {
    Promise.resolve(createChatMessage(entry))
      .catch(error => logWarn("chest: chat message failed", { error }));
  }

  async function onRequest(data, requester) {
    const requesterId = toId(requester?.id);
    if (!requester) return;
    const actor = await resolveActor(data.actorUuid);
    if (!actor || !isPlayerCharacter(actor) || !(requester.isGM || userOwnsActor(actor, requester))) {
      notice(requesterId, "BLOODMAN.Chest.NoticeInvalid");
      return;
    }
    const current = findSessionOfUser(requesterId);
    if (current) {
      if (current.status === "asking") {
        notice(requesterId, "BLOODMAN.Chest.NoticeAlreadyAsking");
        return;
      }
      // Opened again from another sheet (the GM): the window follows the new character.
      closeSession(current, "replaced");
    }
    const session = {
      id: randomId(),
      status: "asking",
      userId: requesterId,
      isGM: Boolean(requester.isGM),
      actorUuid: toId(actor.uuid),
      actorName: String(actor.name || "")
    };
    sessions.set(session.id, session);
    // The GM (or an assistant) opens the chest without asking anyone.
    if (session.isGM) {
      session.status = "open";
      await broadcastState(session);
      return;
    }
    answerTimers.set(session.id, setTimer(() => {
      answerTimers.delete(session.id);
      if (sessions.get(session.id)?.status !== "asking") return;
      notice(requesterId, "BLOODMAN.Chest.NoticeNoAnswer");
      closeSession(session, "expired");
    }, CHEST_ANSWER_TIMEOUT_MS));
    notice(requesterId, "BLOODMAN.Chest.NoticeAsked");
    Promise.resolve()
      .then(() => askGameMaster({
        sessionId: session.id,
        userName: String(requester.name || ""),
        actorName: session.actorName
      }))
      .then(answer => onGameMasterAnswer(session, answer === true), error => {
        logWarn("chest: question failed", { sessionId: session.id, error });
        return onGameMasterAnswer(session, false);
      });
  }

  async function onGameMasterAnswer(session, yes) {
    if (!sessions.has(session.id) || session.status !== "asking") return;
    const timer = answerTimers.get(session.id);
    if (timer) clearTimer(timer);
    answerTimers.delete(session.id);
    if (!yes) {
      notice(session.userId, "BLOODMAN.Chest.NoticeRefused");
      closeSession(session, "refused");
      return;
    }
    session.status = "open";
    await broadcastState(session);
  }

  function describeItem(owner, item) {
    return {
      name: String(item.name || ""),
      children: (getChildItems(owner, item) || []).map(child => String(child.name || ""))
    };
  }

  async function doDeposit(session, data, { actor, chest }) {
    const item = actor.items?.get?.(toId(data.itemId));
    if (!item) {
      notice(session.userId, "BLOODMAN.Chest.NoticeGone");
      return false;
    }
    if (!isStorableItem(item)) {
      notice(session.userId, "BLOODMAN.Chest.NoticeNotStorable", { name: item.name });
      return false;
    }
    const load = computeChestLoad({
      currentSlots: getChestSlots(chest),
      incomingSlots: itemSlots(item, actor),
      limit: getChestCapacity(chest)
    });
    if (!load.fits) {
      notice(session.userId, "BLOODMAN.Chest.NoticeChestFull", { name: item.name, after: load.after, limit: load.limit });
      return false;
    }
    const described = describeItem(actor, item);
    await transferItems({ sourceActor: actor, targetActor: chest, items: [item] });
    postChat({ actorName: actor.name, action: "deposit", items: [described] });
    return true;
  }

  async function doTake(session, data, { actor, chest }) {
    const item = chest.items?.get?.(toId(data.itemId));
    if (!item || !isStorableItem(item)) {
      notice(session.userId, "BLOODMAN.Chest.NoticeGone");
      return false;
    }
    const carry = getCarryState(actor) || {};
    if (!fitsInBag(carry, item, chest)) {
      notice(session.userId, "BLOODMAN.Chest.NoticeBagFull", { name: item.name });
      return false;
    }
    const described = describeItem(chest, item);
    await transferItems({ sourceActor: chest, targetActor: actor, items: [item] });
    postChat({ actorName: actor.name, action: "take", items: [described] });
    return true;
  }

  async function doMoney(session, data, { actor, chest }) {
    const deposit = data.direction !== "out";
    const giver = deposit ? actor : chest;
    const receiver = deposit ? chest : actor;
    const giverWallet = Number(getWallet(giver)) || 0;
    const receiverWallet = Number(getWallet(receiver)) || 0;
    const amount = normalizeChestMoney(data.amount, { giverWallet, receiverWallet, max: currencyMax });
    if (!(amount > 0)) {
      notice(session.userId, deposit ? "BLOODMAN.Chest.NoticeNoMoneyOnYou" : "BLOODMAN.Chest.NoticeNoMoneyInChest");
      return false;
    }
    if (amount < Number(data.amount)) {
      notice(session.userId, deposit ? "BLOODMAN.Chest.NoticeOnlyOnYou" : "BLOODMAN.Chest.NoticeOnlyInChest", {
        amount: formatTradeMoney(amount)
      });
    }
    await setWallet(giver, Math.round((giverWallet - amount) * 100) / 100);
    await setWallet(receiver, Math.round((receiverWallet + amount) * 100) / 100);
    postChat({ actorName: actor.name, action: deposit ? "deposit" : "take", items: [], money: amount });
    return true;
  }

  async function doCapacity(session, data, { chest }) {
    if (!session.isGM) return false;
    const next = normalizeChestCapacity(data.capacity, getChestCapacity(chest));
    if (next === Number(getChestCapacity(chest))) return false;
    await setChestCapacity(chest, next);
    return true;
  }

  async function runMove(session, data, move) {
    if (!sessions.has(session.id) || session.status !== "open") return;
    const actors = await getActors(session);
    if (!actors.actor || !actors.chest) {
      closeSession(session, "gone");
      return;
    }
    try {
      await move(session, data, actors);
    } catch (error) {
      logWarn("chest: move failed", { sessionId: session.id, type: data?.type, error });
      notice(session.userId, "BLOODMAN.Chest.NoticeFailed");
    }
    await broadcastAll();
  }

  const MOVES = {
    [CHEST_MESSAGE_TYPES.deposit]: doDeposit,
    [CHEST_MESSAGE_TYPES.take]: doTake,
    [CHEST_MESSAGE_TYPES.money]: doMoney,
    [CHEST_MESSAGE_TYPES.capacity]: doCapacity
  };

  function onMove(data, sender) {
    const session = sessions.get(toId(data.sessionId));
    if (!session || session.status !== "open" || session.userId !== toId(sender?.id)) return undefined;
    return withChestLock(() => runMove(session, data, MOVES[data.type]));
  }

  function onClose(data, sender) {
    const session = sessions.get(toId(data.sessionId));
    if (!session || session.userId !== toId(sender?.id)) return;
    closeSession(session, "closed");
  }

  /**
   * A message from a player (or from this GM's own window). Only the GM's client that keeps the
   * chest answers: the first one for a new request, then the one named in the window.
   */
  async function handleMessage(data, sender) {
    if (!isChestAuthorityMessage(data) || !sender) return;
    const addressed = toId(data.authorityId);
    if (addressed ? addressed !== toId(getCurrentUserId()) : !isPrimaryAuthority()) return;
    switch (data.type) {
      case CHEST_MESSAGE_TYPES.request: return onRequest(data, sender);
      case CHEST_MESSAGE_TYPES.close: return onClose(data, sender);
      default: return MOVES[data.type] ? onMove(data, sender) : undefined;
    }
  }

  function onUserDisconnected(userId) {
    const session = findSessionOfUser(userId);
    if (session) closeSession(session, "disconnected");
  }

  // The chest or a character with the chest open changed (the GM edits it, an item is sold): the
  // windows show it again.
  function onActorChanged(actor, { isChest = false } = {}) {
    const uuid = toId(actor?.uuid);
    if (!uuid || !sessions.size) return;
    const concerned = isChest || [...sessions.values()].some(session => session.actorUuid === uuid);
    if (!concerned || refreshTimer) return;
    refreshTimer = setTimer(() => {
      refreshTimer = null;
      return broadcastAll();
    }, 120);
  }

  return {
    handleMessage,
    onUserDisconnected,
    onActorChanged,
    onGameMasterAnswer: (sessionId, yes) => {
      const session = sessions.get(toId(sessionId));
      return session ? onGameMasterAnswer(session, yes) : undefined;
    },
    getSessions: () => [...sessions.values()]
  };
}

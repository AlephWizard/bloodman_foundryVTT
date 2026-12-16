// The searches, kept by the GM's client: a player may not change a character that is not theirs, so
// the GM's client asks the GM, then moves each item and the money the player takes.
// Messages from the players: searchRequest, searchTake, searchClose.
// Messages to the players: searchState, searchClosed, searchNotice (see search-window.mjs).
import { formatTradeMoney } from "../rules/item-trade.mjs";
import {
  SEARCH_ANSWER_TIMEOUT_MS,
  createSearchSession,
  doesSearchItemFit,
  hasSearchTakes,
  normalizeSearchMoney,
  planSearchTakeAll,
  recordSearchTake
} from "../rules/item-search.mjs";

export const SEARCH_MESSAGE_TYPES = Object.freeze({
  request: "searchRequest",
  take: "searchTake",
  close: "searchClose",
  state: "searchState",
  closed: "searchClosed",
  notice: "searchNotice"
});

const AUTHORITY_BOUND_TYPES = new Set([
  SEARCH_MESSAGE_TYPES.request,
  SEARCH_MESSAGE_TYPES.take,
  SEARCH_MESSAGE_TYPES.close
]);

export function isSearchAuthorityMessage(data) {
  return AUTHORITY_BOUND_TYPES.has(String(data?.type || ""));
}

function toId(value) {
  return String(value ?? "").trim();
}

export function createSearchAuthority({
  getCurrentUserId = () => "",
  isPrimaryAuthority = () => false,
  getUser = () => null,
  resolveActor = async () => null,
  resolveTokenActor = async () => null,
  emit = () => false,
  isPlayerCharacter = actor => actor?.type === "personnage",
  isSearchableActor = actor => ["personnage", "personnage-non-joueur"].includes(actor?.type),
  userOwnsActor = () => false,
  askGameMaster = async () => false,
  dismissQuestion = () => {},
  isTakeableItem = () => true,
  getItemParentId = () => "",
  getChildItems = () => [],
  getCarryState = () => ({ limited: false, currentSlots: 0, limit: 0 }),
  getIncomingSlots = () => 0,
  getWallet = () => 0,
  setWallet = async () => true,
  transferItems = async () => null,
  createChatMessage = async () => null,
  currencyMax = 1_000_000,
  randomId = () => Math.random().toString(36).slice(2, 12),
  setTimer = (callback, delay) => setTimeout(callback, delay),
  clearTimer = handle => clearTimeout(handle),
  // The GM follows each search in a window of their own (src/ui/gm-watch-windows.mjs).
  observe = () => {},
  logWarn = () => {}
} = {}) {
  const sessions = new Map();
  const answerTimers = new Map();

  function tellObserver(event) {
    try {
      observe(event);
    } catch (error) {
      logWarn("search: GM window failed", { error });
    }
  }
  const refreshTimers = new Map();
  // One move at a time on a character: two players searching the same body cannot take the same item.
  const targetLocks = new Map();

  function send(type, userIds, payload = {}) {
    const to = [...new Set((userIds || []).map(toId).filter(Boolean))];
    if (!to.length) return false;
    return emit({ type, to, authorityId: getCurrentUserId(), ...payload });
  }

  function notice(userId, key, data = {}) {
    return send(SEARCH_MESSAGE_TYPES.notice, [userId], { key, data });
  }

  function findSessionOfUser(userId) {
    const id = toId(userId);
    for (const session of sessions.values()) {
      if (session.searcher.userId === id) return session;
    }
    return null;
  }

  function withTargetLock(key, task) {
    const previous = targetLocks.get(key) || Promise.resolve();
    const next = previous.then(task, task);
    const settled = next.catch(() => {});
    targetLocks.set(key, settled);
    settled.then(() => {
      if (targetLocks.get(key) === settled) targetLocks.delete(key);
    });
    return next;
  }

  async function getActors(session) {
    const [searcherActor, targetActor] = await Promise.all([
      resolveActor(session.searcher.actorUuid),
      resolveActor(session.target.actorUuid)
    ]);
    return {
      searcherActor: searcherActor && isPlayerCharacter(searcherActor) ? searcherActor : null,
      targetActor: targetActor && isSearchableActor(targetActor) ? targetActor : null
    };
  }

  function sortItems(items) {
    return [...items].sort((a, b) => (Number(a?.sort) || 0) - (Number(b?.sort) || 0));
  }

  // What the character carries that can be taken: the items on their own (an item stored in another
  // one is listed under it).
  function getTopItems(actor) {
    const items = Array.from(actor?.items || []).filter(item => isTakeableItem(item));
    const ids = new Set(items.map(item => toId(item.id)));
    return sortItems(items.filter(item => {
      const parentId = toId(getItemParentId(item, actor));
      return !parentId || !ids.has(parentId);
    }));
  }

  function getTakeableChildren(actor, item) {
    return (getChildItems(actor, item) || []).filter(child => isTakeableItem(child));
  }

  function itemSlots(item, actor) {
    return Number(getIncomingSlots(item, actor)) || 0;
  }

  async function buildView(session, actors = null) {
    const { searcherActor, targetActor } = actors || await getActors(session);
    const carry = getCarryState(searcherActor) || {};
    const fits = item => doesSearchItemFit({
      currentSlots: carry.currentSlots,
      slots: itemSlots(item, targetActor),
      limit: carry.limit,
      limited: Boolean(carry.limited)
    });
    const items = getTopItems(targetActor).map(item => ({
      id: toId(item.id),
      name: String(item.name || ""),
      img: String(item.img || ""),
      fits: fits(item),
      children: getTakeableChildren(targetActor, item).map(child => ({
        id: toId(child.id),
        name: String(child.name || ""),
        img: String(child.img || ""),
        fits: fits(child)
      }))
    }));
    const money = Number(getWallet(targetActor)) || 0;
    const wallet = Number(getWallet(searcherActor)) || 0;
    return {
      searchId: session.id,
      authorityId: getCurrentUserId(),
      target: {
        name: String(targetActor?.name || session.target.actorName || ""),
        img: String(targetActor?.img || ""),
        items,
        money,
        moneyLabel: formatTradeMoney(money)
      },
      searcher: {
        name: String(searcherActor?.name || session.searcher.actorName || ""),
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
    if (!sessions.has(session.id)) return;
    if (!actors.targetActor || !actors.searcherActor) {
      closeSession(session, "gone");
      return;
    }
    const view = await buildView(session, actors);
    if (!sessions.has(session.id) || session.status !== "open") return;
    send(SEARCH_MESSAGE_TYPES.state, [session.searcher.userId], { searchId: session.id, view });
    tellObserver({ kind: "state", view, taken: session.taken });
  }

  // Everyone searching the same body sees what is left.
  async function broadcastTarget(targetUuid) {
    const list = [...sessions.values()].filter(session => session.status === "open" && session.target.actorUuid === targetUuid);
    await Promise.all(list.map(session => broadcastState(session)));
  }

  function postSummary(session) {
    if (!hasSearchTakes(session)) return;
    Promise.resolve(createChatMessage({
      searcherName: session.searcher.actorName,
      targetName: session.target.actorName,
      items: session.taken.items,
      money: session.taken.money
    })).catch(error => logWarn("search: chat message failed", { searchId: session.id, error }));
  }

  function closeSession(session, reason) {
    if (!session || !sessions.has(session.id)) return;
    // Items are moving: the search ends once they arrived, so the chat tells all of it.
    if (session.busy) {
      session.pendingClose = session.pendingClose || reason;
      return;
    }
    sessions.delete(session.id);
    const timer = answerTimers.get(session.id);
    if (timer) clearTimer(timer);
    answerTimers.delete(session.id);
    const refresh = refreshTimers.get(session.id);
    if (refresh) clearTimer(refresh);
    refreshTimers.delete(session.id);
    if (session.status === "asking") {
      try {
        dismissQuestion(session.id);
      } catch (error) {
        logWarn("search: question not closed", { searchId: session.id, error });
      }
    }
    session.status = "closed";
    tellObserver({ kind: "closed", searchId: session.id, reason });
    send(SEARCH_MESSAGE_TYPES.closed, [session.searcher.userId], {
      searchId: session.id,
      reason,
      targetName: session.target.actorName
    });
    postSummary(session);
  }

  async function onRequest(data, requester) {
    const requesterId = toId(requester?.id);
    if (!requester || requester.isGM) return;
    const fromActor = await resolveActor(data.fromActorUuid);
    const targetActor = await resolveTokenActor(data.tokenUuid);
    if (!fromActor || !isPlayerCharacter(fromActor) || !userOwnsActor(fromActor, requester)) {
      notice(requesterId, "BLOODMAN.Search.NoticeInvalid");
      return;
    }
    if (!targetActor || !isSearchableActor(targetActor) || userOwnsActor(targetActor, requester)
      || toId(targetActor.uuid) === toId(fromActor.uuid)) {
      notice(requesterId, "BLOODMAN.Search.NoticeInvalid");
      return;
    }
    if (findSessionOfUser(requesterId)) {
      notice(requesterId, "BLOODMAN.Search.NoticeAlreadySearching");
      return;
    }
    const session = createSearchSession({
      id: randomId(),
      searcher: { userId: requesterId, actorUuid: fromActor.uuid, actorName: fromActor.name },
      target: { tokenUuid: data.tokenUuid, actorUuid: targetActor.uuid, actorName: targetActor.name }
    });
    sessions.set(session.id, session);
    answerTimers.set(session.id, setTimer(() => {
      answerTimers.delete(session.id);
      if (sessions.get(session.id)?.status !== "asking") return;
      notice(requesterId, "BLOODMAN.Search.NoticeNoAnswer", { name: targetActor.name });
      closeSession(session, "expired");
    }, SEARCH_ANSWER_TIMEOUT_MS));
    notice(requesterId, "BLOODMAN.Search.NoticeAsked", { name: targetActor.name });
    // The GM answers whenever they like: the request does not wait for it.
    Promise.resolve()
      .then(() => askGameMaster({
        searchId: session.id,
        userName: String(requester.name || ""),
        searcherName: String(fromActor.name || ""),
        targetName: String(targetActor.name || ""),
        tokenUuid: session.target.tokenUuid
      }))
      .then(answer => onGameMasterAnswer(session, answer === true), error => {
        logWarn("search: question failed", { searchId: session.id, error });
        return onGameMasterAnswer(session, false);
      });
  }

  async function onGameMasterAnswer(session, yes) {
    if (!sessions.has(session.id) || session.status !== "asking") return;
    const timer = answerTimers.get(session.id);
    if (timer) clearTimer(timer);
    answerTimers.delete(session.id);
    if (!yes) {
      notice(session.searcher.userId, "BLOODMAN.Search.NoticeRefused", { name: session.target.actorName });
      session.status = "refused";
      closeSession(session, "refused");
      return;
    }
    session.status = "open";
    await broadcastState(session);
  }

  function describeItem(actor, item) {
    return {
      name: String(item.name || ""),
      children: getTakeableChildren(actor, item).map(child => String(child.name || ""))
    };
  }

  async function takeItems(session, actors, items) {
    if (!items.length) return;
    const described = items.map(item => describeItem(actors.targetActor, item));
    await transferItems({ sourceActor: actors.targetActor, targetActor: actors.searcherActor, items });
    recordSearchTake(session, { items: described });
  }

  async function takeMoney(session, actors, amount) {
    const given = normalizeSearchMoney(amount, {
      targetWallet: getWallet(actors.targetActor),
      searcherWallet: getWallet(actors.searcherActor),
      max: currencyMax
    });
    if (!(given > 0)) return 0;
    const targetWallet = Number(getWallet(actors.targetActor)) || 0;
    const searcherWallet = Number(getWallet(actors.searcherActor)) || 0;
    await setWallet(actors.targetActor, Math.round((targetWallet - given) * 100) / 100);
    await setWallet(actors.searcherActor, Math.round((searcherWallet + given) * 100) / 100);
    recordSearchTake(session, { money: given });
    return given;
  }

  async function doTake(session, data) {
    if (!sessions.has(session.id) || session.status !== "open") return;
    const actors = await getActors(session);
    if (!actors.targetActor || !actors.searcherActor) {
      closeSession(session, "gone");
      return;
    }
    session.busy = true;
    try {
      const carry = getCarryState(actors.searcherActor) || {};
      if (data.all) {
        const candidates = getTopItems(actors.targetActor);
        const plan = planSearchTakeAll(
          candidates.map(item => ({ id: item.id, slots: itemSlots(item, actors.targetActor) })),
          { currentSlots: carry.currentSlots, limit: carry.limit, limited: Boolean(carry.limited) }
        );
        const chosen = candidates.filter(item => plan.taken.includes(toId(item.id)));
        await takeItems(session, actors, chosen);
        await takeMoney(session, actors, getWallet(actors.targetActor));
        if (plan.left.length) notice(session.searcher.userId, "BLOODMAN.Search.NoticeBagFullLeft", { count: plan.left.length });
      } else if (data.itemId) {
        const item = actors.targetActor.items?.get?.(toId(data.itemId));
        if (!item || !isTakeableItem(item)) {
          notice(session.searcher.userId, "BLOODMAN.Search.NoticeGone");
        } else if (!doesSearchItemFit({
          currentSlots: carry.currentSlots,
          slots: itemSlots(item, actors.targetActor),
          limit: carry.limit,
          limited: Boolean(carry.limited)
        })) {
          notice(session.searcher.userId, "BLOODMAN.Search.NoticeBagFull", { name: item.name });
        } else {
          await takeItems(session, actors, [item]);
        }
      } else if (data.money !== undefined) {
        const given = await takeMoney(session, actors, data.money);
        if (!(given > 0)) notice(session.searcher.userId, "BLOODMAN.Search.NoticeNoMoney");
      }
    } catch (error) {
      logWarn("search: take failed", { searchId: session.id, error });
      notice(session.searcher.userId, "BLOODMAN.Search.NoticeFailed");
    } finally {
      session.busy = false;
    }
    if (session.pendingClose) {
      closeSession(session, session.pendingClose);
      await broadcastTarget(session.target.actorUuid);
      return;
    }
    await broadcastTarget(session.target.actorUuid);
  }

  function onTake(data, sender) {
    const session = sessions.get(toId(data.searchId));
    if (!session || session.status !== "open" || session.searcher.userId !== toId(sender?.id)) return undefined;
    return withTargetLock(session.target.actorUuid, () => doTake(session, data));
  }

  function onClose(data, sender) {
    const session = sessions.get(toId(data.searchId));
    if (!session || session.searcher.userId !== toId(sender?.id)) return;
    closeSession(session, "closed");
  }

  /**
   * A message from a player. Only the GM's client that keeps the search answers: the first one for
   * a new request, then the one named in the search.
   */
  async function handleMessage(data, sender) {
    if (!isSearchAuthorityMessage(data) || !sender) return;
    const addressed = toId(data.authorityId);
    if (addressed ? addressed !== toId(getCurrentUserId()) : !isPrimaryAuthority()) return;
    switch (data.type) {
      case SEARCH_MESSAGE_TYPES.request: return onRequest(data, sender);
      case SEARCH_MESSAGE_TYPES.take: return onTake(data, sender);
      case SEARCH_MESSAGE_TYPES.close: return onClose(data, sender);
      default: return undefined;
    }
  }

  // A searcher who leaves the game ends their search.
  function onUserDisconnected(userId) {
    const session = findSessionOfUser(userId);
    if (session) closeSession(session, "disconnected");
  }

  // The body or the searcher changed (the GM edits it, someone else takes from it): the window shows
  // it again.
  function onActorChanged(actor) {
    const uuid = toId(actor?.uuid);
    if (!uuid) return;
    for (const session of sessions.values()) {
      if (session.status !== "open" || session.busy) continue;
      if (session.target.actorUuid !== uuid && session.searcher.actorUuid !== uuid) continue;
      if (refreshTimers.has(session.id)) continue;
      refreshTimers.set(session.id, setTimer(() => {
        refreshTimers.delete(session.id);
        if (session.busy) return undefined;
        return broadcastState(session);
      }, 120));
    }
  }

  // The token of the body was removed from the map: nothing left to search.
  function onTokenDeleted(tokenUuid) {
    const uuid = toId(tokenUuid);
    if (!uuid) return;
    for (const session of [...sessions.values()]) {
      if (session.target.tokenUuid === uuid) closeSession(session, "gone");
    }
  }

  return {
    handleMessage,
    onUserDisconnected,
    onActorChanged,
    onTokenDeleted,
    onGameMasterAnswer: (searchId, yes) => {
      const session = sessions.get(toId(searchId));
      return session ? onGameMasterAnswer(session, yes) : undefined;
    },
    getSessions: () => [...sessions.values()]
  };
}

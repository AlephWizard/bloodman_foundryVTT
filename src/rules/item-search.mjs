// A player searches someone's character (a NPC, or the character of another player): the GM says
// yes or no, then the player takes what the character carries. Rules only: the money that can be
// taken, what fits in the bag, what the chat says. The GM's client keeps each search and moves the
// items (src/hooks/search-authority.mjs); the player sees it in src/ui/search-window.mjs.
import { toCheckboxBoolean } from "../core/value-normalization.mjs";
import { computeTradeLoad, formatTradeMoney, isPowerOriginItem, roundTradeMoney } from "./item-trade.mjs";

// The GM has this long to answer; after it the search is refused.
export const SEARCH_ANSWER_TIMEOUT_MS = 60_000;

function toId(value) {
  return String(value ?? "").trim();
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

// What a search can take: the carried items (not the powers or aptitudes, nor the powers put in the
// equipment such as implants), except those marked "not taken in a search" on their sheet, such as
// a creature's bite or claws.
export function isSearchTakeableItem(item, { isCarriedType = () => true } = {}) {
  if (!item || !isCarriedType(item.type) || isPowerOriginItem(item)) return false;
  return !toCheckboxBoolean(item.system?.searchExcluded, false);
}

// A search asked by one player, waiting for the GM.
export function createSearchSession({ id, searcher = {}, target = {}, now = Date.now() } = {}) {
  return {
    id: toId(id),
    status: "asking",
    createdAt: now,
    searcher: { userId: toId(searcher.userId), actorUuid: toId(searcher.actorUuid), actorName: String(searcher.actorName || "") },
    target: { tokenUuid: toId(target.tokenUuid), actorUuid: toId(target.actorUuid), actorName: String(target.actorName || "") },
    taken: { items: [], money: 0 }
  };
}

/**
 * The money taken: never more than the character carries, never more than the searcher's wallet
 * can hold.
 */
export function normalizeSearchMoney(amount, { targetWallet = 0, searcherWallet = 0, max = 1_000_000 } = {}) {
  const available = Math.max(0, roundTradeMoney(toNumber(targetWallet)));
  const room = Math.max(0, roundTradeMoney(toNumber(max, 1_000_000) - Math.max(0, toNumber(searcherWallet))));
  const wanted = Math.max(0, roundTradeMoney(toNumber(amount)));
  return Math.min(wanted, available, room);
}

/** Whether one more item, of this size, fits in the searcher's bag. */
export function doesSearchItemFit({ currentSlots = 0, slots = 0, limit = 0, limited = true } = {}) {
  return computeTradeLoad({ currentSlots, outgoingSlots: 0, incomingSlots: slots, limit, limited }).fits;
}

/**
 * "Take everything": the items in order, as long as the bag has room. An item too big is left and
 * the next ones are still tried.
 * @param {{id: string, slots: number}[]} items
 * @returns {{taken: string[], left: string[], slotsAfter: number}}
 */
export function planSearchTakeAll(items = [], { currentSlots = 0, limit = 0, limited = true } = {}) {
  const taken = [];
  const left = [];
  let slots = Math.max(0, Math.floor(toNumber(currentSlots)));
  for (const item of Array.isArray(items) ? items : []) {
    const id = toId(item?.id);
    if (!id) continue;
    const size = Math.max(0, Math.floor(toNumber(item.slots)));
    if (doesSearchItemFit({ currentSlots: slots, slots: size, limit, limited })) {
      taken.push(id);
      slots += size;
    } else {
      left.push(id);
    }
  }
  return { taken, left, slotsAfter: slots };
}

// What the searcher took so far, told in the chat once the search ends.
export function recordSearchTake(session, { items = [], money = 0 } = {}) {
  if (!session) return;
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.name) continue;
    session.taken.items.push({ name: String(item.name), children: (item.children || []).map(String).filter(Boolean) });
  }
  session.taken.money = roundTradeMoney(toNumber(session.taken.money) + Math.max(0, toNumber(money)));
}

export function hasSearchTakes(session) {
  return Boolean(session?.taken?.items?.length) || toNumber(session?.taken?.money) > 0;
}

function escapeMarkup(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The chat line once the search ends: who searched whom, and what they took.
 * @param {object} options
 * @param {(key: string, data?: object) => string} options.translate
 */
export function buildSearchChatContent({ searcherName = "", targetName = "", items = [], money = 0, translate } = {}) {
  const t = typeof translate === "function" ? translate : (key, data) => `${key} ${JSON.stringify(data || {})}`;
  const strong = value => `<strong>${escapeMarkup(value)}</strong>`;
  const parts = (items || []).map(item => {
    const children = (item.children || []).filter(Boolean);
    const name = escapeMarkup(item.name);
    return children.length
      ? `${name} ${t("BLOODMAN.Trade.ChatWith", { items: children.map(escapeMarkup).join(", ") })}`
      : name;
  });
  if (toNumber(money) > 0) parts.push(t("BLOODMAN.Trade.ChatMoney", { amount: escapeMarkup(formatTradeMoney(money)) }));
  const title = t("BLOODMAN.Search.ChatTitle", { searcher: strong(searcherName), target: strong(targetName) });
  const taken = t("BLOODMAN.Search.ChatTook", {
    searcher: strong(searcherName),
    items: parts.length ? parts.join(", ") : t("BLOODMAN.Trade.ChatNothing")
  });
  return `<div class="bm-trade-chat bm-search-chat"><p class="bm-trade-chat-title"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> ${title}</p><p>${taken}</p></div>`;
}

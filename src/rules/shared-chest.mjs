// The shared chest of the group: one inventory for the whole world, opened from the button beside
// the bag of a player's sheet. The GM says yes or no to each opening (not to their own), the players
// put items and money in it and take them out, and the chat tells each move. Rules only: the room
// left in the chest, the money, what the chat says. The GM's client keeps the chest and moves the
// items (src/hooks/chest-authority.mjs); the players see it in src/ui/chest-window.mjs.
import { computeTradeLoad, formatTradeMoney, roundTradeMoney } from "./item-trade.mjs";

// The chest is kept in a NPC of its own, owned by the GM only, marked with this flag.
export const SHARED_CHEST_FLAG = "sharedChest";
// Places in the chest until the GM changes it (the bag of a player has 10).
export const SHARED_CHEST_DEFAULT_CAPACITY = 20;
// The GM has this long to answer; after it the chest stays closed.
export const CHEST_ANSWER_TIMEOUT_MS = 60_000;

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

/** Whether an item of this size fits in the chest. The chest is always limited. */
export function computeChestLoad({ currentSlots = 0, incomingSlots = 0, limit = SHARED_CHEST_DEFAULT_CAPACITY } = {}) {
  return computeTradeLoad({ currentSlots, outgoingSlots: 0, incomingSlots, limit, limited: true });
}

/** The capacity the GM types: a whole number, 0 or more. Anything else keeps the current one. */
export function normalizeChestCapacity(value, current = SHARED_CHEST_DEFAULT_CAPACITY) {
  const raw = String(value ?? "").trim();
  if (!/^\d+$/.test(raw)) return Math.max(0, Math.floor(toNumber(current, SHARED_CHEST_DEFAULT_CAPACITY)));
  return Math.min(9999, Number(raw));
}

/**
 * Money moved between a character and the chest: never more than the one who gives has, never
 * more than the one who receives can hold.
 */
export function normalizeChestMoney(amount, { giverWallet = 0, receiverWallet = 0, max = 1_000_000 } = {}) {
  const available = Math.max(0, roundTradeMoney(toNumber(giverWallet)));
  const room = Math.max(0, roundTradeMoney(toNumber(max, 1_000_000) - Math.max(0, toNumber(receiverWallet))));
  const wanted = Math.max(0, roundTradeMoney(toNumber(amount)));
  return Math.min(wanted, available, room);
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
 * The chat line of one move: who put in or took out what.
 * @param {object} options
 * @param {"deposit"|"take"} options.action
 * @param {{name: string, children?: string[]}[]} options.items
 * @param {(key: string, data?: object) => string} options.translate
 */
export function buildChestChatContent({ actorName = "", action = "deposit", items = [], money = 0, translate } = {}) {
  const t = typeof translate === "function" ? translate : (key, data) => `${key} ${JSON.stringify(data || {})}`;
  const parts = (items || []).map(item => {
    const children = (item.children || []).filter(Boolean);
    const name = escapeMarkup(item.name);
    return children.length
      ? `${name} ${t("BLOODMAN.Trade.ChatWith", { items: children.map(escapeMarkup).join(", ") })}`
      : name;
  });
  if (toNumber(money) > 0) parts.push(t("BLOODMAN.Trade.ChatMoney", { amount: escapeMarkup(formatTradeMoney(money)) }));
  const key = action === "take" ? "BLOODMAN.Chest.ChatTake" : "BLOODMAN.Chest.ChatDeposit";
  const line = t(key, {
    actor: `<strong>${escapeMarkup(actorName)}</strong>`,
    items: parts.length ? parts.join(", ") : t("BLOODMAN.Trade.ChatNothing")
  });
  const icon = action === "take" ? "fa-box-open" : "fa-box-archive";
  return `<div class="bm-trade-chat bm-chest-chat"><p class="bm-trade-chat-title"><i class="fa-solid ${icon}" aria-hidden="true"></i> ${escapeMarkup(t("BLOODMAN.Chest.ChatTitle"))}</p><p>${line}</p></div>`;
}

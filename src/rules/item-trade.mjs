// Trade of items and money between two player characters (the trade window).
// Rules only: what a player can offer, the room left in the bag of the one who receives, the money,
// the agreement of the two players. The GM's client keeps each trade and carries it out
// (src/hooks/trade-authority.mjs); the players see it in src/ui/trade-window.mjs.

// An invitation with no answer is dropped after this time.
export const TRADE_INVITE_TIMEOUT_MS = 30_000;

const POWER_ITEM_TYPES = new Set(["pouvoir", "aptitude"]);

function toId(value) {
  return String(value ?? "").trim();
}

/**
 * A power or an aptitude, also once it was put in the equipment: a power dropped on the equipment
 * tab, or stored in an item ("équipé avec"), is kept as an "objet" that remembers it was a power.
 * Implants are such powers. They never change hands (trade, search, shared chest), and they stay on
 * the character when the item they are stored in leaves.
 */
export function isPowerOriginItem(item) {
  const type = String(item?.type || "").trim().toLowerCase();
  if (POWER_ITEM_TYPES.has(type)) return true;
  const originalType = String(item?.system?.link?.originalItemType || "").trim().toLowerCase();
  return POWER_ITEM_TYPES.has(originalType);
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function roundTradeMoney(value) {
  const rounded = Math.round(toNumber(value) * 100) / 100;
  const whole = Math.round(rounded);
  return Math.abs(rounded - whole) <= 0.000001 ? whole : rounded;
}

export function formatTradeMoney(value) {
  const amount = roundTradeMoney(Math.max(0, toNumber(value)));
  if (Number.isInteger(amount)) return String(amount);
  return amount.toFixed(2).replace(/\.?0+$/, "");
}

// What a player types in the money box: "12", "12,5", " 3 ". Empty is 0. Anything else is refused.
export function parseTradeMoneyInput(value) {
  const raw = String(value ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  if (!raw) return 0;
  if (!/^\d+(?:\.\d*)?$|^\.\d+$/.test(raw)) return Number.NaN;
  return roundTradeMoney(Number(raw));
}

// The money a player gives: never under 0, never more than the wallet.
export function normalizeTradeMoney(value, wallet) {
  const max = Math.max(0, roundTradeMoney(toNumber(wallet)));
  const amount = roundTradeMoney(Math.max(0, toNumber(value)));
  return Math.min(amount, max);
}

/**
 * The items a player offers, kept as they can be given: items of the character, of a type that
 * can be given, each once. An item inside an offered item ("equipped with") goes with it, so it is
 * not listed on its own.
 * @param {string[]} itemIds
 * @param {object} options
 * @param {(id: string) => object|null} options.getItem the item of the character with this id
 * @param {(item: object) => boolean} [options.isTradeable]
 * @param {(item: object) => string} [options.getParentId] the item it is inside, "" when none
 * @returns {string[]}
 */
export function normalizeTradeOfferItemIds(itemIds = [], {
  getItem = () => null,
  isTradeable = () => true,
  getParentId = () => ""
} = {}) {
  const kept = [];
  const seen = new Set();
  for (const raw of Array.isArray(itemIds) ? itemIds : []) {
    const id = toId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const item = getItem(id);
    if (!item || !isTradeable(item)) continue;
    kept.push(id);
  }
  const offered = new Set(kept);
  const isInsideOfferedItem = id => {
    const visited = new Set([id]);
    let parentId = toId(getParentId(getItem(id)));
    while (parentId && !visited.has(parentId)) {
      if (offered.has(parentId)) return true;
      visited.add(parentId);
      parentId = toId(getParentId(getItem(parentId)));
    }
    return false;
  };
  return kept.filter(id => !isInsideOfferedItem(id));
}

/**
 * Room in the bag of a character after the trade: what it carries, minus what it gives, plus what
 * it receives. A trade that does not make the load grow is never blocked (a character already over
 * its limit may still give more than it receives).
 */
export function computeTradeLoad({
  currentSlots = 0,
  outgoingSlots = 0,
  incomingSlots = 0,
  limit = 0,
  limited = true
} = {}) {
  const current = Math.max(0, Math.floor(toNumber(currentSlots)));
  const outgoing = Math.max(0, Math.floor(toNumber(outgoingSlots)));
  const incoming = Math.max(0, Math.floor(toNumber(incomingSlots)));
  const max = Math.max(0, Math.floor(toNumber(limit)));
  const after = Math.max(0, current - outgoing) + incoming;
  const fits = !limited || incoming <= 0 || after <= max || after <= current;
  return { current, after, limit: max, fits };
}

// The wallets after the trade: each gives its money and receives the other's, kept under the maximum.
export function computeTradeWallets({ firstWallet = 0, secondWallet = 0, firstGives = 0, secondGives = 0, max = 1_000_000 } = {}) {
  const cap = Math.max(0, toNumber(max, 1_000_000));
  const first = roundTradeMoney(Math.max(0, toNumber(firstWallet)));
  const second = roundTradeMoney(Math.max(0, toNumber(secondWallet)));
  const firstOut = normalizeTradeMoney(firstGives, first);
  const secondOut = normalizeTradeMoney(secondGives, second);
  return {
    first: Math.min(cap, roundTradeMoney(first - firstOut + secondOut)),
    second: Math.min(cap, roundTradeMoney(second - secondOut + firstOut))
  };
}

function createTradeSide({ userId = "", actorUuid = "" } = {}) {
  return { userId: toId(userId), actorUuid: toId(actorUuid), itemIds: [], money: 0, ready: false };
}

// A trade proposed by one player (first side) to another (second side), waiting for the answer.
export function createTradeSession({ id, requester = {}, target = {}, now = Date.now() } = {}) {
  return {
    id: toId(id),
    status: "invited",
    revision: 0,
    createdAt: now,
    sides: [createTradeSide(requester), createTradeSide(target)]
  };
}

export function getTradeSide(session, userId) {
  const id = toId(userId);
  return (session?.sides || []).find(side => side.userId === id) || null;
}

export function getOtherTradeSide(session, userId) {
  const id = toId(userId);
  return (session?.sides || []).find(side => side.userId !== id) || null;
}

export function isTradeParticipant(session, userId) {
  return Boolean(getTradeSide(session, userId));
}

// Any change of what is on the table: both players have to agree again.
export function resetTradeAgreement(session) {
  if (!session) return;
  for (const side of session.sides || []) side.ready = false;
  session.revision = Number(session.revision || 0) + 1;
}

// What one player now offers. Answers whether something changed.
export function setTradeOffer(session, userId, { itemIds, money } = {}) {
  const side = getTradeSide(session, userId);
  if (!side) return false;
  const nextIds = Array.isArray(itemIds) ? itemIds.map(toId).filter(Boolean) : side.itemIds;
  const nextMoney = money === undefined ? side.money : roundTradeMoney(Math.max(0, toNumber(money)));
  const changed = nextIds.join("|") !== side.itemIds.join("|") || nextMoney !== side.money;
  if (!changed) return false;
  side.itemIds = nextIds;
  side.money = nextMoney;
  resetTradeAgreement(session);
  return true;
}

/**
 * A player agrees with the trade (or takes the agreement back). An agreement given on what was on
 * the table before the last change (the other player changed their offer meanwhile) does not count.
 */
export function setTradeAgreement(session, userId, ready, revision) {
  const side = getTradeSide(session, userId);
  if (!side || session?.status !== "open") return false;
  const wantsReady = Boolean(ready);
  if (wantsReady && Number(revision) !== Number(session.revision)) return false;
  if (side.ready === wantsReady) return false;
  side.ready = wantsReady;
  return true;
}

export function isTradeEmpty(session) {
  return (session?.sides || []).every(side => !side.itemIds.length && !(Number(side.money) > 0));
}

export function isTradeAgreed(session) {
  return session?.status === "open"
    && (session.sides || []).length === 2
    && session.sides.every(side => side.ready)
    && !isTradeEmpty(session);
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
 * The chat line once the trade is done: who gave what to whom.
 * @param {object} options
 * @param {{actorName: string, items: {name: string, children?: string[]}[], money: number}[]} options.sides
 * @param {(key: string, data?: object) => string} options.translate
 */
export function buildTradeChatContent({ sides = [], translate } = {}) {
  const t = typeof translate === "function" ? translate : (key, data) => `${key} ${JSON.stringify(data || {})}`;
  const [first = {}, second = {}] = sides;
  const strong = value => `<strong>${escapeMarkup(value)}</strong>`;
  const title = t("BLOODMAN.Trade.ChatTitle", { first: strong(first.actorName), second: strong(second.actorName) });
  const lines = [first, second].map(side => {
    const parts = (side.items || []).map(item => {
      const children = (item.children || []).filter(Boolean);
      const name = escapeMarkup(item.name);
      return children.length
        ? `${name} ${t("BLOODMAN.Trade.ChatWith", { items: children.map(escapeMarkup).join(", ") })}`
        : name;
    });
    if (Number(side.money) > 0) parts.push(t("BLOODMAN.Trade.ChatMoney", { amount: escapeMarkup(formatTradeMoney(side.money)) }));
    const given = parts.length ? parts.join(", ") : t("BLOODMAN.Trade.ChatNothing");
    return `<p>${t("BLOODMAN.Trade.ChatGives", { actor: strong(side.actorName), items: given })}</p>`;
  });
  return `<div class="bm-trade-chat"><p class="bm-trade-chat-title"><i class="fa-solid fa-right-left" aria-hidden="true"></i> ${title}</p>${lines.join("")}</div>`;
}

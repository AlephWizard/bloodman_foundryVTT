// Sell mode of player sheets: the GM opens it, then every sellable item of the equipment tab shows a
// SELL button. One click removes the item and adds its sale price to the current wallet.

export const SELL_MODE_FLAG_SCOPE = "bloodman";
export const SELL_MODE_FLAG_KEY = "sellMode";
export const SELLABLE_ITEM_TYPES = Object.freeze(["arme", "protection", "objet", "soin", "ration"]);

const SELLABLE_TYPE_SET = new Set(SELLABLE_ITEM_TYPES);

function normalizeType(value) {
  return String(value || "").trim().toLowerCase();
}

function parseAmount(rawValue) {
  const raw = String(rawValue ?? "").trim();
  if (!raw) return null;
  const compact = raw.replace(/\s+/g, "").replace(",", ".");
  if (!/^\+?(?:\d+|\d*\.\d+)$/.test(compact)) return null;
  const value = Number(compact);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function roundAmount(value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  const whole = Math.round(rounded);
  return Math.abs(rounded - whole) <= 0.000001 ? whole : rounded;
}

export function formatSaleAmount(value) {
  const amount = roundAmount(Math.max(0, Number(value) || 0));
  if (Number.isInteger(amount)) return String(amount);
  return amount.toFixed(2).replace(/\.?0+$/, "");
}

export function isSellableItemType(type) {
  return SELLABLE_TYPE_SET.has(normalizeType(type));
}

// Sell mode only exists on player characters.
export function isActorSellModeActive(actor) {
  if (normalizeType(actor?.type) !== "personnage") return false;
  const flag = typeof actor?.getFlag === "function"
    ? actor.getFlag(SELL_MODE_FLAG_SCOPE, SELL_MODE_FLAG_KEY)
    : actor?.flags?.[SELL_MODE_FLAG_SCOPE]?.[SELL_MODE_FLAG_KEY];
  return flag === true;
}

export function canUserToggleSellMode(user, actor) {
  return Boolean(user?.isGM) && normalizeType(actor?.type) === "personnage";
}

/**
 * What a SELL button offers for an item.
 * resolveSalePrice(price, salePrice) gives the sale price shown on the item sheet (its own value, or
 * the default share of the price).
 */
export function resolveItemSaleOffer(item, { resolveSalePrice } = {}) {
  const type = normalizeType(item?.type);
  if (!isSellableItemType(type)) return { sellable: false, available: false, amount: 0, label: "" };
  const system = item?.system || {};
  const salePriceRaw = typeof resolveSalePrice === "function"
    ? resolveSalePrice(system.price, system.salePrice)
    : system.salePrice;
  const amount = parseAmount(salePriceRaw);
  if (amount === null) return { sellable: true, available: false, amount: 0, label: "" };
  return { sellable: true, available: true, amount: roundAmount(amount), label: formatSaleAmount(amount) };
}

// The wallet after a sale, kept under the wallet's maximum.
export function resolveWalletAfterSale(currentValue, amount, maxValue = 1_000_000) {
  const current = Math.max(0, Number(currentValue) || 0);
  const gain = Math.max(0, Number(amount) || 0);
  const max = Number.isFinite(Number(maxValue)) ? Number(maxValue) : 1_000_000;
  const next = roundAmount(current + gain);
  if (next > max) return { value: roundAmount(max), capped: true };
  return { value: next, capped: false };
}

/**
 * Item updates that free the items "equipped with" a sold item: they stay on the character and go
 * back to their usual place.
 */
export function buildSoldItemChildUpdates(soldItem, actorItems, resolveLink) {
  const soldId = String(soldItem?.id || soldItem?._id || "").trim();
  if (!soldId || typeof resolveLink !== "function") return [];
  const updates = [];
  for (const item of actorItems || []) {
    const itemId = String(item?.id || item?._id || "").trim();
    if (!itemId || itemId === soldId) continue;
    const parentId = String(resolveLink(item)?.parentItemId || "").trim();
    if (parentId === soldId) updates.push({ _id: itemId, "system.link.parentItemId": "" });
  }
  return updates;
}

function escapeMarkup(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Chat line of a sale: who sold what, for how much, and the wallet after it.
export function buildItemSaleChatContent({ actorName, itemName, itemImg, amountLabel, walletLabel, translate } = {}) {
  const t = typeof translate === "function" ? translate : (key, data) => `${key} ${JSON.stringify(data || {})}`;
  const sentence = t("BLOODMAN.Sale.ChatSold", {
    actor: `<strong>${escapeMarkup(actorName)}</strong>`,
    item: `<strong>${escapeMarkup(itemName)}</strong>`,
    amount: `<strong>${escapeMarkup(amountLabel)}</strong>`
  });
  const wallet = t("BLOODMAN.Sale.ChatWallet", { wallet: escapeMarkup(walletLabel) });
  const image = itemImg ? `<img class="bm-sale-chat-img" src="${escapeMarkup(itemImg)}" alt="" />` : "";
  return `<div class="bm-sale-chat">${image}<div class="bm-sale-chat-text"><p>${sentence}</p><p class="bm-sale-chat-wallet">${wallet}</p></div></div>`;
}

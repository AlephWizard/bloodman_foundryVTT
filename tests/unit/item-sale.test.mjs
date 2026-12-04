import assert from "node:assert/strict";
import {
  SELLABLE_ITEM_TYPES,
  buildItemSaleChatContent,
  buildSoldItemChildUpdates,
  canUserToggleSellMode,
  formatSaleAmount,
  isActorSellModeActive,
  isSellableItemType,
  resolveItemSaleOffer,
  resolveWalletAfterSale
} from "../../src/rules/item-sale.mjs";

// Same default as the item sheet: the sale price, or 20% of the price rounded up.
const resolveSalePrice = (price, salePrice) => {
  const sale = String(salePrice ?? "").trim();
  if (sale) return sale;
  const value = Number(String(price ?? "").trim());
  if (!String(price ?? "").trim() || !Number.isFinite(value)) return "";
  return String(Math.ceil(value * 0.2));
};

async function run() {
  assert.deepEqual([...SELLABLE_ITEM_TYPES], ["arme", "protection", "objet", "soin", "ration"]);
  assert.equal(isSellableItemType("ARME"), true);
  assert.equal(isSellableItemType("aptitude"), false);
  assert.equal(isSellableItemType("pouvoir"), false);

  // Sell mode lives in a flag of player characters only.
  const pc = { type: "personnage", getFlag: (scope, key) => (scope === "bloodman" && key === "sellMode" ? true : undefined) };
  assert.equal(isActorSellModeActive(pc), true);
  assert.equal(isActorSellModeActive({ type: "personnage", flags: { bloodman: { sellMode: true } } }), true);
  assert.equal(isActorSellModeActive({ type: "personnage", flags: { bloodman: { sellMode: "yes" } } }), false);
  assert.equal(isActorSellModeActive({ type: "personnage-non-joueur", flags: { bloodman: { sellMode: true } } }), false);
  assert.equal(isActorSellModeActive(null), false);

  // Only the GM opens it, on a player character.
  assert.equal(canUserToggleSellMode({ isGM: true }, { type: "personnage" }), true);
  assert.equal(canUserToggleSellMode({ isGM: false }, { type: "personnage" }), false);
  assert.equal(canUserToggleSellMode({ isGM: true }, { type: "personnage-non-joueur" }), false);

  // Sale offers.
  assert.deepEqual(
    resolveItemSaleOffer({ type: "arme", system: { price: "900", salePrice: "180" } }, { resolveSalePrice }),
    { sellable: true, available: true, amount: 180, label: "180" }
  );
  assert.deepEqual(
    resolveItemSaleOffer({ type: "objet", system: { price: "33", salePrice: "" } }, { resolveSalePrice }),
    { sellable: true, available: true, amount: 7, label: "7" }
  );
  assert.deepEqual(
    resolveItemSaleOffer({ type: "soin", system: { price: "", salePrice: "12,5" } }, { resolveSalePrice }),
    { sellable: true, available: true, amount: 12.5, label: "12.5" }
  );
  assert.deepEqual(
    resolveItemSaleOffer({ type: "ration", system: { price: "", salePrice: "" } }, { resolveSalePrice }),
    { sellable: true, available: false, amount: 0, label: "" }
  );
  assert.deepEqual(
    resolveItemSaleOffer({ type: "protection", system: { salePrice: "beaucoup" } }),
    { sellable: true, available: false, amount: 0, label: "" }
  );
  assert.equal(resolveItemSaleOffer({ type: "protection", system: { salePrice: "-4" } }).available, false);
  assert.equal(resolveItemSaleOffer({ type: "objet", system: { salePrice: "0" } }).available, true);
  assert.equal(resolveItemSaleOffer({ type: "aptitude", system: { salePrice: "50" } }).sellable, false);

  // Wallet after a sale, kept under the maximum.
  assert.deepEqual(resolveWalletAfterSale(1050, 180), { value: 1230, capped: false });
  assert.deepEqual(resolveWalletAfterSale("12.25", 0.5), { value: 12.75, capped: false });
  assert.deepEqual(resolveWalletAfterSale(undefined, 7), { value: 7, capped: false });
  assert.deepEqual(resolveWalletAfterSale(999_990, 50, 1_000_000), { value: 1_000_000, capped: true });
  assert.equal(formatSaleAmount(12.5), "12.5");
  assert.equal(formatSaleAmount(1230), "1230");

  // Items "equipped with" the sold item are freed; other links are left alone.
  const links = {
    gun: { equiperAvec: ["scope", "ammoBox"], parentItemId: "" },
    scope: { parentItemId: "gun" },
    ammoBox: { parentItemId: "gun" },
    knife: { parentItemId: "" },
    strap: { parentItemId: "bag" }
  };
  const items = Object.keys(links).map(id => ({ id }));
  const resolveLink = item => links[item.id] || {};
  assert.deepEqual(buildSoldItemChildUpdates({ id: "gun" }, items, resolveLink), [
    { _id: "scope", "system.link.parentItemId": "" },
    { _id: "ammoBox", "system.link.parentItemId": "" }
  ]);
  assert.deepEqual(buildSoldItemChildUpdates({ id: "knife" }, items, resolveLink), []);
  assert.deepEqual(buildSoldItemChildUpdates(null, items, resolveLink), []);

  // Chat line: names are escaped, the item picture is shown.
  const translate = (key, data) => {
    if (key === "BLOODMAN.Sale.ChatSold") return `${data.actor} vend ${data.item} pour ${data.amount}.`;
    if (key === "BLOODMAN.Sale.ChatWallet") return `Portefeuille actuel ${data.wallet}`;
    return key;
  };
  const content = buildItemSaleChatContent({
    actorName: "Peter",
    itemName: "Mac <10>",
    itemImg: "icons/mac10.webp",
    amountLabel: "180",
    walletLabel: "1230",
    translate
  });
  assert.ok(content.includes("<strong>Peter</strong> vend <strong>Mac &lt;10&gt;</strong> pour <strong>180</strong>."));
  assert.ok(content.includes("Portefeuille actuel 1230"));
  assert.ok(content.includes('<img class="bm-sale-chat-img" src="icons/mac10.webp" alt="" />'));
  assert.ok(!buildItemSaleChatContent({ actorName: "A", itemName: "B", amountLabel: "1", walletLabel: "1", translate }).includes("<img"));
}

run()
  .then(() => {
    console.log("item-sale.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

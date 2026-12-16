import assert from "node:assert/strict";
import { buildSearchWatchContext, buildTradeWatchContext, createGmWatchWindows } from "../../src/ui/gm-watch-windows.mjs";

// The trade as the GM sees it.
{
  const context = buildTradeWatchContext({
    tradeId: "t1",
    sides: [
      { actorName: "Mister X", userName: "Abel", ready: true, money: 12.5, items: [{ name: "Mac 10", img: "a.png", children: [{ name: "Silencieux" }] }], load: { fits: true } },
      { actorName: "Peter", userName: "Joueuse", ready: false, money: 0, items: [], load: { fits: false, after: 12, limit: 10 } }
    ]
  }, { translate: (key, data) => `${key}:${data?.name}` });
  assert.equal(context.sides.length, 2);
  assert.equal(context.first.actorName, "Mister X");
  assert.equal(context.first.moneyLabel, "12.5");
  assert.deepEqual(context.first.items[0].children, ["Silencieux"]);
  assert.equal(context.second.bagFull, true);
  assert.equal(context.blockedMessage, "BLOODMAN.Trade.BagFull:Peter");
}

// The search as the GM sees it: what is left and what was taken.
{
  const context = buildSearchWatchContext({
    searchId: "s1",
    searcher: { name: "Mister X" },
    target: { name: "Âne", img: "ane.png", money: 3, items: [{ name: "Corde", children: [] }] }
  }, { items: [{ name: "Couteau", children: ["Fourreau"] }], money: 2 });
  assert.equal(context.searcherName, "Mister X");
  assert.equal(context.targetName, "Âne");
  assert.equal(context.items[0].name, "Corde");
  assert.equal(context.hasMoney, true);
  assert.deepEqual(context.takenItems[0], { name: "Couteau", img: "", children: ["Fourreau"] });
  assert.equal(context.takenMoneyLabel, "2");
  assert.equal(context.hasTaken, true);
  assert.equal(buildSearchWatchContext({ target: {} }, {}).hasTaken, false);
}

// Without Foundry's windows (tests, old clients), nothing opens and nothing breaks.
{
  const watch = createGmWatchWindows({ getFoundry: () => null });
  watch.showTrade({ tradeId: "t1", sides: [] });
  watch.showSearch({ searchId: "s1" }, {});
  watch.closeTrade("t1");
  watch.closeSearch("s1");
  assert.deepEqual(watch.getOpenKeys(), []);
}

console.log("gm-watch-windows.test.mjs: OK");

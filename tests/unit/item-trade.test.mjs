import assert from "node:assert/strict";
import {
  buildTradeChatContent,
  computeTradeLoad,
  computeTradeWallets,
  createTradeSession,
  isTradeAgreed,
  normalizeTradeMoney,
  normalizeTradeOfferItemIds,
  parseTradeMoneyInput,
  setTradeAgreement,
  setTradeOffer
} from "../../src/rules/item-trade.mjs";
import { createTradeAuthority } from "../../src/hooks/trade-authority.mjs";
import { buildTradeWindowContext } from "../../src/ui/trade-window.mjs";

const translate = (key, data) => `${key.split(".").pop()}${data ? JSON.stringify(data) : ""}`;

async function run() {
  // What a player can offer.
  {
    const items = {
      gun: { id: "gun", type: "arme" },
      scope: { id: "scope", type: "objet", parentId: "gun" },
      power: { id: "power", type: "pouvoir" },
      ration: { id: "ration", type: "ration" },
      loose: { id: "loose", type: "objet", parentId: "bag" },
      bag: { id: "bag", type: "objet" }
    };
    const options = {
      getItem: id => items[id] || null,
      isTradeable: item => item.type !== "pouvoir",
      getParentId: item => item?.parentId || ""
    };
    assert.deepEqual(
      normalizeTradeOfferItemIds(["gun", "scope", "power", "ration", "ration", "missing"], options),
      ["gun", "ration"],
      "the scope goes with the gun; a power, a missing item and a second copy of an id are dropped"
    );
    assert.deepEqual(normalizeTradeOfferItemIds(["loose"], options), ["loose"], "an item inside another one may be given alone");
  }

  // Room in the bag of the one who receives.
  {
    assert.equal(computeTradeLoad({ currentSlots: 9, outgoingSlots: 0, incomingSlots: 2, limit: 10 }).fits, false);
    assert.equal(computeTradeLoad({ currentSlots: 9, outgoingSlots: 1, incomingSlots: 2, limit: 10 }).fits, true, "what it gives makes room");
    assert.equal(computeTradeLoad({ currentSlots: 12, outgoingSlots: 3, incomingSlots: 1, limit: 10 }).fits, true, "over the limit but lighter after");
    assert.equal(computeTradeLoad({ currentSlots: 12, outgoingSlots: 0, incomingSlots: 0, limit: 10 }).fits, true, "receives nothing");
    assert.equal(computeTradeLoad({ currentSlots: 50, incomingSlots: 5, limit: 10, limited: false }).fits, true, "no limit");
    assert.deepEqual(computeTradeLoad({ currentSlots: 9, outgoingSlots: 1, incomingSlots: 3, limit: 10 }), { current: 9, after: 11, limit: 10, fits: false });
  }

  // Money.
  {
    assert.equal(parseTradeMoneyInput("12,5"), 12.5);
    assert.equal(parseTradeMoneyInput(" "), 0);
    assert.ok(Number.isNaN(parseTradeMoneyInput("-3")));
    assert.ok(Number.isNaN(parseTradeMoneyInput("abc")));
    assert.equal(normalizeTradeMoney(80, 50), 50, "never more than the wallet");
    assert.equal(normalizeTradeMoney(-5, 50), 0);
    assert.deepEqual(computeTradeWallets({ firstWallet: 100, secondWallet: 10, firstGives: 30, secondGives: 5 }), { first: 75, second: 35 });
    assert.deepEqual(computeTradeWallets({ firstWallet: 999_990, secondWallet: 50, secondGives: 50, max: 1_000_000 }), { first: 1_000_000, second: 0 });
  }

  // The two agreements: a change of offer asks both again; an agreement on an older offer does not count.
  {
    const session = createTradeSession({ id: "t1", requester: { userId: "u1" }, target: { userId: "u2" } });
    session.status = "open";
    assert.equal(setTradeAgreement(session, "u1", true, session.revision), true);
    assert.equal(isTradeAgreed(session), false, "nothing on the table");
    setTradeOffer(session, "u1", { itemIds: ["gun"] });
    assert.equal(session.sides[0].ready, false, "a new offer: the agreement is asked again");
    const seen = session.revision;
    setTradeOffer(session, "u2", { money: 20 });
    assert.equal(setTradeAgreement(session, "u1", true, seen), false, "agreed on what was there before the last change");
    assert.equal(setTradeAgreement(session, "u1", true, session.revision), true);
    assert.equal(setTradeAgreement(session, "u2", true, session.revision), true);
    assert.equal(isTradeAgreed(session), true);
  }

  // The chat line.
  {
    const html = buildTradeChatContent({
      sides: [
        { actorName: "Mister <X>", items: [{ name: "Fusil", children: ["Lunette"] }], money: 20 },
        { actorName: "Peter", items: [], money: 0 }
      ],
      translate
    });
    assert.ok(html.includes("Mister &lt;X&gt;"), "names are escaped");
    assert.ok(html.includes("Lunette"));
    assert.ok(html.includes("ChatNothing"), "Peter gives nothing");
  }

  // What the window shows to each player.
  {
    const view = {
      tradeId: "t1",
      revision: 3,
      empty: false,
      blocked: true,
      sides: [
        { userId: "u1", actorName: "X", items: [{ id: "gun" }], money: 0, ready: true, load: { fits: true, after: 4, limit: 10 } },
        { userId: "u2", actorName: "Peter", items: [], money: 5, ready: false, load: { fits: false, after: 11, limit: 10 } }
      ]
    };
    const forPeter = buildTradeWindowContext(view, "u2", { wallet: 12, translate });
    assert.equal(forPeter.mine.actorName, "Peter", "each one sees their own side on the left");
    assert.equal(forPeter.mine.walletLabel, "12");
    assert.equal(forPeter.canAgree, false, "a full bag blocks the trade");
    assert.ok(forPeter.blockedMessage.includes("Peter"));
    const forX = buildTradeWindowContext(view, "u1", { translate });
    assert.equal(forX.canAgree, true, "already agreed: the button stays, to take it back");
  }

  // The whole trade, on the GM's client.
  {
    const makeActor = (id, items, wallet) => {
      const collection = new Map(items.map(item => [item.id, item]));
      return { id, uuid: `Actor.${id}`, name: id.toUpperCase(), img: "", type: "personnage", wallet, items: collection, owner: id === "a" ? "u1" : "u2" };
    };
    const actorA = makeActor("a", [{ id: "gun", name: "Fusil", type: "arme", slots: 1 }, { id: "scope", name: "Lunette", type: "objet", parentId: "gun", slots: 1 }], 100);
    const actorB = makeActor("b", [{ id: "ration", name: "Ration", type: "ration", slots: 1 }], 10);
    const actors = { "Actor.a": actorA, "Actor.b": actorB };
    const users = {
      u1: { id: "u1", name: "Joueur 1", isGM: false, active: true },
      u2: { id: "u2", name: "Joueur 2", isGM: false, active: true }
    };
    const sent = [];
    const transfers = [];
    const chats = [];
    const timers = [];
    let limitB = 10;
    // Runs while the items move (a message arriving meanwhile), or makes the move fail.
    let duringTransfer = null;
    const authority = createTradeAuthority({
      getCurrentUserId: () => "gm",
      isPrimaryAuthority: () => true,
      getUser: id => users[id] || null,
      resolveActor: async uuid => actors[uuid] || null,
      emit: message => sent.push(message),
      userOwnsActor: (actor, user) => actor.owner === user.id,
      pickActorPlayer: actor => users[actor.owner],
      isTradeableItem: item => item.type !== "pouvoir",
      getItemParentId: item => item?.parentId || "",
      getChildItems: (actor, item) => [...actor.items.values()].filter(entry => entry.parentId === item.id),
      getCarryState: actor => ({
        limited: true,
        currentSlots: [...actor.items.values()].filter(item => !item.parentId).reduce((sum, item) => sum + item.slots, 0),
        limit: actor === actorB ? limitB : 10
      }),
      getOutgoingSlots: item => (item.parentId ? 0 : item.slots),
      getIncomingSlots: item => item.slots,
      getWallet: actor => actor.wallet,
      setWallet: async (actor, value) => {
        actor.wallet = value;
      },
      transferItems: async ({ sourceActor, targetActor, items }) => {
        if (duringTransfer) {
          const step = duringTransfer;
          duringTransfer = null;
          await step();
        }
        transfers.push(`${sourceActor.id}>${targetActor.id}:${items.map(item => item.id).join(",")}`);
      },
      createChatMessage: async sides => chats.push(sides),
      setTimer: (callback, delay) => {
        timers.push({ callback, delay });
        return timers.length;
      },
      clearTimer: () => {}
    });
    const last = type => [...sent].reverse().find(message => message.type === type);
    const flushTimers = async () => {
      while (timers.length) {
        const { callback } = timers.shift();
        await callback();
      }
    };

    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const invite = last("tradeInvite");
    assert.deepEqual(invite.to, ["u2"], "the invitation goes to the other player");
    const tradeId = invite.tradeId;
    timers.length = 0; // the 30 s wait of the invitation does not run in this test
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    assert.equal(last("tradeNotice").key, "BLOODMAN.Trade.NoticeAlreadyTrading", "one trade at a time");

    await authority.handleMessage({ type: "tradeAnswer", tradeId, accept: true, authorityId: "gm" }, users.u2);
    assert.deepEqual(last("tradeState").to, ["u1", "u2"], "both see the window");

    await authority.handleMessage({ type: "tradeOffer", tradeId, authorityId: "gm", itemIds: ["gun", "scope"], money: 500 }, users.u1);
    let view = last("tradeState").view;
    assert.deepEqual(view.sides[0].items.map(item => item.id), ["gun"], "the scope goes with the gun");
    assert.deepEqual(view.sides[0].items[0].children.map(child => child.name), ["Lunette"]);
    assert.equal(view.sides[0].money, 100, "no more money than in the wallet");

    // B's bag is too small (B gives nothing back): no trade even if both agree.
    limitB = 1;
    await authority.handleMessage({ type: "tradeOffer", tradeId, authorityId: "gm", itemIds: ["gun"], money: 40 }, users.u1);
    view = last("tradeState").view;
    assert.equal(view.blocked, true);
    assert.equal(view.sides[1].load.fits, false);
    await authority.handleMessage({ type: "tradeAgree", tradeId, authorityId: "gm", ready: true, revision: view.revision }, users.u1);
    await authority.handleMessage({ type: "tradeAgree", tradeId, authorityId: "gm", ready: true, revision: view.revision }, users.u2);
    assert.equal(transfers.length, 0, "a full bag: nothing moves");

    // B gives the ration back: the load of B does not grow, the trade can go on.
    await authority.handleMessage({ type: "tradeOffer", tradeId, authorityId: "gm", itemIds: ["ration"], money: 0 }, users.u2);
    assert.equal(last("tradeState").view.blocked, false);
    limitB = 10;
    await authority.handleMessage({ type: "tradeOffer", tradeId, authorityId: "gm", itemIds: ["gun"], money: 30 }, users.u1);
    view = last("tradeState").view;
    assert.equal(view.blocked, false);
    await authority.handleMessage({ type: "tradeAgree", tradeId, authorityId: "gm", ready: true, revision: view.revision }, users.u1);
    // B agrees on an older view: does not count.
    await authority.handleMessage({ type: "tradeAgree", tradeId, authorityId: "gm", ready: true, revision: view.revision - 1 }, users.u2);
    assert.equal(transfers.length, 0);
    await authority.handleMessage({ type: "tradeAgree", tradeId, authorityId: "gm", ready: true, revision: view.revision }, users.u2);
    assert.deepEqual(transfers, ["a>b:gun", "b>a:ration"]);
    assert.equal(actorA.wallet, 70);
    assert.equal(actorB.wallet, 40);
    assert.equal(chats.length, 1);
    assert.deepEqual(chats[0][0].items[0].children, ["Lunette"]);
    const closed = last("tradeClosed");
    assert.equal(closed.reason, "done");
    assert.deepEqual(closed.to, ["u1", "u2"]);
    await flushTimers();

    // Both agreed: a money change or a closed window arriving while the items move changes nothing.
    sent.length = 0;
    transfers.length = 0;
    chats.length = 0;
    actorA.wallet = 100;
    actorB.wallet = 10;
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const runningId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: runningId, accept: true, authorityId: "gm" }, users.u2);
    await authority.handleMessage({ type: "tradeOffer", tradeId: runningId, authorityId: "gm", itemIds: [], money: 20 }, users.u1);
    view = last("tradeState").view;
    await authority.handleMessage({ type: "tradeAgree", tradeId: runningId, authorityId: "gm", ready: true, revision: view.revision }, users.u1);
    await authority.handleMessage({ type: "tradeAgree", tradeId: runningId, authorityId: "gm", ready: true, revision: view.revision }, users.u2);
    assert.equal(actorA.wallet, 80, "money only: no transfer step");
    assert.equal(last("tradeClosed").reason, "done");
    timers.length = 0;

    actorA.items.set("rope", { id: "rope", name: "Corde", type: "objet", slots: 1 });
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const raceId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: raceId, accept: true, authorityId: "gm" }, users.u2);
    await authority.handleMessage({ type: "tradeOffer", tradeId: raceId, authorityId: "gm", itemIds: ["rope"], money: 10 }, users.u1);
    view = last("tradeState").view;
    duringTransfer = async () => {
      await authority.handleMessage({ type: "tradeOffer", tradeId: raceId, authorityId: "gm", itemIds: ["rope"], money: 60 }, users.u1);
      await authority.handleMessage({ type: "tradeCancel", tradeId: raceId, authorityId: "gm" }, users.u2);
      authority.onUserDisconnected("u2");
    };
    await authority.handleMessage({ type: "tradeAgree", tradeId: raceId, authorityId: "gm", ready: true, revision: view.revision }, users.u1);
    await authority.handleMessage({ type: "tradeAgree", tradeId: raceId, authorityId: "gm", ready: true, revision: view.revision }, users.u2);
    assert.deepEqual(transfers, ["a>b:rope"]);
    assert.equal(actorA.wallet, 70, "the agreed amount, not the one sent while the items moved");
    assert.equal(actorB.wallet, 40, "30 from the first trade, plus 10");
    assert.equal(sent.filter(message => message.type === "tradeClosed" && message.tradeId === raceId).length, 1);
    assert.equal(last("tradeClosed").reason, "done", "a window closed while the items move: the trade still ends as done");
    assert.equal(chats.length, 2);
    timers.length = 0;

    // The items could not move: no money, no chat message, both are told it failed.
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const failId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: failId, accept: true, authorityId: "gm" }, users.u2);
    await authority.handleMessage({ type: "tradeOffer", tradeId: failId, authorityId: "gm", itemIds: ["rope"], money: 5 }, users.u1);
    view = last("tradeState").view;
    duringTransfer = async () => {
      throw new Error("an item did not move");
    };
    await authority.handleMessage({ type: "tradeAgree", tradeId: failId, authorityId: "gm", ready: true, revision: view.revision }, users.u1);
    await authority.handleMessage({ type: "tradeAgree", tradeId: failId, authorityId: "gm", ready: true, revision: view.revision }, users.u2);
    assert.equal(last("tradeClosed").reason, "failed");
    assert.equal(actorA.wallet, 70, "no money moved");
    assert.equal(chats.length, 2, "no chat message");
    assert.equal(authority.getSessions().length, 0);
    timers.length = 0;

    // A new trade, closed by one player: both are told.
    sent.length = 0;
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.b", toActorUuid: "Actor.a" }, users.u2);
    const secondId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: secondId, accept: true, authorityId: "gm" }, users.u1);
    await authority.handleMessage({ type: "tradeCancel", tradeId: secondId, authorityId: "gm" }, users.u1);
    assert.equal(last("tradeClosed").reason, "cancelled");
    assert.equal(last("tradeClosed").byUserId, "u1");

    // Refused, then no answer in time.
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const refusedId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: refusedId, accept: false, authorityId: "gm" }, users.u2);
    assert.equal(last("tradeNotice").key, "BLOODMAN.Trade.NoticeRefused");
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    await flushTimers();
    assert.equal(last("tradeNotice").key, "BLOODMAN.Trade.NoticeNoAnswer");
    assert.equal(last("tradeClosed").reason, "expired");

    // A player who leaves ends the trade.
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b" }, users.u1);
    const leftId = last("tradeInvite").tradeId;
    timers.length = 0;
    await authority.handleMessage({ type: "tradeAnswer", tradeId: leftId, accept: true, authorityId: "gm" }, users.u2);
    authority.onUserDisconnected("u2");
    assert.equal(last("tradeClosed").reason, "disconnected");
    assert.equal(authority.getSessions().length, 0);

    // A message meant for another GM's client is left to it.
    await authority.handleMessage({ type: "tradeRequest", fromActorUuid: "Actor.a", toActorUuid: "Actor.b", authorityId: "other-gm" }, users.u1);
    assert.equal(authority.getSessions().length, 0);
  }
}

run()
  .then(() => {
    console.log("item-trade.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

import assert from "node:assert/strict";
import {
  SHARED_CHEST_DEFAULT_CAPACITY,
  buildChestChatContent,
  computeChestLoad,
  normalizeChestCapacity,
  normalizeChestMoney
} from "../../src/rules/shared-chest.mjs";
import { createChestAuthority, isChestAuthorityMessage } from "../../src/hooks/chest-authority.mjs";
import { buildChestWindowContext, isChestClientMessage } from "../../src/ui/chest-window.mjs";

const translate = (key, data = {}) => `${key.split(".").pop()}${Object.keys(data).length ? " " + JSON.stringify(data) : ""}`;

async function run() {
  // --- Rules ---
  assert.equal(SHARED_CHEST_DEFAULT_CAPACITY, 20);
  assert.equal(computeChestLoad({ currentSlots: 19, incomingSlots: 1, limit: 20 }).fits, true);
  assert.equal(computeChestLoad({ currentSlots: 20, incomingSlots: 1, limit: 20 }).fits, false, "a full chest takes nothing more");
  assert.equal(computeChestLoad({ currentSlots: 20, incomingSlots: 0, limit: 20 }).fits, true, "an item that takes no room always fits");
  assert.equal(normalizeChestCapacity("25", 20), 25);
  assert.equal(normalizeChestCapacity(" 0 ", 20), 0);
  assert.equal(normalizeChestCapacity("abc", 20), 20, "not a number: the capacity stays");
  assert.equal(normalizeChestCapacity("-3", 12), 12);
  assert.equal(normalizeChestCapacity("2.5", 12), 12);
  assert.equal(normalizeChestCapacity("99999", 12), 9999);
  assert.equal(normalizeChestMoney(50, { giverWallet: 30 }), 30, "no more than the giver has");
  assert.equal(normalizeChestMoney(50, { giverWallet: 80, receiverWallet: 999_980, max: 1_000_000 }), 20, "the wallet stays under its maximum");
  assert.equal(normalizeChestMoney(-5, { giverWallet: 80 }), 0);
  assert.equal(normalizeChestMoney(2.555, { giverWallet: 80 }), 2.56);

  {
    const deposit = buildChestChatContent({
      actorName: "X <b>",
      action: "deposit",
      items: [{ name: "Fusil", children: ["Lunette"] }],
      money: 3.5,
      translate
    });
    assert.ok(deposit.includes("ChatDeposit"), "a deposit says it is a deposit");
    assert.ok(deposit.includes("X &lt;b&gt;"), "names are escaped");
    assert.ok(deposit.includes("Fusil") && deposit.includes("Lunette") && deposit.includes("3.5"));
    assert.ok(deposit.includes("bm-chest-chat"));
    const take = buildChestChatContent({ actorName: "P", action: "take", items: [], money: 0, translate });
    assert.ok(take.includes("ChatTake") && take.includes("ChatNothing"));
  }

  // --- Messages ---
  assert.equal(isChestAuthorityMessage({ type: "chestDeposit" }), true);
  assert.equal(isChestAuthorityMessage({ type: "chestState" }), false);
  assert.equal(isChestClientMessage({ type: "chestState" }), true);
  assert.equal(isChestClientMessage({ type: "chestTake" }), false);

  // --- What the window shows ---
  {
    const context = buildChestWindowContext({
      sessionId: "s1",
      canEditCapacity: true,
      chest: {
        name: "Coffre commun",
        items: [{ id: "a", name: "Fusil", fits: false, children: [{ id: "c", name: "Lunette", fits: true }] }],
        money: 0,
        moneyLabel: "0",
        load: { current: 20, limit: 20 }
      },
      actor: { name: "X", wallet: 4, walletLabel: "4", load: { current: 3, limit: 10, limited: true } }
    }, { translate });
    assert.equal(context.chestFull, true);
    assert.equal(context.bagLabel, "3 / 10");
    assert.equal(context.bagFull, false);
    assert.equal(context.chest.items[0].takeHint, "BagFullHint");
    assert.equal(context.chest.items[0].children[0].takeHint, "TakeHint");
    assert.equal(context.chest.hasMoney, false);
    assert.equal(context.hasWallet, true);
    assert.equal(context.canEditCapacity, true);
  }

  // --- The whole chest, on the GM's client ---
  class FakeCollection extends Map {
    [Symbol.iterator]() {
      return this.values();
    }
  }
  const item = (id, name, extra = {}) => ({ id, name, type: "objet", slots: 1, sort: 0, ...extra });
  const makeActor = (id, type, items, wallet, owner) => ({
    id, uuid: `Actor.${id}`, name: id.toUpperCase(), img: "", type, wallet, owner,
    items: new FakeCollection(items.map(entry => [entry.id, entry]))
  });
  const playerX = makeActor("x", "personnage", [
    item("rope", "Corde", { sort: 1 }),
    item("gun", "Fusil", { type: "arme", sort: 2 }),
    item("scope", "Lunette", { parentId: "gun", sort: 3 }),
    item("implant", "Oeil", { type: "pouvoir", sort: 4 })
  ], 10, "u1");
  const playerP = makeActor("p", "personnage", [], 0, "u2");
  const npc = makeActor("npc", "personnage-non-joueur", [], 0, "");
  const chest = makeActor("chest", "personnage-non-joueur", [
    item("ration", "Ration", { type: "ration", sort: 1 }),
    item("kit", "Trousse", { type: "soin", sort: 2 })
  ], 5, "");
  chest.capacity = 4;
  const actors = { [playerX.uuid]: playerX, [playerP.uuid]: playerP, [npc.uuid]: npc };
  const users = {
    u1: { id: "u1", name: "Joueur 1", isGM: false },
    u2: { id: "u2", name: "Joueur 2", isGM: false },
    gm: { id: "gm", name: "MJ", isGM: true }
  };
  const bagLimits = { x: 10, p: 1 };
  const sent = [];
  const local = [];
  const chats = [];
  const timers = [];
  const questions = [];
  const dismissed = [];
  const capacities = [];
  const countSlots = actor => [...actor.items.values()]
    .filter(entry => !entry.parentId && entry.type !== "pouvoir")
    .reduce((sum, entry) => sum + entry.slots, 0);
  const authority = createChestAuthority({
    getCurrentUserId: () => "gm",
    isPrimaryAuthority: () => true,
    resolveActor: async uuid => actors[uuid] || null,
    getChest: async () => chest,
    emit: message => sent.push(message),
    deliverLocal: message => local.push(message),
    isPlayerCharacter: actor => actor?.type === "personnage",
    userOwnsActor: (actor, user) => actor.owner === user.id,
    askGameMaster: request => new Promise(resolve => questions.push({ request, resolve })),
    dismissQuestion: id => dismissed.push(id),
    isStorableItem: entry => Boolean(entry) && entry.type !== "pouvoir",
    getItemParentId: entry => entry?.parentId || "",
    getChildItems: (actor, parent) => [...actor.items.values()].filter(entry => entry.parentId === parent.id),
    getCarryState: actor => ({ limited: true, currentSlots: countSlots(actor), limit: bagLimits[actor.id] ?? 10 }),
    getChestSlots: box => countSlots(box),
    getChestCapacity: box => box.capacity,
    setChestCapacity: async (box, value) => {
      capacities.push(value);
      box.capacity = value;
    },
    getIncomingSlots: entry => entry.slots,
    getWallet: actor => actor.wallet,
    setWallet: async (actor, value) => {
      actor.wallet = value;
    },
    transferItems: async ({ sourceActor, targetActor, items }) => {
      for (const moved of items) {
        const children = [...sourceActor.items.values()].filter(entry => entry.parentId === moved.id && entry.type !== "pouvoir");
        for (const entry of [moved, ...children]) {
          sourceActor.items.delete(entry.id);
          targetActor.items.set(entry.id, { ...entry, parentId: entry === moved ? "" : entry.parentId });
        }
      }
    },
    createChatMessage: async entry => chats.push(entry),
    setTimer: (callback, delay) => {
      timers.push({ callback, delay });
      return timers.length;
    },
    clearTimer: () => {}
  });
  const last = (type, to, list = sent) => [...list].reverse().find(message => message.type === type && (!to || message.to.includes(to)));
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const ask = async (user, actorUuid) => {
    await authority.handleMessage({ type: "chestRequest", actorUuid }, user);
    await settle();
  };
  const sessionOf = userId => authority.getSessions().find(session => session.userId === userId);
  const move = async (user, payload) => {
    const session = sessionOf(user.id);
    await authority.handleMessage({ sessionId: session?.id, authorityId: "gm", ...payload }, user);
    await settle();
  };

  // Not possible: someone else's character, a NPC.
  await ask(users.u2, playerX.uuid);
  assert.equal(last("chestNotice", "u2").key, "BLOODMAN.Chest.NoticeInvalid");
  await ask(users.u1, npc.uuid);
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeInvalid", "the chest opens from a player's sheet only");
  assert.equal(questions.length, 0);

  // Asked, the GM says no.
  await ask(users.u1, playerX.uuid);
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeAsked");
  assert.equal(questions.length, 1);
  assert.equal(questions[0].request.userName, "Joueur 1");
  assert.equal(questions[0].request.actorName, "X");
  await ask(users.u1, playerX.uuid);
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeAlreadyAsking", "one question at a time");
  questions[0].resolve(false);
  await settle();
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeRefused");
  assert.equal(last("chestClosed", "u1").reason, "refused");

  // No answer in time: the question goes away, a late yes changes nothing.
  timers.length = 0;
  await ask(users.u1, playerX.uuid);
  const expiring = authority.getSessions()[0];
  timers.find(timer => timer.delay === 60_000).callback();
  assert.equal(dismissed.at(-1), expiring.id, "the GM's question goes away");
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeNoAnswer");
  assert.equal(last("chestClosed", "u1").reason, "expired");
  questions.at(-1).resolve(true);
  await settle();
  assert.equal(authority.getSessions().length, 0);

  // The GM says yes: the player sees the chest, not the money of anyone else.
  await ask(users.u1, playerX.uuid);
  questions.at(-1).resolve(true);
  await settle();
  let view = last("chestState", "u1").view;
  assert.equal(view.canEditCapacity, false, "only the GM sets the room of the chest");
  assert.deepEqual(view.chest.items.map(entry => entry.name), ["Ration", "Trousse"]);
  assert.deepEqual(view.chest.load, { current: 2, limit: 4, full: false });
  assert.equal(view.chest.money, 5);
  assert.equal(view.actor.wallet, 10);
  assert.equal(view.actor.uuid, playerX.uuid);
  assert.equal(chats.length, 0, "opening the chest writes nothing in the chat");

  // A second player opens it too.
  await ask(users.u2, playerP.uuid);
  questions.at(-1).resolve(true);
  await settle();
  const before = sent.filter(message => message.type === "chestState" && message.to.includes("u2")).length;

  // Deposit: the rifle goes in with its scope; the implant stays on the character.
  await move(users.u1, { type: "chestDeposit", itemId: "gun" });
  assert.ok(chest.items.has("gun") && chest.items.has("scope"));
  assert.ok(!playerX.items.has("gun"));
  assert.deepEqual(chats.at(-1), { actorName: "X", action: "deposit", items: [{ name: "Fusil", children: ["Lunette"] }] });
  view = last("chestState", "u1").view;
  assert.equal(view.chest.items.find(entry => entry.id === "gun").children[0].name, "Lunette", "the scope is shown under the rifle");
  const after = sent.filter(message => message.type === "chestState" && message.to.includes("u2")).length;
  assert.ok(after > before, "everyone who has the chest open sees the change");

  // Not stored: an implant (a power).
  await move(users.u1, { type: "chestDeposit", itemId: "implant" });
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeNotStorable");
  assert.ok(playerX.items.has("implant"));

  // The chest is full (4 places: ration, kit, rifle, rope).
  await move(users.u1, { type: "chestDeposit", itemId: "rope" });
  assert.ok(chest.items.has("rope"));
  playerX.items.set("rock", item("rock", "Pierre"));
  await move(users.u1, { type: "chestDeposit", itemId: "rock" });
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeChestFull");
  assert.deepEqual(last("chestNotice", "u1").data, { name: "Pierre", after: 5, limit: 4 });
  assert.ok(playerX.items.has("rock"));

  // An item of someone else's bag cannot be dropped by this player.
  playerP.items.set("coin", item("coin", "Médaille"));
  await move(users.u1, { type: "chestDeposit", itemId: "coin" });
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeGone");
  assert.ok(playerP.items.has("coin"));

  // Take: the second player's bag is full (1 place, the medal in it).
  await move(users.u2, { type: "chestTake", itemId: "ration" });
  assert.equal(last("chestNotice", "u2").key, "BLOODMAN.Chest.NoticeBagFull");
  assert.ok(chest.items.has("ration"));
  playerP.items.delete("coin");

  // Both players take the same ration at once: one gets it.
  const chatsBefore = chats.length;
  const s1 = sessionOf("u1").id;
  const s2 = sessionOf("u2").id;
  await Promise.all([
    authority.handleMessage({ type: "chestTake", sessionId: s1, authorityId: "gm", itemId: "ration" }, users.u1),
    authority.handleMessage({ type: "chestTake", sessionId: s2, authorityId: "gm", itemId: "ration" }, users.u2)
  ]);
  await settle();
  assert.ok(playerX.items.has("ration"));
  assert.ok(!playerP.items.has("ration"));
  assert.equal(last("chestNotice", "u2").key, "BLOODMAN.Chest.NoticeGone");
  assert.equal(chats.length, chatsBefore + 1);
  assert.deepEqual(chats.at(-1), { actorName: "X", action: "take", items: [{ name: "Ration", children: [] }] });

  // A player cannot use another player's window.
  await authority.handleMessage({ type: "chestTake", sessionId: s1, authorityId: "gm", itemId: "kit" }, users.u2);
  await settle();
  assert.ok(chest.items.has("kit"));

  // Money in and out.
  await move(users.u1, { type: "chestMoney", direction: "in", amount: 4 });
  assert.equal(playerX.wallet, 6);
  assert.equal(chest.wallet, 9);
  assert.deepEqual(chats.at(-1), { actorName: "X", action: "deposit", items: [], money: 4 });
  await move(users.u1, { type: "chestMoney", direction: "in", amount: 50 });
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeOnlyOnYou");
  assert.equal(playerX.wallet, 0);
  assert.equal(chest.wallet, 15);
  await move(users.u1, { type: "chestMoney", direction: "in", amount: 2 });
  assert.equal(last("chestNotice", "u1").key, "BLOODMAN.Chest.NoticeNoMoneyOnYou");
  await move(users.u2, { type: "chestMoney", direction: "out", amount: 2.5 });
  assert.equal(playerP.wallet, 2.5);
  assert.equal(chest.wallet, 12.5);
  assert.deepEqual(chats.at(-1), { actorName: "P", action: "take", items: [], money: 2.5 });

  // A player cannot change the room of the chest.
  await move(users.u1, { type: "chestCapacity", capacity: "40" });
  assert.deepEqual(capacities, []);

  // The GM opens it from a sheet: no question, the window opens on their own client.
  const questionsBefore = questions.length;
  await ask(users.gm, playerX.uuid);
  assert.equal(questions.length, questionsBefore, "the GM is not asked");
  const gmView = last("chestState", "gm", local).view;
  assert.equal(gmView.canEditCapacity, true);
  assert.equal(gmView.actor.name, "X");
  await move(users.gm, { type: "chestCapacity", capacity: "30" });
  assert.deepEqual(capacities, [30]);
  await move(users.gm, { type: "chestCapacity", capacity: "abc" });
  assert.deepEqual(capacities, [30], "not a number: nothing changes");
  assert.equal(last("chestState", "u1").view.chest.load.limit, 30, "the players see the new room");

  // The GM opens it from another sheet: the window follows the new character.
  await ask(users.gm, playerP.uuid);
  assert.equal(last("chestClosed", "gm", local).reason, "replaced");
  assert.equal(last("chestState", "gm", local).view.actor.name, "P");

  // The chest changed elsewhere (the GM edits it): the windows show it again.
  const statesBefore = sent.filter(message => message.type === "chestState").length;
  timers.length = 0;
  authority.onActorChanged(chest, { isChest: true });
  authority.onActorChanged(chest, { isChest: true });
  assert.equal(timers.filter(timer => timer.delay === 120).length, 1, "several changes, one refresh");
  await timers.find(timer => timer.delay === 120).callback();
  await settle();
  assert.ok(sent.filter(message => message.type === "chestState").length > statesBefore);

  // A message meant for another GM's client is left to it.
  await authority.handleMessage({ type: "chestRequest", actorUuid: playerX.uuid, authorityId: "other-gm" }, users.u1);
  await settle();
  assert.equal(sessionOf("u1").status, "open");

  // Closing, leaving.
  await move(users.u1, { type: "chestClose" });
  assert.equal(last("chestClosed", "u1").reason, "closed");
  assert.equal(sessionOf("u1"), undefined);
  authority.onUserDisconnected("u2");
  assert.equal(last("chestClosed", "u2").reason, "disconnected");
  assert.equal(authority.getSessions().length, 1, "only the GM's window is left");
}

run()
  .then(() => {
    console.log("shared-chest.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

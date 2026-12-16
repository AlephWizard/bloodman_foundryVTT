import assert from "node:assert/strict";
import {
  buildSearchChatContent,
  createSearchSession,
  doesSearchItemFit,
  hasSearchTakes,
  isSearchTakeableItem,
  normalizeSearchMoney,
  planSearchTakeAll,
  recordSearchTake
} from "../../src/rules/item-search.mjs";
import { createSearchAuthority } from "../../src/hooks/search-authority.mjs";
import { buildSearchWindowContext } from "../../src/ui/search-window.mjs";

const translate = (key, data = {}) => `${key.split(".").pop()}${Object.keys(data).length ? " " + JSON.stringify(data) : ""}`;

async function run() {
  // --- Rules ---
  assert.equal(normalizeSearchMoney(50, { targetWallet: 30, searcherWallet: 0 }), 30, "no more than the character has");
  assert.equal(normalizeSearchMoney(50, { targetWallet: 80, searcherWallet: 999_980, max: 1_000_000 }), 20, "the wallet stays under its maximum");
  assert.equal(normalizeSearchMoney(-5, { targetWallet: 80 }), 0);
  assert.equal(doesSearchItemFit({ currentSlots: 9, slots: 1, limit: 10 }), true);
  assert.equal(doesSearchItemFit({ currentSlots: 10, slots: 1, limit: 10 }), false);
  assert.equal(doesSearchItemFit({ currentSlots: 10, slots: 0, limit: 10 }), true, "an item that takes no room always fits");
  assert.equal(doesSearchItemFit({ currentSlots: 50, slots: 3, limit: 10, limited: false }), true);
  assert.deepEqual(
    planSearchTakeAll([{ id: "a", slots: 1 }, { id: "big", slots: 3 }, { id: "b", slots: 1 }], { currentSlots: 7, limit: 10 }),
    { taken: ["a", "b"], left: ["big"], slotsAfter: 9 },
    "a big item is left, the next ones are still taken"
  );
  const recorded = createSearchSession({ id: "s", searcher: { userId: "u1" }, target: { tokenUuid: "T" } });
  assert.equal(hasSearchTakes(recorded), false);
  recordSearchTake(recorded, { items: [{ name: "Fusil", children: ["Lunette"] }], money: 2.5 });
  recordSearchTake(recorded, { money: 1.25 });
  assert.equal(recorded.taken.money, 3.75);
  assert.equal(hasSearchTakes(recorded), true);
  const chat = buildSearchChatContent({ searcherName: "X <b>", targetName: "Garde", items: recorded.taken.items, money: 3.75, translate });
  assert.ok(chat.includes("X &lt;b&gt;"), "names are escaped");
  assert.ok(chat.includes("Fusil") && chat.includes("Lunette") && chat.includes("3.75"));

  // --- What the window shows ---
  {
    const context = buildSearchWindowContext({
      searchId: "s1",
      target: { name: "Garde", items: [{ id: "a", name: "Fusil", fits: false, children: [{ id: "c", name: "Lunette", fits: true }] }], money: 0, moneyLabel: "0" },
      searcher: { load: { current: 10, limit: 10, limited: true } },
      empty: false
    }, { translate });
    assert.equal(context.bagLabel, "10 / 10");
    assert.equal(context.bagFull, true);
    assert.equal(context.target.items[0].takeHint, "BagFullHint");
    assert.equal(context.target.items[0].children[0].takeHint, "TakeHint");
    assert.equal(context.target.hasMoney, false);
  }

  // What a search can take: carried items, not those marked "not taken in a search".
  const isCarriedType = type => ["arme", "objet", "protection", "ration", "soin"].includes(type);
  assert.equal(isSearchTakeableItem({ type: "arme", system: {} }, { isCarriedType }), true);
  assert.equal(isSearchTakeableItem({ type: "arme", system: { searchExcluded: true } }, { isCarriedType }), false, "a bite stays on the creature");
  assert.equal(isSearchTakeableItem({ type: "objet", system: { searchExcluded: "true" } }, { isCarriedType }), false);
  assert.equal(isSearchTakeableItem({ type: "objet", system: { searchExcluded: false } }, { isCarriedType }), true);
  assert.equal(isSearchTakeableItem({ type: "pouvoir", system: {} }, { isCarriedType }), false, "a power is never taken");
  assert.equal(
    isSearchTakeableItem({ type: "objet", system: { link: { originalItemType: "pouvoir" } } }, { isCarriedType }),
    false,
    "an implant (a power put in the equipment) is never taken"
  );
  assert.equal(isSearchTakeableItem({ type: "objet", system: { link: { originalItemType: "aptitude" } } }, { isCarriedType }), false);
  assert.equal(isSearchTakeableItem(null, { isCarriedType }), false);

  // --- The whole search, on the GM's client ---
  // Like Foundry's collections: going through it gives the items themselves.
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
  const searcherA = makeActor("x", "personnage", [item("rope", "Corde")], 5, "u1");
  const searcherB = makeActor("p", "personnage", [], 0, "u2");
  // A guard on the map: its own copy of the items (token), as Foundry keeps them for a NPC.
  const guard = makeActor("guard", "personnage-non-joueur", [
    item("gun", "Fusil", { type: "arme", sort: 1 }),
    item("scope", "Lunette", { parentId: "gun", sort: 2 }),
    item("armor", "Gilet", { type: "protection", sort: 3, slots: 2 }),
    item("ration", "Ration", { type: "ration", sort: 4 }),
    item("power", "Télékinésie", { type: "pouvoir", sort: 5 }),
    item("bite", "Morsure", { type: "arme", sort: 6, system: { searchExcluded: true } })
  ], 40, "");
  guard.uuid = "Scene.s.Token.t1.Actor.guard";
  const actors = { [searcherA.uuid]: searcherA, [searcherB.uuid]: searcherB, [guard.uuid]: guard };
  const tokens = { "Scene.s.Token.t1": guard, "Scene.s.Token.tx": searcherA };
  const users = {
    u1: { id: "u1", name: "Joueur 1", isGM: false },
    u2: { id: "u2", name: "Joueur 2", isGM: false },
    gm: { id: "gm", name: "MJ", isGM: true }
  };
  const limits = { x: 10, p: 10 };
  const sent = [];
  const chats = [];
  const timers = [];
  const questions = [];
  const dismissed = [];
  let transferHook = null;
  const authority = createSearchAuthority({
    getCurrentUserId: () => "gm",
    isPrimaryAuthority: () => true,
    getUser: id => users[id] || null,
    resolveActor: async uuid => actors[uuid] || null,
    resolveTokenActor: async uuid => tokens[uuid] || null,
    emit: message => sent.push(message),
    userOwnsActor: (actor, user) => actor.owner === user.id,
    askGameMaster: request => new Promise(resolve => questions.push({ request, resolve })),
    dismissQuestion: id => dismissed.push(id),
    isTakeableItem: entry => isSearchTakeableItem(entry, { isCarriedType: type => type !== "pouvoir" }),
    getItemParentId: entry => entry?.parentId || "",
    getChildItems: (actor, parent) => [...actor.items.values()].filter(entry => entry.parentId === parent.id),
    getCarryState: actor => ({
      limited: true,
      currentSlots: [...actor.items.values()].filter(entry => !entry.parentId && entry.type !== "pouvoir").reduce((sum, entry) => sum + entry.slots, 0),
      limit: limits[actor.id] ?? 10
    }),
    getIncomingSlots: entry => entry.slots,
    getWallet: actor => actor.wallet,
    setWallet: async (actor, value) => {
      actor.wallet = value;
    },
    transferItems: async ({ sourceActor, targetActor, items }) => {
      if (transferHook) {
        const step = transferHook;
        transferHook = null;
        await step();
      }
      for (const moved of items) {
        const children = [...sourceActor.items.values()].filter(entry => entry.parentId === moved.id);
        for (const entry of [moved, ...children]) {
          sourceActor.items.delete(entry.id);
          targetActor.items.set(entry.id, { ...entry, parentId: entry === moved ? "" : entry.parentId });
        }
      }
    },
    createChatMessage: async summary => chats.push(summary),
    setTimer: (callback, delay) => {
      timers.push({ callback, delay });
      return timers.length;
    },
    clearTimer: () => {}
  });
  const last = (type, to) => [...sent].reverse().find(message => message.type === type && (!to || message.to.includes(to)));
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const ask = async (user, fromActorUuid, tokenUuid = "Scene.s.Token.t1") => {
    await authority.handleMessage({ type: "searchRequest", fromActorUuid, tokenUuid }, user);
    await settle();
  };

  // Not possible: a GM, a character that is not theirs, their own character.
  await ask(users.gm, searcherA.uuid);
  assert.equal(questions.length, 0, "a GM does not search through the menu");
  await ask(users.u2, searcherA.uuid);
  assert.equal(last("searchNotice", "u2").key, "BLOODMAN.Search.NoticeInvalid");
  await ask(users.u1, searcherA.uuid, "Scene.s.Token.tx");
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeInvalid", "nobody searches their own character");

  // Asked, the GM says no.
  await ask(users.u1, searcherA.uuid);
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeAsked");
  assert.equal(questions.length, 1);
  assert.equal(questions[0].request.searcherName, "X");
  assert.equal(questions[0].request.targetName, "GUARD");
  await ask(users.u1, searcherA.uuid);
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeAlreadySearching", "one search at a time");
  questions[0].resolve(false);
  await settle();
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeRefused");
  assert.equal(last("searchClosed", "u1").reason, "refused");
  assert.equal(chats.length, 0, "nothing taken, no chat message");

  // No answer in time: the question goes away.
  timers.length = 0;
  await ask(users.u1, searcherA.uuid);
  const expiring = authority.getSessions()[0];
  timers.find(timer => timer.delay === 60_000).callback();
  assert.deepEqual(dismissed, [expiring.id]);
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeNoAnswer");
  assert.equal(last("searchClosed", "u1").reason, "expired");
  questions.at(-1).resolve(true);
  await settle();
  assert.equal(authority.getSessions().length, 0, "a late yes changes nothing");

  // The GM says yes: the searcher sees what the guard carries.
  timers.length = 0;
  await ask(users.u1, searcherA.uuid);
  const searchA = authority.getSessions()[0].id;
  questions.at(-1).resolve(true);
  await settle();
  let view = last("searchState", "u1").view;
  assert.deepEqual(view.target.items.map(entry => entry.id), ["gun", "armor", "ration"], "the power and the bite are not there, the scope is under the gun");
  assert.deepEqual(view.target.items[0].children.map(entry => entry.id), ["scope"]);
  assert.equal(view.target.money, 40);
  assert.deepEqual(view.searcher.load, { current: 1, limit: 10, limited: true });

  // A second player searches the same guard at the same time.
  await ask(users.u2, searcherB.uuid);
  const searchB = authority.getSessions().find(session => session.searcher.userId === "u2").id;
  questions.at(-1).resolve(true);
  await settle();
  assert.equal(last("searchState", "u2").view.target.items.length, 3);

  // A takes the gun: the scope goes with it, B sees it gone.
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "gun" }, users.u1);
  assert.ok(searcherA.items.has("gun") && searcherA.items.has("scope"));
  assert.equal(guard.items.has("gun"), false);
  assert.deepEqual(last("searchState", "u2").view.target.items.map(entry => entry.id), ["armor", "ration"]);
  // B asks for the gun too late: told it is gone.
  await authority.handleMessage({ type: "searchTake", searchId: searchB, authorityId: "gm", itemId: "gun" }, users.u2);
  assert.equal(last("searchNotice", "u2").key, "BLOODMAN.Search.NoticeGone");
  // B cannot use A's search.
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "ration" }, users.u2);
  assert.ok(guard.items.has("ration"));
  // The power cannot be taken, even asked by its id.
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "power" }, users.u1);
  assert.ok(guard.items.has("power"));
  // Nor the bite, marked "not taken in a search".
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "bite" }, users.u1);
  assert.ok(guard.items.has("bite"));
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeGone");

  // A full bag: the vest does not fit.
  limits.x = 3;
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "armor" }, users.u1);
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeBagFull");
  assert.ok(guard.items.has("armor"));

  // Part of the money.
  await authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", money: 15 }, users.u1);
  assert.equal(guard.wallet, 25);
  assert.equal(searcherA.wallet, 20);

  // Two takes at the same time on the same body: one after the other, never the same item twice.
  await Promise.all([
    authority.handleMessage({ type: "searchTake", searchId: searchA, authorityId: "gm", itemId: "ration" }, users.u1),
    authority.handleMessage({ type: "searchTake", searchId: searchB, authorityId: "gm", itemId: "ration" }, users.u2)
  ]);
  assert.ok(searcherA.items.has("ration"));
  assert.equal(searcherB.items.has("ration"), false);
  assert.equal(last("searchNotice", "u2").key, "BLOODMAN.Search.NoticeGone");

  // A closes: the chat tells what A took.
  await authority.handleMessage({ type: "searchClose", searchId: searchA, authorityId: "gm" }, users.u1);
  assert.equal(last("searchClosed", "u1").reason, "closed");
  await settle();
  assert.equal(chats.length, 1);
  assert.equal(chats[0].searcherName, "X");
  assert.deepEqual(chats[0].items.map(entry => entry.name), ["Fusil", "Ration"]);
  assert.deepEqual(chats[0].items[0].children, ["Lunette"]);
  assert.equal(chats[0].money, 15);

  // B takes everything left: the vest (room enough) and all the money.
  await authority.handleMessage({ type: "searchTake", searchId: searchB, authorityId: "gm", all: true }, users.u2);
  assert.ok(searcherB.items.has("armor"));
  assert.equal(searcherB.wallet, 25);
  assert.equal(guard.wallet, 0);
  view = last("searchState", "u2").view;
  assert.equal(view.empty, true, "nothing left but the power and the bite, which cannot be taken");
  assert.ok(guard.items.has("bite"), "taking everything leaves the bite");

  // B leaves the game while an item moves: the move ends, then the search closes and the chat tells it.
  guard.items.set("knife", item("knife", "Couteau", { type: "arme" }));
  transferHook = async () => {
    authority.onUserDisconnected("u2");
    assert.equal(authority.getSessions().length, 1, "still open while the item moves");
  };
  await authority.handleMessage({ type: "searchTake", searchId: searchB, authorityId: "gm", itemId: "knife" }, users.u2);
  assert.ok(searcherB.items.has("knife"));
  assert.equal(last("searchClosed", "u2").reason, "disconnected");
  await settle();
  assert.deepEqual(chats[1].items.map(entry => entry.name), ["Gilet", "Couteau"]);
  assert.equal(chats[1].money, 25);

  // "Take everything" with a small bag: what does not fit stays.
  guard.items.set("crate", item("crate", "Caisse", { slots: 4 }));
  guard.items.set("bandage", item("bandage", "Bandage", { type: "soin" }));
  limits.x = 20;
  await ask(users.u1, searcherA.uuid);
  const searchC = authority.getSessions()[0].id;
  questions.at(-1).resolve(true);
  await settle();
  limits.x = searcherA.items.size + 1; // room for one more small item
  await authority.handleMessage({ type: "searchTake", searchId: searchC, authorityId: "gm", all: true }, users.u1);
  assert.equal(last("searchNotice", "u1").key, "BLOODMAN.Search.NoticeBagFullLeft");
  assert.ok(searcherA.items.has("bandage"));
  assert.ok(guard.items.has("crate"));

  // The token is removed from the map: the search ends.
  authority.onTokenDeleted("Scene.s.Token.t1");
  assert.equal(last("searchClosed", "u1").reason, "gone");
  assert.equal(authority.getSessions().length, 0);

  // A message meant for another GM's client is left to it.
  await authority.handleMessage({ type: "searchRequest", fromActorUuid: searcherA.uuid, tokenUuid: "Scene.s.Token.t1", authorityId: "other-gm" }, users.u1);
  await settle();
  assert.equal(authority.getSessions().length, 0);
}

run()
  .then(() => {
    console.log("item-search.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

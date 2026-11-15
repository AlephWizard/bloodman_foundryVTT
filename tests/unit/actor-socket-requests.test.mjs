import assert from "node:assert/strict";
import { buildActorSocketRequestHandlers } from "../../src/hooks/actor-socket-requests.mjs";

async function run() {
  const previousGame = globalThis.game;
  const player = { id: "player", role: 1 };
  const trusted = { id: "trusted", role: 2 };
  const gm = { id: "gm", role: 4, isGM: true };
  const calls = [];
  const makeActor = (id, ownerId) => ({
    id, uuid: `Actor.${id}`, type: "personnage",
    system: { resources: { pv: { current: 3, max: 10 }, pp: { current: 8, max: 8 } }, characteristics: { PHY: { base: 50, xp: [true, true, true] } } },
    items: new Map(),
    testUserPermission: user => user.id === ownerId,
    update: async function (data, options) {
      calls.push({ actorId: id, data, options });
      if (Object.hasOwn(data, "system.resources.pv.current")) this.system.resources.pv.current = data["system.resources.pv.current"];
    },
    deleteEmbeddedDocuments: async (_type, ids) => calls.push({ deletedFrom: id, ids }),
    updateEmbeddedDocuments: async (_type, updates) => calls.push({ reordered: id, updates })
  });
  const own = makeActor("own", "player");
  const other = makeActor("other", "trusted");
  own.items.set("own-item", { id: "own-item" });
  other.items.set("other-item", { id: "other-item" });
  const transfers = [];
  globalThis.game = { user: gm, users: new Map([player, trusted, gm].map(user => [user.id, user])), actors: new Map([own, other].map(actor => [actor.id, actor])) };
  const context = user => ({ senderId: user.id, requester: user });
  let sanitizerOptions;
  const handlers = buildActorSocketRequestHandlers({
    canUserRoleEditCharacteristics: role => role >= 2,
    vitalResourcePaths: new Set(["system.resources.pv.current"]),
    resolveActorForVitalResourceUpdate: async data => game.actors.get(data.actorId),
    resolveActorForSheetRequest: async data => game.actors.get(data.actorId),
    normalizeVitalResourceValue: ({ value, pvMax }) => Math.max(0, Math.min(Number(value), Number(pvMax))),
    sanitizeActorUpdateForRole: (data, _role, options) => { sanitizerOptions = options; return data; },
    hasActorUpdatePayload: data => Object.keys(data).length > 0,
    getActorById: id => game.actors.get(id),
    applyActorItemTransfer: async payload => transfers.push(payload),
    getHealingRollMaximum: () => 6
  });
  try {
    // Payload identity and ownership on the receiving GM's client do not grant
    // the authenticated player access to another character.
    await handlers.handleDeleteItemRequest({ actorId: "other", itemId: "other-item", requesterId: "gm" }, context(player));
    await handlers.handleActorSheetUpdateRequest({ actorId: "other", requesterId: "gm", updateData: { name: "forged" } }, context(player));
    await handlers.handleVitalResourceUpdateRequest({ actorId: "other", requesterId: "trusted", path: "system.resources.pv.current", value: 10 }, context(player));
    await handlers.handleDeleteItemRequest({ actorId: "own", itemId: "own-item", requesterId: "player" });
    await handlers.handleDeleteItemRequest({ actorId: "own", itemId: "own-item" }, { senderId: "player", requester: gm });
    assert.deepEqual(calls, []);

    for (const user of [player, trusted]) {
      const actorId = user === player ? "own" : "other";
      for (const updateData of [
        { "system.equipment.carriedItemsMax": 999 },
        { system: { equipment: { carriedItemsMax: 999 } } },
        { "system.equipment.-=carriedItemsMax": null },
        { "system.equipment": null },
        { "system.-=equipment": null }
      ]) {
        await handlers.handleActorSheetUpdateRequest({ actorId, updateData }, context(user));
      }
    }
    assert.deepEqual(calls, [], "Only a GM may relay a change to the carrying limit, including nested and deletion forms");

    await handlers.handleDeleteItemRequest({ actorId: "own", itemId: "own-item" }, context(player));
    assert.deepEqual(calls.pop(), { deletedFrom: "own", ids: ["own-item"] });
    await handlers.handleVitalResourceUpdateRequest({ actorId: "other", path: "system.resources.pv.current", value: 80 }, context(trusted));
    assert.equal(calls.pop().data["system.resources.pv.current"], 10);

    await handlers.handleActorSheetUpdateRequest({ actorId: "own", updateData: {
      name: "Allowed", ownership: { default: 3 }, "flags.core.sheetClass": "forged",
      "system.characteristics.PHY.base": 95, "system.resources.pv.max": 999,
      "system.resources.pp.current": 6
    }, options: { allowCharacteristicBase: true, allowVitalResourceUpdate: false, allowAmmoUpdate: true } }, context(player));
    const update = calls.pop();
    assert.deepEqual(update.data, { name: "Allowed", "system.resources.pp.current": 6 });
    assert.equal(sanitizerOptions.allowCharacteristicBase, false);
    assert.equal(sanitizerOptions.allowVitalResourceUpdate, true);
    assert.equal(sanitizerOptions.allowAmmoUpdate, false);

    await handlers.handleActorSheetUpdateRequest({ actorId: "own", updateData: {
      "system.characteristics.PHY.base": 51, "system.characteristics.PHY.xp": [false, false, false]
    } }, context(player));
    assert.equal(calls.pop().data["system.characteristics.PHY.base"], 51);

    await handlers.handleReorderActorItemsRequest({ actorId: "other", updates: [{ _id: "other-item", sort: 7 }] }, context(player));
    assert.deepEqual(calls, []);
    own.items.get("own-item").sort = 3;
    await handlers.handleReorderActorItemsRequest({ actorId: "own", updates: [{ _id: "own-item", sort: "7.8" }, { _id: "missing", sort: 99 }] }, context(player));
    assert.deepEqual(calls.pop().updates, [{ _id: "own-item", sort: 7 }]);

    // Visibility alone is insufficient to remove equipment from its source.
    await handlers.handleActorItemTransferRequest({ targetActorId: "own", entries: [{ sourceActorId: "other", itemId: "other-item" }] }, context(player));
    assert.equal(transfers.length, 0);
    const secondOwn = makeActor("second-own", "player");
    game.actors.set(secondOwn.id, secondOwn);
    await handlers.handleActorItemTransferRequest({ targetActorId: "second-own", entries: [{ sourceActorId: "own", itemId: "own-item" }] }, context(player));
    assert.equal(transfers.length, 1);

    // Healing a non-owned target requires a real healing item on an owned source.
    other.system.resources.pv.current = 3;
    own.items.set("heal", { id: "heal", type: "soin", system: { healDie: "1d6" } });
    const heal = { requestId: "heal-1", sourceActorId: "own", targetActorId: "other", itemId: "heal", amount: 4 };
    await Promise.all([handlers.handleHealActorRequest(heal, context(player)), handlers.handleHealActorRequest(heal, context(player))]);
    assert.equal(other.system.resources.pv.current, 7);
    assert.equal(calls.length, 1, "Concurrent duplicate heal is applied once");
    calls.length = 0;
    await handlers.handleHealActorRequest({ ...heal, requestId: "over", amount: 999 }, context(player));
    await handlers.handleHealActorRequest({ ...heal, requestId: "foreign", sourceActorId: "other" }, context(player));
    await handlers.handleHealActorRequest({ ...heal, requestId: "missing", itemId: "missing" }, context(player));
    assert.deepEqual(calls, []);

    own.items.set("linked-power", { id: "linked-power", type: "objet", system: { link: { parentItemId: "parent", originalItemType: "pouvoir" }, healEnabled: true, healDie: "1d6" } });
    await handlers.handleHealActorRequest({ ...heal, requestId: "linked", itemId: "linked-power", amount: 6 }, context(player));
    assert.equal(other.system.resources.pv.current, 10, "Linked healing power works and clamps to target maximum");
  } finally {
    globalThis.game = previousGame;
  }
}

run().then(() => console.log("actor-socket-requests.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

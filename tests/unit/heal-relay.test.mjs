import assert from "node:assert/strict";
import { doHealRoll } from "../../src/dice/roll-helpers.mjs";

async function run() {
  const previous = { game: globalThis.game, foundry: globalThis.foundry, ChatMessage: globalThis.ChatMessage, ui: globalThis.ui, CONST: globalThis.CONST };
  const emitted = [];
  const messages = [];
  const warnings = [];
  const gm = { id: "gm", active: true, isGM: true, role: 4 };
  const player = { id: "player", active: true, isGM: false, role: 1, targets: new Set() };
  class FixedRoll {
    total = 4;
    async evaluate() { return this; }
    toMessage(data) { messages.push(data); }
  }
  globalThis.game = { user: player, users: [player, gm], socket: { emit: (channel, payload) => emitted.push({ channel, payload }) } };
  globalThis.foundry = { dice: { Roll: FixedRoll }, utils: { randomID: () => "heal-request", flattenObject: data => data } };
  globalThis.ChatMessage = { getSpeaker: ({ actor }) => ({ actor: actor.id }) };
  globalThis.ui = { notifications: { warn: message => warnings.push(message) } };
  globalThis.CONST = { USER_ROLES: { ASSISTANT: 3 } };
  const source = { id: "healer", uuid: "Actor.healer", type: "personnage", isOwner: true };
  const item = { id: "heal-item", type: "soin", system: { healDie: "d6" } };
  const target = { id: "target", uuid: "Actor.target", name: "Target", isOwner: false, system: { resources: { pv: { current: 3, max: 10 } } }, update: async () => { throw new Error("Must relay non-owned target"); } };
  try {
    assert.ok(await doHealRoll(source, item, { targetActor: target }));
    assert.deepEqual(emitted, [{ channel: "system.bloodman", payload: {
      type: "healActor", requestId: "heal-request", sourceActorId: "healer", sourceActorUuid: "Actor.healer",
      itemId: "heal-item", targetActorId: "target", targetActorUuid: "Actor.target", amount: 4
    } }]);
    assert.equal(messages.length, 1);
    gm.active = false;
    assert.equal(await doHealRoll(source, item, { targetActor: target }), null);
    assert.equal(emitted.length, 1, "No request accepted without an active privileged operator");
    assert.equal(messages.length, 1, "Unavailable relay does not announce a successful heal");
    assert.equal(warnings.length, 1);

    let updated;
    target.isOwner = true;
    target.update = async data => { updated = data; };
    await doHealRoll(source, item, { targetActor: target });
    assert.deepEqual(updated, { "system.resources.pv.current": 7 }, "Owned target preserves direct heal path");
  } finally {
    Object.assign(globalThis, previous);
  }
}

run().then(() => console.log("heal-relay.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

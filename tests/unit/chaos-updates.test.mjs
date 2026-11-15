import assert from "node:assert/strict";
import { applyChaosDelta } from "../../src/rules/chaos-updates.mjs";
import { buildSystemSocketHooks } from "../../src/hooks/system-socket.mjs";
import { buildChatMessageRoutingHooks } from "../../src/hooks/chat-message-routing.mjs";

async function run() {
  const previous = { game: globalThis.game, handler: globalThis.__bmDamageSocketHandler, ready: globalThis.__bmDamageSocketReady };
  try {
    const gm = { id: "gm", isGM: true, role: 4, active: true }, player = { id: "player", role: 1, active: true };
    globalThis.game = { user: gm, users: new Map([[gm.id, gm], [player.id, player]]),
      actors: new Map([["owned", { id: "owned", type: "personnage", testUserPermission: user => user === player }]]) };
    let value = 9;
    const writes = [], processed = new Set();
    const callbacks = {
      isCurrentUserPrimaryPrivilegedOperator: () => true,
      getChaosValue: () => value,
      setChaosValue: async next => { await new Promise(resolve => setTimeout(resolve, 5)); value = Math.max(0, next); writes.push(value); },
      wasChaosRequestProcessed: id => processed.has(id), rememberChaosRequest: id => processed.add(id)
    };
    let receive;
    buildSystemSocketHooks({ ...callbacks, systemSocket: "system.bloodman", hasSocket: () => true,
      socketOn: (_channel, handler) => { receive = handler; return true; }, socketOff() {}
    }).registerDamageSocketHandlers();
    const chat = buildChatMessageRoutingHooks(callbacks);
    const payload = id => ({ type: "adjustChaosDice", operation: "playerReroll", actorId: "owned", delta: 1, requestId: id });
    await Promise.all([
      receive(payload("one"), player.id),
      chat.onCreateChatMessage({ flags: { bloodman: { chaosDeltaRequest: payload("two") } } }, {}, player.id),
      receive(payload("three"), player.id),
      chat.onCreateChatMessage({ flags: { bloodman: { chaosDeltaRequest: payload("one") } } }, {}, player.id),
      applyChaosDelta({ getValue: callbacks.getChaosValue, setValue: callbacks.setChaosValue }, -1)
    ]);
    assert.equal(value, 11, "Three different gains and a local GM decrement are all applied; the fallback duplicate is ignored");
    assert.equal(writes.length, 4);
    await assert.rejects(applyChaosDelta({ getValue: () => value, setValue: async () => { throw new Error("write failed"); } }, 1));
    await applyChaosDelta({ getValue: callbacks.getChaosValue, setValue: callbacks.setChaosValue }, 1);
    assert.equal(value, 12, "A failed write does not block later updates");
  } finally { globalThis.game = previous.game; globalThis.__bmDamageSocketHandler = previous.handler; globalThis.__bmDamageSocketReady = previous.ready; }
}
run().then(() => console.log("chaos-updates.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

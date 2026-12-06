import assert from "node:assert/strict";
import { buildSystemSocketHooks } from "../../src/hooks/system-socket.mjs";

async function run() {
  const gm = { id: "gm", role: 4, isGM: true };
  const actor = { id: "attacker", name: "Attacker", items: new Map([["power", { type: "pouvoir" }]]) };
  globalThis.game = { users: new Map([[gm.id, gm]]), actors: new Map([[actor.id, actor]]) };
  const previousHandler = () => {};
  globalThis.__bmDamageSocketHandler = previousHandler;
  globalThis.__bmDamageSocketReady = false;

  const calls = [];
  let privileged = true;
  let currentChaos = 10;
  const remembered = new Set();
  let registeredHandler = null;
  const errors = [];

  const hooks = buildSystemSocketHooks({
    systemSocket: "system.bloodman",
    hasSocket: () => true,
    socketOn: (_channel, handler) => {
      registeredHandler = handler;
      calls.push("socket:on");
      return true;
    },
    socketOff: (_channel, handler) => {
      if (handler === previousHandler) calls.push("socket:off-prev");
    },
    isCurrentUserPrimaryPrivilegedOperator: () => privileged,
    handleDamageConfigPopupMessage: async () => calls.push("msg:damage-config"),
    handleDamageSplitPopupMessage: async () => calls.push("msg:damage-split"),
    handlePowerUsePopupMessage: async () => calls.push("msg:power-popup"),
    handleDamageAppliedMessage: async () => calls.push("msg:damage-applied"),
    handleDamageRerollRequest: async () => calls.push("msg:reroll"),
    handleVitalResourceUpdateRequest: async () => calls.push("msg:vital"),
    handleActorSheetUpdateRequest: async () => calls.push("msg:sheet"),
    handleDeleteItemRequest: async () => calls.push("msg:delete-item"),
    handleReorderActorItemsRequest: async () => calls.push("msg:reorder-item"),
    handleActorItemTransferRequest: async () => calls.push("msg:transfer-item"),
    handleConsumeCombatActionMarkerRequest: async () => calls.push("msg:consume-action-marker"),
    handleTokenHitSourceMessage: data => calls.push(`msg:hit-source:${data.x}`),
    wasChaosRequestProcessed: id => remembered.has(id),
    rememberChaosRequest: id => {
      remembered.add(id);
      calls.push(`chaos:remember:${id}`);
    },
    setChaosValue: async value => {
      currentChaos = value;
      calls.push(`chaos:set:${value}`);
    },
    getChaosValue: () => currentChaos,
    handleIncomingDamageRequest: async data => {
      if (data?.fail) throw new Error("damage failed");
      calls.push("msg:apply-damage");
    },
    logError: (message, context) => errors.push([message, context.type, context.error.message])
  });

  hooks.registerDamageSocketHandlers();
  assert.deepEqual(calls.slice(0, 2), ["socket:off-prev", "socket:on"]);
  assert.equal(typeof registeredHandler, "function");
  assert.equal(globalThis.__bmDamageSocketReady, true);

  const deliver = data => registeredHandler({ actorId: "attacker", attackerId: "attacker", itemId: "power", ...data }, "gm");
  await deliver({ type: "damageConfigPopup" });
  await deliver({ type: "damageSplitPopup" });
  await deliver({ type: "powerUsePopup" });
  await deliver({ type: "damageApplied" });
  await deliver({ type: "rerollDamage" });
  await deliver({ type: "updateVitalResources" });
  await deliver({ type: "updateActorSheetData" });
  await deliver({ type: "deleteActorItem" });
  await deliver({ type: "reorderActorItems" });
  await deliver({ type: "transferActorItem" });
  await deliver({ type: "consumeCombatActionMarker" });
  await deliver({ type: "tokenHitSource", targetTokenUuid: "Scene.s.Token.t", x: 10, y: 20 });
  await deliver({ type: "adjustChaosDice", delta: 3, requestId: "r1" });
  await deliver({ type: "adjustChaosDice", delta: 3, requestId: "r1" });
  await deliver({ type: "applyDamage" });
  await deliver({ type: "applyDamage", fail: true });
  assert.deepEqual(errors, [["socket message handling failed", "applyDamage", "damage failed"]]);
  assert.equal(currentChaos, 13);

  privileged = false;
  await deliver({ type: "tokenHitSource", targetTokenUuid: "Scene.s.Token.t", x: 30, y: 20 });
  await deliver({ type: "rerollDamage" });
  await deliver({ type: "updateVitalResources" });
  await deliver({ type: "consumeCombatActionMarker" });
  await deliver({ type: "applyDamage" });
  await deliver({ type: "adjustChaosDice", delta: 2, requestId: "r2" });
  assert.equal(currentChaos, 13);

  assert.deepEqual(calls, [
    "socket:off-prev",
    "socket:on",
    "msg:damage-config",
    "msg:damage-split",
    "msg:power-popup",
    "msg:damage-applied",
    "msg:reroll",
    "msg:vital",
    "msg:sheet",
    "msg:delete-item",
    "msg:reorder-item",
    "msg:transfer-item",
    "msg:consume-action-marker",
    "msg:hit-source:10",
    "chaos:remember:r1",
    "chaos:set:13",
    "msg:apply-damage",
    "msg:hit-source:30"
  ]);
}

run()
  .then(() => {
    console.log("system-socket.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

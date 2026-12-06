import assert from "node:assert/strict";
import { authorizeSystemRequest, getRequestUser, getHealingRequestMaximum } from "../../src/hooks/request-security.mjs";
import { buildSystemSocketHooks } from "../../src/hooks/system-socket.mjs";
import { buildActorSocketRequestHandlers } from "../../src/hooks/actor-socket-requests.mjs";
import { buildChatMessageRoutingHooks } from "../../src/hooks/chat-message-routing.mjs";
import { buildDamageConfigPopupHooks } from "../../src/hooks/damage-config-popup.mjs";
import { buildDamageSplitPopupHooks } from "../../src/hooks/damage-split-popup.mjs";

async function run() {
  const previous = { game: globalThis.game, fromUuid: globalThis.fromUuid, handler: globalThis.__bmDamageSocketHandler };
  const player = { id: "player", role: 1, active: true };
  const otherUser = { id: "other", role: 1, active: true };
  const gm = { id: "gm", role: 4, isGM: true, active: true };
  const mutations = [];
  const owned = { id: "own", name: "Own", type: "personnage", documentName: "Actor", testUserPermission: user => user.id === player.id, items: new Map([["power", { type: "pouvoir" }]]) };
  const target = { id: "target", name: "Target", type: "personnage", documentName: "Actor", testUserPermission: user => user.id === otherUser.id, items: new Map([["item", { id: "item" }]]), deleteEmbeddedDocuments: async () => mutations.push("delete"), update: async () => mutations.push("update") };
  globalThis.game = { user: gm, users: new Map([player, otherUser, gm].map(user => [user.id, user])), actors: new Map([owned, target].map(actor => [actor.id, actor])) };
  globalThis.fromUuid = async uuid => game.actors.get(String(uuid).split(".").at(-1));
  try {
    assert.equal(getHealingRequestMaximum("/r 1d8+2"), 10);
    assert.equal(getHealingRequestMaximum("20-d6"), 19);
    assert.equal(getHealingRequestMaximum("2d6+1d4-2"), 14);
    assert.equal(getHealingRequestMaximum("1d6x"), Infinity);
    assert.equal(Number.isNaN(getHealingRequestMaximum("not a roll")), true);
    const attack = { type: "applyDamage", attackerId: "own", actorId: "target", damage: 3, attackerUserId: "gm" };
    assert.equal(await authorizeSystemRequest(attack, ""), null);
    assert.equal(await authorizeSystemRequest(attack, "unknown"), null);
    assert.equal(getRequestUser({ senderId: "player", requester: gm }), null);
    assert.equal(await authorizeSystemRequest({ ...attack, attackerId: "target" }, "player"), null);
    const synthetic = { ...owned, uuid: "Scene.scene.Token.token.Actor.own", testUserPermission: user => user.id === otherUser.id };
    globalThis.fromUuid = async uuid => uuid === synthetic.uuid ? synthetic : game.actors.get(String(uuid).split(".").at(-1));
    assert.ok(await authorizeSystemRequest({ ...attack, attackerUuid: synthetic.uuid }, "other"), "Synthetic source ownership is checked on actual token actor");
    assert.equal(await authorizeSystemRequest({ ...attack, attackerUuid: synthetic.uuid }, "player"), null, "Base actor ownership cannot replace synthetic source ownership");
    assert.ok(await authorizeSystemRequest({ type: "damageConfigPopup", actorId: "own", actorUuid: synthetic.uuid }, "other"));
    const authorized = await authorizeSystemRequest(attack, "player");
    assert.equal(authorized.data.attackerUserId, "player", "Payload cannot impersonate GM");
    assert.equal(authorized.data.actorId, "target", "An owned attacker can damage a non-owned target");
    assert.equal(await authorizeSystemRequest({ type: "damageApplied", attackerUserId: "other" }, "player"), null);
    assert.equal((await authorizeSystemRequest({ type: "damageApplied", attackerUserId: "player" }, "gm")).data.attackerUserId, "player", "GM confirmation retains intended recipient");
    assert.equal(await authorizeSystemRequest({ type: "damageConfigPopup", actorId: "target", requesterUserId: "gm" }, "player"), null);
    assert.ok(await authorizeSystemRequest({ type: "tokenDamageAbsorbed", actorUuid: "Actor.target" }, "gm"), "The GM announces a 0 on any token");
    assert.ok(await authorizeSystemRequest({ type: "tokenDamageAbsorbed", actorUuid: "Actor.target" }, "other"), "The owner of the target announces its 0");
    assert.equal(await authorizeSystemRequest({ type: "tokenDamageAbsorbed", actorUuid: "Actor.target" }, "player"), null, "Nobody else can announce a 0");
    const hitSource = { type: "tokenHitSource", targetTokenUuid: "Scene.s.Token.t", sourceActorUuid: "Actor.own", x: 120, y: 80 };
    assert.ok(await authorizeSystemRequest(hitSource, "player"), "The owner of the attacker says where the blow comes from");
    assert.ok(await authorizeSystemRequest({ ...hitSource, sourceActorUuid: "Actor.target" }, "gm"), "The GM too, for any attacker");
    assert.equal(await authorizeSystemRequest({ ...hitSource, sourceActorUuid: "Actor.target" }, "player"), null, "Not for somebody else's attacker");
    assert.equal(await authorizeSystemRequest({ ...hitSource, x: "far" }, "gm"), null, "Only a real point of the scene");
    assert.equal(await authorizeSystemRequest({ ...hitSource, targetTokenUuid: "" }, "gm"), null, "Only for a real token");
    assert.equal((await authorizeSystemRequest({ type: "powerUsePopup", actorId: "own", itemId: "power", requesterUserId: "gm" }, "player")).data.requesterUserId, "player");
    const ownPopup = await authorizeSystemRequest({ type: "damageConfigPopup", actorId: "own", requestId: "shared", eventId: "event" }, "player");
    const otherPopup = await authorizeSystemRequest({ type: "damageConfigPopup", actorId: "target", requestId: "shared", eventId: "event" }, "other");
    assert.notEqual(ownPopup.data.requestId, otherPopup.data.requestId, "Popup ids cannot target another sender's dialog");
    assert.notEqual(ownPopup.data.eventId, otherPopup.data.eventId);
    for (const [type, build, method] of [
      ["damageConfigPopup", buildDamageConfigPopupHooks, "handleDamageConfigPopupMessage"],
      ["damageSplitPopup", buildDamageSplitPopupHooks, "handleDamageSplitPopupMessage"]
    ]) {
      let closed = 0;
      const popup = build({ getCurrentUser: () => gm, createDialog: () => ({ render: () => {}, close: () => { closed += 1; } }) });
      const open = await authorizeSystemRequest({ type, actorId: "own", requestId: "popup", action: "open" }, "player");
      await popup[method](open.data);
      const foreignClose = await authorizeSystemRequest({ type, actorId: "target", requestId: "popup", action: "close" }, "other");
      await popup[method](foreignClose.data);
      assert.equal(closed, 0, "Foreign sender cannot close an observer popup");
      const close = await authorizeSystemRequest({ type, actorId: "own", requestId: "popup", action: "close" }, "player");
      await popup[method](close.data);
      assert.equal(closed, 1, "Owner's close retains its normalized popup id");
    }

    const chaos = { type: "adjustChaosDice", operation: "playerReroll", actorId: "own", delta: 1 };
    assert.ok(await authorizeSystemRequest(chaos, "player"));
    assert.equal(await authorizeSystemRequest({ ...chaos, delta: -30 }, "player"), null);
    assert.equal(await authorizeSystemRequest({ ...chaos, delta: 50 }, "player"), null);
    assert.equal(await authorizeSystemRequest({ ...chaos, actorId: "target" }, "player"), null);
    assert.ok(await authorizeSystemRequest({ type: "adjustChaosDice", delta: -30 }, "gm"));

    const actors = buildActorSocketRequestHandlers({ resolveActorForSheetRequest: async data => game.actors.get(data.actorId) });
    let socketHandler;
    let combatContext;
    const socket = buildSystemSocketHooks({
      systemSocket: "system.bloodman", hasSocket: () => true,
      socketOn: (_channel, handler) => { socketHandler = handler; return true; }, socketOff: () => {},
      isCurrentUserPrimaryPrivilegedOperator: () => true,
      handleDeleteItemRequest: actors.handleDeleteItemRequest,
      handleActorSheetUpdateRequest: actors.handleActorSheetUpdateRequest,
      handleConsumeCombatActionMarkerRequest: async (_data, context) => { combatContext = context; },
      handleIncomingDamageRequest: async data => mutations.push(`damage:${data.attackerUserId}`)
    });
    socket.registerDamageSocketHandlers();
    await socketHandler({ type: "deleteActorItem", requesterId: "gm", actorId: "target", itemId: "item" }, "player");
    await socketHandler({ type: "updateActorSheetData", requesterId: "gm", actorId: "target", updateData: { name: "Forged" } }, "player");
    assert.deepEqual(mutations, [], "Original unauthorized actor mutation reproduction is blocked");
    await socketHandler(attack, "player");
    assert.deepEqual(mutations, ["damage:player"]);
    await socketHandler({ type: "consumeCombatActionMarker", requesterId: "gm" }, "player");
    assert.equal(combatContext.requester, player);
    assert.equal(combatContext.senderId, "player");

    const chat = buildChatMessageRoutingHooks({ isCurrentUserPrimaryPrivilegedOperator: () => true, handleIncomingDamageRequest: async data => mutations.push(`chat:${data.attackerUserId}`) });
    const relay = { author: gm, flags: { bloodman: { damageRequest: { ...attack, attackerId: "target" } } } };
    await chat.onCreateChatMessage(relay, {}, "player");
    assert.deepEqual(mutations, ["damage:player"], "Chat author/payload cannot replace authenticated hook userId");
    relay.flags.bloodman.damageRequest = attack;
    await chat.onCreateChatMessage(relay, {}, "player");
    assert.deepEqual(mutations, ["damage:player", "chat:player"]);
    await chat.onCreateChatMessage(relay);
    assert.equal(mutations.length, 2, "Relay without authenticated hook userId is ignored");
  } finally {
    globalThis.game = previous.game;
    globalThis.fromUuid = previous.fromUuid;
    globalThis.__bmDamageSocketHandler = previous.handler;
  }
}

run().then(() => console.log("request-security.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

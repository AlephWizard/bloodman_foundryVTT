import assert from "node:assert/strict";
import { buildDamageRerollHooks } from "../../src/hooks/damage-reroll.mjs";
import { buildDamageRequestHooks } from "../../src/hooks/damage-request.mjs";
import { buildDamageAppliedMessageHelpers } from "../../src/hooks/damage-applied-message.mjs";
import { buildDamageRerollUtils } from "../../src/rules/damage-reroll-utils.mjs";
import { rememberAppliedDamage } from "../../src/rules/damage-reroll-application.mjs";
import { createDamageActor, createDamageToken, damageTarget, hpOf } from "../fixtures/damage-documents.mjs";

async function withGameContext(game, callback) {
  const previous = globalThis.game;
  globalThis.game = game;
  try { await callback(); } finally { globalThis.game = previous; }
}

function createHooks({ attackers = [], tokens = [], instances = attackers } = {}) {
  const utils = buildDamageRerollUtils();
  const calls = [];
  const remembered = new Set();
  const tokenMap = new Map(tokens.map(token => [token.id, token]));
  const hooks = buildDamageRerollHooks({
    ...utils,
    toFiniteNumber: (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    validateNumericEquality: (left, right) => Number(left) === Number(right),
    resolveAttackerActorInstancesForDamageApplied: () => attackers,
    getActorInstancesById: id => instances.filter(actor => actor.id === id),
    wasRerollRequestProcessed: id => remembered.has(id),
    rememberRerollRequest: id => { remembered.add(id); calls.push({ kind: "remember", id }); },
    isDamageRerollItemType: type => type === "arme",
    resolveDamageTokenDocument: async target => tokenMap.get(target.tokenId) || null,
    toBooleanFlag: value => value === true,
    getTokenCurrentPv: token => token?.actor?.system?.resources?.pv?.current,
    getProtectionPA: actor => actor?.pa || 0,
    resolveCombatTargetName: (tokenName, actorName, fallback) => tokenName || actorName || fallback,
    applyDamageToActor: async () => { throw new Error("A reroll must adjust the confirmed contribution without applying a second damage roll"); },
    postDamageTakenChatMessage: async data => calls.push({ kind: "chat", data }),
    getTokenActorType: token => token?.actor?.type || "",
    syncZeroPvStatusForToken: async (token, type, pv) => calls.push({ kind: "sync", tokenId: token.id, type, pv }),
    logDamageRerollValidation: (scope, details) => calls.push({ kind: "validation", scope, details }),
    emitDamageAppliedMessage: (data, result, token, share) => calls.push({ kind: "emit", data, result, token, share }),
    bmLog: { warn: (...args) => calls.push({ kind: "warn", args }), debug: () => {} }
  });
  return { hooks, calls, remembered };
}

async function verifyInitialApplicationRegistration(linked) {
  const actor = createDamageActor({ id: `registered-${linked}`, hp: 20, pa: 4 });
  const token = createDamageToken({ id: `registered-token-${linked}`, actor, linked });
  const acknowledgements = [];
  const { emitDamageAppliedMessage } = buildDamageAppliedMessageHelpers({
    hasSocket: () => true,
    socketEmit: (_channel, payload) => { acknowledgements.push(payload); return true; }
  });
  const initial = buildDamageRequestHooks({
    toFiniteNumber: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    wasDamageRequestProcessed: () => false, rememberDamageRequest: () => {},
    resolveDamageTokenDocument: async () => token,
    resolveDamageActors: async () => ({ tokenActor: token.actor, worldActor: actor }),
    resolveDamageCurrent: () => token.actor.system.resources.pv.current,
    resolveCombatTargetName: (tokenName, actorName, fallback) => tokenName || actorName || fallback,
    postDamageTakenChatMessage: async () => {}, emitDamageAppliedMessage,
    applyDamageToActor: async (target, share, options) => {
      const hpBefore = target.system.resources.pv.current;
      const paEffective = Math.max(0, target.pa - options.penetration);
      const finalDamage = Math.max(0, share - paEffective);
      const hpAfter = Math.max(0, hpBefore - finalDamage);
      await target.update({ "system.resources.pv.current": hpAfter });
      return { hpBefore, hpAfter, finalDamage, paEffective, penetration: options.penetration };
    },
    safeWarn: () => {}, t: key => key, bmLog: { debug() {}, error() {} }
  });
  const request = {
    ...damageTarget(token), attackerId: "registered-attacker", attackerUuid: "Scene.scene.Token.source.Actor.registered-attacker",
    attackerUserId: "player", rollId: `registered-roll-${linked}`, requestId: `initial-${linked}`,
    kind: "item-damage", itemId: "weapon", itemType: "arme", damage: 8, penetration: 2,
    targetPvCurrent: 20, targetPA: 4
  };
  await initial.handleIncomingDamageRequest(request);
  const document = linked ? actor : token;
  assert.equal(linked ? hpOf(actor) : hpOf(token), 14);
  assert.equal(Object.values(document.flags.bloodman.damageRolls)[0].finalDamage, 6);
  assert.equal(acknowledgements.length, 1);
  assert.equal(acknowledgements[0].attackerUuid, request.attackerUuid);
  const utils = buildDamageRerollUtils();
  const allocations = utils.buildRerollAllocations({ targets: [acknowledgements[0].target], totalDamage: 8 }, 10);
  const { hooks } = createHooks({ tokens: [token] });
  await hooks.handleDamageRerollRequest({ ...request, requestId: `reroll-${linked}`, totalDamage: 10, targets: allocations });
  assert.equal(linked ? hpOf(actor) : hpOf(token), 12, "The initial handler's ledger key matches allocations built from its real acknowledgement");
  if (!linked) assert.equal(hpOf(actor), 20);
}

async function run() {
  const attacker = { id: "attacker", uuid: "Actor.attacker", isOwner: true, items: new Map([["weapon", { type: "arme" }]]), sheet: { rendered: false } };
  const syntheticAttacker = { ...attacker, uuid: "Scene.scene.Token.attacker.Actor.attacker", sheet: { rendered: true, renderCalls: 0, render() { this.renderCalls += 1; } } };
  await withGameContext({ user: { id: "player", isGM: false }, actors: new Map() }, async () => {
    const { hooks } = createHooks({ attackers: [attacker], instances: [attacker, syntheticAttacker] });
    const acknowledgement = {
      attackerUserId: "player", attackerId: attacker.id, rollId: "roll", itemId: "weapon",
      damageFormula: "1d8", damageLabel: "normal", bonusBrut: 2, penetration: 1,
      totalDamage: 6, target: { actorId: "target", tokenId: "token", share: 6, hpBefore: 20, hpAfter: 14, revision: 0 }
    };
    await hooks.handleDamageAppliedMessage(acknowledgement);
    assert.equal(attacker._lastDamageReroll.rollId, "roll");
    assert.equal(attacker._lastDamageReroll.itemType, "arme", "A missing item type is recovered from the attacker's owned item");
    assert.equal(attacker._lastDamageReroll.formula, "1d8");
    assert.equal(attacker._lastDamageReroll.degats, "NORMAL");
    assert.equal(attacker._lastDamageReroll.bonusBrut, 2);
    assert.equal(attacker._lastDamageReroll.penetration, 1);
    assert.equal(attacker._lastDamageReroll.targets[0].pending, false);
    assert.equal(attacker._lastDamageReroll.targets[0].baseShare, 6);
    assert.equal(syntheticAttacker._lastDamageReroll, attacker._lastDamageReroll);
    assert.equal(syntheticAttacker._lastItemReroll.damage, attacker._lastDamageReroll);
    assert.equal(syntheticAttacker.sheet.renderCalls, 1);
    await hooks.handleDamageAppliedMessage({ ...acknowledgement, target: { ...acknowledgement.target, revision: 1, share: 8, hpBefore: 14, hpAfter: 12 } });
    await hooks.handleDamageAppliedMessage(acknowledgement);
    assert.equal(attacker._lastDamageReroll.targets.length, 1);
    assert.equal(attacker._lastDamageReroll.targets[0].revision, 1, "A late initial acknowledgement cannot overwrite a reroll acknowledgement");
    assert.equal(attacker._lastDamageReroll.targets[0].share, 8);
    const context = attacker._lastDamageReroll;
    await hooks.handleDamageAppliedMessage({ ...acknowledgement, attackerUserId: "other-player", rollId: "foreign-roll" });
    assert.equal(attacker._lastDamageReroll, context);
  });

  const targetActor = createDamageActor({ hp: 14 });
  const linked = createDamageToken({ id: "linked", actor: targetActor, linked: true });
  const unlinked = createDamageToken({ id: "unlinked", actor: targetActor, linked: false });
  const linkedTarget = damageTarget(linked);
  const unlinkedTarget = damageTarget(unlinked);
  const initial = { attackerId: attacker.id, rollId: "damage-roll", requestId: "initial" };
  await rememberAppliedDamage(targetActor, initial, linkedTarget, { finalDamage: 6, penetration: 0 }, 6);
  await rememberAppliedDamage(unlinked, initial, unlinkedTarget, { finalDamage: 6, penetration: 0 }, 6);
  await withGameContext({ user: { id: "gm", isGM: true }, actors: new Map([[attacker.id, attacker], [targetActor.id, targetActor]]) }, async () => {
    await verifyInitialApplicationRegistration(true);
    await verifyInitialApplicationRegistration(false);
    const { hooks, calls, remembered } = createHooks({ tokens: [linked, unlinked] });
    const request = {
      ...initial, requestId: "revision-1", kind: "item-damage", itemId: "weapon", itemType: "arme",
      attackerName: "Attacker", itemName: "Weapon", damageFormula: "1d8", totalDamage: 12,
      targets: [{ ...linkedTarget, revision: 1, share: 8, hpBefore: 999 }, { ...unlinkedTarget, revision: 1, share: 4, hpBefore: 999 }]
    };
    await hooks.handleDamageRerollRequest(request);
    assert.equal(hpOf(targetActor), 12);
    assert.equal(hpOf(unlinked), 16);
    assert.equal(unlinked.actor.system.resources.pv.current, 16);
    assert.equal(linked.updates.length, 0, "Linked tokens store HP and ledger on their Actor");
    assert.equal(targetActor.updates.length, 2);
    assert.equal(unlinked.updates.length, 2, "Unlinked tokens store HP and ledger on their TokenDocument");
    assert.equal(remembered.has("revision-1"), true);
    assert.equal(calls.filter(call => call.kind === "chat").length, 2);
    assert.equal(calls.filter(call => call.kind === "sync").length, 2);
    assert.deepEqual(calls.filter(call => call.kind === "sync").map(call => call.pv), [12, 16]);
    assert.equal(calls.filter(call => call.kind === "validation").length, 2);
    assert.equal(calls.filter(call => call.kind === "emit").length, 2);
    const acknowledgement = calls.find(call => call.kind === "emit");
    assert.equal(acknowledgement.result.revision, 1);
    assert.equal(acknowledgement.result.previousFinalDamage, 6);
    assert.equal(acknowledgement.share, 8);

    const writesBeforeDuplicate = targetActor.updates.length + unlinked.updates.length;
    await hooks.handleDamageRerollRequest(request);
    assert.equal(targetActor.updates.length + unlinked.updates.length, writesBeforeDuplicate);
    assert.equal(calls.filter(call => call.kind === "emit").length, 4, "A repeated request ID receives its confirmed acknowledgement again");
    assert.equal(calls.filter(call => call.kind === "chat").length, 2);
    await hooks.handleDamageRerollRequest({ ...request, requestId: "duplicate-revision-with-new-id", targets: request.targets.map(target => ({ ...target, share: 999 })) });
    assert.equal(hpOf(targetActor), 12);
    assert.equal(hpOf(unlinked), 16);
    assert.equal(calls.filter(call => call.kind === "chat").length, 2);
    assert.equal(calls.filter(call => call.kind === "emit").length, 6, "A duplicate revision can repeat its acknowledgement without applying damage or reposting chat");

    await targetActor.update({ "system.resources.pv.current": 9 });
    await unlinked.update({ "delta.system.resources.pv.current": 18 });
    await hooks.handleDamageRerollRequest({ ...request, requestId: "revision-2", targets: [{ ...linkedTarget, revision: 2, share: 6 }, { ...unlinkedTarget, revision: 2, share: 8 }] });
    assert.equal(hpOf(targetActor), 11, "An intervening 3 damage is retained");
    assert.equal(hpOf(unlinked), 14, "An intervening 2 HP heal is retained");

    const writes = targetActor.updates.length;
    await hooks.handleDamageRerollRequest({ ...request, requestId: "unknown-roll", rollId: "unknown" });
    assert.equal(targetActor.updates.length, writes);
    assert.equal(remembered.has("unknown-roll"), false);
    assert.equal(calls.some(call => call.kind === "warn"), true);

    targetActor.beforeUpdate = async () => { throw new Error("simulated update failure"); };
    const retryRequest = { ...request, requestId: "retry", targets: [{ ...linkedTarget, revision: 3, share: 8 }] };
    await assert.rejects(hooks.handleDamageRerollRequest(retryRequest), /simulated update failure/);
    assert.equal(remembered.has("retry"), false);
    assert.equal(hpOf(targetActor), 11);
    targetActor.beforeUpdate = null;
    await hooks.handleDamageRerollRequest(retryRequest);
    assert.equal(hpOf(targetActor), 9);
    assert.equal(remembered.has("retry"), true);
  });
}

run().then(() => console.log("damage-reroll.test.mjs: OK")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});

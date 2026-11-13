import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createItemRerollExecutionRules } from "../../src/rules/item-reroll-execution.mjs";
import { createItemRerollFlowRules } from "../../src/rules/item-reroll-flow.mjs";
import { buildDamageRerollUtils } from "../../src/rules/damage-reroll-utils.mjs";
import { rememberAppliedDamage } from "../../src/rules/damage-reroll-application.mjs";
import { createDamageActor, createDamageToken, damageTarget, deferred, hpOf } from "../fixtures/damage-documents.mjs";

async function verifyActualSheetRetry() {
  const utils = buildDamageRerollUtils();
  const flow = createItemRerollFlowRules({ ...utils, isDamageRerollItemType: type => type === "arme" });
  const targetActor = createDamageActor({ id: "sheet-target", hp: 14 });
  const token = createDamageToken({ id: "sheet-token", actor: targetActor, linked: true });
  const attacker = createDamageActor({ id: "sheet-attacker", hp: 20 });
  attacker.system.resources.pp = { current: 20 };
  const target = { ...damageTarget(token), revision: 0, share: 6, hpBefore: 20, hpAfter: 14, pending: false };
  const context = { kind: "item-damage", attackerId: attacker.id, rollId: "sheet-roll", itemId: "weapon", itemType: "arme", formula: "1d8", totalDamage: 6, targets: [target] };
  await rememberAppliedDamage(targetActor, context, target, { finalDamage: 6, penetration: 0 }, 6);
  const execution = createItemRerollExecutionRules({
    ...utils,
    resolveDamageTokenDocument: async () => token,
    getProtectionPA: () => 0,
    getTokenActorType: () => "personnage"
  });
  let primaryOperator = true;
  const source = await readFile(new URL("../../bloodman.mjs", import.meta.url), "utf8");
  const start = source.indexOf("  async _performItemDamageReroll(itemId) {");
  const end = source.indexOf("\n  getItemRerollState()", start);
  assert.ok(start >= 0 && end > start, "Execute the actual sheet orchestration with injected Foundry dependencies");
  const dependencies = {
    ...utils, ...flow, ...execution,
    isDamageRerollItemType: type => type === "arme",
    toFiniteNumber: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    ui: { notifications: { warn() {} } }, game: { user: { id: "gm", isGM: true, targets: new Set() }, users: [{ active: true, isGM: true }] },
    t: key => key, CHARACTERISTIC_REROLL_PP_COST: 1, CHAOS_COST_NPC_REROLL: 1, CHAOS_PER_PLAYER_REROLL: 1,
    getChaosValue: () => 0, requestChaosDelta: async () => {},
    logDamageRerollValidation: () => {}, validateNumericEquality: (a, b) => a === b,
    evaluateRerollDamageFormula: async () => ({ roll: { toMessage() {} }, rawTotal: 8, rollResults: [8] }),
    ChatMessage: { getSpeaker: () => ({}) }, buildDamageRollFlavorMarkup: () => "",
    buildChatRollFlags: () => ({}), CHAT_ROLL_TYPES: { DAMAGE: "damage" },
    isCurrentUserPrimaryPrivilegedOperator: () => primaryOperator
  };
  const Sheet = runInNewContext(`(class AuditSheet {${source.slice(start, end)}\n})`, dependencies);
  const sheet = new Sheet();
  sheet.actor = attacker;
  sheet.resolveRerollSourceForItemId = itemId => ({ itemId, itemName: "Weapon", itemType: "arme" });
  sheet.getItemRerollState = () => ({ itemId: "weapon", damage: context });
  sheet.isRerollWindowActive = () => true;
  sheet.isDamageRerollReady = utils.isDamageRerollContextReady;
  sheet.applyActorUpdate = async data => { attacker.system.resources.pp.current = data["system.resources.pp.current"]; return true; };
  sheet.markItemReroll = (_itemId, newContext) => Object.assign(context, newContext);
  sheet.render = () => {};
  targetActor.beforeUpdate = async () => { throw new Error("sheet target write failure"); };
  await assert.rejects(sheet._performItemDamageReroll("weapon"), /sheet target write failure/);
  assert.equal(hpOf(targetActor), 14);
  assert.equal(context.targets[0].confirmedRevision, 0, "A failed local application retains its last confirmed revision for retry");
  targetActor.beforeUpdate = null;
  await sheet._performItemDamageReroll("weapon");
  assert.equal(hpOf(targetActor), 12);
  assert.equal(context.targets[0].revision, 1);
  assert.equal(context.targets[0].confirmedRevision, 1);
  assert.equal(context.targets[0].pending, false);
  primaryOperator = false;
  await assert.rejects(sheet._performItemDamageReroll("weapon"), /transmis au MJ/);
  assert.equal(context.targets[0].confirmedRevision, 1);
  assert.equal(context.targets[0].pending, false, "A transport failure clears pending so the confirmed revision can be retried");
  assert.equal(utils.isDamageRerollContextReady(context), true);
  assert.equal(hpOf(targetActor), 12);
  primaryOperator = true;
  await sheet._performItemDamageReroll("weapon");
  assert.equal(context.targets[0].confirmedRevision, 2);
  assert.equal(hpOf(targetActor), 12);
}

async function run() {
  const socketCalls = [];
  const chatCalls = [];
  const debugCalls = [];
  const validationLogs = [];
  const syncCalls = [];
  const postedMessages = [];
  const linkedActor = createDamageActor({ id: "actor-linked", hp: 14, pa: 1 });
  const unlinkedBaseActor = createDamageActor({ id: "actor-unlinked", hp: 14, pa: 2 });
  const linked = createDamageToken({ id: "linked", actor: linkedActor, linked: true });
  const unlinked = createDamageToken({ id: "unlinked", actor: unlinkedBaseActor, linked: false });
  const tokenMap = new Map([[linked.id, linked], [unlinked.id, unlinked]]);
  const utils = buildDamageRerollUtils();
  const options = {
    ...utils,
    resolveDamageTokenDocument: async target => tokenMap.get(target.tokenId) || null,
    toBooleanFlag: value => value === true,
    getActorById: id => [linkedActor, unlinkedBaseActor].find(actor => actor.id === id) || null,
    getProtectionPA: actor => actor?.pa || 0,
    getTokenCurrentPv: token => token?.actor?.system?.resources?.pv?.current,
    getTokenActorType: token => token?.actor?.type || "",
    syncZeroPvStatusForToken: async (...args) => syncCalls.push(args),
    resolveCombatTargetName: (tokenName, actorName, fallback) => tokenName || actorName || fallback,
    applyDamageToActor: async () => { throw new Error("Rerolls must not apply damage a second time"); },
    postDamageTakenChatMessage: async data => postedMessages.push(data),
    logDamageRerollValidation: (...args) => validationLogs.push(args),
    hasSocket: () => true,
    socketEmit: (...args) => socketCalls.push(args),
    systemSocket: "system.bloodman",
    getActiveGMUserIds: () => ["gm1"],
    enableChatTransportFallback: true,
    createChatMessage: async data => { chatCalls.push(data); return data; },
    rerollRequestChatMarkup: "<span>reroll</span>",
    logDebug: (...args) => debugCalls.push(args),
    createRequestId: () => "req-1"
  };
  const rules = createItemRerollExecutionRules(options);
  const relay = await rules.relayItemRerollToGMs({
    context: { rollId: "roll", attackerId: "attacker", itemId: "context-item", itemType: "arme", penetration: 2, formula: "1d8", degats: "NORMAL" },
    itemId: "fallback-item", itemType: "arme", itemName: "Weapon", actorId: "fallback-attacker",
    attackerUserId: "player", totalDamage: 8, rollResults: [8],
    allocations: [{ ...damageTarget(linked), share: 8, revision: 1 }]
  });
  assert.equal(relay.requestId, "req-1");
  assert.equal(socketCalls.length, 1);
  assert.equal(socketCalls[0][0], "system.bloodman");
  assert.equal(relay.rerollPayload.attackerId, "attacker");
  assert.equal(relay.rerollPayload.itemId, "context-item");
  assert.equal(relay.rerollPayload.rollId, "roll");
  assert.equal(relay.rerollPayload.targets[0].revision, 1);
  assert.equal(relay.rerollPayload.targets[0].tokenuuid, linked.uuid);
  assert.equal(chatCalls.length, 1);
  assert.deepEqual(chatCalls[0].whisper, ["gm1"]);
  assert.equal(chatCalls[0].flags.bloodman.rerollDamageRequest, relay.rerollPayload);
  assert.equal(debugCalls.length, 1);
  const fallbackOnly = createItemRerollExecutionRules({ ...options, hasSocket: () => false, createChatMessage: async () => { throw new Error("chat unavailable"); } });
  await fallbackOnly.relayItemRerollToGMs();
  assert.equal(socketCalls.length, 1, "A missing socket does not prevent a recoverable chat-fallback failure");
  const noDelivery = createItemRerollExecutionRules({ ...options, socketEmit: () => false, enableChatTransportFallback: false });
  const failedAllocations = [{ tokenId: linked.id, pending: true, revision: 1, confirmedRevision: 0 }];
  const failedDelivery = await noDelivery.relayItemRerollToGMs({ allocations: failedAllocations });
  assert.equal(failedDelivery.sent, false);
  assert.equal(failedAllocations[0].pending, false);
  assert.equal(failedAllocations[0].confirmedRevision, 0);

  const initial = { attackerId: "attacker", rollId: "roll" };
  await rememberAppliedDamage(linkedActor, initial, damageTarget(linked), { finalDamage: 6, penetration: 0 }, 7);
  await rememberAppliedDamage(unlinked, initial, damageTarget(unlinked), { finalDamage: 6, penetration: 0 }, 8);
  const allocations = [
    { ...damageTarget(linked), revision: 1, share: 8, hpBefore: 999, pending: true },
    { ...damageTarget(unlinked), revision: 1, share: 4, hpBefore: 999, pending: true }
  ];
  const execution = {
    allocations, penetrationValue: 2,
    damageContext: { attackerId: "attacker", attackerName: "Attacker", sourceName: "Weapon", formula: "1d8", totalDamage: 12 },
    validationMeta: { itemId: "weapon", rollId: "roll", requestId: "local-1" }
  };
  await rules.applyLocalItemRerollTargets(execution);
  assert.equal(hpOf(linkedActor), 12);
  assert.equal(hpOf(unlinked), 16);
  assert.equal(hpOf(unlinkedBaseActor), 14, "An unlinked token's synthetic HP does not modify its world actor");
  assert.equal(linked.updates.length, 0);
  assert.equal(linkedActor.updates.at(-1).options.bloodmanAllowVitalResourceUpdate, true);
  assert.equal(unlinked.updates.at(-1).options.bloodmanAllowVitalResourceUpdate, true);
  assert.deepEqual(allocations.map(target => [target.hpBefore, target.hpAfter, target.finalDamage, target.revision, target.pending]), [[14, 12, 8, 1, false], [14, 16, 4, 1, false]]);
  assert.equal(postedMessages.length, 2);
  assert.equal(postedMessages[0].sourceName, "Weapon");
  assert.equal(postedMessages[0].paInitial, 1);
  assert.equal(postedMessages[0].paEffective, 0);
  assert.deepEqual(syncCalls.map(args => args[2]), [12, 16]);
  assert.equal(validationLogs.length, 2);

  await rules.applyLocalItemRerollTargets(execution);
  assert.equal(hpOf(linkedActor), 12);
  assert.equal(hpOf(unlinked), 16);
  assert.equal(postedMessages.length, 2, "Repeated local application acknowledges results without double chat/status processing");
  assert.equal(syncCalls.length, 2);

  await linkedActor.update({ "system.resources.pv.current": 9 });
  await unlinked.update({ "delta.system.resources.pv.current": 18 });
  const second = [{ ...damageTarget(linked), revision: 2, share: 4 }, { ...damageTarget(unlinked), revision: 2, share: 8 }];
  await rules.applyLocalItemRerollTargets({ ...execution, allocations: second, penetrationValue: 1 });
  assert.equal(hpOf(linkedActor), 13, "Unrelated damage persists across multiple rerolls");
  assert.equal(hpOf(unlinked), 15, "Unrelated healing persists with armor and penetration");

  const entered = deferred();
  const release = deferred();
  linkedActor.beforeUpdate = async () => { entered.resolve(); await release.promise; };
  const third = { ...damageTarget(linked), revision: 3, share: 6 };
  const repeatedThird = { ...third, share: 99 };
  const writesBeforeConcurrent = linkedActor.updates.length;
  const messagesBeforeConcurrent = postedMessages.length;
  const applyOne = rules.applyLocalItemRerollTargets({ ...execution, allocations: [third], penetrationValue: 0 });
  const applyTwo = rules.applyLocalItemRerollTargets({ ...execution, allocations: [repeatedThird], penetrationValue: 0 });
  await entered.promise;
  assert.equal(hpOf(linkedActor), 13);
  release.resolve();
  await Promise.all([applyOne, applyTwo]);
  assert.equal(hpOf(linkedActor), 12);
  assert.equal(linkedActor.updates.length, writesBeforeConcurrent + 1);
  assert.equal(postedMessages.length, messagesBeforeConcurrent + 1);
  assert.equal(repeatedThird.share, 6, "Duplicate local allocations inherit the authoritative confirmed share");
  assert.equal(repeatedThird.finalDamage, 5);
  linkedActor.beforeUpdate = null;

  const writesBeforeUnknown = linkedActor.updates.length;
  await assert.rejects(rules.applyLocalItemRerollTargets({ ...execution, validationMeta: { rollId: "unknown" }, allocations: [{ ...damageTarget(linked), revision: 1, share: 0, hpBefore: 999 }] }), /initiale non confirmee/);
  assert.equal(linkedActor.updates.length, writesBeforeUnknown);
  await assert.rejects(rules.applyLocalItemRerollTargets({ ...execution, allocations: [{ actorId: "missing", revision: 1, share: 0 }] }), /initiale non confirmee/);

  const partialA = createDamageActor({ id: "partial-a", hp: 14 });
  const partialB = createDamageActor({ id: "partial-b", hp: 14 });
  const partialTokenA = createDamageToken({ id: "partial-token-a", actor: partialA, linked: true });
  const partialTokenB = createDamageToken({ id: "partial-token-b", actor: partialB, linked: true });
  const partialTokens = new Map([[partialTokenA.id, partialTokenA], [partialTokenB.id, partialTokenB]]);
  const partialRules = createItemRerollExecutionRules({ ...options, resolveDamageTokenDocument: async target => partialTokens.get(target.tokenId), getProtectionPA: () => 0 });
  const partialContext = { totalDamage: 12, targets: [partialTokenA, partialTokenB].map(token => ({ ...damageTarget(token), share: 6, revision: 0, hpBefore: 20, hpAfter: 14, pending: false })) };
  await rememberAppliedDamage(partialA, initial, partialContext.targets[0], { finalDamage: 6 }, 6);
  await rememberAppliedDamage(partialB, initial, partialContext.targets[1], { finalDamage: 6 }, 6);
  partialContext.targets = utils.buildRerollAllocations(partialContext, 16);
  partialB.beforeUpdate = async () => { throw new Error("second target update failure"); };
  await assert.rejects(partialRules.applyLocalItemRerollTargets({ ...execution, allocations: partialContext.targets }), /second target update failure/);
  assert.deepEqual([hpOf(partialA), hpOf(partialB)], [12, 14], "A later target failure does not restore HP already confirmed on another target");
  assert.deepEqual(partialContext.targets.map(target => target.confirmedRevision), [1, 0]);
  partialB.beforeUpdate = null;
  partialContext.targets = utils.buildRerollAllocations(partialContext, 12);
  assert.deepEqual(partialContext.targets.map(target => target.revision), [2, 1], "Each target retries from its own confirmed revision after a partial failure");
  await partialRules.applyLocalItemRerollTargets({ ...execution, allocations: partialContext.targets });
  assert.deepEqual([hpOf(partialA), hpOf(partialB)], [14, 14]);
  assert.deepEqual(partialContext.targets.map(target => target.confirmedRevision), [2, 1]);
  await verifyActualSheetRetry();
}

run().then(() => console.log("item-reroll-execution.test.mjs: OK")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});

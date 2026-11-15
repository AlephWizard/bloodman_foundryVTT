import assert from "node:assert/strict";
import { buildDamageRequestHooks } from "../../src/hooks/damage-request.mjs";
import { buildDamageCurrentHelpers } from "../../src/rules/damage-current.mjs";
import { applyDamageReroll } from "../../src/rules/damage-reroll-application.mjs";
import { createDamageActor, createDamageToken, damageTarget, deferred, hpOf } from "../fixtures/damage-documents.mjs";

async function run() {
  const previousGame = globalThis.game;
  globalThis.game = { user: { isGM: true } };
  try {
    const token = createDamageToken({ actor: createDamageActor({ hp: 100, max: 100 }) });
    const processed = new Set();
    const emitted = [];
    const hooks = buildDamageRequestHooks({
      toFiniteNumber: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
      wasDamageRequestProcessed: id => processed.has(id), rememberDamageRequest: id => processed.add(id),
      resolveDamageTokenDocument: async () => token,
      resolveDamageActors: async () => ({ tokenActor: token.actor }),
      resolveDamageCurrent: buildDamageCurrentHelpers().resolveDamageCurrent,
      resolveCombatTargetName: () => token.name,
      getProtectionPA: actor => actor.pa,
      postDamageTakenChatMessage: async () => {}, emitDamageAppliedMessage: (data, result) => emitted.push({ data, result }),
      safeWarn: message => { throw new Error(message); }, t: key => key,
      bmLog: { debug() {}, error() {} }
    });
    const request = { attackerId: "attacker", rollId: "first-roll", requestId: "first", damage: 5,
      targetPvCurrent: 100, targetPA: 99, targetActorLink: true };
    const entered = deferred(), release = deferred();
    let writes = 0;
    token.beforeUpdate = async () => { if (++writes === 1) { entered.resolve(); await release.promise; } };
    const first = hooks.handleIncomingDamageRequest(request);
    await entered.promise;
    const second = hooks.handleIncomingDamageRequest({ ...request, rollId: "other-roll", requestId: "other", damage: 10 });
    release.resolve();
    await Promise.all([first, second]);
    assert.equal(hpOf(token), 85, "Concurrent attacks use live HP and real armor, even with stale/spoofed snapshots");
    assert.equal(emitted.length, 2);
    assert.equal(Object.keys(token.flags.bloodman.damageRolls).length, 2);
    assert.ok(token.updates.every(update => Object.keys(update.data).length === 2), "Initial HP and reroll history are committed together");
    await hooks.handleIncomingDamageRequest(request);
    assert.equal(hpOf(token), 85, "A repeated request is not another attack");

    const target = damageTarget(token);
    const reroll = (revision, share) => applyDamageReroll({
      document: token, data: { ...request, requestId: `reroll-${revision}` }, target: { ...target, revision },
      currentHp: () => hpOf(token), maxHp: () => 100, hpPath: "delta.system.resources.pv.current", share
    });
    assert.equal((await reroll(1, 2)).hpAfter, 88, "The second roll of 2 replaces the first roll of 5, even when lower; the other 10 damage remains");
    assert.equal((await reroll(2, 8)).hpAfter, 82, "A later roll of 8 replaces 2 instead of adding 8");
    await token.update({ "delta.system.resources.pv.current": 86 });
    assert.equal((await reroll(3, 3)).hpAfter, 91, "An intervening heal of 4 and the other attack are retained");
    assert.equal((await reroll(3, 99)).duplicate, true);
    assert.equal(hpOf(token), 91, "Replaying a confirmed revision cannot replace it with another value");
    token.actor.pa = 2;
    await hooks.handleIncomingDamageRequest({ ...request, requestId: "last", rollId: "last", damage: 5, targetPA: 0 });
    assert.equal(hpOf(token), 88, "A stale HP snapshot cannot heal the target, and current armor is used");

    token.actor.pa = 3;
    for (const ignoreArmor of [false, true]) {
      await token.update({ "delta.system.resources.pv.current": 20 });
      const armorRequest = { ...request, requestId: `armor-${ignoreArmor}`, rollId: `armor-${ignoreArmor}`,
        damage: 8, penetration: 0, ignoreArmor };
      await hooks.handleIncomingDamageRequest(armorRequest);
      assert.equal(hpOf(token), ignoreArmor ? 12 : 15);
      assert.equal(token.actor.pa, 3);
      const applied = emitted.at(-1).result;
      assert.equal(applied.paInitial, 3);
      assert.equal(applied.paEffective, ignoreArmor ? 0 : 3);
      const replaced = await applyDamageReroll({
        document: token, data: { ...armorRequest, ignoreArmor: !ignoreArmor },
        target: { ...target, revision: 1 }, currentHp: () => hpOf(token), maxHp: () => 100,
        hpPath: "delta.system.resources.pv.current", share: 8, paInitial: 3
      });
      assert.equal(replaced.ignoreArmor, ignoreArmor, "The confirmed roll retains its original armor option");
      assert.equal(hpOf(token), ignoreArmor ? 12 : 15, "A reroll replaces the previous application");
    }
  } finally { globalThis.game = previousGame; }
}

run().then(() => console.log("damage-request-concurrency.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

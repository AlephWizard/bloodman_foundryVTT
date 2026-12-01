import assert from "node:assert/strict";
import { applyDamageReroll, rememberAppliedDamage } from "../../src/rules/damage-reroll-application.mjs";
import { createDamageActor, deferred, hpOf } from "../fixtures/damage-documents.mjs";

const initialData = { attackerId: "attacker", rollId: "roll", requestId: "initial" };
const target = { actorId: "target" };

async function seed(document, { data = initialData, finalDamage = 6, share = finalDamage, penetration = 0 } = {}) {
  await rememberAppliedDamage(document, data, target, { finalDamage, penetration }, share);
}

function reroll(document, { revision = 1, share = 8, requestId = "reroll", data = {}, paInitial = 0, penetration = 0 } = {}) {
  return applyDamageReroll({
    document, data: { ...initialData, requestId, ...data }, target: { ...target, revision },
    currentHp: () => hpOf(document), maxHp: () => document.system.resources.pv.max,
    hpPath: "system.resources.pv.current", paInitial, penetration, share
  });
}

async function verifyRerollAnnouncements() {
  const previousHooks = globalThis.Hooks;
  const calls = [];
  globalThis.Hooks = { callAll: (name, actor) => calls.push([name, actor?.id]) };
  try {
    // Killing blow (5 damage taken at 0 PV) replaced by a roll stopped by the armour: a "0" and
    // the character is no longer dead.
    const fallen = createDamageActor({ id: "fallen", hp: 0, pa: 5 });
    await rememberAppliedDamage(fallen, initialData, target, { finalDamage: 5, hpBefore: 0, hpAfter: 0, penetration: 0 }, 10);
    const saved = await reroll(fallen, { share: 3, paInitial: 5 });
    assert.equal(saved.finalDamage, 0);
    assert.equal(saved.hpAfter, 0);
    assert.deepEqual(calls, [["bloodmanDamageAbsorbed", "fallen"], ["bloodmanKillingBlowUndone", "fallen"]]);

    // The next reroll gets through the armour again: the blow taken at 0 PV kills.
    calls.length = 0;
    const killed = await reroll(fallen, { revision: 2, share: 9, paInitial: 5, requestId: "reroll-kill" });
    assert.equal(killed.finalDamage, 4);
    assert.deepEqual(calls, [["bloodmanKillingBlow", "fallen"]]);

    // A plain reroll above 0 PV announces nothing.
    calls.length = 0;
    const standing = createDamageActor({ id: "standing", hp: 14 });
    await seed(standing);
    await reroll(standing);
    assert.deepEqual(calls, []);
  } finally {
    globalThis.Hooks = previousHooks;
  }
}

async function run() {
  await verifyRerollAnnouncements();
  const actor = createDamageActor();
  await seed(actor);
  const first = await reroll(actor);
  assert.equal(first.hpBefore, 14);
  assert.equal(first.hpAfter, 12, "20 HP minus initial 6 becomes 12 after replacing that roll by 8");
  assert.equal(first.damageDelta, 2);
  assert.equal(first.previousFinalDamage, 6);
  assert.equal(actor.updates.at(-1).options.bloodmanAllowVitalResourceUpdate, true);
  assert.equal(Object.keys(actor.updates.at(-1).data).length, 2, "HP and confirmed revision are committed together");

  await actor.update({ "system.resources.pv.current": 9 });
  const second = await reroll(actor, { revision: 2, share: 4, requestId: "reroll-2" });
  assert.equal(second.hpAfter, 13, "An unrelated 3 damage remains while only the old roll's contribution is replaced");
  await actor.update({ "system.resources.pv.current": 16 });
  const third = await reroll(actor, { revision: 3, share: 7, requestId: "reroll-3" });
  assert.equal(third.hpAfter, 13, "An unrelated 3 HP heal remains across a later reroll");
  assert.equal(third.previousFinalDamage, 4);
  const writesBeforeDuplicate = actor.updates.length;
  for (const requestId of ["reroll-3", "another-request-for-same-revision"]) {
    const repeated = await reroll(actor, { revision: 3, share: 99, requestId });
    assert.equal(repeated.duplicate, true);
    assert.equal(repeated.finalDamage, 7);
    assert.equal(repeated.share, 7);
    assert.equal(repeated.hpBefore, 13);
    assert.equal(repeated.hpAfter, 13);
  }
  assert.equal(actor.updates.length, writesBeforeDuplicate);
  assert.equal((await reroll(actor, { revision: 1 })).duplicate, true, "An older revision cannot revert the confirmed result");
  assert.equal(await reroll(actor, { revision: 5 }), null, "A skipped revision is refused");

  const armor = createDamageActor({ hp: 14, pa: 5 });
  await seed(armor, { finalDamage: 6, share: 9, penetration: 2 });
  const protectedResult = await reroll(armor, { share: 11, paInitial: 5, penetration: 2 });
  assert.deepEqual([protectedResult.paInitial, protectedResult.paEffective, protectedResult.finalDamage, protectedResult.hpAfter], [5, 3, 8, 12]);
  const pierced = await reroll(armor, { revision: 2, share: 4, paInitial: 5, penetration: 50 });
  assert.equal(pierced.paEffective, 0);
  assert.equal(pierced.finalDamage, 4);
  assert.equal(pierced.hpAfter, 16);
  const absorbed = await reroll(armor, { revision: 3, share: 2, paInitial: 5, penetration: 1 });
  assert.equal(absorbed.finalDamage, 0);
  assert.equal(absorbed.hpAfter, 20);

  for (const ignoreArmor of [false, true]) {
    const protectedActor = createDamageActor({ hp: ignoreArmor ? 14 : 17, pa: 3 });
    await rememberAppliedDamage(protectedActor, initialData, target,
      { finalDamage: ignoreArmor ? 6 : 3, penetration: 0, ignoreArmor }, 6);
    const result = await reroll(protectedActor, { share: 8, paInitial: 3, data: { ignoreArmor: !ignoreArmor } });
    assert.equal(result.finalDamage, ignoreArmor ? 8 : 5);
    assert.equal(result.hpAfter, ignoreArmor ? 12 : 15);
    assert.equal(result.damageDelta, 2);
    assert.equal(result.paInitial, 3);
    assert.equal(protectedActor.pa, 3);
    assert.equal(Object.values(protectedActor.flags.bloodman.damageRolls)[0].ignoreArmor, ignoreArmor);
  }

  const floor = createDamageActor({ hp: 2 });
  await seed(floor);
  assert.equal((await reroll(floor, { share: 50 })).hpAfter, 0);
  const ceiling = createDamageActor({ hp: 19 });
  await seed(ceiling, { finalDamage: 10 });
  assert.equal((await reroll(ceiling, { share: 0 })).hpAfter, 20);
  const zeroMax = createDamageActor({ hp: 0, max: 0 });
  await seed(zeroMax);
  assert.equal((await reroll(zeroMax, { share: 0 })).hpAfter, 6, "An unset maximum of zero follows the existing no-ceiling convention");

  const overkill = createDamageActor({ hp: 6 });
  await seed(overkill); // An unrelated attack already removed 8 HP after the initial 6.
  assert.equal((await reroll(overkill, { share: 100 })).hpAfter, 0);
  assert.equal((await reroll(overkill, { revision: 2, share: 0 })).hpAfter, 12,
    "Replacing overkill preserves the unrelated 8 damage instead of restoring the full maximum");
  const initialOverkill = createDamageActor({ hp: 0 });
  await rememberAppliedDamage(initialOverkill, initialData, target,
    { hpBefore: 6, hpAfter: 0, finalDamage: 8 }, 8);
  assert.equal((await reroll(initialOverkill, { share: 4 })).hpAfter, 2,
    "Only HP actually removed by an initial overkill can be restored");

  const unconfirmed = createDamageActor();
  assert.equal(await reroll(unconfirmed), null, "A player's hpBefore or previous damage cannot establish a roll");
  await seed(unconfirmed);
  assert.equal(await reroll(unconfirmed, { data: { rollId: "unknown" } }), null);
  assert.equal(await reroll(unconfirmed, { data: { attackerId: "other-attacker" } }), null);
  for (const revision of [0, -1, 1.5, Number.NaN]) assert.equal(await reroll(unconfirmed, { revision }), null);
  assert.equal(unconfirmed.updates.length, 1);
  await seed(unconfirmed, { finalDamage: 999 });
  assert.equal(unconfirmed.updates.length, 1, "A repeated initial record cannot replace the authoritative contribution");

  const concurrent = createDamageActor();
  await seed(concurrent);
  const entered = deferred();
  const release = deferred();
  concurrent.beforeUpdate = async () => { entered.resolve(); await release.promise; };
  const pendingOne = reroll(concurrent, { requestId: "concurrent-a" });
  const pendingTwo = reroll(concurrent, { requestId: "concurrent-b", share: 100 });
  await entered.promise;
  assert.equal(hpOf(concurrent), 14);
  release.resolve();
  const results = await Promise.all([pendingOne, pendingTwo]);
  assert.equal(results[0].hpAfter, 12);
  assert.equal(results[1].duplicate, true);
  assert.equal(hpOf(concurrent), 12);
  assert.equal(concurrent.updates.length, 2, "Concurrent same-revision requests perform one atomic HP update");

  const consecutive = createDamageActor();
  await seed(consecutive);
  const firstRevisionEntered = deferred();
  const firstRevisionRelease = deferred();
  let calls = 0;
  consecutive.beforeUpdate = async () => {
    calls += 1;
    if (calls === 1) { firstRevisionEntered.resolve(); await firstRevisionRelease.promise; }
  };
  const revisionOne = reroll(consecutive, { revision: 1, share: 8 });
  const revisionTwo = reroll(consecutive, { revision: 2, share: 4 });
  await firstRevisionEntered.promise;
  assert.equal(calls, 1);
  firstRevisionRelease.resolve();
  assert.deepEqual((await Promise.all([revisionOne, revisionTwo])).map(result => result.hpAfter), [12, 16]);

  const retry = createDamageActor();
  await seed(retry);
  retry.beforeUpdate = async () => { throw new Error("simulated database failure"); };
  await assert.rejects(reroll(retry), /simulated database failure/);
  assert.equal(hpOf(retry), 14);
  assert.equal(Object.values(retry.flags.bloodman.damageRolls)[0].revision, 0);
  retry.beforeUpdate = null;
  assert.equal((await reroll(retry)).hpAfter, 12, "A failed atomic update leaves the revision available for retry");
}

run().then(() => console.log("damage-reroll-application.test.mjs: OK")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});

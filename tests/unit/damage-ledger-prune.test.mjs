import assert from "node:assert/strict";
import {
  DAMAGE_LEDGER_MAX_ENTRIES,
  buildDamageLedgerPruneUpdate,
  rememberAppliedDamage
} from "../../src/rules/damage-reroll-application.mjs";

class ForcedDeletion {}

function buildDocument(entries) {
  return {
    uuid: "Actor.cible",
    flags: { bloodman: { damageRolls: entries } },
    updates: [],
    async update(data) { this.updates.push(data); }
  };
}

function buildEntries(count, { withTimestamps = true } = {}) {
  const entries = {};
  for (let index = 0; index < count; index++) {
    entries[`old-${index}`] = { revision: 0, finalDamage: 1, ...(withTimestamps ? { at: 1000 + index } : {}) };
  }
  return entries;
}

async function withOperators(callback) {
  const previous = globalThis.foundry;
  globalThis.foundry = { data: { operators: { ForcedDeletion } } };
  try {
    return await callback();
  } finally {
    if (previous === undefined) delete globalThis.foundry;
    else globalThis.foundry = previous;
  }
}

async function run() {
  assert.equal(DAMAGE_LEDGER_MAX_ENTRIES, 30);

  await withOperators(async () => {
    // Below the limit nothing is pruned.
    const small = buildDocument(buildEntries(10));
    await rememberAppliedDamage(small, { rollId: "r1", attackerId: "a1" }, { tokenUuid: "Scene.s.Token.t" }, { finalDamage: 4 }, 4);
    const smallUpdate = small.updates[0];
    assert.equal(Object.values(smallUpdate).filter(value => value instanceof ForcedDeletion).length, 0);
    const added = Object.entries(smallUpdate).find(([, value]) => !(value instanceof ForcedDeletion));
    assert.ok(Number.isFinite(added[1].at), "new entries are timestamped");

    // At the limit, adding one entry removes the oldest one in the same update.
    const full = buildDocument(buildEntries(DAMAGE_LEDGER_MAX_ENTRIES));
    await rememberAppliedDamage(full, { rollId: "r2", attackerId: "a1" }, { tokenUuid: "Scene.s.Token.t" }, { finalDamage: 4 }, 4);
    const deletions = Object.entries(full.updates[0]).filter(([, value]) => value instanceof ForcedDeletion);
    assert.deepEqual(deletions.map(([key]) => key), ["flags.bloodman.damageRolls.old-0"]);

    // Entries written before timestamps existed are removed first.
    const mixed = buildEntries(DAMAGE_LEDGER_MAX_ENTRIES - 1);
    mixed.legacy = { revision: 0, finalDamage: 2 };
    const pruneKeys = Object.keys(buildDamageLedgerPruneUpdate(buildDocument(mixed), "new-key"));
    assert.deepEqual(pruneKeys, ["flags.bloodman.damageRolls.legacy"]);
  });

  // Without Foundry's deletion operator nothing is pruned (and nothing breaks).
  const previous = globalThis.foundry;
  delete globalThis.foundry;
  try {
    assert.deepEqual(buildDamageLedgerPruneUpdate(buildDocument(buildEntries(40)), "new-key"), {});
  } finally {
    if (previous !== undefined) globalThis.foundry = previous;
  }
}

run()
  .then(() => {
    console.log("damage-ledger-prune.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

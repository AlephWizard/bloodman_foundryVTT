import assert from "node:assert/strict";
import {
  computeAttackDamageBonuses,
  damageBonusScopeMatches,
  normalizeDamageBonusScope,
  readItemDamageBonuses,
  resolveAttackCategory
} from "../../src/rules/damage-bonuses.mjs";

// Locked (inactive) values do not count.
assert.deepEqual(readItemDamageBonuses({ damageBonus: 2, damagePenetration: 3 }), { brut: 0, penetration: 0, scope: "self" });
assert.deepEqual(
  readItemDamageBonuses({ damageBonus: 2, damageBonusEnabled: true, damagePenetration: 3, damagePenetrationEnabled: true, damageBonusScope: "melee" }),
  { brut: 2, penetration: 3, scope: "melee" }
);
assert.equal(normalizeDamageBonusScope("weird"), "self");

assert.equal(damageBonusScopeMatches("all", ""), true);
assert.equal(damageBonusScopeMatches("melee", "melee"), true);
assert.equal(damageBonusScopeMatches("melee", "ranged"), false);
assert.equal(damageBonusScopeMatches("self", "melee"), false);

assert.equal(resolveAttackCategory({ type: "arme", system: { weaponType: "corps" } }), "melee");
assert.equal(resolveAttackCategory({ type: "arme", system: { weaponType: "distance" } }), "ranged");
assert.equal(resolveAttackCategory({ type: "pouvoir", system: {} }), "");

const sword = { id: "w1", type: "arme", system: { weaponType: "corps", damageBonus: 1, damageBonusEnabled: true } };
const rifle = { id: "w2", type: "arme", system: { weaponType: "distance", damagePenetration: 2, damagePenetrationEnabled: true } };
const veteran = { id: "a1", type: "aptitude", system: { damageBonus: 1, damageBonusEnabled: true, damageBonusScope: "melee" } };
const sniper = { id: "a2", type: "aptitude", system: { damagePenetration: 1, damagePenetrationEnabled: true, damageBonusScope: "ranged" } };
const own = { id: "p1", type: "pouvoir", system: { damageBonus: 4, damageBonusEnabled: true } };
const items = [sword, rifle, veteran, sniper, own];

// "Vétéran": +1 raw damage on melee attacks only.
assert.deepEqual(computeAttackDamageBonuses({ item: sword, items, attackCategory: "melee" }), { brut: 2, penetration: 0 });
assert.deepEqual(computeAttackDamageBonuses({ item: rifle, items, attackCategory: "ranged" }), { brut: 0, penetration: 3 });
// Free attack (no item, melee): only the passive bonuses.
assert.deepEqual(computeAttackDamageBonuses({ items, attackCategory: "melee" }), { brut: 1, penetration: 0 });
// A power keeps its own bonus (scope "self") for its own roll, and does not give it to others.
assert.deepEqual(computeAttackDamageBonuses({ item: own, items, attackCategory: "" }), { brut: 4, penetration: 0 });
// Excluded passive sources (linked children...) do not count.
assert.deepEqual(computeAttackDamageBonuses({ items, attackCategory: "melee", isPassiveSource: item => item.id !== "a1" }), { brut: 0, penetration: 0 });

console.log("damage-bonuses.test.mjs: OK");

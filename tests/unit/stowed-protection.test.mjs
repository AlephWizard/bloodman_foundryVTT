import assert from "node:assert/strict";
import { isProtectionStowedInBag } from "../../src/rules/item-bonus-toggles.mjs";
import { buildCharacteristicChips } from "../../src/ui/item-display-data.mjs";

// Only a protection placed in the bag (objects column) is "stowed"; the left column counts.
assert.equal(isProtectionStowedInBag({ type: "protection", flags: { bloodman: { carryColumn: "objects-1" } } }), true);
assert.equal(isProtectionStowedInBag({ type: "protection", flags: { bloodman: { carryColumn: "objects-3" } } }), true);
assert.equal(isProtectionStowedInBag({ type: "protection", flags: { bloodman: { carryColumn: "equipment" } } }), false);
assert.equal(isProtectionStowedInBag({ type: "protection", flags: {} }), false);
assert.equal(isProtectionStowedInBag({ type: "objet", flags: { bloodman: { carryColumn: "objects-1" } } }), false);

// The shield of the world: MOU −5 with the old group switch on.
const shield = { type: "protection", system: { characteristicBonusEnabled: true, characteristicBonuses: { MOU: -5, ADR: 0 } } };
assert.deepEqual(buildCharacteristicChips(shield).map(chip => chip.label), ["MOU −5"]);
assert.equal(buildCharacteristicChips(shield)[0].className, "bm-mod-malus");

console.log("stowed-protection.test.mjs: OK");

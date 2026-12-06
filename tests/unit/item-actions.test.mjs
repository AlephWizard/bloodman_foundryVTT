import assert from "node:assert/strict";
import { createItemActionRules } from "../../src/rules/item-actions.mjs";

// One rule for every item type: the switches of the item sheet decide the buttons, not the type.
function run() {
  const rules = createItemActionRules();
  const state = (item, extra = {}) => rules.resolveItemActionState({ item, ...extra });

  // Smoke grenade: a usable weapon without a die gets USE, nothing else.
  const smoke = state({ type: "arme", system: { damageEnabled: true, damageDie: "", useEnabled: true, singleUseEnabled: true } });
  assert.equal(smoke.showUse, true);
  assert.equal(smoke.hasDice, false);
  assert.equal(smoke.showDamage, false);
  assert.equal(smoke.useKind, "use");

  // Usable with a die: USE first, the die appears once used (as the powers always did).
  const frag = { type: "arme", system: { damageDie: "2d6", useEnabled: true } };
  assert.equal(state(frag).showUse, true);
  assert.equal(state(frag).showDamage, false);
  assert.equal(state(frag, { activated: true }).showDamage, true);
  assert.equal(state(frag, { activated: true }).damageFormula, "2d6");

  // Not usable: the die is there at once. Damage off or no written die: no damage button.
  assert.equal(state({ type: "arme", system: { damageDie: "1d8" } }).showDamage, true);
  assert.equal(state({ type: "arme", system: { damageEnabled: false, damageDie: "1d8" } }).showDamage, false);
  assert.equal(state({ type: "arme", system: { damageDie: "" } }).hasDice, false);

  // An object, a protection or an ability with DAMAGE on rolls its die like a weapon.
  for (const type of ["objet", "protection", "aptitude", "ration", "soin"]) {
    const item = { type, system: { damageEnabled: true, damageDie: "d6" } };
    assert.equal(rules.resolveItemDamageFormula(item), "1d6", `${type} damage`);
  }
  // Damage switch off by default outside weapons, as the item sheet shows it.
  assert.equal(rules.resolveItemDamageFormula({ type: "objet", system: { damageDie: "d6" } }), "");

  // HEAL on gives a heal button on any type; no written die heals 1d4. A heal item always heals.
  assert.equal(state({ type: "objet", system: { healEnabled: true, healDie: "2d4" } }).healFormula, "2d4");
  assert.equal(state({ type: "arme", system: { healEnabled: true } }).healFormula, "1d4");
  assert.equal(state({ type: "soin", system: {} }).showHeal, true);
  assert.equal(state({ type: "objet", system: {} }).healFormula, "");

  // A ration is always usable and eats; a protection starts not usable; a power starts usable.
  const ration = state({ type: "ration", system: { useEnabled: false } });
  assert.equal(ration.usable, true);
  assert.equal(ration.useKind, "eat");
  assert.equal(state({ type: "protection", system: {} }).usable, false);
  assert.equal(state({ type: "pouvoir", system: {} }).usable, true);
  assert.equal(state({ type: "pouvoir", system: { usableEnabled: false, damageEnabled: true, damageDie: "d8" } }).showDamage, true);

  // An ability shows itself to the GM unless USE already does it.
  assert.equal(state({ type: "aptitude", system: {} }, { isPlayerActor: true }).showGmButton, true);
  assert.equal(state({ type: "aptitude", system: { useEnabled: true } }, { isPlayerActor: true }).showGmButton, false);
  assert.equal(state({ type: "aptitude", system: {} }, { isPlayerActor: false }).showGmButton, false);

  // "Equipped with" children keep their original type (a power stored as an object).
  const childPower = { type: "objet", system: { usableEnabled: false, damageEnabled: true, damageDie: "d4" } };
  assert.equal(rules.resolveItemActionState({ item: childPower, runtimeType: "pouvoir" }).showDamage, true);

  // Ammunition: a weapon is a distance weapon unless melee is ticked; another item only when
  // distance is ticked. MUN off (infinite ammunition) never spends any.
  assert.equal(rules.itemConsumesAmmo({ type: "arme", system: {} }), true);
  assert.equal(rules.itemConsumesAmmo({ type: "arme", system: { infiniteAmmo: true } }), false);
  assert.equal(rules.itemConsumesAmmo({ type: "arme", system: { weaponType: "corps" } }), false);
  assert.equal(rules.itemConsumesAmmo({ type: "objet", system: {} }), false);
  assert.equal(rules.itemConsumesAmmo({ type: "objet", system: { weaponType: "distance" } }), true);
  assert.equal(rules.resolveItemWeaponCategory({ type: "objet", system: {} }), "");
}

run();
console.log("item-actions.test.mjs: OK");

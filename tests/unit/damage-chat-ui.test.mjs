import assert from "node:assert/strict";
import {
  buildDamageRollFlavorMarkup,
  buildGmDamageSummaryMarkup,
  summarizeDamageTargets
} from "../../src/ui/damage-chat.mjs";

async function run() {
  assert.deepEqual(
    summarizeDamageTargets(["Cible A", "Cible B", "Cible C"]),
    { count: 3, label: "Cible A +2" }
  );

  const publicMarkup = buildDamageRollFlavorMarkup({
    attackerName: "Croize",
    targetNames: ["Goule"],
    bonusBrut: 1,
    penetration: 2,
    totalDamage: 9
  });
  assert.equal(publicMarkup.includes("Croize"), true);
  assert.equal(publicMarkup.includes("Goule"), true);
  assert.equal(publicMarkup.includes("Dégâts bruts"), true);
  assert.equal(publicMarkup.includes("Pénétration"), true);
  assert.equal(publicMarkup.includes("Résultat final"), true);
  assert.equal(publicMarkup.includes("PA 2"), false);
  assert.equal(publicMarkup.includes(">2<"), true);
  assert.equal(publicMarkup.includes("Source :"), false);
  assert.equal(publicMarkup.includes(">G<"), false);
  assert.equal(publicMarkup.includes("Sans cible"), false);

  // A roll without a target names nobody and says so.
  const noTargetMarkup = buildDamageRollFlavorMarkup({
    attackerName: "Croize",
    targetNames: [],
    totalDamage: 4
  });
  assert.equal(noTargetMarkup.includes("Croize"), true);
  assert.equal(noTargetMarkup.includes("degats a"), false);
  assert.equal(noTargetMarkup.includes(">Cible<"), false);
  assert.equal(noTargetMarkup.includes("Sans cible"), true);

  const gmMarkup = buildGmDamageSummaryMarkup({
    attackerName: "Croize",
    targetName: "Goule",
    bonusBrut: 1,
    penetration: 2,
    rolledTotalDamage: 9,
    assignedDamage: 6,
    paInitial: 3,
    paEffective: 1,
    finalDamage: 5,
    hpAfter: 7
  });
  assert.equal(gmMarkup.includes("Suivi MJ"), true);
  assert.equal(gmMarkup.includes(">G<"), false);
  assert.equal(gmMarkup.includes("Dégâts bruts"), true);
  assert.equal(gmMarkup.includes("Pénétration"), true);
  assert.equal(gmMarkup.includes("Résultat final"), true);
  assert.equal(gmMarkup.includes("PA 2"), false);
  assert.equal(gmMarkup.includes("Total avant armure"), true);
  assert.equal(gmMarkup.includes("Armure"), true);
  assert.equal(gmMarkup.includes("Perte réelle"), true);
  assert.equal(gmMarkup.includes("PV actuels"), true);
  assert.equal(gmMarkup.includes("Source :"), false);

  // An item that ignores armor is shown as such, not like a penetration.
  const ignoredMarkup = buildGmDamageSummaryMarkup({
    attackerName: "Attaquant",
    targetName: "Cible",
    rolledTotalDamage: 8,
    assignedDamage: 8,
    paInitial: 3,
    paEffective: 0,
    finalDamage: 8,
    hpAfter: 12,
    ignoreArmor: true
  });
  assert.equal(ignoredMarkup.includes("Ignorée (3)"), true);
  assert.equal(ignoredMarkup.includes("3 -&gt; 0") || ignoredMarkup.includes("3 -> 0"), false);
  const penetrationMarkup = buildGmDamageSummaryMarkup({ paInitial: 3, paEffective: 0, finalDamage: 8, penetration: 3 });
  assert.equal(penetrationMarkup.includes("Ignorée"), false);

  // A reroll says it replaces the previous hit, so the two cards are not added up.
  const rerollMarkup = buildGmDamageSummaryMarkup({ finalDamage: 3, hpAfter: 9, isReroll: true });
  assert.equal(rerollMarkup.includes("Suivi MJ · Relance"), true);
  assert.equal(rerollMarkup.includes("Remplace le coup précédent"), true);
  assert.equal(gmMarkup.includes("Relance"), false, "A first hit is not marked");
}

run()
  .then(() => {
    console.log("damage-chat-ui.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

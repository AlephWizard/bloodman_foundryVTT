import assert from "node:assert/strict";

import {
  averageDamageFormula,
  averageSimpleDamageFormula,
  DAMAGE_POWER_TOP,
  FLAT_POWER_TOP,
  getDamagePowerTier,
  getFlatPowerTier,
  getPowerLevel,
  readDamagePower
} from "../../src/rules/damage-power.mjs";

function run() {
  // Averages of the usual dice and of formulas typed by hand.
  assert.equal(averageSimpleDamageFormula("1d4"), 2.5);
  assert.equal(averageSimpleDamageFormula("1D20"), 10.5);
  assert.equal(averageSimpleDamageFormula("3d4"), 7.5);
  assert.equal(averageSimpleDamageFormula("1d10 + 1d6"), 9);
  assert.equal(averageSimpleDamageFormula("2d10-3"), 8);
  assert.equal(averageSimpleDamageFormula("d6"), 3.5);
  assert.equal(averageSimpleDamageFormula("5"), 5);
  assert.equal(averageSimpleDamageFormula(""), null);
  assert.equal(averageSimpleDamageFormula("2d"), null);
  assert.equal(averageSimpleDamageFormula("1d0"), null);
  assert.equal(averageSimpleDamageFormula("2d6*2"), null);

  // Other formulas go to the dice engine: middle of the lowest and highest results.
  const rollFactory = formula => ({
    evaluateSync: ({ minimize, maximize }) => {
      assert.equal(formula, "2d6*2");
      if (minimize) return { total: 4 };
      if (maximize) return { total: 24 };
      return { total: 0 };
    }
  });
  assert.equal(averageDamageFormula("2d6*2", { rollFactory }), 14);
  assert.equal(averageDamageFormula("3d4", { rollFactory }), 7.5);
  assert.equal(averageDamageFormula("2d6*2"), null);
  assert.equal(averageDamageFormula("@phy", { rollFactory: () => { throw new Error("bad"); } }), null);

  // Damage ranges: 1-3, 4-5, 6-8, 9-11, 12-17, 18 and more (average rounded down).
  const tier = formula => getDamagePowerTier(averageSimpleDamageFormula(formula));
  assert.equal(tier("1d4"), 1);
  assert.equal(tier("1d6"), 1);
  assert.equal(tier("1d8"), 2);
  assert.equal(tier("1d10"), 2);
  assert.equal(tier("1d12"), 3);
  assert.equal(tier("3d4"), 3);
  assert.equal(tier("1d10+1d4"), 3);
  assert.equal(tier("2d8"), 4);
  assert.equal(tier("1d20"), 4);
  assert.equal(tier("2d10"), 4);
  assert.equal(tier("3d6+2"), 5);
  assert.equal(tier("3d10"), 5);
  assert.equal(tier("4d10+5"), DAMAGE_POWER_TOP);
  assert.equal(getDamagePowerTier(null), 0);
  assert.equal(getDamagePowerTier(0), 0);
  assert.equal(getDamagePowerTier(17.9), 5);
  assert.equal(getDamagePowerTier(18), 6);

  // Raw damage and penetration: 0, 1-2, 3-5, 6-9, 10 and more.
  assert.deepEqual([0, 1, 2, 3, 5, 6, 9, 10, 40].map(getFlatPowerTier), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(getFlatPowerTier("7"), 3);
  assert.equal(getFlatPowerTier(""), 0);
  assert.equal(getFlatPowerTier(-3), 0);
  assert.equal(FLAT_POWER_TOP, 4);

  assert.equal(getPowerLevel(3, 6), 0.5);
  assert.equal(getPowerLevel(9, 6), 1);
  assert.equal(getPowerLevel(2, 0), 0);

  // The three values of the menu at once.
  const power = readDamagePower({ degats: "4d10+5", bonus_brut: "0", penetration: 6 });
  assert.equal(power.degats.tier, 6);
  assert.equal(power.degats.top, true);
  assert.equal(power.degats.average, 27);
  assert.equal(power.bonus_brut.low, true);
  assert.equal(power.bonus_brut.level, 0);
  assert.equal(power.penetration.tier, 3);
  assert.equal(power.penetration.level, 0.75);
  assert.equal(power.heat, (1 + 0 + 0.75) / 3);
  // A formula being typed keeps the previous damage range.
  const typing = readDamagePower({ degats: "2d", bonus_brut: 10, penetration: 0 }, { previousDamageTier: 4 });
  assert.equal(typing.degats.tier, 4);
  assert.equal(typing.degats.average, null);
  assert.equal(typing.bonus_brut.top, true);
  assert.equal(readDamagePower({ degats: "1d4" }).degats.low, true);
}

run();
console.log("damage-power.test.mjs: OK");

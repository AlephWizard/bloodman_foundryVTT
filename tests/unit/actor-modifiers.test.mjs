import assert from "node:assert/strict";
import { createActorModifierRules } from "../../src/rules/actor-modifiers.mjs";

function applyFlatUpdates(target, updates) {
  for (const [path, value] of Object.entries(updates)) {
    const keys = path.split(".");
    let current = target;
    for (const key of keys.slice(0, -1)) {
      if (!current[key] || typeof current[key] !== "object") current[key] = {};
      current = current[key];
    }
    current[keys.at(-1)] = value;
  }
  return target;
}

async function run() {
  const rules = createActorModifierRules({
    characteristics: [{ key: "MEL" }, { key: "VIS" }, { key: "PHY" }]
  });

  assert.deepEqual(rules.getEffectiveModifierTotals({}), {
    label: "",
    all: 0,
    MEL: 0,
    VIS: 0,
    PHY: 0
  });

  const mixed = {
    label: "BLESSE",
    sourceVersion: 1,
    all: 5,
    MEL: -10,
    VIS: 15,
    PHY: 4,
    state: { all: -30, MEL: 0, VIS: 0, PHY: -10 }
  };
  assert.deepEqual(rules.getEffectiveModifierTotals(mixed), {
    label: "BLESSE",
    all: -25,
    MEL: -10,
    VIS: 15,
    PHY: -6
  });
  assert.equal(rules.getManualValueFromDisplayed(mixed, "PHY", 8), 18);
  assert.equal(rules.getManualValueFromDisplayed(mixed, "MEL", -12), -12);

  assert.deepEqual(rules.buildManualModifierResetUpdateData(), {
    "system.modifiers.all": 0,
    "system.modifiers.MEL": 0,
    "system.modifiers.VIS": 0,
    "system.modifiers.PHY": 0
  });
  const resetActorModifiers = {
    ...mixed,
    all: 0,
    MEL: 0,
    VIS: 0,
    PHY: 0
  };
  assert.deepEqual(rules.getEffectiveModifierTotals(resetActorModifiers), {
    label: "BLESSE",
    all: -30,
    MEL: 0,
    VIS: 0,
    PHY: -10
  });

  for (const actorType of ["personnage", "personnage-non-joueur"]) {
    const actor = {
      type: actorType,
      system: { modifiers: structuredClone(mixed) }
    };
    applyFlatUpdates(actor, rules.buildManualModifierResetUpdateData());
    const reopenedActor = JSON.parse(JSON.stringify(actor));
    assert.deepEqual(rules.getManualModifierTotals(reopenedActor.system.modifiers), {
      all: 0,
      MEL: 0,
      VIS: 0,
      PHY: 0
    });
    assert.deepEqual(rules.getEffectiveModifierTotals(reopenedActor.system.modifiers), {
      label: "BLESSE",
      all: -30,
      MEL: 0,
      VIS: 0,
      PHY: -10
    });
  }

  assert.deepEqual(
    rules.buildModifierSourceNormalizationUpdates(
      { label: "BLESSE", all: -30, MEL: 5, VIS: 0, PHY: -10 },
      { all: -30, MEL: 0, VIS: 0, PHY: -10 }
    ),
    {
      "system.modifiers.sourceVersion": 1,
      "system.modifiers.all": 0,
      "system.modifiers.state.all": -30,
      "system.modifiers.state.MEL": 0,
      "system.modifiers.state.VIS": 0,
      "system.modifiers.PHY": 0,
      "system.modifiers.state.PHY": -10
    }
  );

  const legacyActor = {
    system: {
      modifiers: { label: "BLESSE", all: -30, MEL: 5, VIS: 0, PHY: -10 }
    }
  };
  const legacyEffectiveBeforeMigration = {
    label: "BLESSE",
    all: -30,
    MEL: 5,
    VIS: 0,
    PHY: -10
  };
  applyFlatUpdates(
    legacyActor,
    rules.buildModifierSourceNormalizationUpdates(
      legacyActor.system.modifiers,
      { all: -30, MEL: 0, VIS: 0, PHY: -10 }
    )
  );
  assert.deepEqual(
    rules.getEffectiveModifierTotals(legacyActor.system.modifiers),
    legacyEffectiveBeforeMigration
  );

  assert.deepEqual(
    rules.buildModifierSourceNormalizationUpdates(
      {
        label: "BLESSE",
        sourceVersion: 1,
        all: 2,
        MEL: 3,
        VIS: 0,
        PHY: 4,
        state: { all: -30, MEL: 0, VIS: 0, PHY: -10 }
      },
      { all: -30, MEL: 0, VIS: 0, PHY: -10 }
    ),
    {}
  );
}

run()
  .then(() => {
    console.log("actor-modifiers.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

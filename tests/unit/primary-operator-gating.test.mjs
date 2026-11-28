import assert from "node:assert/strict";
import { buildActorUpdateHooks } from "../../src/hooks/actor-update.mjs";
import { buildTokenCombatHooks } from "../../src/hooks/token-combat.mjs";
import { createZeroPvStatusController } from "../../src/rules/zero-pv-status.mjs";

// With a GM and an assistant connected, both clients have user.isGM === true.
// Shared side effects must run only on the elected primary privileged client.

function getProperty(object, path) {
  return String(path || "")
    .split(".")
    .reduce((current, key) => (current == null ? undefined : current[key]), object);
}

async function withGlobals(fn) {
  const previousFoundry = globalThis.foundry;
  const previousGame = globalThis.game;
  globalThis.foundry = { utils: { getProperty } };
  globalThis.game = { user: { id: "assistant", isGM: true }, combats: [] };
  try {
    return await fn();
  } finally {
    globalThis.foundry = previousFoundry;
    globalThis.game = previousGame;
  }
}

function buildActorHooks(calls, isPrimary) {
  const record = name => async () => { calls.push(name); };
  return buildActorUpdateHooks({
    characteristics: [{ key: "PHY" }, { key: "ESP" }],
    normalizeArchetypeBonusValue: () => 0,
    normalizeCharacteristicKey: () => "",
    getItemBonusTotals: () => ({ PHY: 0, ESP: 0 }),
    normalizeActorMoveGauge: () => ({ value: 0, max: 0 }),
    setActorMoveGauge: async () => {},
    getDerivedPvMax: () => 0,
    syncZeroPvBodyStateForActor: record("zero-pv-body"),
    syncZeroPvStatusForToken: record("zero-pv-token"),
    syncZeroPvStatusForActor: record("zero-pv-actor"),
    syncInjuredStateStatusForActor: record("injured"),
    resolveInjuredStateActive: () => true,
    tokenTextureValidityCache: { delete: () => {} },
    resolveWorldActorFromTokenDocument: () => null,
    syncSceneTokenImagesFromActorImage: record("scene-images"),
    syncPrototypeTokenImageFromActorImage: record("prototype-image"),
    syncSceneTokenNamesFromActorName: record("scene-names"),
    isPrimaryPrivilegedOperator: () => isPrimary,
    bmLog: { warn: () => {} }
  });
}

function buildActor() {
  return {
    id: "npc-1",
    type: "personnage-non-joueur",
    isOwner: true,
    isToken: false,
    img: "icons/new.webp",
    name: "Goule",
    system: { resources: { pv: { current: 0 } }, modifiers: { label: "Blessé" } },
    async update() {}
  };
}

const sharedChanges = {
  name: "Goule",
  img: "icons/new.webp",
  system: { resources: { pv: { current: 0 } }, modifiers: { label: "Blessé" } }
};

async function run() {
  await withGlobals(async () => {
    const secondaryCalls = [];
    await buildActorHooks(secondaryCalls, false).onUpdateActor(buildActor(), sharedChanges, {}, "gm");
    assert.deepEqual(secondaryCalls, [], "a secondary GM must not run shared actor side effects");

    const primaryCalls = [];
    await buildActorHooks(primaryCalls, true).onUpdateActor(buildActor(), sharedChanges, {}, "gm");
    for (const expected of ["scene-names", "zero-pv-body", "zero-pv-actor", "injured", "prototype-image", "scene-images"]) {
      assert.ok(primaryCalls.includes(expected), `primary GM should run ${expected}`);
    }
  });

  await withGlobals(async () => {
    const bossRefreshes = [];
    const buildCombatHooks = isPrimary => buildTokenCombatHooks({
      bmLog: { warn: () => {} },
      getTokenActorType: () => "personnage",
      repairTokenTextureSource: async () => false,
      refreshBossSoloNpcPvMax: async () => { bossRefreshes.push(isPrimary); },
      removeTokenActionMarkers: () => {},
      isPrimaryPrivilegedOperator: () => isPrimary
    });
    const tokenDoc = { id: "t1", object: null };
    await buildCombatHooks(false).onCreateToken(tokenDoc);
    await buildCombatHooks(false).onDeleteToken(tokenDoc);
    assert.deepEqual(bossRefreshes, [], "a secondary GM must not refresh boss PV on token changes");
    await buildCombatHooks(true).onCreateToken(tokenDoc);
    await buildCombatHooks(true).onDeleteToken(tokenDoc);
    assert.deepEqual(bossRefreshes, [true, true]);
  });

  await withGlobals(async () => {
    const controller = createZeroPvStatusController({
      logger: { warn: () => {}, debug: () => {}, info: () => {} },
      getGame: () => globalThis.game,
      isPrimaryPrivilegedOperator: () => false
    });
    const effectDoc = {
      parent: { documentName: "Actor", type: "personnage-non-joueur" },
      statuses: new Set(["dead"]),
      flags: {}
    };
    assert.equal(await controller.syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc), false,
      "a secondary GM must not react to active effect changes");
  });
}

run()
  .then(() => {
    console.log("primary-operator-gating.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

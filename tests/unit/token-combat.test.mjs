import assert from "node:assert/strict";
import { buildTokenCombatHooks } from "../../src/hooks/token-combat.mjs";

function getProperty(object, path) {
  return String(path || "")
    .split(".")
    .reduce((current, key) => (current == null ? undefined : current[key]), object);
}

function setProperty(object, path, value) {
  const segments = String(path || "").split(".");
  const last = segments.pop();
  let cursor = object;
  for (const segment of segments) cursor = cursor[segment] ??= {};
  cursor[last] = value;
  return true;
}

async function withGlobals({ gameValue, foundryValue }, callback) {
  const previousGame = globalThis.game;
  const previousFoundry = globalThis.foundry;
  globalThis.game = gameValue;
  globalThis.foundry = foundryValue;
  try {
    return await callback();
  } finally {
    globalThis.game = previousGame;
    globalThis.foundry = previousFoundry;
  }
}

function createHooks(overrides = {}) {
  return buildTokenCombatHooks({
    bmLog: { warn: () => {} },
    getTokenActorType: () => "personnage",
    isMissingTokenImage: () => false,
    getSafeTokenTextureFallback: () => "",
    repairTokenTextureSource: async () => {},
    applyTransparentTokenEffectBackground: () => {},
    refreshBossSoloNpcPvMax: async () => {},
    getCombatantDisplayName: () => "",
    focusActiveCombatantToken: () => {},
    resetActiveCombatantMoveGauge: async () => {},
    resetCombatMovementHistory: async () => {},
    decrementActiveCombatantTokenHudCounters: async () => {},
    resetCombatRuntimeKeys: () => {},
    isAssistantOrHigherRole: () => true,
    stripUpdatePaths: () => false,
    tokenImageUpdatePaths: [],
    getStartedActiveCombat: () => null,
    getCombatantForToken: () => null,
    getActiveCombatant: combat => combat?.combatant || null,
    normalizeActorMoveGauge: () => ({ value: 0, max: 0 }),
    getTokenMoveDistanceInCells: () => Number.NaN,
    tokenMoveLimitEpsilon: 0.000001,
    safeWarn: () => {},
    t: key => key,
    confirmGmMoveLimitOverride: async () => false,
    setActorMoveGauge: async () => {},
    syncActorAndPrototypeImageFromTokenImage: async () => {},
    syncCombatantNameForToken: async () => {},
    getTokenPvFromUpdate: () => null,
    getTokenCurrentPv: () => Number.NaN,
    syncZeroPvStatusForToken: async () => {},
    syncNpcDeadStatusToZeroPvForToken: async () => false,
    ...overrides
  });
}

function createCombatMoveHooks({
  remaining = 0,
  moveCost = 2,
  actorType = "personnage",
  combat = null,
  confirmGmMoveLimitOverride = async () => false,
  safeWarn = () => {},
  setActorMoveGauge = async () => {}
} = {}) {
  const defaultCombatant = { id: "combatant-1", tokenId: "token-1" };
  const startedCombat = combat || {
    active: true,
    round: 1,
    turn: 0,
    id: "combat-1",
    combatant: defaultCombatant,
    combatants: [defaultCombatant]
  };
  return createHooks({
    getTokenActorType: () => actorType,
    isAssistantOrHigherRole: currentRole => Number(currentRole) >= 3,
    getStartedActiveCombat: () => startedCombat,
    getCombatantForToken: (currentCombat, tokenDoc) => currentCombat.combatants.find(
      entry => String(entry?.tokenId || "") === String(tokenDoc?.id || "")
    ) || null,
    normalizeActorMoveGauge: () => ({ value: remaining, max: 3 }),
    getTokenMoveDistanceInCells: () => moveCost,
    safeWarn,
    confirmGmMoveLimitOverride,
    setActorMoveGauge
  });
}

async function waitForQueuedPromise() {
  await new Promise(resolve => setTimeout(resolve, 0));
}

async function run() {
  await withGlobals({
    gameValue: { user: { isGM: true, id: "u1" }, actors: { get: () => null } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    let updateSourceData = null;
    const hooks = createHooks({
      getTokenActorType: () => "personnage"
    });
    hooks.onPreCreateToken({
      actor: { img: "actor-token.webp" },
      texture: { src: "icons/svg/mystery-man.svg" },
      updateSource: data => { updateSourceData = data; }
    });
    assert.deepEqual(updateSourceData, { "texture.src": "actor-token.webp", actorLink: true });
  });

  await withGlobals({
    gameValue: { user: { isGM: true, id: "u1" }, actors: { get: () => null } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    let updateSourceData = null;
    const hooks = createHooks({ getTokenActorType: () => "personnage-non-joueur" });
    hooks.onPreCreateToken({
      actorLink: true,
      actor: { img: "npc.webp" },
      texture: { src: "npc.webp" },
      updateSource: data => { updateSourceData = data; }
    });
    assert.equal(updateSourceData, null, "an explicitly linked NPC token must remain linked");
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "u1" },
      actors: { get: actorId => actorId === "mei-id" ? { name: "MEI TOGOSHI", img: "mei.webp" } : null }
    },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    let updateSourceData = null;
    const hooks = createHooks({ getTokenActorType: () => "personnage-non-joueur" });
    hooks.onPreCreateToken({
      actorId: "mei-id",
      actorLink: false,
      actor: { name: "CORPO MILITAIRE", img: "mei.webp" },
      name: "CORPO MILITAIRE",
      delta: { name: "CORPO MILITAIRE" },
      texture: { src: "mei.webp" },
      updateSource: data => { updateSourceData = data; }
    });
    assert.deepEqual(updateSourceData, {
      name: "MEI TOGOSHI",
      delta: { name: "MEI TOGOSHI" }
    });
    let initialData;
    hooks.onPreCreateToken({
      actorId: "mei-id", actorLink: false,
      actor: { name: "MEI TOGOSHI", img: "mei.webp" },
      name: "MEI TOGOSHI", texture: { src: "mei.webp" },
      updateSource: data => {
        assert.equal(Object.hasOwn(data, "delta.name"), false, "Missing ActorDelta must be initialized as a nested model");
        initialData = data;
      }
    });
    assert.deepEqual(initialData.delta, { name: "MEI TOGOSHI" });
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "u1", role: 4 },
      users: new Map([["u1", { isGM: true, id: "u1", role: 4 }]]),
      actors: { get: actorId => actorId === "mei-id" ? { name: "MEI TOGOSHI" } : null }
    },
    foundryValue: {
      utils: {
        getProperty,
        setProperty,
        flattenObject: object => object || {}
      }
    }
  }, async () => {
    const hooks = createHooks({
      getTokenActorType: () => "personnage-non-joueur",
      getStartedActiveCombat: () => null
    });
    const changes = { name: "CORPO MILITAIRE" };
    hooks.onPreUpdateToken({
      actorId: "mei-id",
      actorLink: false,
      actor: { name: "CORPO MILITAIRE" }
    }, changes, {}, "u1");
    assert.deepEqual(changes, {
      name: "MEI TOGOSHI",
      delta: { name: "MEI TOGOSHI" }
    });
  });

  await withGlobals({
    gameValue: { user: { isGM: true, id: "u1" } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    const calls = [];
    const hooks = createHooks({
      getTokenActorType: () => "personnage-non-joueur",
      getTokenPvFromUpdate: () => null,
      syncZeroPvStatusForToken: async () => {
        calls.push({ kind: "zero-pv-status" });
      },
      syncNpcDeadStatusToZeroPvForToken: async () => {
        calls.push({ kind: "dead-to-zero" });
        return true;
      }
    });

    await hooks.onUpdateToken({ id: "token-npc" }, { statuses: ["dead"] }, {}, "u1");
    assert.equal(calls.filter(entry => entry.kind === "dead-to-zero").length, 1);
    assert.equal(calls.filter(entry => entry.kind === "zero-pv-status").length, 0);
  });

  await withGlobals({
    gameValue: { user: { isGM: true, id: "u1" } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    const calls = [];
    const hooks = createHooks({
      getTokenActorType: () => "personnage-non-joueur",
      getTokenPvFromUpdate: () => 3,
      syncZeroPvStatusForToken: async (_tokenDoc, _actorType, pvCurrent) => {
        calls.push({ kind: "zero-pv-status", pvCurrent });
      },
      syncNpcDeadStatusToZeroPvForToken: async () => {
        calls.push({ kind: "dead-to-zero" });
        return true;
      }
    });

    await hooks.onUpdateToken({ id: "token-npc" }, { "delta.system.resources.pv.current": 3 }, {}, "u1");
    assert.equal(calls.filter(entry => entry.kind === "zero-pv-status").length, 1);
    assert.equal(calls.filter(entry => entry.kind === "zero-pv-status")[0].pvCurrent, 3);
    assert.equal(calls.filter(entry => entry.kind === "dead-to-zero").length, 0);
  });

  await withGlobals({
    gameValue: { user: { isGM: true, id: "u1" } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    const calls = [];
    const hooks = createHooks({
      getTokenActorType: () => "personnage",
      syncNpcDeadStatusToZeroPvForToken: async () => {
        calls.push({ kind: "dead-to-zero" });
        return true;
      }
    });

    await hooks.onUpdateToken({ id: "token-player" }, { statuses: ["dead"] }, {}, "u1");
    assert.equal(calls.length, 0);
  });

  await withGlobals({
    gameValue: { user: { isGM: false, id: "u1" } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    const calls = [];
    const hooks = createHooks({
      getTokenActorType: () => "personnage-non-joueur",
      syncNpcDeadStatusToZeroPvForToken: async () => {
        calls.push({ kind: "dead-to-zero" });
        return true;
      }
    });

    await hooks.onUpdateToken({ id: "token-npc" }, { statuses: ["dead"] }, {}, "u1");
    assert.equal(calls.length, 0);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: false, id: "player-1", role: 1 },
      users: new Map([["player-1", { isGM: false, id: "player-1", role: 1 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    const warnings = [];
    let confirmCalls = 0;
    const tokenDoc = {
      id: "token-1",
      actor: { type: "personnage", isOwner: true },
      isOwner: true,
      update: async () => {
        throw new Error("player movement should not be replayed");
      }
    };
    const hooks = createCombatMoveHooks({
      remaining: 0,
      safeWarn: message => warnings.push(message),
      confirmGmMoveLimitOverride: async () => {
        confirmCalls += 1;
        return true;
      }
    });

    const result = hooks.onPreUpdateToken(tokenDoc, { x: 100 }, { bloodmanIgnoreMoveLimit: true }, "player-1");
    assert.equal(result, false);
    assert.equal(confirmCalls, 0);
    assert.deepEqual(warnings, ["BLOODMAN.Notifications.MoveLimitExceeded"]);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: false, id: "player-1", role: 1 },
      users: new Map([["player-1", { isGM: false, id: "player-1", role: 1 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    const warnings = [];
    const activeCombatant = { id: "combatant-active", tokenId: "token-active" };
    const inactiveCombatant = { id: "combatant-inactive", tokenId: "token-inactive" };
    const combat = {
      active: true,
      round: 1,
      turn: 0,
      id: "combat-1",
      combatant: activeCombatant,
      combatants: [activeCombatant, inactiveCombatant]
    };
    const hooks = createCombatMoveHooks({ combat, remaining: 3, safeWarn: message => warnings.push(message) });
    const ownedActor = { type: "personnage", isOwner: true };

    const activeOptions = {};
    assert.equal(hooks.onPreUpdateToken(
      { id: "token-active", actor: ownedActor, isOwner: true },
      { x: 100 },
      activeOptions,
      "player-1"
    ), undefined);
    assert.equal(activeOptions.bloodmanMoveCost, 2);

    assert.equal(hooks.onPreUpdateToken(
      { id: "token-inactive", actor: ownedActor, isOwner: true },
      { y: 100 },
      {},
      "player-1"
    ), false);

    assert.equal(hooks.onPreUpdateToken(
      { id: "token-outside-combat", actor: ownedActor, isOwner: true },
      { x: 100 },
      {},
      "player-1"
    ), false);

    assert.equal(hooks.onPreUpdateToken(
      { id: "token-active", actor: { type: "personnage", isOwner: false }, isOwner: false },
      { x: 100 },
      {},
      "player-1"
    ), false);

    combat.combatant = inactiveCombatant;
    combat.turn = 1;
    const nextTurnOptions = {};
    assert.equal(hooks.onPreUpdateToken(
      { id: "token-inactive", actor: ownedActor, isOwner: true },
      { x: 100 },
      nextTurnOptions,
      "player-1"
    ), undefined);
    assert.equal(nextTurnOptions.bloodmanMoveCost, 2);
    assert.equal(hooks.onPreUpdateToken(
      { id: "token-active", actor: ownedActor, isOwner: true },
      { x: 100 },
      {},
      "player-1"
    ), false);

    assert.deepEqual(warnings, [
      "BLOODMAN.Notifications.MoveRestrictedToActiveTurn",
      "BLOODMAN.Notifications.MoveRestrictedToActiveTurn",
      "BLOODMAN.Notifications.MoveRestrictedToActiveTurn",
      "BLOODMAN.Notifications.MoveRestrictedToActiveTurn"
    ]);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: false, id: "player-1", role: 1 },
      users: new Map([["player-1", { isGM: false, id: "player-1", role: 1 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    const hooks = createHooks({ getStartedActiveCombat: () => null });
    assert.equal(hooks.onPreUpdateToken(
      { id: "token-1", actor: { type: "personnage", isOwner: true }, isOwner: true },
      { x: 100 },
      {},
      "player-1"
    ), undefined);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "gm-1", role: 4 },
      users: new Map([["gm-1", { isGM: true, id: "gm-1", role: 4 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    let confirmCalls = 0;
    const options = {};
    const hooks = createCombatMoveHooks({
      remaining: 3,
      confirmGmMoveLimitOverride: async () => {
        confirmCalls += 1;
        return true;
      }
    });

    const result = hooks.onPreUpdateToken({ id: "token-1", actor: { type: "personnage" } }, { x: 100 }, options, "gm-1");
    assert.equal(result, undefined);
    assert.equal(confirmCalls, 0);
    assert.equal(options.bloodmanMoveCost, 2);
    assert.equal(options.bloodmanMoveCombatId, "combat-1");
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "gm-1", role: 4 },
      users: new Map([["gm-1", { isGM: true, id: "gm-1", role: 4 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    let confirmCalls = 0;
    let updateCalls = 0;
    const tokenDoc = {
      id: "token-1",
      actor: { type: "personnage" },
      update: async () => {
        updateCalls += 1;
      }
    };
    const hooks = createCombatMoveHooks({
      remaining: 0,
      confirmGmMoveLimitOverride: async () => {
        confirmCalls += 1;
        return false;
      }
    });

    const result = hooks.onPreUpdateToken(tokenDoc, { x: 100 }, {}, "gm-1");
    await waitForQueuedPromise();
    assert.equal(result, false);
    assert.equal(confirmCalls, 1);
    assert.equal(updateCalls, 0);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "gm-1", role: 4 },
      users: new Map([["gm-1", { isGM: true, id: "gm-1", role: 4 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    let confirmCalls = 0;
    const updates = [];
    const tokenDoc = {
      id: "token-1",
      actor: { type: "personnage" },
      update: async (changes, options) => {
        updates.push({ changes, options });
      }
    };
    const hooks = createCombatMoveHooks({
      remaining: 0,
      confirmGmMoveLimitOverride: async () => {
        confirmCalls += 1;
        return true;
      }
    });

    const result = hooks.onPreUpdateToken(tokenDoc, { x: 100 }, {}, "gm-1");
    await waitForQueuedPromise();
    assert.equal(result, false);
    assert.equal(confirmCalls, 1);
    assert.deepEqual(updates, [{
      changes: { x: 100 },
      options: { bloodmanGmMoveLimitOverrideConfirmed: true }
    }]);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "gm-1", role: 4 },
      users: new Map([["gm-1", { isGM: true, id: "gm-1", role: 4 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    const moveGaugeUpdates = [];
    const options = { bloodmanGmMoveLimitOverrideConfirmed: true };
    const tokenDoc = { id: "token-1", actor: { type: "personnage" } };
    const hooks = createCombatMoveHooks({
      remaining: 0,
      setActorMoveGauge: async (_actor, value, max) => {
        moveGaugeUpdates.push({ value, max });
      }
    });

    const result = hooks.onPreUpdateToken(tokenDoc, { x: 100 }, options, "gm-1");
    assert.equal(result, undefined);
    assert.equal(options.bloodmanMoveCost, 2);
    assert.equal(options.bloodmanMoveCombatId, "combat-1");
    await hooks.onUpdateToken(tokenDoc, { x: 100 }, options, "gm-1");
    assert.deepEqual(moveGaugeUpdates, [{ value: 0, max: 3 }]);
  });

  await withGlobals({
    gameValue: {
      user: { isGM: true, id: "gm-1", role: 4 },
      users: new Map([["gm-1", { isGM: true, id: "gm-1", role: 4 }]]),
      actors: { get: () => null }
    },
    foundryValue: {
      utils: {
        getProperty,
        flattenObject: object => object || {},
        deepClone: value => JSON.parse(JSON.stringify(value ?? {}))
      }
    }
  }, async () => {
    const warnings = [];
    const hooks = createCombatMoveHooks({ remaining: 0, safeWarn: message => warnings.push(message) });

    assert.equal(hooks.onPreUpdateToken(
      { id: "token-outside-combat", actor: { type: "personnage-non-joueur" } },
      { x: 100 },
      {},
      "gm-1"
    ), undefined);
    assert.deepEqual(warnings, []);
  });

  // Audit E2 (09/12/2026): the image of a token is copied to its actor by the primary GM only.
  await withGlobals({
    gameValue: { user: { isGM: true, id: "assistant" }, actors: { get: () => null } },
    foundryValue: { utils: { getProperty } }
  }, async () => {
    let imageSyncs = 0;
    const secondary = createHooks({
      isPrimaryPrivilegedOperator: () => false,
      syncActorAndPrototypeImageFromTokenImage: async () => { imageSyncs += 1; }
    });
    await secondary.onUpdateToken({ id: "token-1" }, { texture: { src: "new.webp" } }, {}, "gm-1");
    assert.equal(imageSyncs, 0);
    const primary = createHooks({
      isPrimaryPrivilegedOperator: () => true,
      syncActorAndPrototypeImageFromTokenImage: async () => { imageSyncs += 1; }
    });
    await primary.onUpdateToken({ id: "token-1" }, { texture: { src: "new.webp" } }, {}, "gm-1");
    assert.equal(imageSyncs, 1);
  });
}

run()
  .then(() => {
    console.log("token-combat.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

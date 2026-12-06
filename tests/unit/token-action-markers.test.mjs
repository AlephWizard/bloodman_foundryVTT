import assert from "node:assert/strict";
import {
  TOKEN_ACTION_COMPLEX,
  TOKEN_ACTION_MARKER_ACTIVE_FLAG,
  TOKEN_ACTION_MARKER_FLAG,
  TOKEN_ACTION_SIMPLE,
  buildTokenActionMarkerStateUpdate,
  canUserControlCombatantActionMarker,
  createTokenActionMarkerController,
  normalizeTokenActionMarkerState
} from "../../src/ui/token-action-markers.mjs";

async function withGlobals(globals, callback) {
  const previousConst = globalThis.CONST;
  globalThis.CONST = globals.CONST;
  try {
    return await callback();
  } finally {
    globalThis.CONST = previousConst;
  }
}

function createFlaggableDocument(id) {
  return {
    id,
    flags: {},
    getFlag(systemId, key) {
      return this.flags?.[systemId]?.[key];
    },
    async setFlag(systemId, key, value) {
      this.flags[systemId] = this.flags[systemId] || {};
      this.flags[systemId][key] = value;
      return value;
    }
  };
}

function createCombatFixture() {
  const gm = { id: "gm", isGM: true, role: 4 };
  const player = { id: "player", isGM: false, role: 1 };
  const outsider = { id: "outsider", isGM: false, role: 1 };
  const actorA = {
    id: "actor-a",
    testUserPermission: user => user?.id === "player"
  };
  const actorB = {
    id: "actor-b",
    testUserPermission: () => false
  };
  const combat = createFlaggableDocument("combat-1");
  const nextTurnCalls = [];
  combat.nextTurn = async () => {
    nextTurnCalls.push({
      round: combat.round,
      turn: combat.turn,
      combatantId: combat.combatant?.id || ""
    });
    return true;
  };
  const combatantA = {
    ...createFlaggableDocument("combatant-a"),
    tokenId: "token-a",
    token: { id: "token-a", actor: actorA },
    actor: actorA,
    combat
  };
  const combatantB = {
    ...createFlaggableDocument("combatant-b"),
    tokenId: "token-b",
    token: { id: "token-b", actor: actorB },
    actor: actorB,
    combat
  };
  const combatants = [combatantA, combatantB];
  combat.active = true;
  combat.round = 1;
  combat.turn = 0;
  combat.turns = combatants;
  combat.combatants = {
    get: id => combatants.find(combatant => combatant.id === id) || null,
    [Symbol.iterator]: function* iterator() {
      yield* combatants;
    }
  };
  combat.combatant = combatantA;
  return { gm, player, outsider, actorA, combat, combatantA, combatantB, nextTurnCalls };
}

function createFakePixi({ withEvents = false } = {}) {
  class Container {
    constructor() {
      this.children = [];
      this.parent = null;
      this.handlers = {};
      if (withEvents) {
        this.on = (eventName, handler) => {
          this.handlers[eventName] = handler;
        };
      }
    }

    addChild(child) {
      this.children.push(child);
      child.parent = this;
      return child;
    }

    removeChild(child) {
      this.children = this.children.filter(entry => entry !== child);
      child.parent = null;
      return child;
    }

    destroy(options) {
      this.destroyed = true;
      if (options?.children) for (const child of this.children) child.destroy?.(options);
    }
  }

  class Graphics extends Container {
    constructor() {
      super();
      this.circles = [];
    }

    lineStyle() {
      return this;
    }

    beginFill(color, alpha) {
      this.fill = { color, alpha };
      return this;
    }

    drawCircle(x, y, radius) {
      this.circles.push({ x, y, radius, ...this.fill });
      return this;
    }

    endFill() {
      return this;
    }
  }

  class Rectangle {
    constructor(x, y, width, height) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }
  }

  return {
    Container,
    Graphics,
    Rectangle
  };
}

async function waitForQueuedPromise() {
  await new Promise(resolve => setTimeout(resolve, 0));
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function runConcurrencyTests() {
  const { gm, player, outsider, combat, combatantA, combatantB } = createCombatFixture();
  const game = {
    user: gm,
    combat,
    combats: new Map([[combat.id, combat]]),
    users: new Map([[gm.id, gm], [player.id, player], [outsider.id, outsider]])
  };
  const baseOptions = {
    getGame: () => game,
    getCanvas: () => ({ tokens: { placeables: [] } }),
    getPixi: () => null,
    isCurrentUserPrimaryPrivilegedOperator: () => true
  };
  const spent = { simpleAvailable: false, complexAvailable: false };
  const advanceGate = deferred();
  let advanceCalls = 0;
  const directController = createTokenActionMarkerController({
    ...baseOptions,
    advanceCombatTurn: async () => {
      advanceCalls += 1;
      await advanceGate.promise;
      return true;
    }
  });
  const firstAdvance = directController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent);
  const repeatedAdvance = directController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent);
  assert.equal(advanceCalls, 1, "The turn is reserved before its asynchronous update completes");
  assert.equal(await repeatedAdvance, false);
  advanceGate.resolve();
  assert.equal(await firstAdvance, true);
  assert.equal(await directController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent), false);

  let retryCalls = 0;
  const rejectedAdvance = deferred();
  const retryController = createTokenActionMarkerController({
    ...baseOptions,
    advanceCombatTurn: async () => {
      retryCalls += 1;
      if (retryCalls === 1) await rejectedAdvance.promise;
      return true;
    }
  });
  const failingAdvance = retryController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent);
  assert.equal(await retryController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent), false);
  rejectedAdvance.reject(new Error("simulated update failure"));
  assert.equal(await failingAdvance, false);
  assert.equal(await retryController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spent), true);
  assert.equal(retryCalls, 2, "An unsuccessful advance releases its reservation for retry");

  const writeFailureFixture = createCombatFixture();
  const failingCombatant = writeFailureFixture.combatantA;
  const originalFailingSetFlag = failingCombatant.setFlag;
  let writeAttempts = 0;
  let successfulWriteAdvances = 0;
  const rejectedWrite = deferred();
  failingCombatant.setFlag = async function (...args) {
    writeAttempts += 1;
    if (writeAttempts === 1) await rejectedWrite.promise;
    return originalFailingSetFlag.apply(this, args);
  };
  const writeRetryController = createTokenActionMarkerController({
    ...baseOptions,
    advanceCombatTurn: async () => {
      successfulWriteAdvances += 1;
      return successfulWriteAdvances > 1;
    }
  });
  const failedWrite = writeRetryController.consumeCombatantActionMarker(failingCombatant, TOKEN_ACTION_SIMPLE);
  const queuedAfterFailure = writeRetryController.consumeCombatantActionMarker(failingCombatant, TOKEN_ACTION_COMPLEX);
  await waitForQueuedPromise();
  const checkedFailure = assert.rejects(failedWrite, /simulated flag write failure/);
  rejectedWrite.reject(new Error("simulated flag write failure"));
  await checkedFailure;
  assert.equal(await queuedAfterFailure, true, "A rejected write does not poison the combat queue");
  assert.equal(writeRetryController.getCombatantState(failingCombatant).simpleAvailable, true);
  assert.equal(writeRetryController.getCombatantState(failingCombatant).complexAvailable, false);
  assert.equal(await writeRetryController.consumeCombatantActionMarker(failingCombatant, TOKEN_ACTION_SIMPLE), true);
  assert.equal(successfulWriteAdvances, 1);
  const writesBeforeRetry = writeAttempts;
  assert.equal(await writeRetryController.consumeCombatantActionMarker(failingCombatant, TOKEN_ACTION_SIMPLE), true);
  assert.equal(writeAttempts, writesBeforeRetry, "Retrying a failed turn advance does not consume or rewrite an action again");
  assert.equal(successfulWriteAdvances, 2);

  let stateWrites = 0;
  const firstWriteEntered = deferred();
  const firstWriteRelease = deferred();
  const originalSetFlag = combatantA.setFlag;
  combatantA.setFlag = async function (...args) {
    stateWrites += 1;
    if (stateWrites === 1) {
      firstWriteEntered.resolve();
      await firstWriteRelease.promise;
    }
    return originalSetFlag.apply(this, args);
  };
  let consumedAdvanceCalls = 0;
  const consumeController = createTokenActionMarkerController({
    ...baseOptions,
    advanceCombatTurn: async () => {
      consumedAdvanceCalls += 1;
      await waitForQueuedPromise();
      return true;
    }
  });
  const simple = consumeController.consumeCombatantActionMarker(combatantA, TOKEN_ACTION_SIMPLE);
  const complex = consumeController.consumeCombatantActionMarker(combatantA, TOKEN_ACTION_COMPLEX);
  const repeatedSimple = consumeController.consumeCombatantActionMarker(combatantA, TOKEN_ACTION_SIMPLE);
  await firstWriteEntered.promise;
  assert.equal(stateWrites, 1, "Concurrent action changes wait for the previous document write");
  firstWriteRelease.resolve();
  assert.deepEqual(await Promise.all([simple, complex, repeatedSimple]), [true, true, false]);
  assert.equal(stateWrites, 2);
  assert.equal(consumedAdvanceCalls, 1);
  assert.deepEqual(consumeController.getCombatantState(combatantA), {
    ...spent,
    turnKey: "",
    updatedAt: combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].updatedAt
  });

  const payload = {
    combatId: combat.id,
    combatantId: combatantA.id,
    requesterId: outsider.id,
    action: TOKEN_ACTION_SIMPLE,
    turnKey: "combat-1:1:0:combatant-a"
  };
  const ownerContext = { requester: player, senderId: player.id };
  assert.equal(await consumeController.handleConsumeCombatActionMarkerRequest(payload), false);
  assert.equal(await consumeController.handleConsumeCombatActionMarkerRequest(payload, { requester: player, senderId: gm.id }), false);

  combat.turn = 1;
  combat.combatant = combatantB;
  await consumeController.ensureActiveCombatantActionMarkers(combat);
  combat.turn = 0;
  combat.combatant = combatantA;
  const resetOne = consumeController.ensureActiveCombatantActionMarkers(combat);
  const resetTwo = consumeController.ensureActiveCombatantActionMarkers(combat);
  const writesBeforeReset = stateWrites;
  assert.deepEqual(await Promise.all([resetOne, resetTwo]), [true, false]);
  assert.equal(stateWrites, writesBeforeReset + 1, "Duplicate render/update hooks do not regrant actions twice");
  const requestOne = consumeController.handleConsumeCombatActionMarkerRequest(payload, ownerContext);
  const requestTwo = consumeController.handleConsumeCombatActionMarkerRequest(payload, ownerContext);
  const writesBeforeRequests = stateWrites;
  assert.deepEqual(await Promise.all([requestOne, requestTwo]), [true, false]);
  assert.equal(stateWrites, writesBeforeRequests + 1, "Authenticated duplicate socket requests consume an action once");
  assert.equal(consumeController.getCombatantState(combatantA).complexAvailable, true);

  delete combat.flags.bloodman[TOKEN_ACTION_MARKER_ACTIVE_FLAG];
  const staleReset = consumeController.ensureActiveCombatantActionMarkers(combat);
  const staleRequest = consumeController.handleConsumeCombatActionMarkerRequest({ ...payload, action: TOKEN_ACTION_COMPLEX }, ownerContext);
  combat.turn = 1;
  combat.combatant = combatantB;
  const beforeStale = stateWrites;
  assert.deepEqual(await Promise.all([staleReset, staleRequest]), [false, false]);
  assert.equal(stateWrites, beforeStale, "Queued work for an old turn cannot alter its actions after a turn change");
  assert.equal(await consumeController.handleConsumeCombatActionMarkerRequest(payload, ownerContext), false);
}

// The pellets of the combatant whose turn it is breathe, any pellet grows under the mouse, a spent one
// shrinks away and a pellet given back for a new turn pops in. Time and frames are driven by hand.
async function runMotionTests() {
  const { gm, combat, combatantA, combatantB } = createCombatFixture();
  const PIXI = createFakePixi({ withEvents: true });
  const makeToken = id => {
    const token = new PIXI.Container();
    token.id = id;
    token.w = 100;
    token.h = 100;
    token.document = { id };
    return token;
  };
  const tokenA = makeToken("token-a");
  const tokenB = makeToken("token-b");
  combatantA.token.object = tokenA;
  combatantB.token.object = tokenB;
  for (const combatant of [combatantA, combatantB]) {
    await combatant.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, { simpleAvailable: true, complexAvailable: true });
  }
  let time = 1000;
  const ticker = {
    callbacks: new Set(),
    add(callback) { this.callbacks.add(callback); },
    remove(callback) { this.callbacks.delete(callback); }
  };
  const frame = ms => {
    time += ms;
    for (const callback of [...ticker.callbacks]) callback();
  };
  const gameValue = { user: gm, combat, combats: { get: () => combat } };
  const tokens = { "token-a": tokenA, "token-b": tokenB };
  const controller = createTokenActionMarkerController({
    getGame: () => gameValue,
    getCanvas: () => ({
      tokens: { placeables: [tokenA, tokenB], get: id => tokens[id] || null },
      scene: { dimensions: { size: 100 }, tokens: { get: id => tokens[id] || null } }
    }),
    getPixi: () => PIXI,
    getTicker: () => ticker,
    now: () => time,
    prefersReducedMotion: () => false,
    isCurrentUserPrimaryPrivilegedOperator: () => true,
    advanceCombatTurn: async () => false
  });
  const pelletOf = (token, action) => token.__bloodmanActionMarkerContainer?.children
    .find(child => child.name === `bloodman-action-marker-${action}`) || null;

  // Turn of A: A's pellets breathe with their halo, B's stay still and no frame is spent on them.
  assert.equal(controller.refreshTokenActionMarkers(tokenA), true);
  assert.equal(controller.refreshTokenActionMarkers(tokenB), true);
  frame(600);
  const simpleA = pelletOf(tokenA, "simple");
  assert.ok(simpleA.scale.x > 1.05 && simpleA.scale.x <= 1.14 + 1e-9);
  assert.ok(simpleA.children[0].alpha > 0);
  const simpleB = pelletOf(tokenB, "simple");
  assert.equal(simpleB.scale.x, 1);
  assert.equal(simpleB.children[0].alpha, 0);

  // Foundry refreshes tokens all the time: an unchanged group is kept.
  const groupA = tokenA.__bloodmanActionMarkerContainer;
  assert.equal(controller.refreshTokenActionMarkers(tokenA), true);
  assert.equal(tokenA.__bloodmanActionMarkerContainer, groupA);

  // Mouse over B's simple pellet: it grows to 1.35 and glows, then comes back when the mouse leaves.
  const groupB = tokenB.__bloodmanActionMarkerContainer;
  groupB.handlers.pointermove({ x: simpleB.x, y: simpleB.y });
  frame(80);
  assert.ok(simpleB.scale.x > 1 && simpleB.scale.x < 1.35);
  frame(100);
  assert.ok(Math.abs(simpleB.scale.x - 1.35) < 1e-9);
  assert.equal(simpleB.children[0].alpha, 1);
  assert.equal(pelletOf(tokenB, "complex").scale.x, 1);
  groupB.handlers.pointerleave({});
  frame(200);
  assert.equal(simpleB.scale.x, 1);

  // A spends the simple action: its pellet leaves the group, shrinks away on the token, then is gone.
  await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, { simpleAvailable: false, complexAvailable: true });
  assert.equal(controller.refreshTokenActionMarkers(tokenA), true);
  assert.equal(simpleA.parent, tokenA);
  assert.equal(pelletOf(tokenA, "simple"), null);
  assert.ok(pelletOf(tokenA, "complex"));
  frame(175);
  assert.ok(simpleA.scale.x < 1 && simpleA.alpha < 1);
  frame(200);
  assert.equal(simpleA.destroyed, true);
  assert.equal(tokenA.children.includes(simpleA), false);

  // Both spent: nothing left on A. Given back for a new turn: they pop in from nothing.
  await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, { simpleAvailable: false, complexAvailable: false });
  assert.equal(controller.refreshTokenActionMarkers(tokenA), false);
  frame(400);
  assert.equal(tokenA.__bloodmanActionMarkerContainer, null);
  await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, { simpleAvailable: true, complexAvailable: true });
  assert.equal(controller.refreshTokenActionMarkers(tokenA), true);
  assert.ok(pelletOf(tokenA, "simple").scale.x < 0.1);
  frame(300);
  assert.ok(pelletOf(tokenA, "simple").scale.x >= 1);

  // Turn of B: A's pellets stop breathing, B's start.
  combat.turn = 1;
  combat.combatant = combatantB;
  controller.refreshTokenActionMarkers(tokenA);
  controller.refreshTokenActionMarkers(tokenB);
  frame(600);
  assert.equal(pelletOf(tokenA, "simple").scale.x, 1);
  assert.ok(pelletOf(tokenB, "simple").scale.x > 1);

  // The combat ends: nothing is left to animate.
  controller.clearAllTokenActionMarkers();
  frame(16);
  assert.equal(ticker.callbacks.size, 0);
}

async function run() {
  await withGlobals({
    CONST: { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } }
  }, async () => {
    assert.deepEqual(normalizeTokenActionMarkerState({
      simpleAvailable: "false",
      complexAvailable: "1",
      turnKey: "k",
      updatedAt: "12"
    }), {
      simpleAvailable: false,
      complexAvailable: true,
      turnKey: "k",
      updatedAt: 12
    });

    assert.equal(
      buildTokenActionMarkerStateUpdate({ simpleAvailable: true, complexAvailable: true }, TOKEN_ACTION_COMPLEX, false).complexAvailable,
      false
    );
    assert.equal(buildTokenActionMarkerStateUpdate({}, "invalid", false), null);

    const { gm, player, outsider, combat, combatantA, combatantB, nextTurnCalls } = createCombatFixture();
    assert.equal(canUserControlCombatantActionMarker(combatantA, gm, { combat }), true);
    assert.equal(canUserControlCombatantActionMarker(combatantA, player, { combat }), true);
    assert.equal(canUserControlCombatantActionMarker(combatantA, outsider, { combat }), false);

    let currentUser = gm;
    const socketPayloads = [];
    const warnings = [];
    const gameValue = {
      get user() {
        return currentUser;
      },
      users: new Map([[gm.id, gm], [player.id, player], [outsider.id, outsider]]),
      combats: new Map([[combat.id, combat]]),
      combat
    };
    const controller = createTokenActionMarkerController({
      systemId: "bloodman",
      systemSocket: "system.bloodman",
      getGame: () => gameValue,
      getCanvas: () => ({ tokens: { placeables: [] }, scene: { tokens: { get: () => null } } }),
      getPixi: () => null,
      hasSocket: () => true,
      socketEmit: (channel, payload) => {
        socketPayloads.push({ channel, payload });
        return true;
      },
      hasActivePrivilegedOperator: () => true,
      isCurrentUserPrimaryPrivilegedOperator: () => currentUser?.isGM === true,
      safeWarn: message => warnings.push(message),
      translate: key => key
    });
    const handleRequest = data => controller.handleConsumeCombatActionMarkerRequest({
      ...data,
      turnKey: `${combat.id}:${combat.round}:${combat.turn}:${data.combatantId}`
    }, { requester: gameValue.users.get(data.requesterId), senderId: data.requesterId });

    await controller.ensureActiveCombatantActionMarkers(combat);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, true);
    assert.equal(combat.flags.bloodman[TOKEN_ACTION_MARKER_ACTIVE_FLAG].combatantId, "combatant-a");

    await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, {
      simpleAvailable: true,
      complexAvailable: false
    });
    combat.turn = 1;
    combat.combatant = combatantB;
    await controller.ensureActiveCombatantActionMarkers(combat);
    combat.turn = 0;
    combat.combatant = combatantA;
    await controller.ensureActiveCombatantActionMarkers(combat);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, true);

    currentUser = player;
    const playerInitResult = await controller.initializeCombatantActionMarkers({
      ...createFlaggableDocument("combatant-c"),
      tokenId: "token-c",
      token: { id: "token-c", actor: { testUserPermission: () => true } },
      combat
    });
    assert.equal(playerInitResult, false);

    const playerResult = await controller.consumeCombatantActionMarker(combatantA, TOKEN_ACTION_SIMPLE);
    assert.equal(playerResult, true);
    assert.equal(socketPayloads.length, 1);
    assert.equal(socketPayloads[0].channel, "system.bloodman");
    assert.deepEqual(socketPayloads[0].payload, {
      type: "consumeCombatActionMarker",
      requesterId: "player",
      combatId: "combat-1",
      combatantId: "combatant-a",
      action: TOKEN_ACTION_SIMPLE,
      turnKey: "combat-1:1:0:combatant-a"
    });

    currentUser = gm;
    const handled = await handleRequest(socketPayloads[0].payload);
    assert.equal(handled, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, false);
    assert.equal(nextTurnCalls.length, 0);

    const denied = await handleRequest({
      ...socketPayloads[0].payload,
      requesterId: "outsider",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(denied, false);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, true);
    assert.deepEqual(warnings, []);

    const inactiveConsumed = await handleRequest({
      ...socketPayloads[0].payload,
      combatantId: "combatant-b",
      requesterId: "gm",
      action: TOKEN_ACTION_SIMPLE
    });
    assert.equal(inactiveConsumed, true);
    await handleRequest({
      ...socketPayloads[0].payload,
      combatantId: "combatant-b",
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(nextTurnCalls.length, 0);

    const activeComplexConsumed = await handleRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(activeComplexConsumed, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, false);
    assert.deepEqual(nextTurnCalls, [{ round: 1, turn: 0, combatantId: "combatant-a" }]);

    await handleRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(nextTurnCalls.length, 1);

    combat.turn = 1;
    combat.combatant = combatantB;
    await controller.ensureActiveCombatantActionMarkers(combat);
    combat.turn = 0;
    combat.combatant = combatantA;
    await controller.ensureActiveCombatantActionMarkers(combat);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, true);

    await handleRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_SIMPLE
    });
    assert.equal(nextTurnCalls.length, 1);
    await handleRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.deepEqual(nextTurnCalls[1], { round: 1, turn: 0, combatantId: "combatant-a" });

    let fallbackSocketCalls = 0;
    const fallbackController = createTokenActionMarkerController({
      systemId: "bloodman",
      systemSocket: "system.bloodman",
      getGame: () => gameValue,
      getCanvas: () => ({ tokens: { placeables: [] }, scene: { tokens: { get: () => null } } }),
      getPixi: () => null,
      hasSocket: () => true,
      socketEmit: () => {
        fallbackSocketCalls += 1;
        return true;
      },
      hasActivePrivilegedOperator: () => false,
      isCurrentUserPrimaryPrivilegedOperator: () => false,
      safeWarn: message => warnings.push(message),
      translate: key => key
    });
    await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, {
      simpleAvailable: true,
      complexAvailable: true
    });
    currentUser = player;
    const fallbackResult = await fallbackController.consumeCombatantActionMarker(combatantA, TOKEN_ACTION_SIMPLE);
    assert.equal(fallbackResult, true);
    assert.equal(fallbackSocketCalls, 0);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, false);

    let retryAdvanceCalls = 0;
    const retryController = createTokenActionMarkerController({
      getGame: () => gameValue,
      getCanvas: () => ({ tokens: { placeables: [] }, scene: { tokens: { get: () => null } } }),
      getPixi: () => null,
      isCurrentUserPrimaryPrivilegedOperator: () => true,
      advanceCombatTurn: async () => {
        retryAdvanceCalls += 1;
        return retryAdvanceCalls > 1;
      }
    });
    currentUser = gm;
    const spentState = { simpleAvailable: false, complexAvailable: false };
    assert.equal(await retryController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spentState), false);
    assert.equal(await retryController.advanceCombatAfterActionMarkerUpdate(combatantA, combat, spentState), true);
    assert.equal(retryAdvanceCalls, 2);

    currentUser = gm;
    const PIXI = createFakePixi();
    const tokenObject = new PIXI.Container();
    tokenObject.id = "token-a";
    tokenObject.x = 200;
    tokenObject.y = 300;
    tokenObject.w = 100;
    tokenObject.h = 100;
    tokenObject.document = { id: "token-a" };
    combatantA.token.object = tokenObject;
    await combatantA.setFlag("bloodman", TOKEN_ACTION_MARKER_FLAG, {
      simpleAvailable: true,
      complexAvailable: true
    });
    const renderController = createTokenActionMarkerController({
      systemId: "bloodman",
      systemSocket: "system.bloodman",
      getGame: () => gameValue,
      getCanvas: () => ({
        tokens: {
          placeables: [tokenObject],
          get: tokenId => (tokenId === "token-a" ? tokenObject : null)
        },
        scene: { dimensions: { size: 100 }, tokens: { get: () => tokenObject } }
      }),
      getPixi: () => PIXI,
      isCurrentUserPrimaryPrivilegedOperator: () => true,
      safeWarn: message => warnings.push(message),
      translate: key => key
    });

    assert.equal(renderController.refreshTokenActionMarkers(tokenObject), true);
    const container = tokenObject.__bloodmanActionMarkerContainer;
    assert.equal(container.parent, tokenObject);
    assert.equal(container.x, 50);
    assert.equal(container.y < 100, true);
    assert.equal(container.y > 0, true);
    assert.equal(container.hitArea.width > 0, true);
    const simpleSprite = container.children.find(sprite => sprite.name === "bloodman-action-marker-simple");
    assert.ok(simpleSprite);
    // Red complex pellet above, green simple pellet below it, both on the right.
    const complexSprite = container.children.find(sprite => sprite.name === "bloodman-action-marker-complex");
    assert.ok(complexSprite);
    assert.equal(complexSprite.y < simpleSprite.y, true);
    assert.equal(simpleSprite.x > complexSprite.x, true);
    // A round pellet in the action colour, about a third larger than the old gears (radius 50 -> 18.5 px).
    const simpleDisc = simpleSprite.children.at(-1).circles[0];
    assert.equal(simpleDisc.color, 0x22c33a);
    assert.equal(simpleDisc.radius, 18.5 / 2);
    assert.equal(complexSprite.children.at(-1).circles[0].color, 0xe04848);
    assert.equal(typeof simpleSprite.pointertap, "function");
    simpleSprite.pointertap({ pointerType: "touch", stopPropagation() {}, preventDefault() {} });
    await waitForQueuedPromise();
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, false);
    const rerenderedContainer = tokenObject.__bloodmanActionMarkerContainer;
    assert.equal(typeof rerenderedContainer.pointertap, "function");
    assert.equal(rerenderedContainer.pointerdown, undefined);
    rerenderedContainer.pointertap({ pointerType: "mouse", x: 0, stopPropagation() {}, preventDefault() {} });
    await waitForQueuedPromise();
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, false);
    await runConcurrencyTests();
    await runMotionTests();
  });
}

run()
  .then(() => {
    console.log("token-action-markers.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

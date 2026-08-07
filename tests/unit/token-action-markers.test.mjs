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

function createFakePixi() {
  class Container {
    constructor() {
      this.children = [];
      this.parent = null;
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

    destroy() {
      this.destroyed = true;
    }
  }

  class Sprite extends Container {
    constructor(texture) {
      super();
      this.texture = texture;
      this.handlers = {};
      this.anchor = {
        set: (x, y) => {
          this.anchorX = x;
          this.anchorY = y;
        }
      };
    }

    on(eventName, handler) {
      this.handlers[eventName] = handler;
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
    Sprite,
    Rectangle,
    Texture: { from: path => ({ path }) }
  };
}

async function waitForQueuedPromise() {
  await new Promise(resolve => setTimeout(resolve, 0));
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
      action: TOKEN_ACTION_SIMPLE
    });

    currentUser = gm;
    const handled = await controller.handleConsumeCombatActionMarkerRequest(socketPayloads[0].payload);
    assert.equal(handled, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, false);
    assert.equal(nextTurnCalls.length, 0);

    const denied = await controller.handleConsumeCombatActionMarkerRequest({
      ...socketPayloads[0].payload,
      requesterId: "outsider",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(denied, false);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, true);
    assert.deepEqual(warnings, []);

    const inactiveConsumed = await controller.handleConsumeCombatActionMarkerRequest({
      ...socketPayloads[0].payload,
      combatantId: "combatant-b",
      requesterId: "gm",
      action: TOKEN_ACTION_SIMPLE
    });
    assert.equal(inactiveConsumed, true);
    await controller.handleConsumeCombatActionMarkerRequest({
      ...socketPayloads[0].payload,
      combatantId: "combatant-b",
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(nextTurnCalls.length, 0);

    const activeComplexConsumed = await controller.handleConsumeCombatActionMarkerRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_COMPLEX
    });
    assert.equal(activeComplexConsumed, true);
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, false);
    assert.deepEqual(nextTurnCalls, [{ round: 1, turn: 0, combatantId: "combatant-a" }]);

    await controller.handleConsumeCombatActionMarkerRequest({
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

    await controller.handleConsumeCombatActionMarkerRequest({
      ...socketPayloads[0].payload,
      requesterId: "gm",
      action: TOKEN_ACTION_SIMPLE
    });
    assert.equal(nextTurnCalls.length, 1);
    await controller.handleConsumeCombatActionMarkerRequest({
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
    assert.equal(typeof simpleSprite.handlers.pointerdown, "function");
    simpleSprite.handlers.pointerdown({ stopPropagation() {}, preventDefault() {} });
    await waitForQueuedPromise();
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].simpleAvailable, false);
    const rerenderedContainer = tokenObject.__bloodmanActionMarkerContainer;
    assert.equal(typeof rerenderedContainer.pointerdown, "function");
    rerenderedContainer.pointerdown({ x: 0, stopPropagation() {}, preventDefault() {} });
    await waitForQueuedPromise();
    assert.equal(combatantA.flags.bloodman[TOKEN_ACTION_MARKER_FLAG].complexAvailable, false);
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

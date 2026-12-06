import assert from "node:assert/strict";

import {
  clampChaosValue,
  createChaosDicePanelController,
  parseTypedChaosValue
} from "../../src/ui/chaos-dice-panel.mjs";

function createGameMock({ isGM = true, initialChaos = 0 } = {}) {
  const settings = new Map([
    ["bloodman.chaosDice", initialChaos],
    ["bloodman.chaosDicePanelPosition", {}]
  ]);
  return {
    user: { isGM },
    settings: {
      get: (systemId, key) => settings.get(`${systemId}.${key}`),
      set: async (systemId, key, value) => {
        settings.set(`${systemId}.${key}`, value);
        return value;
      }
    },
    readSetting: key => settings.get(key)
  };
}

function run() {
  assert.equal(clampChaosValue(Number.NaN), 0);
  assert.equal(clampChaosValue(-12), 0);
  assert.equal(clampChaosValue(3.6), 4);
  assert.equal(clampChaosValue(141), 100);

  const gmGame = createGameMock({ isGM: true, initialChaos: 4 });
  const gmController = createChaosDicePanelController({
    getGame: () => gmGame,
    getDocument: () => null
  });

  assert.equal(gmController.getChaosValue(), 4);
  assert.equal(gmController.ensureChaosDiceUI(), null);

  return gmController.setChaosValue(8).then(async () => {
    assert.equal(gmGame.readSetting("bloodman.chaosDice"), 8);

    await gmController.requestChaosDelta(5);
    assert.equal(gmGame.readSetting("bloodman.chaosDice"), 13);

    const emitted = [];
    const playerGame = createGameMock({ isGM: false, initialChaos: 2 });
    const playerController = createChaosDicePanelController({
      getGame: () => playerGame,
      getDocument: () => null,
      getFoundry: () => ({ utils: { randomID: () => "request-id" } }),
      hasSocket: () => true,
      socketEmit: (socketName, payload) => emitted.push({ socketName, payload })
    });

    await playerController.requestChaosDelta(1, { actor: { id: "a", uuid: "Actor.a" } });
    assert.deepEqual(emitted, [{
      socketName: "system.bloodman",
      payload: {
        type: "adjustChaosDice",
        delta: 1,
        requestId: "request-id",
        operation: "playerReroll",
        actorId: "a",
        actorUuid: "Actor.a"
      }
    }]);
    assert.equal(playerGame.readSetting("bloodman.chaosDice"), 2);
  });
}

await run();

// Sell mode button of the GM panel: lit and renamed while the players can sell.
{
  const classes = new Set();
  const attributes = new Map();
  const button = {
    textContent: "MODE VENTE",
    dataset: {},
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    setAttribute: (name, value) => attributes.set(name, value)
  };
  const panel = { querySelector: selector => (selector === ".bm-chaos-sell-btn" ? button : null) };
  const controller = createChaosDicePanelController({
    getGame: () => createGameMock(),
    getDocument: () => ({ getElementById: id => (id === "bm-chaos-dice" ? panel : null) }),
    translate: (_key, fallback) => fallback
  });
  controller.updateSellModeUI(true);
  assert.equal(classes.has("is-active"), true);
  assert.equal(attributes.get("aria-pressed"), "true");
  assert.equal(button.textContent, "VENTE OUVERTE");
  assert.match(button.dataset.tooltip, /Fermer/);
  controller.updateSellModeUI(false);
  assert.equal(classes.has("is-active"), false);
  assert.equal(attributes.get("aria-pressed"), "false");
  assert.equal(button.textContent, "MODE VENTE");
  // No panel (a player): nothing happens.
  createChaosDicePanelController({ getDocument: () => ({ getElementById: () => null }) }).updateSellModeUI(true);
}

// Value box: the GM types a number. Digits only, 0 to 100; empty means no change.
{
  assert.equal(parseTypedChaosValue("12"), 12);
  assert.equal(parseTypedChaosValue(" 4a5 "), 45);
  assert.equal(parseTypedChaosValue("250"), 100);
  assert.equal(parseTypedChaosValue(""), null);
  assert.equal(parseTypedChaosValue("abc"), null);
}

// The number follows the setting (at once when nothing can animate), never over what the GM is typing,
// and the panel lights red when the chaos grows, white when it falls.
{
  const classes = new Set();
  const input = { tagName: "INPUT", value: "" };
  const panel = {
    offsetWidth: 124,
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))
    },
    querySelector: selector => (selector === ".bm-chaos-value" ? input : null)
  };
  const documentRef = { activeElement: null, getElementById: id => (id === "bm-chaos-dice" ? panel : null) };
  const controller = createChaosDicePanelController({
    getGame: () => createGameMock(),
    getDocument: () => documentRef,
    getWindow: () => ({ setTimeout: () => 1, clearTimeout: () => {} }),
    prefersReducedMotion: () => false
  });
  controller.updateChaosDiceUI(3);
  assert.equal(input.value, "3");
  assert.equal(classes.has("is-active"), true);
  assert.equal(classes.has("is-chaos-up"), false);
  controller.updateChaosDiceUI(7);
  assert.equal(input.value, "7");
  assert.equal(classes.has("is-chaos-up"), true);
  controller.updateChaosDiceUI(2);
  assert.equal(classes.has("is-chaos-down"), true);
  assert.equal(classes.has("is-chaos-up"), false);
  documentRef.activeElement = input;
  input.value = "4";
  controller.updateChaosDiceUI(9);
  assert.equal(input.value, "4");
  controller.updateChaosDiceUI(0);
  assert.equal(classes.has("is-active"), false);
}

// "+1 Peter": a bubble with the sign, the number and the name rises from the panel.
{
  const appended = [];
  const panel = {
    querySelector: () => ({ offsetTop: 30 }),
    querySelectorAll: () => [],
    appendChild: child => appended.push(child)
  };
  const documentRef = {
    getElementById: id => (id === "bm-chaos-dice" ? panel : null),
    createElement: () => ({ style: {}, remove() {} })
  };
  const controller = createChaosDicePanelController({
    getGame: () => createGameMock(),
    getDocument: () => documentRef,
    getWindow: () => ({ setTimeout: () => 1 })
  });
  const bubble = controller.showChaosDeltaBubble(1, "Peter");
  assert.equal(bubble.textContent, "+1 Peter");
  assert.match(bubble.className, /is-up/);
  assert.equal(bubble.style.top, "30px");
  assert.equal(controller.showChaosDeltaBubble(-2, "").textContent, "−2");
  assert.equal(controller.showChaosDeltaBubble(0, "Peter"), null);
  assert.equal(appended.length, 2);
}

console.log("chaos-dice-panel.test.mjs: OK");

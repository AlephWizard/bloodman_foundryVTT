import assert from "node:assert/strict";
import { buildDamageConfigPopupHooks } from "../../src/hooks/damage-config-popup.mjs";
import { buildDamageSplitPopupHooks } from "../../src/hooks/damage-split-popup.mjs";

// GM observer popups mirror a player's damage dialog. They must not be opened twice
// while still rendering, and must close when the player disconnects.

function buildFakeDialogClass() {
  return class FakeDialog {
    static instances = [];
    constructor(config) {
      this.config = config;
      this.closed = false;
      // Not rendered yet: no element, like an ApplicationV2 whose render is pending.
      this.element = null;
      FakeDialog.instances.push(this);
    }
    render() {}
    finishRendering() {
      this.element = { length: 1, find: () => ({ toggleClass() {}, text() {}, val() {}, prop() {}, html() {}, empty() {}, append() {} }) };
    }
    close() {
      this.closed = true;
      this.config.close?.();
    }
  };
}

function commonOptions(FakeDialog) {
  return {
    toFiniteNumber: (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : Number(fallback) || 0),
    t: key => key,
    tl: (_key, fallback) => fallback,
    getCurrentUser: () => ({ id: "gm", isGM: true, role: 4 }),
    getUsersCollection: () => new Map(),
    isAssistantOrHigherRole: role => Number(role) >= 3,
    escapeHtml: value => String(value || ""),
    dialogClass: FakeDialog,
    logWarn: () => {}
  };
}

async function checkPopupModule(label, buildHooks, payload) {
  const FakeDialog = buildFakeDialogClass();
  const hooks = buildHooks(commonOptions(FakeDialog));
  const show = data => (hooks.showDamageConfigObserverPopup || hooks.showDamageSplitObserverPopup)(data);

  assert.equal(show({ ...payload, requestId: "player1:req", action: "open" }), true);
  // An update arriving before the first popup finished rendering must not open a second one.
  assert.equal(show({ ...payload, requestId: "player1:req", action: "update" }), true);
  assert.equal(FakeDialog.instances.length, 1, `${label}: one popup per request`);

  FakeDialog.instances[0].finishRendering();
  show({ ...payload, requestId: "player2:other", action: "open" });
  assert.equal(FakeDialog.instances.length, 2);

  // player1 disconnects: only their popup closes.
  assert.equal(hooks.closeObserverPopupsForUser("player1"), 1);
  assert.equal(FakeDialog.instances[0].closed, true);
  assert.equal(FakeDialog.instances[1].closed, false);
  assert.equal(hooks.closeObserverPopupsForUser(""), 0);
}

async function run() {
  await checkPopupModule("config", buildDamageConfigPopupHooks, {
    requesterUserId: "player1",
    actorName: "Héros",
    sourceName: "Épée",
    config: { formula: "1d6", bonusBrut: 0, penetration: 0 }
  });
  await checkPopupModule("split", buildDamageSplitPopupHooks, {
    requesterUserId: "player1",
    actorName: "Héros",
    sourceName: "Épée",
    totalDamage: 7,
    allocations: [{ id: "t1", name: "Cible", value: 7 }]
  });
}

run()
  .then(() => {
    console.log("observer-popup-lifecycle.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

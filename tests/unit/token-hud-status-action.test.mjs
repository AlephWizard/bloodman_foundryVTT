import assert from "node:assert/strict";
import {
  TOKEN_HUD_UNLIMITED_TURNS,
  buildTokenHudTurnLabel,
  installBloodmanTokenHudClass,
  normalizeTokenHudTurnChoice,
  onTokenHudStatusEffectAction
} from "../../src/ui/token-hud.mjs";

// Click on a status icon of the token HUD: left click with a turn countdown, right click as a big
// icon with no countdown, "Sans limite", and the HUD class that routes Foundry's action here.

function getProperty(source, path) {
  return String(path || "")
    .split(".")
    .reduce((cursor, key) => cursor?.[key], source);
}

class FakeElement {}

function createFakeActor() {
  let nextId = 1;
  const actor = { effects: [], toggles: [] };
  const makeEffect = data => ({
    id: `e${nextId++}`,
    parent: actor,
    name: data.name,
    img: data.img || "",
    statuses: new Set(data.statuses || []),
    showIcon: data.showIcon ?? 2,
    flags: data.flags || {},
    async update(changes) {
      Object.assign(this, changes);
      return this;
    },
    async delete() {
      actor.effects = actor.effects.filter(effect => effect !== this);
    }
  });
  actor.hasStatusEffect = statusId => actor.effects.some(effect => effect.statuses.has(statusId));
  // Same rules as Foundry's Actor#toggleStatusEffect.
  actor.toggleStatusEffect = async (statusId, { active, overlay = false } = {}) => {
    actor.toggles.push({ statusId, active, overlay });
    const existing = actor.effects.filter(effect => effect.statuses.size === 1 && effect.statuses.has(statusId));
    if (existing.length) {
      if (active) return true;
      for (const effect of existing) await effect.delete();
      return false;
    }
    if (!active && active !== undefined) return undefined;
    const effect = makeEffect({
      name: statusId,
      statuses: [statusId],
      showIcon: 2,
      flags: overlay ? { core: { overlay: true } } : {}
    });
    actor.effects.push(effect);
    return effect;
  };
  actor.createEmbeddedDocuments = async (_type, payloads) => {
    const created = payloads.map(payload => makeEffect(payload));
    actor.effects.push(...created);
    return created;
  };
  return actor;
}

function createHud(actor, turns) {
  const turnField = new FakeElement();
  turnField.dataset = { turns: String(turns) };
  turnField.querySelector = () => null;
  const root = new FakeElement();
  root.querySelector = selector => (selector === ".bm-token-hud-turn-control" ? turnField : null);
  const tokenDoc = { id: "t1", uuid: "Scene.s1.Token.t1", actorLink: false, actor };
  return { hud: { actor, document: tokenDoc, object: { document: tokenDoc }, element: root }, turnField };
}

function describe(actor) {
  const counters = actor.effects.filter(effect => effect.flags?.bloodman?.tokenHudTurnCounter);
  const primary = actor.effects.find(effect => effect.statuses.has("poison")) || null;
  return {
    counters: counters.length,
    primaryShown: primary ? primary.showIcon !== 0 : null,
    overlay: primary ? Boolean(primary.flags?.core?.overlay) : null
  };
}

async function withHudGlobals(callback) {
  const names = ["HTMLElement", "HTMLSelectElement", "HTMLInputElement", "document", "game", "canvas", "CONFIG", "CONST", "foundry", "ui"];
  const previous = Object.fromEntries(names.map(name => [name, globalThis[name]]));
  const warnings = [];
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLSelectElement = class {};
  globalThis.HTMLInputElement = class {};
  globalThis.document = { getElementById: () => null };
  globalThis.game = { release: { generation: 14 }, i18n: { has: () => false, localize: key => key } };
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.CONFIG = {
    statusEffects: [{ id: "poison", statuses: ["poison"], name: "Empoisonné", img: "icons/svg/poison.svg" }],
    Token: {}
  };
  globalThis.CONST = { ACTIVE_EFFECT_SHOW_ICON: { NEVER: 0, CONDITIONAL: 1, ALWAYS: 2 } };
  globalThis.foundry = { utils: { getProperty } };
  globalThis.ui = { notifications: { warn: message => warnings.push(message) } };
  try {
    return await callback({ warnings });
  } finally {
    for (const name of names) globalThis[name] = previous[name];
  }
}

const LEFT = { button: 0 };
const RIGHT = { button: 2 };
const POISON = { dataset: { statusId: "poison" }, classList: { contains: () => false } };

async function run() {
  assert.equal(normalizeTokenHudTurnChoice("0"), TOKEN_HUD_UNLIMITED_TURNS);
  assert.equal(normalizeTokenHudTurnChoice(0), TOKEN_HUD_UNLIMITED_TURNS);
  assert.equal(normalizeTokenHudTurnChoice("5"), 5);
  assert.equal(normalizeTokenHudTurnChoice("99"), 12);
  assert.equal(normalizeTokenHudTurnChoice(""), 1);
  assert.equal(normalizeTokenHudTurnChoice(null), 1);
  assert.equal(buildTokenHudTurnLabel(0), "SANS LIMITE");
  assert.equal(buildTokenHudTurnLabel(3), "3 TOURS");

  await withHudGlobals(async ({ warnings }) => {
    // Left click with 3 turns: the status is hidden behind three turn icons.
    const actor = createFakeActor();
    const { hud, turnField } = createHud(actor, 3);
    await onTokenHudStatusEffectAction(hud, LEFT, POISON);
    assert.deepEqual(describe(actor), { counters: 3, primaryShown: false, overlay: false });
    assert.equal(actor.toggles.length, 1, "one click applies the status once");
    assert.equal(turnField.dataset.statusId, "poison");

    // Left click again: the status and its turn icons go away.
    await onTokenHudStatusEffectAction(hud, LEFT, POISON);
    assert.equal(actor.effects.length, 0);

    // Right click: one big icon, no countdown, even with 3 turns chosen.
    await onTokenHudStatusEffectAction(hud, RIGHT, POISON);
    assert.deepEqual(describe(actor), { counters: 0, primaryShown: true, overlay: true });
    assert.equal(actor.effects.length, 1, "the big icon is created once");
    assert.equal(turnField.dataset.statusId, undefined, "the turn list no longer targets a big icon");

    // Right click again: removed.
    await onTokenHudStatusEffectAction(hud, RIGHT, POISON);
    assert.equal(actor.effects.length, 0);

    // "Sans limite": the status icon itself, no turn icons.
    turnField.dataset.turns = "0";
    await onTokenHudStatusEffectAction(hud, LEFT, POISON);
    assert.deepEqual(describe(actor), { counters: 0, primaryShown: true, overlay: false });

    // Without an actor, Foundry's warning.
    await onTokenHudStatusEffectAction({ actor: null }, LEFT, POISON);
    assert.deepEqual(warnings, ["HUD.WarningEffectNoActor"]);
  });

  await withHudGlobals(async () => {
    const coreHandler = () => "core";
    class FakeTokenHud {
      static DEFAULT_OPTIONS = { actions: { effect: { handler: coreHandler, buttons: [0, 2] } } };
    }
    globalThis.CONFIG.Token.hudClass = FakeTokenHud;
    let enabled = true;
    assert.equal(installBloodmanTokenHudClass({ isEnabled: () => enabled }), true);
    const HudClass = globalThis.CONFIG.Token.hudClass;
    assert.notEqual(HudClass, FakeTokenHud);
    assert.equal(Object.getPrototypeOf(HudClass), FakeTokenHud);
    const action = HudClass.DEFAULT_OPTIONS.actions.effect;
    assert.deepEqual(action.buttons, [0, 2], "left and right clicks both reach the Bloodman action");
    assert.notEqual(action.handler, coreHandler);
    assert.equal(installBloodmanTokenHudClass(), true);
    assert.equal(globalThis.CONFIG.Token.hudClass, HudClass, "installing twice keeps a single class");

    // Bloodman HUD on: the countdown applies.
    const actor = createFakeActor();
    const { hud } = createHud(actor, 2);
    await action.handler.call(hud, LEFT, POISON);
    assert.deepEqual(describe(actor), { counters: 2, primaryShown: false, overlay: false });

    // Bloodman HUD turned off in the settings: Foundry's own toggle.
    enabled = false;
    const plainActor = createFakeActor();
    const plain = createHud(plainActor, 2).hud;
    await action.handler.call(plain, RIGHT, POISON);
    assert.deepEqual(plainActor.toggles, [{ statusId: "poison", active: true, overlay: true }]);
    assert.deepEqual(describe(plainActor), { counters: 0, primaryShown: true, overlay: true });
  });
}

run()
  .then(() => {
    console.log("token-hud-status-action.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

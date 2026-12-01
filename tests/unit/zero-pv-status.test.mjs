import assert from "node:assert/strict";
import { createZeroPvStatusController } from "../../src/rules/zero-pv-status.mjs";
import { deferred } from "../fixtures/damage-documents.mjs";

function getProperty(source, path) {
  return String(path || "").split(".").reduce((cursor, key) => cursor?.[key], source);
}

function setNested(source, path, value) {
  const keys = String(path || "").split(".").filter(Boolean);
  let cursor = source;
  while (keys.length > 1) {
    const key = keys.shift();
    cursor[key] ??= {};
    cursor = cursor[key];
  }
  cursor[keys[0]] = value;
}

function createTokenDoc({
  id = "token-1",
  actor = null,
  actorLink = false,
  actorId = "",
  statuses = [],
  deltaPv = undefined,
  actorDataPv = undefined,
  bar1 = null,
  bar2 = null
} = {}) {
  const tokenDoc = {
    id,
    actor,
    actorLink,
    actorId,
    statuses: [...statuses],
    updates: [],
    object: {
      drawCount: 0,
      drawEffects() {
        this.drawCount += 1;
      }
    },
    async update(updateData) {
      this.updates.push(updateData);
      for (const [path, value] of Object.entries(updateData)) if (path.includes(".")) setNested(this, path, value);
      if (Array.isArray(updateData.statuses)) this.statuses = updateData.statuses;
      if (Object.prototype.hasOwnProperty.call(updateData, "delta.system.resources.pv.current")) {
        setNested(this, "delta.system.resources.pv.current", updateData["delta.system.resources.pv.current"]);
      }
    }
  };
  if (deltaPv !== undefined) setNested(tokenDoc, "delta.system.resources.pv.current", deltaPv);
  if (actorDataPv !== undefined) setNested(tokenDoc, "actorData.system.resources.pv.current", actorDataPv);
  if (bar1) tokenDoc.bar1 = bar1;
  if (bar2) tokenDoc.bar2 = bar2;
  return tokenDoc;
}

function createController({ tokenDocs = [], stateCalls = [], transparentCalls = [] } = {}) {
  return createZeroPvStatusController({
    logger: { warn() {} },
    getProperty,
    getGame: () => globalThis.game,
    getTokenDocumentsForActor: () => tokenDocs,
    setActorStatePresetActive: async (actor, presetId, active) => {
      stateCalls.push({ actor, presetId, active });
      return true;
    },
    resolveStatePresetSelection: label => ({ ids: String(label || "") === "injured" ? ["body-injured"] : [] }),
    applyTransparentTokenEffectBackground: tokenObject => transparentCalls.push(tokenObject)
  });
}

async function verifyDelayedAutomaticEffects(linked) {
  const runtime = { onCreate: null, beforeCreate: null, beforePrepare: null, sequence: 0, events: [] };
  const emitHook = effect => {
    const event = Promise.resolve(runtime.onCreate?.(effect));
    runtime.events.push(event);
    void event.catch(() => {});
  };
  class Effect {
    static async fromStatusEffect(statusId) {
      await runtime.beforePrepare?.();
      const data = { _id: `effect-${++runtime.sequence}`, statuses: [statusId], flags: {} };
      return {
        updateSource(update) { for (const [path, value] of Object.entries(update)) setNested(data, path, value); },
        toObject() { return data; }
      };
    }

    static async create(data, { parent }) {
      await runtime.beforeCreate?.();
      const effect = {
        id: data._id, uuid: `${parent.uuid}.ActiveEffect.${data._id}`, parent,
        statuses: new Set(data.statuses), flags: data.flags || {},
        async delete() { parent.effects.delete(this.id); },
        async update(changes) { Object.assign(this, changes); emitHook(this); }
      };
      parent.effects.set(effect.id, effect);
      emitHook(effect);
      return effect;
    }
  }
  globalThis.CONFIG.ActiveEffect = { documentClass: Effect };
  const actor = {
    id: `race-actor-${linked}`, uuid: `Actor.race-${linked}`, documentName: "Actor",
    type: "personnage-non-joueur", system: { resources: { pv: { current: 0 } } },
    effects: new Map(), updates: [],
    hasStatusEffect(status) { return [...this.effects.values()].some(effect => effect.statuses.has(status)); },
    async toggleStatusEffect(status, { active }) {
      if (!active) {
        for (const effect of this.effects.values()) if (effect.statuses.has(status)) await effect.delete();
        return;
      }
      return Effect.create({ _id: `manual-${++runtime.sequence}`, statuses: [status] }, { parent: this });
    },
    async update(changes) {
      this.updates.push(changes);
      for (const [path, value] of Object.entries(changes)) setNested(this, path, value);
      return this;
    }
  };
  const token = createTokenDoc({ id: `race-token-${linked}`, actor, actorLink: linked, deltaPv: 0 });
  token.uuid = `Scene.scene.Token.${token.id}`;
  if (!linked) {
    actor.isToken = true;
    actor.token = token;
    actor.uuid = `${token.uuid}.Actor.${actor.id}`;
    const tokenUpdate = token.update.bind(token);
    token.update = async changes => {
      await tokenUpdate(changes);
      if (Object.hasOwn(changes, "delta.system.resources.pv.current")) actor.system.resources.pv.current = changes["delta.system.resources.pv.current"];
      return token;
    };
  }
  const bodyCalls = [];
  const controller = createZeroPvStatusController({
    logger: { warn() {} }, getProperty, getGame: () => globalThis.game,
    getTokenDocumentsForActor: () => [token],
    setActorStatePresetActive: async (_actor, _preset, active, options) => {
      bodyCalls.push({ active, options });
      return true;
    }
  });
  const setHp = value => {
    actor.system.resources.pv.current = value;
    setNested(token, "delta.system.resources.pv.current", value);
  };
  runtime.onCreate = effect => controller.syncNpcDeadStatusToZeroPvFromActiveEffect(effect);

  const preparationEntered = deferred();
  const preparationRelease = deferred();
  runtime.beforePrepare = async () => { preparationEntered.resolve(); await preparationRelease.promise; };
  const preparing = controller.syncZeroPvStatusForToken(token, actor.type, 0);
  await preparationEntered.promise;
  setHp(20);
  const recovered = controller.syncZeroPvStatusForToken(token, actor.type, 20);
  preparationRelease.resolve();
  await Promise.all([preparing, recovered]);
  assert.equal(actor.system.resources.pv.current, 20);
  assert.equal(actor.effects.size, 0, "An automatic death whose preparation finishes after recovery is not created");
  assert.equal(bodyCalls.at(-1).active, false);
  assert.equal(bodyCalls.every(call => call.options.bloodmanAutomaticZeroPv === true), true);

  runtime.beforePrepare = null;
  const creationEntered = deferred();
  const creationRelease = deferred();
  runtime.beforeCreate = async () => { creationEntered.resolve(); await creationRelease.promise; };
  setHp(0);
  const creating = controller.syncZeroPvStatusForToken(token, actor.type, 0);
  await creationEntered.promise;
  setHp(20);
  creationRelease.resolve();
  await creating;
  assert.equal(actor.system.resources.pv.current, 20, "A delayed automatic death event cannot overwrite HP restored by a reroll");
  assert.equal(actor.effects.size, 0, "The stale automatic effect is reconciled away after its creation completes");
  assert.equal(actor.updates.some(update => update["system.resources.pv.current"] === 0), false);

  runtime.beforeCreate = null;
  await controller.syncZeroPvStatusForToken(token, actor.type, 0);
  assert.equal(actor.effects.size, 0, "A stale zero-HP argument is replaced by the current document value");
  setHp(0);
  await controller.syncInjuredStateStatusForActor(actor, true, { automaticZeroPv: true });
  const automatic = [...actor.effects.values()][0];
  assert.equal(automatic.flags.bloodman.zeroPvAutomatic, true, "Automatic body-injured synchronization keeps its provenance on the effect");
  setHp(20);
  assert.equal(await controller.syncNpcDeadStatusToZeroPvFromActiveEffect(automatic), false);
  assert.equal(await controller.syncNpcDeadStatusToZeroPvForToken(token, actor.type), false);
  await Effect.create({ _id: "unrelated", statuses: ["rage"] }, { parent: actor });
  await Promise.all(runtime.events);
  assert.equal(actor.system.resources.pv.current, 20);
  await actor.effects.get("unrelated").delete();
  await controller.syncInjuredStateStatusForActor(actor, false, { automaticZeroPv: true });
  assert.equal(actor.effects.size, 0);

  await controller.syncInjuredStateStatusForActor(actor, true);
  await Promise.all(runtime.events);
  assert.equal(actor.system.resources.pv.current, 0, "A manually selected dead/injured status still sets NPC HP to zero");
  assert.equal([...actor.effects.values()].some(effect => effect.flags.bloodman?.zeroPvAutomatic !== true), true);
  for (const effect of [...actor.effects.values()]) await effect.delete();
  setHp(20);
  const removed = { id: "removed", parent: actor, statuses: new Set(["dead"]), flags: {} };
  assert.equal(await controller.syncNpcDeadStatusToZeroPvFromActiveEffect(removed), false, "A removed manual effect cannot be applied by a delayed event");
  assert.equal(actor.system.resources.pv.current, 20);
  delete globalThis.CONFIG.ActiveEffect;
}

async function run() {
  globalThis.CONFIG = {
    specialStatusEffects: { DEFEATED: "dead" },
    statusEffects: [
      { id: "dead", statuses: ["dead"], name: "Dead" },
      { id: "bleeding", statuses: ["bleeding"], name: "Bleeding" }
    ]
  };
  globalThis.foundry = { utils: { getProperty } };
  globalThis.game = {
    user: { isGM: true },
    actors: new Map([["world-npc", { type: "personnage-non-joueur", system: { resources: { pv: { current: 6 } } } }]])
  };

  const controller = createController();
  assert.equal(controller.getTokenActorType({ actorId: "world-npc" }), "personnage-non-joueur");
  assert.equal(controller.isPvBarAttribute("system.resources.pv.current"), true);
  assert.equal(controller.isPvBarAttribute("system.resources.pm.current"), false);
  assert.equal(controller.getTokenBarPvValue(createTokenDoc({ bar1: { attribute: "system.resources.pv.current", value: "4" } })), 4);

  const linkedActor = { type: "personnage", system: { resources: { pv: { current: 9 } } } };
  assert.equal(controller.getTokenCurrentPv(createTokenDoc({ actor: linkedActor, actorLink: true, deltaPv: 2 })), 9);
  assert.equal(controller.getTokenCurrentPv(createTokenDoc({ actor: linkedActor, actorLink: false, deltaPv: 2 })), 2);
  assert.equal(
    controller.getTokenPvFromUpdate(
      createTokenDoc({ bar1: { attribute: "system.resources.pv.current", value: 8 } }),
      { bar1: { value: "1" } }
    ),
    1
  );

  const stateCalls = [];
  const transparentCalls = [];
  const playerActor = { id: "actor-1", type: "personnage", system: { resources: { pv: { current: 0 } } } };
  const playerToken = createTokenDoc({ id: "player-token", actor: playerActor, statuses: ["dead"] });
  const playerController = createController({ stateCalls, transparentCalls });
  await playerController.syncZeroPvStatusForToken(playerToken, "personnage", 0);
  // Killed by a blow taken at 0 PV: the character stays dead while the PV stay at 0.
  assert.deepEqual(playerToken.statuses, ["dead"]);
  assert.deepEqual(stateCalls, [{ actor: playerActor, presetId: "body-injured", active: true }]);
  assert.equal(playerToken.object.drawCount, 1);
  assert.equal(transparentCalls[0], playerToken.object);

  const npcToken = createTokenDoc({
    id: "npc-token",
    actor: { id: "actor-2", type: "personnage-non-joueur", system: { resources: { pv: { current: 5 } } } },
    statuses: ["dead"],
    deltaPv: 5
  });
  assert.equal(await playerController.syncNpcDeadStatusToZeroPvForToken(npcToken, "personnage-non-joueur"), true);
  assert.equal(getProperty(npcToken, "delta.system.resources.pv.current"), 0);
  assert.deepEqual(npcToken.statuses, ["dead"]);
  const automaticTokenOverride = createTokenDoc({
    id: "automatic-status-token", actor: npcToken.actor, statuses: ["dead"], deltaPv: 20
  });
  automaticTokenOverride.flags = { bloodman: { zeroPvAutomaticStatuses: ["dead"] } };
  assert.equal(await playerController.syncNpcDeadStatusToZeroPvForToken(automaticTokenOverride), false);
  assert.equal(getProperty(automaticTokenOverride, "delta.system.resources.pv.current"), 20);

  // A reroll that cancels the killing blow: dead removed, bleeding back while the PV stay at 0.
  const revivedToken = createTokenDoc({ id: "revived-token", actor: playerActor, statuses: ["dead"], deltaPv: 0 });
  revivedToken.actor = { ...playerActor, isToken: true, token: revivedToken };
  assert.equal(await playerController.clearKillingBlowDeath(revivedToken.actor), true);
  assert.deepEqual(revivedToken.statuses, ["bleeding"]);
  assert.equal(await playerController.clearKillingBlowDeath({ type: "personnage-non-joueur" }), false, "An NPC at 0 PV stays dead");

  assert.equal(playerController.resolveInjuredStateActive("injured"), true);
  assert.equal(playerController.resolveInjuredStateActive("other"), false);
  await verifyDelayedAutomaticEffects(true);
  await verifyDelayedAutomaticEffects(false);
}

const watchdog = setTimeout(() => {
  console.error("zero-pv-status.test.mjs: timed out waiting for asynchronous status synchronization");
  process.exitCode = 1;
}, 3000);
run()
  .then(() => {
    console.log("zero-pv-status.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(watchdog));

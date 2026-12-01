import assert from "node:assert/strict";
import { applyDamageToActor } from "../../src/dice/roll-helpers.mjs";

function buildActor({
  id,
  name,
  type,
  currentPv,
  pa = 0
}) {
  const actor = {
    id,
    name,
    type,
    isOwner: true,
    system: {
      resources: {
        pv: { current: Number(currentPv) }
      }
    },
    items: pa > 0 ? [{ type: "protection", system: { pa } }] : [],
    updateCalls: [],
    async update(updateData, options = {}) {
      this.updateCalls.push({ updateData, options });
      const nextPv = Number(updateData?.["system.resources.pv.current"]);
      if (Number.isFinite(nextPv)) this.system.resources.pv.current = nextPv;
      return this;
    }
  };
  return actor;
}

async function withContext(callback) {
  const previous = {
    game: globalThis.game,
    ChatMessage: globalThis.ChatMessage,
    CONST: globalThis.CONST,
    foundry: globalThis.foundry
  };
  const createdMessages = [];

  globalThis.game = {
    user: { isGM: false, active: true, role: 1 },
    users: [{ id: "gm1", isGM: true, active: true, role: 4 }]
  };
  globalThis.ChatMessage = {
    create: async data => {
      createdMessages.push(data);
      return data;
    }
  };
  globalThis.CONST = { USER_ROLES: { ASSISTANT: 3 } };
  globalThis.foundry = {
    utils: {
      flattenObject: source => {
        if (!source || typeof source !== "object") return {};
        return source;
      },
      getProperty: () => undefined,
      escapeHTML: value => String(value ?? "")
    }
  };

  try {
    await callback(createdMessages);
  } finally {
    globalThis.game = previous.game;
    globalThis.ChatMessage = previous.ChatMessage;
    globalThis.CONST = previous.CONST;
    globalThis.foundry = previous.foundry;
  }
}

async function run() {
  await withContext(async createdMessages => {
    const playerActor = buildActor({
      id: "player-1",
      name: "Joueur",
      type: "personnage",
      currentPv: 12,
      pa: 2
    });
    const playerResult = await applyDamageToActor(playerActor, 5, { penetration: 1, targetName: "Joueur" });

    assert.equal(playerActor.system.resources.pv.current, 8);
    assert.equal(playerActor.updateCalls.length, 1);
    assert.equal(playerActor.updateCalls[0].updateData["system.resources.pv.current"], 8);
    assert.equal(playerActor.updateCalls[0].options.bloodmanAllowVitalResourceUpdate, true);
    assert.equal(playerResult?.hpBefore, 12);
    assert.equal(playerResult?.hpAfter, 8);
    assert.equal(playerResult?.finalDamage, 4);
    assert.equal(playerResult?.paInitial, 2);
    assert.equal(playerResult?.paEffective, 1);
    assert.equal(createdMessages.length, 1);
    assert.equal(createdMessages[0].whisper.includes("gm1"), true);

    const npcActor = buildActor({
      id: "npc-1",
      name: "PNJ",
      type: "personnage-non-joueur",
      currentPv: 9,
      pa: 0
    });
    const npcResult = await applyDamageToActor(npcActor, 3, { penetration: 0, targetName: "PNJ" });

    assert.equal(npcActor.system.resources.pv.current, 6);
    assert.equal(npcActor.updateCalls.length, 1);
    assert.equal(npcActor.updateCalls[0].updateData["system.resources.pv.current"], 6);
    assert.equal(npcActor.updateCalls[0].options.bloodmanAllowVitalResourceUpdate, true);
    assert.equal(npcResult?.hpBefore, 9);
    assert.equal(npcResult?.hpAfter, 6);
    assert.equal(npcResult?.finalDamage, 3);
    assert.equal(npcResult?.paInitial, 0);
    assert.equal(npcResult?.paEffective, 0);
    assert.equal(createdMessages.length, 2);

    for (const [ignoreArmor, expectedDamage] of [[undefined, 5], [false, 5], ["false", 5], [true, 8]]) {
      const target = buildActor({ id: "armor-target", name: "Cible", type: "personnage", currentPv: 20, pa: 3 });
      const result = await applyDamageToActor(target, 8, { ignoreArmor, penetration: 0 });
      assert.equal(result.finalDamage, expectedDamage);
      assert.equal(result.hpAfter, 20 - expectedDamage);
      assert.equal(result.paInitial, 3);
      assert.equal(result.paEffective, expectedDamage === 8 ? 0 : 3);
      assert.equal(target.items[0].system.pa, 3, "Ignoring armor never changes the stored protection");
      assert.deepEqual(Object.keys(target.updateCalls[0].updateData), ["system.resources.pv.current"]);
    }

    const pierced = buildActor({ id: "pierced", name: "Cible", type: "personnage", currentPv: 20, pa: 3 });
    assert.equal((await applyDamageToActor(pierced, 8, { penetration: 1 })).finalDamage, 6,
      "Existing penetration still applies when ignore armor is off");

    // Only the protections of the left column count: one stored in the bag gives no armour.
    const carrying = buildActor({ id: "carrying", name: "Cible", type: "personnage", currentPv: 20 });
    carrying.items = [
      { type: "protection", system: { pa: 2 } },
      { type: "protection", system: { pa: 1 }, flags: { bloodman: { carryColumn: "equipment" } } },
      { type: "protection", system: { pa: 4 }, flags: { bloodman: { carryColumn: "objects-1" } } },
      { type: "protection", system: { pa: 3 }, getFlag: (scope, key) => (scope === "bloodman" && key === "carryColumn" ? "objects-2" : undefined) }
    ];
    const carryingResult = await applyDamageToActor(carrying, 8, { penetration: 0 });
    assert.equal(carryingResult.paInitial, 3, "Bag protections give no armour, worn ones still do");
    assert.equal(carryingResult.finalDamage, 5);
    assert.equal(carrying.items.length, 4, "No protection is removed from the actor");

    // A hit fully stopped by the armour announces a "0" for the token animation.
    const previousHooks = globalThis.Hooks;
    const announced = [];
    globalThis.Hooks = { callAll: (name, actor) => announced.push([name, actor?.id]) };
    try {
      const armored = buildActor({ id: "armored", name: "Cible", type: "personnage", currentPv: 10, pa: 4 });
      const stopped = await applyDamageToActor(armored, 3, { penetration: 0 });
      assert.equal(stopped.finalDamage, 0);
      assert.deepEqual(announced, [["bloodmanDamageAbsorbed", "armored"]]);
      announced.length = 0;
      await applyDamageToActor(buildActor({ id: "hurt", name: "Cible", type: "personnage", currentPv: 10, pa: 1 }), 3, { penetration: 0 });
      assert.deepEqual(announced, [], "Real damage plays the usual animation, not the 0");
    } finally {
      globalThis.Hooks = previousHooks;
    }
  });
}

run()
  .then(() => {
    console.log("apply-damage-to-actor.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

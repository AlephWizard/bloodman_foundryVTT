import assert from "node:assert/strict";
import { doDirectDamageRoll } from "../../src/dice/roll-helpers.mjs";

// Closing the split of a multi-target attack cancels the attack: nothing may be spent
// and no target may lose HP. Confirming the split spends resources exactly once.

function chainable() {
  const stub = {
    length: 0,
    first: () => stub,
    toArray: () => [],
    each: () => stub,
    text: () => stub,
    css: () => stub,
    val: () => "",
    toggleClass: () => stub,
    removeClass: () => stub,
    addClass: () => stub,
    on: () => stub
  };
  return stub;
}

function buildDialogElement(splitValues) {
  const inputs = {
    degats: { value: "1d6" },
    bonus_brut: { value: "0" },
    penetration: { value: "0" }
  };
  return {
    querySelector(selector) {
      const match = /input\[name='([^']+)'\]/.exec(selector);
      return match ? inputs[match[1]] || null : null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    contains: () => false,
    on: () => {},
    find(selector) {
      if (selector !== "input[data-target-id]") return chainable();
      const nodes = Object.entries(splitValues).map(([targetId, value]) => ({
        dataset: { targetId, targetName: targetId },
        value: String(value)
      }));
      const list = chainable();
      list.length = nodes.length;
      list.each = callback => {
        nodes.forEach((node, index) => callback(index, node));
        return list;
      };
      return list;
    }
  };
}

function buildActor(id, pv) {
  return {
    id,
    uuid: `Actor.${id}`,
    name: id,
    type: "personnage-non-joueur",
    isOwner: true,
    items: [],
    system: { resources: { pv: { current: pv, max: pv } } },
    flags: {},
    updates: [],
    async update(data) {
      this.updates.push(data);
      const next = Number(data?.["system.resources.pv.current"]);
      if (Number.isFinite(next)) this.system.resources.pv.current = next;
      return this;
    }
  };
}

function buildToken(id, actor) {
  const document = { id, uuid: `Scene.s1.Token.${id}`, name: id, actorLink: true, actorId: actor.id, parent: { id: "s1" }, actor };
  return { id, name: id, document, actor };
}

async function withFoundry({ splitAction, splitValues }, callback) {
  const keys = ["game", "foundry", "ChatMessage", "CONST", "ui", "canvas"];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  const chatMessages = [];
  const rollMessages = [];
  const targetA = buildActor("cibleA", 20);
  const targetB = buildActor("cibleB", 20);
  const attacker = buildActor("attaquant", 20);
  attacker.type = "personnage";
  const element = buildDialogElement(splitValues);

  class FakeRoll {
    constructor(formula) { this.formula = formula; }
    async evaluate() {
      this.total = 7;
      this.dice = [{ results: [{ result: 7 }] }];
      return this;
    }
    toMessage(data) { rollMessages.push(data); return data; }
  }

  class FakeDialogV2 {
    constructor(options) {
      this.options = options;
      this.listeners = {};
      this.element = element;
      this.form = element;
    }
    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
    async render() {
      for (const listener of this.listeners.render || []) listener();
      const actions = this.options.buttons.map(button => button.action);
      if (actions.includes("roll")) {
        await this.options.buttons.find(button => button.action === "roll").callback({}, null, this);
      } else if (actions.includes("apply") && splitAction === "apply") {
        await this.options.buttons.find(button => button.action === "apply").callback({}, null, this);
      }
      await this.close();
      return this;
    }
    async close() {
      for (const listener of this.listeners.close || []) listener();
      return this;
    }
  }

  const users = [{ id: "gm1", isGM: true, active: true, role: 4 }];
  users.get = id => users.find(user => user.id === id);
  globalThis.game = {
    user: {
      ...users[0],
      targets: new Set([buildToken("tA", targetA), buildToken("tB", targetB)]),
      getFlag: () => undefined,
      setFlag: async () => {}
    },
    users,
    actors: { get: () => null },
    settings: { get: () => undefined }
  };
  globalThis.foundry = {
    applications: { api: { DialogV2: FakeDialogV2 } },
    dice: { Roll: FakeRoll },
    utils: {
      escapeHTML: value => String(value ?? ""),
      getProperty: (object, path) => String(path).split(".").reduce((current, key) => current?.[key], object),
      setProperty: () => {},
      flattenObject: value => value,
      deepClone: value => structuredClone(value),
      randomID: () => "id"
    }
  };
  globalThis.ChatMessage = {
    create: async data => { chatMessages.push(data); return data; },
    getSpeaker: () => ({ alias: "attaquant" })
  };
  globalThis.CONST = { USER_ROLES: { ASSISTANT: 3, GAMEMASTER: 4 }, DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
  globalThis.ui = { notifications: { warn: () => {}, error: () => {}, info: () => {} } };
  globalThis.canvas = {};

  try {
    return await callback({ attacker, targetA, targetB, chatMessages, rollMessages });
  } finally {
    for (const key of keys) globalThis[key] = previous[key];
  }
}

async function run() {
  await withFoundry({ splitAction: "close", splitValues: { tA: 4, tB: 3 } }, async context => {
    let spent = 0;
    const result = await doDirectDamageRoll(context.attacker, "1d6", "Boule de feu", {
      itemId: "power-1",
      itemType: "pouvoir",
      canRoll: () => true,
      spendResources: async () => { spent += 1; return true; }
    });
    assert.equal(result, null, "a cancelled split must cancel the attack");
    assert.equal(spent, 0, "no PP may be spent when the split is closed");
    assert.equal(context.rollMessages.length, 1, "the roll stays visible in the chat");
    assert.deepEqual(context.targetA.updates, []);
    assert.deepEqual(context.targetB.updates, []);
    assert.ok(context.chatMessages.some(message => String(message.content || "").includes("Attaque annulée")),
      "the chat must say the attack was cancelled");
  });

  await withFoundry({ splitAction: "apply", splitValues: { tA: 4, tB: 3 } }, async context => {
    let spent = 0;
    const result = await doDirectDamageRoll(context.attacker, "1d6", "Boule de feu", {
      itemId: "power-1",
      itemType: "pouvoir",
      canRoll: () => true,
      spendResources: async () => { spent += 1; return true; }
    });
    assert.ok(result, "a confirmed split applies the attack");
    assert.equal(spent, 1, "resources are spent exactly once");
    assert.equal(context.targetA.system.resources.pv.current, 16);
    assert.equal(context.targetB.system.resources.pv.current, 17);
  });

  await withFoundry({ splitAction: "apply", splitValues: { tA: 4, tB: 3 } }, async context => {
    let spent = 0;
    const result = await doDirectDamageRoll(context.attacker, "1d6", "Boule de feu", {
      canRoll: () => false,
      spendResources: async () => { spent += 1; return true; }
    });
    assert.equal(result, null, "a refused pre-check stops the roll");
    assert.equal(context.rollMessages.length, 0, "no dice are shown when the roll is refused");
    assert.equal(spent, 0);
  });
}

run()
  .then(() => {
    console.log("damage-split-cancel.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

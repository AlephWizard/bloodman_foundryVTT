import assert from "node:assert/strict";
import { buildInitiativeGroupingHooks } from "../../src/hooks/initiative-grouping.mjs";

async function run() {
  const created = [];
  const deleted = [];
  const combat = {
    id: "c1",
    name: "Combat Test",
    combatants: new Map([
      ["cb1", { id: "cb1", name: "Alpha", initiative: 3 }],
      ["cb2", { id: "cb2", name: "Bravo", initiative: 8 }]
    ])
  };
  const gameRef = {
    user: { id: "u1" },
    combats: new Map([["c1", combat]])
  };

  const hooks = buildInitiativeGroupingHooks({
    initiativeGroupBufferMs: 5,
    getProperty: (object, path) => String(path).split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), object),
    getCombatantDisplayName: combatant => combatant.name,
    escapeChatMarkup: value => String(value).replace(/</g, "&lt;"),
    getGame: () => gameRef,
    createChatMessage: async data => {
      created.push(data);
      return data;
    }
  });

  assert.equal(hooks.isInitiativeRollMessage({
    flags: { bloodman: { initiativeGroupSummary: true } }
  }), false);
  assert.equal(hooks.isInitiativeRollMessage({
    flags: { core: { initiativeRoll: true } }
  }), true);
  assert.equal(hooks.isInitiativeRollMessage({
    speaker: { combatant: "cb1" },
    rolls: [{ total: 5 }],
    flavor: "Jet Initiative"
  }), true);
  assert.equal(hooks.isInitiativeRollMessage({
    speaker: { combatant: "cb1" },
    rolls: [],
    flavor: "Jet Initiative"
  }), false);

  const m1 = {
    id: "m1",
    deleted: false,
    isOwner: true,
    speaker: { combat: "c1", combatant: "cb1" },
    rolls: [{ total: 5 }],
    delete: async () => {
      deleted.push("m1");
    }
  };
  const m2 = {
    id: "m2",
    deleted: false,
    isOwner: true,
    speaker: { combat: "c1", combatant: "cb2" },
    rolls: [{ total: 9 }],
    delete: async () => {
      deleted.push("m2");
    }
  };

  hooks.queueInitiativeRollMessage(m1);
  hooks.queueInitiativeRollMessage(m2);
  await hooks.flushInitiativeGroupBuffer("c1:u1");

  assert.equal(created.length, 1);
  assert.equal(created[0].flags.bloodman.initiativeGroupSummary, true);
  assert.equal(created[0].content.includes("Bravo"), true);
  assert.equal(created[0].content.includes("Alpha"), true);
  assert.deepEqual(deleted.sort(), ["m1", "m2"]);

  const privateMessages = [
    { ...m1, id: "blind", blind: true, whisper: ["gm"] },
    { ...m2, id: "whisper", whisper: ["gm", "player"] }
  ];
  for (const message of privateMessages) hooks.queueInitiativeRollMessage(message);
  await hooks.flushInitiativeGroupBuffer("c1:u1");
  assert.equal(created.length, 1, "Private initiative rolls retain their original messages and recipients");
  assert.equal(deleted.length, 2);

  combat.combatants.get("cb2").hidden = true;
  hooks.queueInitiativeRollMessage(m1);
  hooks.queueInitiativeRollMessage(m2);
  await hooks.flushInitiativeGroupBuffer("c1:u1");
  assert.equal(created.length, 2, "A single visible roll also goes into the summary");
  assert.equal(created[1].content.includes("Bravo"), false, "A hidden combatant cannot enter a public summary");
  assert.deepEqual(deleted.slice(2), ["m1"], "Only the visible roll message is replaced by the summary");

  combat.combatants.get("cb2").tokenId = "hidden-token";
  hooks.queueInitiativeRollMessage(m1);
  hooks.queueInitiativeRollMessage({ ...m2, speaker: { combat: "c1", token: "hidden-token", actor: "hidden-actor" } });
  await hooks.flushInitiativeGroupBuffer("c1:u1");
  assert.equal(created.length, 3);
  assert.equal(created[2].content.includes("Bravo"), false, "Core v14 token/actor speakers also respect hidden combatants");

  // A later roll joins the existing summary of the combat, which is replaced at the bottom of the chat.
  combat.combatants.get("cb2").hidden = false;
  const previousSummary = {
    id: "s0",
    isOwner: true,
    flags: { bloodman: { initiativeGroupSummary: true, initiativeCombatId: "c1", initiativeRows: [
      { key: "c:cb1", combatantId: "cb1", name: "Alpha", total: 5 }
    ] } },
    delete: async () => {
      deleted.push("s0");
    }
  };
  gameRef.messages = { contents: [previousSummary] };
  hooks.queueInitiativeRollMessage({ ...m2, id: "m3", delete: async () => { deleted.push("m3"); } });
  await hooks.flushInitiativeGroupBuffer("c1:u1");
  assert.equal(created.length, 4);
  assert.equal(created[3].content.includes("Alpha"), true, "Rows of the previous summary are kept");
  assert.equal(created[3].content.includes("Bravo"), true, "The new roll is added");
  assert.equal(created[3].content.indexOf("Bravo") < created[3].content.indexOf("Alpha"), true, "Rows sorted by total");
  assert.equal(deleted.includes("s0"), true, "The previous summary is replaced");
  assert.equal(deleted.includes("m3"), true);
  delete gameRef.messages;
  const deletedBeforeFailure = deleted.length;

  combat.combatants.get("cb2").hidden = false;
  const failed = buildInitiativeGroupingHooks({ initiativeGroupBufferMs: 5, getGame: () => gameRef,
    createChatMessage: async () => { throw new Error("write failed"); } });
  failed.queueInitiativeRollMessage(m1);
  failed.queueInitiativeRollMessage(m2);
  await failed.flushInitiativeGroupBuffer("c1:u1");
  assert.equal(deleted.length, deletedBeforeFailure, "Do not delete original rolls when their summary cannot be saved");
}

run()
  .then(() => {
    console.log("initiative-grouping.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

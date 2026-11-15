import assert from "node:assert/strict";
import { createActorItemTransferRules } from "../../src/rules/actor-item-transfer.mjs";

function fixture(failure = "") {
  const sourceItems = new Map(), destinationItems = new Map();
  const item = (id, type, system) => ({ id, name: id, type, system,
    toObject() { return structuredClone({ _id: id, name: id, type, system }); } });
  const parent = item("parent", "arme", { inventorySlots: 0, link: { equiperAvecEnabled: true, equiperAvec: ["child"] } });
  sourceItems.set(parent.id, parent);
  sourceItems.set("child", item("child", "objet", { link: { parentItemId: "parent" } }));
  let sourceDeleteCalls = 0, creation = 0;
  const source = { id: "model", uuid: "Scene.scene.Token.one.Actor.model", isOwner: true, items: sourceItems,
    deleteEmbeddedDocuments: async (_type, ids) => {
      sourceDeleteCalls++;
      if (failure === "delete-source") throw new Error("source write failed");
      for (const id of ids) sourceItems.delete(id);
    }
  };
  const destination = { id: "model", uuid: "Scene.scene.Token.two.Actor.model", isOwner: true, items: destinationItems,
    createEmbeddedDocuments: async (_type, payloads) => {
      creation++;
      if (creation === 2 && failure === "children-rejected") return [];
      const created = payloads.map((data, index) => {
        const copy = { ...structuredClone(data), id: `created-${creation}-${index}`, update: async () => {
          if (failure === "links") throw new Error("link write failed");
        } };
        destinationItems.set(copy.id, copy);
        return copy;
      });
      if (creation === 2 && failure === "partial-children") throw new Error("child batch reported failure after a commit");
      return created;
    },
    deleteEmbeddedDocuments: async (_type, ids) => { for (const id of ids) destinationItems.delete(id); }
  };
  const logs = [];
  const rules = createActorItemTransferRules({ deepClone: structuredClone, logWarn: (...args) => logs.push(args) });
  return { source, destination, parent, sourceItems, destinationItems, logs,
    sourceDeleteCalls: () => sourceDeleteCalls,
    transfer: () => rules.applyActorToActorItemTransfer({ targetActor: destination,
      transferEntries: [{ sourceActor: source, droppedItem: parent }], isGM: true }) };
}

async function run() {
  const success = fixture();
  assert.equal((await success.transfer()).length, 2, "Two independent tokens of the same model can exchange a linked bundle");
  assert.equal(success.sourceItems.size, 0);
  assert.equal(success.destinationItems.size, 2);
  assert.equal(success.destinationItems.get("created-1-0").system.inventorySlots, 0);

  const sameActor = fixture();
  sameActor.destination.uuid = sameActor.source.uuid;
  assert.equal(await sameActor.transfer(), null, "Moving inside the same actor is not a transfer");
  assert.equal(sameActor.sourceItems.size, 2);
  assert.equal(sameActor.destinationItems.size, 0);

  for (const failure of ["children-rejected", "partial-children", "links", "delete-source"]) {
    const test = fixture(failure);
    assert.equal(await test.transfer(), null, failure);
    assert.equal(test.destinationItems.size, 0, `No partial destination bundle remains after ${failure}`);
    assert.equal(test.sourceItems.size, 2, `Original bundle is retained after ${failure}`);
    assert.deepEqual(test.parent.system.link.equiperAvec, ["child"]);
    assert.equal(test.sourceDeleteCalls(), failure === "delete-source" ? 1 : 0, "Do not delete source before all destination items and links exist");
    assert.equal(test.logs.length, 1);
  }
}
run().then(() => console.log("actor-transfer-regressions.test.mjs: OK")).catch(error => { console.error(error); process.exitCode = 1; });

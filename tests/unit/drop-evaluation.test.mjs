import assert from "node:assert/strict";
import { createDropEvaluationRules } from "../../src/rules/drop-evaluation.mjs";
import { getCarriedItemInventorySlots } from "../../src/rules/carried-item-slots.mjs";

function createResolver(table) {
  return async entry => {
    const key = String(entry?.id || "");
    if (!Object.prototype.hasOwnProperty.call(table, key)) throw new Error("missing");
    return table[key];
  };
}

async function run() {
  const droppedTable = {
    zero: { id: "zero", type: "objet", actor: null, system: { inventorySlots: 0 } },
    zeroTransfer: { id: "zeroTransfer", type: "objet", actor: { id: "source-1" }, system: { inventorySlots: 0 } },
    a: { id: "a", type: "arme", actor: { id: "source-1" }, system: { price: "10", inventorySlots: 3 } },
    b: { id: "b", type: "objet", actor: null, permission: 2, system: { price: "5" } },
    c: { id: "c", type: "ration", actor: { id: "target" }, system: { price: "1" } },
    d: { id: "d", type: "soin", actor: null, pack: "world.pack", permission: 0, system: { price: "3" } },
    e: {
      id: "e",
      type: "protection",
      actor: null,
      permission: 0,
      testUserPermission: () => false,
      system: { price: "oops" }
    },
    f: {
      id: "f",
      type: "objet",
      parent: {
        id: "source-parent",
        documentName: "Actor"
      },
      system: { price: "8" }
    },
    g: {
      id: "g",
      type: "arme",
      actor: null,
      system: {
        price: "20",
        link: {
          equiperAvecEnabled: true,
          equiperAvecTemplates: [
            { id: "g-child-1", type: "objet", system: { price: "5" } },
            { id: "g-child-2", type: "implant", system: { price: "2.5" } }
          ]
        }
      }
    },
    h: {
      id: "h",
      type: "objet",
      actor: null,
      system: {
        price: "",
        link: {
          equiperAvecEnabled: true,
          equiperAvecTemplates: [
            { id: "h-child-1", type: "module", system: { price: "oops" } }
          ]
        }
      }
    },
    i: {
      id: "i",
      type: "protection",
      actor: null,
      system: {
        price: "7",
        link: {
          equiperAvecEnabled: false,
          equiperAvecTemplates: [
            { id: "i-child-1", type: "objet", system: { price: "99" } }
          ]
        }
      }
    }
  };

  const rules = createDropEvaluationRules({
    fromDropData: createResolver(droppedTable),
    roundCurrencyValue: value => Math.round((Number(value) || 0) * 100) / 100,
    getDropItemQuantity: entry => Number(entry?.quantity || 1),
    getDroppedItemUnitPrice: item => {
      const value = Number(item?.system?.price);
      if (!Number.isFinite(value) || value < 0) return { ok: false, value: 0 };
      return { ok: true, value };
    },
    carriedItemTypes: new Set(["arme", "objet", "ration", "soin", "protection"]),
    shouldCountCarriedItem: item => item?.id !== "b",
    getCarriedItemSlots: getCarriedItemInventorySlots
  });

  const transfers = await rules.resolveActorTransferEntries({
    entries: [{ id: "a" }, { id: "b" }, { id: "c" }],
    targetActorId: "target"
  });
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].sourceActor.id, "source-1");

  const parentTransfers = await rules.resolveActorTransferEntries({
    entries: [{ id: "f" }],
    targetActorId: "target"
  });
  assert.equal(parentTransfers.length, 1);
  assert.equal(parentTransfers[0].sourceActor.id, "source-parent");

  assert.deepEqual(
    await rules.resolveDropPermissionState({
      entries: [{ id: "b" }],
      targetActorId: "target",
      currentUser: { id: "u1" },
      isGM: true,
      canDropMenuItems: false,
      limitedLevel: 1
    }),
    { allowed: true }
  );

  assert.deepEqual(
    await rules.resolveDropPermissionState({
      entries: [{ id: "b" }],
      targetActorId: "target",
      currentUser: { id: "u1" },
      isGM: false,
      canDropMenuItems: false,
      limitedLevel: 1
    }),
    { allowed: false, reason: "role" }
  );

  assert.deepEqual(
    await rules.resolveDropPermissionState({
      entries: [{ id: "a" }, { id: "f" }],
      targetActorId: "target",
      currentUser: { id: "u1" },
      isGM: false,
      canDropMenuItems: false,
      limitedLevel: 3
    }),
    { allowed: true }
  );

  assert.deepEqual(
    await rules.resolveDropPermissionState({
      entries: [{ id: "e" }],
      targetActorId: "target",
      currentUser: { id: "u1" },
      isGM: false,
      canDropMenuItems: true,
      limitedLevel: 1
    }),
    { allowed: false, reason: "permission" }
  );

  const purchase = await rules.resolveDropPurchaseSummary({
    entries: [
      { id: "a", quantity: 2 }, // source actor => ignored
      { id: "b", quantity: 3 }, // counted
      { id: "c", quantity: 1 }, // same actor => ignored
      { id: "d", quantity: 1 }, // pack but source null => counted in purchase path by original logic
      { id: "e", quantity: 1 }, // invalid price
      { id: "f", quantity: 1 }  // parent actor => ignored
    ],
    targetActorId: "target"
  });
  assert.deepEqual(purchase, {
    hasInvalidPrice: true,
    totalCost: 18
  });

  const purchaseWithTemplates = await rules.resolveDropPurchaseSummary({
    entries: [
      { id: "g", quantity: 2 },
      { id: "h", quantity: 1 },
      { id: "i", quantity: 1 }
    ],
    targetActorId: "target"
  });
  assert.deepEqual(purchaseWithTemplates, {
    hasInvalidPrice: true,
    totalCost: 62
  });

  const incomingCarried = await rules.computeIncomingCarriedItemCount({
    entries: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "e" }, { id: "f" }],
    targetActorId: "target"
  });
  assert.equal(incomingCarried, 5);
  assert.equal(await rules.computeIncomingCarriedItemCount({
    entries: [{ id: "zero" }, { id: "zeroTransfer" }],
    targetActorId: "target"
  }), 0);
  assert.equal(await rules.computeIncomingCarriedItemCount({
    entries: [{ id: "zero" }, { id: "a" }],
    targetActorId: "target"
  }), 3);

  assert.equal(rules.resolveDroppedItemSourceActor(droppedTable.f).id, "source-parent");

  droppedTable.synthetic = { id: "synthetic-item", type: "objet", actor: { id: "model", uuid: "Scene.scene.Token.one.Actor.model" }, system: { inventorySlots: 3 } };
  const destination = { targetActorId: "model", targetActorUuid: "Scene.scene.Token.two.Actor.model", entries: [{ id: "synthetic" }] };
  assert.equal((await rules.resolveActorTransferEntries(destination)).length, 1);
  assert.equal(await rules.computeIncomingCarriedItemCount(destination), 3, "Transfers between two unlinked instances still respect carrying limits");
  assert.equal((await rules.resolveActorTransferEntries({ ...destination, targetActorUuid: droppedTable.synthetic.actor.uuid })).length, 0);
}

run()
  .then(() => {
    console.log("drop-evaluation.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

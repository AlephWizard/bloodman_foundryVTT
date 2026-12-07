import assert from "node:assert/strict";
import { createActorItemDndController } from "../../src/sheets/actor-item-dnd.mjs";

class FakeElement {
  constructor({ dataset = {}, classes = [], item = null, rect = null } = {}) {
    this.dataset = { ...dataset };
    this.classes = new Set(classes);
    this.item = item;
    this.rect = rect;
    this.children = [];
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name)
    };
  }

  matches(selector) {
    if (selector.includes(",")) return selector.split(",").some(part => this.matches(part.trim()));
    if (selector === "li.equiper-avec-item[data-linked-child-item-id]") return Boolean(this.dataset.linkedChildItemId);
    if (selector === ".item-list") return this.classes.has("item-list");
    if (selector === "ol.item-list") return this.classes.has("item-list");
    if (selector === "[data-item-list-drop-target='true']") return this.dataset.itemListDropTarget === "true";
    if (selector === "li.item[data-item-id]") return Boolean(this.dataset.itemId);
    return false;
  }

  closest(selector) {
    if (this.matches(selector)) return this;
    return this.parent?.closest?.(selector) || null;
  }

  querySelector(selector) {
    return this.children.find(child => child.matches?.(selector)) || null;
  }

  querySelectorAll(selector) {
    return this.children.filter(child => child.matches?.(selector));
  }

  contains(node) {
    if (node === this) return true;
    return this.children.includes(node);
  }

  getAttribute(name) {
    const key = name.replace(/^data-/, "").replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    return this.dataset[key];
  }

  getBoundingClientRect() {
    return this.rect || { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 };
  }
}

function createItem(id, type, sort = 0) {
  return {
    id,
    _id: id,
    uuid: `Actor.a1.Item.${id}`,
    type,
    sort,
    toObject() {
      return { _id: id, type, sort };
    }
  };
}

function createHtmlRecorder() {
  const handlers = new Map();
  const attrs = new Map();
  return {
    handlers,
    attrs,
    html: {
      find(selector) {
        return {
          attr(name, value) {
            attrs.set(`${selector}|${name}`, value);
            return this;
          }
        };
      },
      off(eventName, selector) {
        handlers.delete(`${eventName}|${selector}`);
        return this;
      },
      on(eventName, selector, handler) {
        handlers.set(`${eventName}|${selector}`, handler);
        return this;
      }
    }
  };
}

async function run() {
  const logs = [];
  const itemA = createItem("a", "objet", 1000);
  const itemB = createItem("b", "objet", 2000);
  const itemC = createItem("c", "objet", 3000);
  const items = [itemA, itemB, itemC];
  items.get = id => items.find(item => item.id === id);
  items.has = id => Boolean(items.get(id));
  const sheet = {
    actor: {
      id: "actor-a",
      uuid: "Actor.actor-a",
      items,
      isOwner: true,
      updateEmbeddedDocuments: async (_type, updates) => {
        logs.push({ updates });
      }
    },
    getItemFromListElement: li => items.get(li?.dataset?.itemId),
    getCarriedColumnState: () => ({ byId: {}, columns: { "objects-1": [itemA, itemB, itemC] } }),
    getItemCarryColumn: () => "objects-1",
    getEquiperAvecDropContainerFromEvent: () => null,
    rememberEquiperAvecDropTargetFromEvent: () => null,
    clearRememberedEquiperAvecDropTarget: () => {},
    clearItemReorderVisualState: () => {},
    onEquiperAvecDragOver: () => {},
    onEquiperAvecDragLeave: () => {},
    onEquiperAvecDrop: async () => false,
    onItemReorderDragStart(event) {
      controller.onItemReorderDragStart(this, event);
    },
    onItemReorderDragOver(event) {
      controller.onItemReorderDragOver(this, event);
    },
    onItemReorderDragLeave(event) {
      controller.onItemReorderDragLeave(this, event);
    },
    onItemReorderDragEnd() {
      controller.onItemReorderDragEnd(this);
    },
    onItemReorderDrop: async () => true,
    shouldSkipItemListContainerDelegate: () => false
  };

  const controller = createActorItemDndController({
    getHTMLElementClass: () => FakeElement,
    getSheetElementWrapper: () => ({ length: 0 }),
    getGame: () => ({ user: { isGM: false } }),
    toFiniteNumber: (value, fallback = 0) => {
      const numeric = Number(value);
      return Number.isFinite(numeric) ? numeric : fallback;
    },
    getDragEventData: event => event?.dropData || {},
    carriedItemTypes: new Set(["arme", "objet", "protection", "ration", "soin"]),
    carryColumnSet: new Set(["equipment", "objects-1", "objects-2", "objects-3"]),
    carryColumnCapacity: { equipment: 10, "objects-1": 5, "objects-2": 5, "objects-3": 5 },
    getCarriedItemInventorySlots: () => 1,
    sumCarriedItemInventorySlots: entries => entries.length
  });

  assert.deepEqual(controller.normalizeItemReorderPayload(sheet, {
    actorId: " actor-a ",
    actorUuid: "Actor.actor-a",
    itemId: " a ",
    itemType: " OBJET "
  }), {
    actorId: "actor-a",
    actorUuid: "Actor.actor-a",
    itemId: "a",
    itemType: "objet"
  });

  assert.deepEqual(controller.buildItemReorderPayloadFromDocumentDragData(sheet, {
    type: "Item",
    uuid: "Actor.actor-a.Item.b"
  }), {
    actorId: "actor-a",
    actorUuid: "Actor.actor-a",
    itemId: "b",
    itemType: "objet"
  });

  assert.equal(controller.buildItemReorderPayloadFromDocumentDragData(sheet, {
    type: "Item",
    uuid: "Item.a",
    id: "a"
  }), null);
  assert.equal(controller.isFoundryItemDocumentDragData({ type: "Item", uuid: "Item.a" }), true);

  const syntheticSheet = { ...sheet, actor: { ...sheet.actor, id: "model", uuid: "Scene.scene.Token.one.Actor.model" } };
  const otherTokenPayload = { actorId: "model", actorUuid: "Scene.scene.Token.two.Actor.model", itemId: "a", itemType: "objet" };
  assert.equal(controller.isItemReorderPayloadForCurrentActor(syntheticSheet, otherTokenPayload), false,
    "An inherited item id on another token is a transfer, not a reorder");
  assert.equal(controller.isItemReorderPayloadForCurrentActor(syntheticSheet, { ...otherTokenPayload, actorUuid: syntheticSheet.actor.uuid }), true);

  const transferData = new Map();
  const dataTransfer = {
    effectAllowed: "",
    setData(type, value) {
      transferData.set(type, value);
    },
    getData(type) {
      return transferData.get(type) || "";
    }
  };
  const row = new FakeElement({ dataset: { itemId: "a" } });
  controller.onItemReorderDragStart(sheet, { currentTarget: row, dataTransfer });
  assert.equal(dataTransfer.effectAllowed, "move");
  assert.equal(JSON.parse(transferData.get("application/x-bloodman-item-reorder")).itemId, "a");
  assert.equal(globalThis.__bloodmanActiveItemDragPayload.itemId, "a");

  const payload = controller.getItemReorderPayloadFromEvent(sheet, { dataTransfer });
  assert.equal(payload.itemId, "a");

  const externalTransferData = new Map([
    ["text/plain", JSON.stringify({ type: "Item", uuid: "Item.a", id: "a" })]
  ]);
  const externalDataTransfer = {
    getData(type) {
      return externalTransferData.get(type) || "";
    }
  };
  assert.equal(controller.getItemReorderPayloadFromEvent(sheet, { dataTransfer: externalDataTransfer }), null);

  assert.equal(controller.getItemReorderPayloadFromEvent(sheet, {
    dropData: { type: "Item", uuid: "Item.a", id: "a" }
  }), null);

  assert.deepEqual(controller.buildItemReorderUpdates(sheet, itemA, itemC, { sortBefore: false }), [
    { _id: "b", sort: 1000 },
    { _id: "c", sort: 2000 },
    { _id: "a", sort: 3000 }
  ]);

  // With Foundry's own helper: the target is found among the siblings by identity and the
  // answer is a list of {target, update} pairs, which must become {_id, sort} updates.
  const previousFoundry = globalThis.foundry;
  globalThis.foundry = {
    ...(previousFoundry || {}),
    utils: {
      ...(previousFoundry?.utils || {}),
      performIntegerSort(source, { target, siblings, sortBefore }) {
        const ordered = Array.from(siblings).filter(sibling => sibling !== source);
        const index = ordered.findIndex(sibling => sibling === target);
        assert.notEqual(index, -1, "the sort target must be one of the sibling documents");
        ordered.splice(index + (sortBefore ? 0 : 1), 0, source);
        return ordered.map((entry, position) => ({ target: entry, update: { sort: (position + 1) * 100000 } }));
      }
    }
  };
  try {
    assert.deepEqual(controller.buildItemReorderUpdates(sheet, itemA, itemC, { sortBefore: false }), [
      { _id: "b", sort: 100000 },
      { _id: "c", sort: 200000 },
      { _id: "a", sort: 300000 }
    ]);
  } finally {
    globalThis.foundry = previousFoundry;
  }

  const list = new FakeElement({
    classes: ["item-list"],
    dataset: { acceptedTypes: "objet,soin", carryColumn: "objects-1", gridColumns: "2" }
  });
  assert.deepEqual([...controller.getItemListAcceptedTypesFromElement(sheet, list)], ["objet", "soin"]);
  assert.equal(controller.getItemListCarryColumnFromElement(sheet, list), "objects-1");
  assert.equal(controller.getItemListColumnCountFromElement(sheet, list), 2);
  assert.equal(controller.normalizeCarryColumn("objects-3"), "objects-3");
  assert.equal(controller.isCarryColumnAllowedForItemType(sheet, "objects-3", "objet"), true);
  assert.equal(controller.getExternalItemDropEffect(null, { actorId: "actor-b", itemType: "objet" }), "move");
  assert.equal(controller.getExternalItemDropEffect({ type: "Item", uuid: "Actor.actor-b.Item.i1" }), "move");
  assert.equal(controller.getExternalItemDropEffect({ type: "Item", uuid: "Compendium.bloodman.items.Item.template" }), "copy");

  const dragOverDataTransfer = { dropEffect: "" };
  let dragOverPrevented = false;
  controller.onExternalItemListDragOver(sheet, {
    currentTarget: list,
    target: list,
    dataTransfer: dragOverDataTransfer,
    preventDefault() {
      dragOverPrevented = true;
    }
  }, {
    actorId: "actor-b",
    actorUuid: "Actor.actor-b",
    itemId: "foreign-object",
    itemType: "objet"
  });
  assert.equal(dragOverPrevented, true);
  assert.equal(dragOverDataTransfer.dropEffect, "move");

  const carryContainer = new FakeElement({ dataset: { itemListDropTarget: "true" } });
  const carryListOne = new FakeElement({
    classes: ["item-list"],
    dataset: { carryColumn: "objects-1" },
    rect: { left: 0, top: 0, width: 100, height: 200, right: 100, bottom: 200 }
  });
  const carryListTwo = new FakeElement({
    classes: ["item-list"],
    dataset: { carryColumn: "objects-2" },
    rect: { left: 120, top: 0, width: 100, height: 200, right: 220, bottom: 200 }
  });
  const carryListThree = new FakeElement({
    classes: ["item-list"],
    dataset: { carryColumn: "objects-3" },
    rect: { left: 240, top: 0, width: 100, height: 200, right: 340, bottom: 200 }
  });
  carryContainer.children.push(carryListOne, carryListTwo, carryListThree);
  carryListOne.parent = carryContainer;
  carryListTwo.parent = carryContainer;
  carryListThree.parent = carryContainer;
  assert.equal(
    controller.getClosestItemListInContainer(carryContainer, { clientX: 290, clientY: 50 }),
    carryListThree
  );
  assert.equal(
    controller.getItemListDropTargetFromEvent(sheet, {
      currentTarget: carryContainer,
      target: carryContainer,
      clientX: 150,
      clientY: 50
    }),
    carryListTwo
  );

  itemA.column = "objects-1";
  itemB.column = "objects-2";
  itemC.column = "objects-2";
  itemA.sort = 1000;
  itemB.sort = 4000;
  itemC.sort = 5000;
  sheet.getItemCarryColumn = item => item?.column || "objects-1";
  sheet.getCarriedColumnState = () => {
    const columns = { "objects-1": [], "objects-2": [], "objects-3": [] };
    const byId = {};
    for (const item of items) {
      const column = item.column || "objects-1";
      columns[column]?.push(item);
      byId[item.id] = column;
    }
    return { byId, columns };
  };
  sheet.setItemCarryColumn = async (item, column) => {
    item.column = column;
    return true;
  };
  sheet.buildCarryDropErrorResult = reason => ({ status: "error", reason });
  sheet.buildCarryDropSuccessResult = () => ({ status: "success" });
  const destinationList = new FakeElement({
    classes: ["item-list"],
    dataset: { acceptedTypes: "objet,soin", carryColumn: "objects-2" }
  });
  const dropResult = await controller.handleCarryColumnDrop(sheet, {
    eventLike: { preventDefault() {}, stopPropagation() {} },
    nativeEvent: { target: destinationList },
    sourceItem: itemA,
    list: destinationList,
    targetColumn: "objects-2"
  });
  assert.equal(dropResult.status, "success");
  assert.equal(itemA.column, "objects-2");
  assert.deepEqual(logs.at(-1).updates, [{ _id: "a", sort: 6000 }]);

  const { html, handlers, attrs } = createHtmlRecorder();
  controller.activateActorItemDndListeners(sheet, html);
  const draggableRows = "li.item[data-item-id], li.equiper-avec-item[data-linked-child-item-id]";
  assert.equal(attrs.get(`${draggableRows}|draggable`), true);
  assert.ok(handlers.has(`dragstart.bloodmanDnd|${draggableRows}`));
  assert.ok(handlers.has("drop.bloodmanDnd|ol.item-list, [data-item-list-drop-target='true']"));
}

run()
  .then(() => {
    console.log("actor-item-dnd.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

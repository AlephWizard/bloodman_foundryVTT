import assert from "node:assert/strict";
import { createActorItemDndController } from "../../src/sheets/actor-item-dnd.mjs";
import { computeDragAutoscrollSpeed, createDragAutoscroll } from "../../src/sheets/drag-autoscroll.mjs";

// A very small DOM: enough for rows in a list, blocks in a sheet body and their boxes.
class Node {
  constructor({ tag = "div", classes = [], dataset = {}, rect = null } = {}) {
    this.tag = tag;
    this.classes = new Set(classes);
    this.dataset = { ...dataset };
    this.rect = rect;
    this.children = [];
    this.parent = null;
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name)
    };
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parent?.removeChild(node);
      node.parent = this;
      this.children.push(node);
    }
    return this;
  }

  removeChild(node) {
    this.children = this.children.filter(child => child !== node);
    node.parent = null;
  }

  insertBefore(node, reference) {
    node.parent?.removeChild(node);
    node.parent = this;
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index < 0) this.children.push(node);
    else this.children.splice(index, 0, node);
    return node;
  }

  get nextSibling() {
    const siblings = this.parent?.children || [];
    return siblings[siblings.indexOf(this) + 1] || null;
  }

  matchesOne(selector) {
    const trimmed = selector.trim();
    if (trimmed === "li.item[data-item-id]") return this.tag === "li" && this.classes.has("item") && Boolean(this.dataset.itemId);
    if (trimmed === "li.equiper-avec-item[data-linked-child-item-id]") {
      return this.tag === "li" && this.classes.has("equiper-avec-item") && Boolean(this.dataset.linkedChildItemId);
    }
    if (trimmed === "ol.item-list" || trimmed === ".item-list") return this.classes.has("item-list");
    if (trimmed === ".sheet-body") return this.classes.has("sheet-body");
    if (trimmed === "[data-item-list-drop-target='true']") return this.dataset.itemListDropTarget === "true";
    if (trimmed === "[data-item-list-drop-below='true']") return this.dataset.itemListDropBelow === "true";
    if (trimmed === "[data-equiper-avec-drop='true']") return this.dataset.equiperAvecDrop === "true";
    return false;
  }

  matches(selector) {
    return selector.split(",").some(part => this.matchesOne(part));
  }

  closest(selector) {
    for (let node = this; node; node = node.parent) if (node.matches(selector)) return node;
    return null;
  }

  contains(node) {
    for (let current = node; current; current = current.parent) if (current === this) return true;
    return false;
  }

  querySelectorAll(selector) {
    const found = [];
    const walk = node => {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  getBoundingClientRect() {
    const rect = this.rect || { left: 0, top: 0, width: 0, height: 0 };
    return { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
  }
}

function makeItem(id, sort, type = "objet") {
  return { id, _id: id, type, sort, uuid: `Actor.a1.Item.${id}` };
}

function makeSheet(items) {
  const collection = [...items];
  collection.get = id => collection.find(item => item.id === id) || null;
  collection.has = id => Boolean(collection.get(id));
  const updates = [];
  let renders = 0;
  const sheet = {
    actor: {
      id: "a1",
      uuid: "Actor.a1",
      items: collection,
      isOwner: true,
      async updateEmbeddedDocuments(_type, changes) {
        updates.push(changes);
        for (const change of changes) {
          const item = collection.get(change._id);
          if (item && Number.isFinite(change.sort)) item.sort = change.sort;
        }
      }
    },
    getItemFromListElement: li => collection.get(li?.dataset?.itemId),
    getCarriedColumnState: () => ({ byId: {}, columns: { "objects-1": collection } }),
    getItemCarryColumn: () => "objects-1",
    setItemCarryColumn: async () => true,
    buildCarryDropErrorResult: reason => ({ status: "error", reason }),
    buildCarryDropSuccessResult: () => ({ status: "success" }),
    render: () => {
      renders += 1;
    }
  };
  return { sheet, updates, renderCount: () => renders };
}

const controller = createActorItemDndController({
  getHTMLElementClass: () => Node,
  getSheetElementWrapper: () => ({ length: 0 }),
  getGame: () => ({ user: { isGM: false } }),
  carriedItemTypes: new Set(["arme", "objet", "protection", "ration", "soin"]),
  carryColumnSet: new Set(["equipment", "objects-1"]),
  carryColumnObjectsOne: "objects-1"
});

// A bag list of five rows, 40 px each from y = 100, in a block with a title above it.
function buildBag(ids) {
  const body = new Node({ tag: "section", classes: ["sheet-body"], rect: { left: 0, top: 0, width: 800, height: 600 } });
  const block = new Node({
    tag: "section",
    dataset: { itemListDropTarget: "true", itemListDropBelow: "true" },
    rect: { left: 400, top: 60, width: 380, height: 40 + (ids.length * 40) }
  });
  const title = new Node({ tag: "h2", rect: { left: 400, top: 60, width: 380, height: 40 } });
  const list = new Node({
    tag: "ol",
    classes: ["item-list"],
    dataset: { carryColumn: "objects-1", acceptedTypes: "arme,objet,protection,ration,soin" },
    rect: { left: 400, top: 100, width: 380, height: ids.length * 40 }
  });
  const rows = ids.map((id, index) => new Node({
    tag: "li",
    classes: ["item"],
    dataset: { itemId: id },
    rect: { left: 400, top: 100 + (index * 40), width: 380, height: 40 }
  }));
  list.append(...rows);
  block.append(title, list);
  const leftColumn = new Node({ rect: { left: 0, top: 60, width: 380, height: 500 } });
  body.append(leftColumn, block);
  return { body, block, title, list, rows, leftColumn };
}

const order = sheet => [...sheet.actor.items]
  .sort((left, right) => (left.sort - right.sort) || left.id.localeCompare(right.id))
  .map(item => item.id)
  .join("");

async function run() {
  const ids = ["a", "b", "c", "d", "e"];

  // Where a row lands.
  {
    const { sheet } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    const { list, rows, title } = buildBag(ids);
    const at = (target, y) => controller.resolveDropPlacement(sheet, { target, clientX: 500, clientY: y }, list, { sourceId: "a" });
    assert.equal(at(rows[0], 110).self, true, "over its own row");
    const lowerHalf = at(rows[4], 295);
    assert.equal(lowerHalf.targetItem.id, "e");
    assert.equal(lowerHalf.sortBefore, false);
    const upperHalf = at(rows[2], 182);
    assert.equal(upperHalf.targetItem.id, "c");
    assert.equal(upperHalf.sortBefore, true);
    const overTitle = at(title, 70);
    assert.equal(overTitle.edge, "start", "above the first row: first place");
    assert.equal(overTitle.targetItem.id, "b", "the dragged row itself does not count");
    assert.equal(overTitle.sortBefore, true);
    const underList = at(list, 330);
    assert.equal(underList.edge, "end", "under the rows: last place");
    assert.equal(underList.targetItem.id, "e");
    assert.equal(underList.sortBefore, false);
  }

  // Under the bag block, down to the bottom of the sheet: the bag list. Not under the other column.
  {
    const { sheet } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    const { body, list, leftColumn } = buildBag(ids);
    assert.equal(controller.getItemListBelowDropTarget(sheet, { target: body, clientX: 500, clientY: 590 }), list);
    assert.equal(controller.getItemListBelowDropTarget(sheet, { target: body, clientX: 100, clientY: 590 }), null);
    assert.equal(controller.getItemListBelowDropTarget(sheet, { target: body, clientX: 500, clientY: 80 }), null, "beside the block, not under it");
    assert.equal(controller.getItemListDropTargetFromEvent(sheet, { currentTarget: body, target: body, clientX: 500, clientY: 590 }), list);
    assert.equal(controller.getItemListDropTargetFromEvent(sheet, { currentTarget: body, target: leftColumn, clientX: 100, clientY: 590 }), null,
      "the body of the sheet does not stand for the closest list");
  }

  // Top row taken to the very bottom (pointer under the list): it ends last.
  {
    const { sheet, updates } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    const { body, list } = buildBag(ids);
    const result = await controller.handleCarryColumnDrop(sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: body, clientX: 500, clientY: 590 },
      sourceItem: sheet.actor.items.get("a"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(result.status, "success");
    assert.equal(updates.length, 1);
    assert.equal(order(sheet), "bcdea");
    assert.equal(list.children.map(row => row.dataset.itemId).join(""), "bcdea", "the row moved at once on the sheet");
  }

  // Bottom row taken to the title of the block: it ends first.
  {
    const { sheet } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    const { title, list } = buildBag(ids);
    await controller.handleCarryColumnDrop(sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: title, clientX: 500, clientY: 70 },
      sourceItem: sheet.actor.items.get("e"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(order(sheet), "eabcd");
  }

  // Dropped on itself: nothing moves (it used to go to the end of the list).
  {
    const { sheet, updates } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    const { rows, list } = buildBag(ids);
    await controller.handleCarryColumnDrop(sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: rows[0], clientX: 500, clientY: 112 },
      sourceItem: sheet.actor.items.get("a"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(updates.length, 0);
    assert.equal(order(sheet), "abcde");
  }

  // Two drops in a row: the second one waits for the first and starts from its result.
  {
    const { sheet } = makeSheet(ids.map((id, index) => makeItem(id, (index + 1) * 1000)));
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    const update = sheet.actor.updateEmbeddedDocuments;
    let first = true;
    sheet.actor.updateEmbeddedDocuments = async (type, changes) => {
      if (first) {
        first = false;
        await gate;
      }
      return update.call(sheet.actor, type, changes);
    };
    const { rows, list } = buildBag(ids);
    const one = controller.handleCarryColumnDrop(sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: rows[4], clientX: 500, clientY: 295 },
      sourceItem: sheet.actor.items.get("a"),
      list,
      targetColumn: "objects-1"
    });
    // The sheet already shows b c d e a: "b" is put after "e", which is now the fourth row.
    const two = controller.handleCarryColumnDrop(sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: rows[4], clientX: 500, clientY: 295 },
      sourceItem: sheet.actor.items.get("b"),
      list,
      targetColumn: "objects-1"
    });
    release();
    await Promise.all([one, two]);
    assert.equal(order(sheet), "cdeba");
  }

  // Equal sort values: a full renumbering keeps the order seen on the sheet (by id).
  {
    const previousFoundry = globalThis.foundry;
    globalThis.foundry = {
      utils: {
        // Same rule as Foundry: sorted again by value only, renumbered when there is no room.
        performIntegerSort(source, { target, siblings, sortBefore }) {
          const ordered = Array.from(siblings).sort((left, right) => left.sort - right.sort);
          const index = ordered.indexOf(target);
          ordered.splice(index + (sortBefore ? 0 : 1), 0, source);
          return ordered.map((entry, position) => ({ target: entry, update: { sort: (position + 1) * 100000 } }));
        }
      }
    };
    try {
      // Stored in the order c, a, b but all at 0: the sheet shows a b c.
      const { sheet } = makeSheet([makeItem("c", 0), makeItem("a", 0), makeItem("b", 0), makeItem("d", 5)]);
      const updates = controller.buildItemReorderUpdates(sheet, sheet.actor.items.get("d"), sheet.actor.items.get("a"), { sortBefore: true });
      for (const change of updates) sheet.actor.items.get(change._id).sort = change.sort;
      assert.equal(order(sheet), "dabc");
    } finally {
      globalThis.foundry = previousFoundry;
    }
  }

  // Put first when the first row is at 0: no value under 0 (saved as 0, a tie), the list is
  // numbered again.
  {
    const previousFoundry = globalThis.foundry;
    globalThis.foundry = {
      utils: {
        performIntegerSort(source, { target, siblings, sortBefore }) {
          const ordered = Array.from(siblings).sort((left, right) => left.sort - right.sort);
          const index = ordered.indexOf(target);
          if (sortBefore && index === 0) return [{ target: source, update: { sort: target.sort - 100000 } }];
          ordered.splice(index + (sortBefore ? 0 : 1), 0, source);
          return ordered.map((entry, position) => ({ target: entry, update: { sort: (position + 1) * 100000 } }));
        }
      }
    };
    try {
      const { sheet } = makeSheet([makeItem("m", 0), makeItem("n", 300000), makeItem("z", 400000)]);
      const updates = controller.buildItemReorderUpdates(sheet, sheet.actor.items.get("z"), sheet.actor.items.get("m"), { sortBefore: true });
      assert.ok(updates.every(change => change.sort >= 0), JSON.stringify(updates));
      for (const change of updates) sheet.actor.items.get(change._id).sort = change.sort;
      assert.equal(order(sheet), "zmn");
    } finally {
      globalThis.foundry = previousFoundry;
    }
  }

  // An item "equipped with" c (k, shown inside the row of c) dragged out to the list.
  const withChild = () => {
    const made = makeSheet([...ids.map((id, index) => makeItem(id, (index + 1) * 1000)), makeItem("k", 3500)]);
    let linked = true;
    made.linkCalls = [];
    made.setColumnCalls = 0;
    Object.assign(made.sheet, {
      isLinkedChildItem: item => linked && item?.id === "k",
      getLinkedChildDetachUpdates: (item, { carryColumn = "" } = {}) => (linked && item?.id === "k"
        ? [{ _id: "c", "system.link.equiperAvec": [] },
          { _id: "k", "system.link.parentItemId": "", ...(carryColumn ? { carryColumn } : {}) }]
        : []),
      async applyItemLinkUpdates(changes) {
        made.linkCalls.push(changes);
        for (const change of changes) {
          const item = made.sheet.actor.items.get(change._id);
          if (item && Number.isFinite(change.sort)) item.sort = change.sort;
        }
        linked = false;
        return true;
      },
      setItemCarryColumn: async () => {
        made.setColumnCalls += 1;
        return true;
      }
    });
    return made;
  };

  // Out on the title of the bag: first row, in one update (out of c and in its place together).
  {
    const made = withChild();
    const { title, list } = buildBag(ids);
    const result = await controller.handleCarryColumnDrop(made.sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: title, clientX: 500, clientY: 70 },
      sourceItem: made.sheet.actor.items.get("k"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(result.status, "success");
    assert.equal(made.linkCalls.length, 1, "one update");
    assert.equal(made.updates.length, 0, "no separate order update");
    const childChange = made.linkCalls[0].find(change => change._id === "k");
    assert.equal(childChange["system.link.parentItemId"], "");
    assert.ok(Number.isFinite(childChange.sort), "its place is in the same update");
    assert.equal(made.linkCalls[0].filter(change => change._id === "k").length, 1, "one change per item");
    assert.equal(order(made.sheet), "kabcde");
  }

  // Out under the bag: last row.
  {
    const made = withChild();
    const { body, list } = buildBag(ids);
    await controller.handleCarryColumnDrop(made.sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: body, clientX: 500, clientY: 590 },
      sourceItem: made.sheet.actor.items.get("k"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(made.linkCalls.length, 1);
    assert.equal(order(made.sheet), "abcdek");
  }

  // Out of a weapon into the bag: the column changes in the same update.
  {
    const made = withChild();
    made.sheet.getItemCarryColumn = item => (item?.id === "k" ? "equipment" : "objects-1");
    const { rows, list } = buildBag(ids);
    await controller.handleCarryColumnDrop(made.sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: rows[1], clientX: 500, clientY: 175 },
      sourceItem: made.sheet.actor.items.get("k"),
      list,
      targetColumn: "objects-1"
    });
    assert.equal(made.setColumnCalls, 0, "no separate column update");
    assert.equal(made.linkCalls[0].find(change => change._id === "k").carryColumn, "objects-1");
    assert.equal(order(made.sheet), "abkcde");
  }

  // A power inside another item, dragged to an empty list of powers: it comes out all the same.
  {
    const made = withChild();
    made.sheet.actor.items.get("k").type = "pouvoir";
    const powers = new Node({ tag: "ol", classes: ["item-list"], dataset: { acceptedTypes: "pouvoir" }, rect: { left: 0, top: 0, width: 300, height: 40 } });
    const result = await controller.handleTypedListDrop(made.sheet, {
      eventLike: { preventDefault() {}, stopPropagation() {} },
      nativeEvent: { target: powers, clientX: 100, clientY: 20 },
      sourceItem: made.sheet.actor.items.get("k"),
      list: powers
    });
    assert.equal(result.status, "success");
    assert.equal(made.linkCalls.length, 1);
    assert.equal(made.linkCalls[0].find(change => change._id === "k")["system.link.parentItemId"], "");
  }

  // Grabbed inside the row of c: the drag is the one of k, not of c.
  {
    const made = withChild();
    const parentRow = new Node({ tag: "li", classes: ["item"], dataset: { itemId: "c" } });
    const childRow = new Node({ tag: "li", classes: ["equiper-avec-item"], dataset: { linkedChildItemId: "k" } });
    parentRow.append(childRow);
    const transfer = new Map();
    const dataTransfer = { setData: (type, value) => transfer.set(type, value), getData: type => transfer.get(type) || "" };
    const previousPayload = globalThis.__bloodmanActiveItemDragPayload;
    try {
      controller.onItemReorderDragStart(made.sheet, { currentTarget: parentRow, target: childRow, dataTransfer });
      assert.equal(transfer.size, 0, "the row of c lets the row of k start the drag");
      controller.onItemReorderDragStart(made.sheet, { currentTarget: childRow, target: childRow, dataTransfer });
      assert.equal(JSON.parse(transfer.get("application/x-bloodman-item-reorder")).itemId, "k");
      assert.ok(childRow.classes.has("is-reorder-dragging"));
    } finally {
      globalThis.__bloodmanActiveItemDragPayload = previousPayload;
    }
  }

  // Speed of the scroll along the edges of the scrolling part.
  {
    const rect = { left: 100, right: 500, top: 200, bottom: 500 };
    assert.equal(computeDragAutoscrollSpeed(rect, 300, 350), 0, "middle: no scroll");
    assert.ok(computeDragAutoscrollSpeed(rect, 300, 490) > 0, "near the bottom: down");
    assert.ok(computeDragAutoscrollSpeed(rect, 300, 210) < 0, "near the top: up");
    assert.ok(computeDragAutoscrollSpeed(rect, 300, 499) > computeDragAutoscrollSpeed(rect, 300, 450), "faster closer to the edge");
    assert.equal(computeDragAutoscrollSpeed(rect, 300, 540), 900, "a little past the edge: full speed");
    assert.equal(computeDragAutoscrollSpeed(rect, 300, 700), 0, "far below: no scroll");
    assert.equal(computeDragAutoscrollSpeed(rect, 50, 490), 0, "beside the sheet: no scroll");
    const short = { left: 0, right: 100, top: 0, bottom: 60 };
    assert.equal(computeDragAutoscrollSpeed(short, 50, 30), 0, "a short box keeps a still middle");
  }

  // The scroll follows the pointer and stops with the drop.
  {
    const listeners = new Map();
    const doc = {
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: type => listeners.delete(type)
    };
    let frame = null;
    let clock = 0;
    const scroller = {
      scrollTop: 0,
      scrollHeight: 1000,
      clientHeight: 300,
      getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, bottom: 300 })
    };
    const autoscroll = createDragAutoscroll({
      getDocument: () => doc,
      requestFrame: callback => {
        frame = callback;
        return 1;
      },
      cancelFrame: () => {
        frame = null;
      },
      now: () => clock
    });
    autoscroll.start(() => scroller);
    const step = ms => {
      clock += ms;
      const callback = frame;
      frame = null;
      callback?.(clock);
    };
    listeners.get("dragover")({ clientX: 200, clientY: 320 });
    for (let index = 0; index < 20; index += 1) step(16);
    assert.ok(scroller.scrollTop > 100, `scrolled down (${scroller.scrollTop})`);
    listeners.get("dragover")({ clientX: 200, clientY: 150 });
    const still = scroller.scrollTop;
    step(16);
    step(16);
    assert.equal(scroller.scrollTop, still, "pointer back in the middle: no scroll");
    listeners.get("dragover")({ clientX: 200, clientY: 320 });
    for (let index = 0; index < 200; index += 1) step(16);
    assert.equal(scroller.scrollTop, 700, "never past the end");
    listeners.get("drop")({});
    assert.equal(autoscroll.isActive(), false);
    assert.equal(listeners.size, 0, "listeners removed");
  }
}

run()
  .then(() => {
    console.log("drag-reorder.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

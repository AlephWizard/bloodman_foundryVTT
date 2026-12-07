import assert from "node:assert/strict";
import { computeCarriedOrderSortUpdates } from "../../src/migrations/carried-order.mjs";

// Before 0.22.x, in a column the items with a column of their own came first. The sort values are
// set once so that the order seen by the players stays the same.
function item(id, type, sort, column = undefined) {
  return { id, type, sort, flags: column ? { bloodman: { carryColumn: column } } : {} };
}

function shownBySort(items) {
  return [...items].sort((left, right) => (left.sort - right.sort) || left.id.localeCompare(right.id));
}

function apply(items, updates) {
  for (const update of updates) items.find(entry => entry.id === update._id).sort = update.sort;
}

function run() {
  // Bag: "m" was moved into it (own column) and showed above "a" and "b" despite its sort value.
  const bag = [item("a", "objet", 100), item("b", "soin", 200), item("m", "arme", 900, "objects-1"), item("p", "pouvoir", 50)];
  const updates = computeCarriedOrderSortUpdates(bag);
  apply(bag, updates);
  assert.deepEqual(shownBySort(bag.filter(entry => entry.type !== "pouvoir")).map(entry => entry.id), ["m", "a", "b"]);
  assert.ok(!updates.some(update => update._id === "p"), "powers are not carried items");

  // Already in order: nothing to write.
  const tidy = [item("a", "objet", 100, "objects-1"), item("b", "objet", 200)];
  assert.deepEqual(computeCarriedOrderSortUpdates(tidy), []);

  // Equipment column: a weapon equipped by a drop (own column) came before the weapons equipped by default.
  const gear = [item("w1", "arme", 10), item("w2", "arme", 20, "equipment"), item("pr", "protection", 5)];
  apply(gear, computeCarriedOrderSortUpdates(gear));
  assert.deepEqual(shownBySort(gear).map(entry => entry.id), ["w2", "pr", "w1"]);

  // Old bag columns count as the bag; an item equipped with another one is left alone.
  const mixed = [item("a", "objet", 100), item("old", "objet", 500, "objects-3"), item("child", "objet", 1, "objects-1")];
  const mixedUpdates = computeCarriedOrderSortUpdates(mixed, { isLinkedChild: entry => entry.id === "child" });
  assert.ok(!mixedUpdates.some(update => update._id === "child"));
  apply(mixed, mixedUpdates);
  assert.deepEqual(shownBySort(mixed.filter(entry => entry.id !== "child")).map(entry => entry.id), ["old", "a"]);
}

run();
console.log("migrations-carried-order.test.mjs: OK");

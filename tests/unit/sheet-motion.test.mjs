import assert from "node:assert/strict";
import {
  ROLL_MS,
  ROLL_OUTCOMES,
  cascadeIndex,
  cascadeTotalMs,
  createSheetMotion,
  parseDisplayedNumber,
  planNumberRoll,
  planRowMoves,
  resolveRollOutcome,
  rollColumnDelay,
  rollResultMs,
  rollTotalMs
} from "../../src/ui/sheet-motion.mjs";

assert.equal(parseDisplayedNumber("12"), 12);
assert.equal(parseDisplayedNumber("1 250,50"), 1250.5);
assert.equal(parseDisplayedNumber("1 250"), 1250);
assert.ok(Number.isNaN(parseDisplayedNumber("abc")));
assert.ok(Number.isNaN(parseDisplayedNumber("")));

// A number rolls column by column, aligned on the right; only the columns that change roll.
{
  const down = planNumberRoll("16", "7");
  assert.equal(down.up, false, "16 -> 7 rolls downwards");
  assert.equal(down.gain, false);
  assert.deepEqual(down.columns, [
    { from: "1", to: " ", changed: true },
    { from: "6", to: "7", changed: true }
  ]);
  const up = planNumberRoll("98", "103");
  assert.equal(up.up, true, "98 -> 103 rolls upwards");
  assert.equal(up.gain, true);
  assert.deepEqual(up.columns.map(column => column.changed), [true, true, true]);
  const same = planNumberRoll("120", "125");
  assert.deepEqual(same.columns.map(column => column.changed), [false, false, true], "Unchanged digits stay still");
  assert.equal(planNumberRoll("12", "12").changed, false);
  assert.equal(planNumberRoll("x", "y").up, true, "Text that is not a number rolls upwards");
}

// The rightmost column starts first, the others a little later, and the whole roll stays short.
assert.equal(rollColumnDelay(2, 3), 0);
assert.ok(rollColumnDelay(0, 3) > rollColumnDelay(1, 3));
assert.ok(rollTotalMs(planNumberRoll("1 250", "1 300")) < 700, "A roll stays under 0.7 s");
assert.equal(rollTotalMs(planNumberRoll("5", "6")), ROLL_MS);

// Rows glide back from their old place; a row inside a moving row only moves by the difference,
// and rows that did not move (or jumped from a closed tab) stay still.
{
  const before = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 0, y: 40 }],
    ["b-child", { x: 10, y: 60 }],
    ["c", { x: 0, y: 80 }]
  ]);
  const after = new Map([
    ["b", { x: 0, y: 0 }],
    ["b-child", { x: 10, y: 20, parentKey: "b" }],
    ["a", { x: 0, y: 40 }],
    ["c", { x: 0, y: 80 }],
    ["new", { x: 0, y: 120 }]
  ]);
  const moves = planRowMoves(before, after);
  assert.deepEqual(moves.get("b"), { dx: 0, dy: 40 }, "b moved up: it glides from 40 px lower");
  assert.deepEqual(moves.get("a"), { dx: 0, dy: -40 });
  assert.equal(moves.has("b-child"), false, "The child moves with its parent");
  assert.equal(moves.has("c"), false, "A row in place does not move");
  assert.equal(moves.has("new"), false, "A new row has its own entrance");
  assert.equal(planRowMoves(new Map([["far", { x: 0, y: 0 }]]), new Map([["far", { x: 0, y: 5000 }]])).size, 0, "A jump across the sheet does not glide");
}

// Result of a roll: a critical keeps its own glow, and lasts a little longer.
assert.equal(resolveRollOutcome({ success: true, critical: "" }), "success");
assert.equal(resolveRollOutcome({ success: false, critical: "" }), "failure");
assert.equal(resolveRollOutcome({ success: true, critical: "success" }), "crit-success");
assert.equal(resolveRollOutcome({ success: false, critical: "failure" }), "crit-failure");
assert.deepEqual([...ROLL_OUTCOMES], ["success", "failure", "crit-success", "crit-failure"]);
assert.ok(rollResultMs("crit-success") > rollResultMs("success"));
assert.ok(rollResultMs("failure") <= 1500, "The glow does not linger");

// The cascade of a tab: the first rows one after the other, then together, all within half a second.
assert.equal(cascadeIndex(0), 0);
assert.equal(cascadeIndex(3), 3);
assert.equal(cascadeIndex(60), 14);
assert.ok(cascadeTotalMs() <= 600);

// Without any sheet drawn, nothing breaks; with reduced motion, nothing moves.
{
  const motion = createSheetMotion({ reducedMotion: () => true });
  motion.captureBeforeRender(null);
  motion.afterRender(null);
  motion.playResult(null, "PHY", "success");
  motion.playTabCascade(null);
  motion.noteEdit("system.resources.pv.current");
  motion.noteSold("item");
}

console.log("sheet-motion.test.mjs: OK");

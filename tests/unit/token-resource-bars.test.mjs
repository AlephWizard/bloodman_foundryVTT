import assert from "node:assert/strict";
import {
  computeCurrentMaxBarUpdate,
  computeTokenBarsMigrationData,
  resolveCurrentMaxBar
} from "../../src/rules/token-resource-bars.mjs";

// { current, max } resources become bars; other shapes are left to Foundry.
assert.deepEqual(resolveCurrentMaxBar({ current: "7", max: 12 }, "resources.pv"), {
  type: "bar", attribute: "resources.pv", value: 7, max: 12, editable: true
});
assert.equal(resolveCurrentMaxBar({ value: 3, max: 5 }, "x"), null);
assert.equal(resolveCurrentMaxBar(4, "x"), null);

// HUD edits: absolute value or delta, clamped to 0..max.
assert.equal(computeCurrentMaxBarUpdate({ current: 7, max: 12 }, 20), 12);
assert.equal(computeCurrentMaxBarUpdate({ current: 7, max: 12 }, -3, true), 4);
assert.equal(computeCurrentMaxBarUpdate({ current: 2, max: 12 }, -5, true), 0);
assert.equal(computeCurrentMaxBarUpdate({ value: 2, max: 12 }, 5), null);

// Migration: empty bars get PV and PP, shown to the owners; bars set by hand stay.
assert.deepEqual(computeTokenBarsMigrationData({ bar1: { attribute: null }, bar2: {}, displayBars: 0 }), {
  "bar1.attribute": "resources.pv",
  "bar2.attribute": "resources.pp",
  displayBars: 40
});
assert.deepEqual(computeTokenBarsMigrationData({ bar1: { attribute: "" }, bar2: { attribute: "x" }, displayBars: 20 }), {
  "bar1.attribute": "resources.pv"
});
assert.equal(computeTokenBarsMigrationData({ bar1: { attribute: "a" }, bar2: { attribute: "b" } }), null);

console.log("token-resource-bars.test.mjs: OK");

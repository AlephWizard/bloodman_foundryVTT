import assert from "node:assert/strict";
import { computeTokenBarsRevertData } from "../../src/rules/token-resource-bars.mjs";

// The bars set by the 0.16.0 migration are removed; bars chosen by hand stay.
assert.deepEqual(computeTokenBarsRevertData({ bar1: { attribute: "resources.pv" }, bar2: { attribute: "resources.pp" }, displayBars: 40 }), {
  "bar1.attribute": null,
  "bar2.attribute": null,
  displayBars: 0
});
assert.deepEqual(computeTokenBarsRevertData({ bar1: { attribute: "resources.pv" }, bar2: { attribute: "x" }, displayBars: 40 }), {
  "bar1.attribute": null
});
assert.equal(computeTokenBarsRevertData({ bar1: { attribute: "a" }, bar2: { attribute: null } }), null);

console.log("token-resource-bars.test.mjs: OK");

import assert from "node:assert/strict";
import { computeWoundVeilOpacity } from "../../src/ui/wound-vignette.mjs";

assert.equal(computeWoundVeilOpacity(10, 10), 0);
assert.equal(computeWoundVeilOpacity(5, 10), 0, "Nothing above half the PV");
assert.equal(computeWoundVeilOpacity(0, 10), 0.6, "Strongest at 0 PV");
assert.equal(computeWoundVeilOpacity(2.5, 10), 0.3);
assert.equal(computeWoundVeilOpacity(3, 0), 0);

console.log("wound-vignette.test.mjs: OK");

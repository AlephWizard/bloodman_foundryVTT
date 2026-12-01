import assert from "node:assert/strict";
import {
  breathFactor,
  heartbeatIntensity,
  isLowPv,
  mixColor,
  readCriticalKind,
  resolvePvFeedback
} from "../../src/ui/token-feedback.mjs";

assert.equal(mixColor(0xffffff, 0xff0000, 0), 0xffffff);
assert.equal(mixColor(0xffffff, 0xff0000, 1), 0xff0000);
assert.equal(mixColor(0x000000, 0x0000ff, 0.5), 0x000080);

assert.equal(resolvePvFeedback(10, 7), "hit");
assert.equal(resolvePvFeedback(7, 10), "heal");
assert.equal(resolvePvFeedback(7, 7), null);
assert.equal(resolvePvFeedback(undefined, 7), null);
assert.equal(resolvePvFeedback(4, 0), "death", "Falling to 0 PV plays the death effect");
assert.equal(resolvePvFeedback(0, 0), null);

assert.equal(breathFactor(0, 0), 1);
assert.ok(breathFactor(950, 0) > 1.013 && breathFactor(950, 0) <= 1.0141, "Breathing stays a gentle 1.4 %");

assert.equal(isLowPv(2, 10), true);
assert.equal(isLowPv(3, 10), false);
assert.equal(isLowPv(0, 10), false, "0 PV has its own grey state");
assert.equal(isLowPv(1, 0), false);

assert.ok(Math.abs(heartbeatIntensity(0.12) - 1) < 1e-9);
assert.equal(heartbeatIntensity(0.7), 0);
assert.ok(Math.abs(heartbeatIntensity(1.12) - 1) < 1e-9);

assert.equal(readCriticalKind({ flavor: '<div class="bm-char-roll-title bm-char-roll-title--crit-success">' }), "success");
assert.equal(readCriticalKind({ flavor: '<div class="bm-char-roll-title--crit-failure">' }), "failure");
assert.equal(readCriticalKind({ flavor: "Réussite" }), null);

console.log("token-feedback.test.mjs: OK");

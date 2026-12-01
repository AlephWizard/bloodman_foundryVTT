import assert from "node:assert/strict";
import {
  breathFactor,
  createTokenFeedbackController,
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
assert.equal(resolvePvFeedback(4, 0), "down", "Falling to 0 PV: down, not dead");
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

// Hit with no damage: a silver "0" rises over each token of the actor, without any PV change.
{
  const texts = [];
  class FakeText {
    constructor(label, style) {
      this.label = label;
      this.style = style;
      this.position = { y: 0, set(x, y) { this.x = x; this.y = y; } };
      this.scale = { set() {} };
      this.anchor = { set() {} };
      texts.push(this);
    }
  }
  const children = [];
  const token = { visible: true, w: 100, h: 100, addChild: child => children.push(child) };
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add() {}, remove() {} } }, tokens: { placeables: [token] } }),
    getPixi: () => ({ Text: FakeText }),
    prefersReducedMotion: () => false
  });
  controller.onDamageAbsorbed({ isToken: true, token: { object: token } });
  assert.equal(texts.length, 1);
  assert.equal(texts[0].label, "0");
  assert.equal(texts[0].style.fill, 0xc9ced6, "The 0 is silver, like the armour");
  assert.equal(children[0], texts[0]);

  controller.onDamageAbsorbed({ isToken: false, getActiveTokens: () => [token, { ...token, visible: false }] });
  assert.equal(texts.length, 2, "Hidden tokens show nothing");
}

console.log("token-feedback.test.mjs: OK");

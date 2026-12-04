import assert from "node:assert/strict";
import {
  bloodDropPosition,
  breathFactor,
  buildBloodDrops,
  createTokenFeedbackController,
  heartbeatIntensity,
  isLowPv,
  mixColor,
  readCriticalKind,
  resolveBloodDropCount,
  resolveHitIntensity,
  resolveHitTiming,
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
  assert.ok(texts[1].position.y > texts[0].position.y, "Two numbers at the same moment are stacked, not drawn on each other");
}

// Chat card hover: the ring goes away when the card leaves the page, even without "mouseleave".
{
  let tick = null;
  const rings = [];
  class FakeGraphics {
    constructor() {
      this.position = { set() {} };
      this.destroyed = false;
      rings.push(this);
    }
    lineStyle() {}
    drawCircle() {}
    destroy() { this.destroyed = true; }
  }
  const token = { id: "speaker", visible: true, w: 100, h: 100, addChild() {} };
  const controller = createTokenFeedbackController({
    getCanvas: () => ({
      app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } },
      scene: { id: "scene" },
      tokens: { placeables: [], get: id => (id === "speaker" ? token : null) }
    }),
    getPixi: () => ({ Graphics: FakeGraphics }),
    isBreathingEnabled: () => false,
    prefersReducedMotion: () => false
  });
  const message = { speaker: { token: "speaker", scene: "scene" } };
  const card = { isConnected: true };
  controller.onChatMessageHover(message, true, card);
  assert.equal(rings.length, 1);
  tick();
  assert.equal(rings[0].destroyed, false);
  card.isConnected = false;
  tick();
  assert.equal(rings[0].destroyed, true, "A deleted card does not leave its ring on the token");
  controller.onChatMessageHover(message, true, { isConnected: true });
  controller.onChatMessageHover(message, false);
  assert.equal(rings[1].destroyed, true, "Leaving the card still removes the ring");
}

// The blow grows with the damage compared to the PV maximum.
assert.equal(resolveHitIntensity(0, 12), 0);
assert.equal(resolveHitIntensity(-3, 12), 0);
assert.ok(Math.abs(resolveHitIntensity(1, 12) - (0.2 + 1.6 / 12)) < 1e-9, "A scratch is a light blow");
assert.equal(resolveHitIntensity(6, 12), 1, "Half the PV maximum is a full blow");
assert.equal(resolveHitIntensity(40, 12), 1);
assert.ok(resolveHitIntensity(6, 60) < resolveHitIntensity(6, 12), "The same damage shakes a boss less");
assert.ok(resolveHitIntensity(5, 0) > 0.2, "Without a maximum the damage alone counts");

{
  const light = resolveHitTiming("hit", 0.2);
  const heavy = resolveHitTiming("hit", 1);
  assert.ok(light.holdMs >= 40 && light.holdMs < heavy.holdMs && heavy.holdMs <= 120, "The freeze stays very short");
  assert.ok(heavy.duration > light.duration, "A hard blow shakes longer");
  assert.equal(resolveHitTiming("down", 0.5).duration, 1100 + 130);
}

assert.equal(resolveBloodDropCount(0), 0);
assert.ok(resolveBloodDropCount(0.2) < resolveBloodDropCount(1));
assert.equal(resolveBloodDropCount(1), 24);

// Seen from above: drops leave the middle of the token in every direction and land in a ring around it.
{
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const drops = buildBloodDrops(24, { width: 100, height: 100, intensity: 1, random });
  assert.equal(drops.length, 24);
  const quarters = new Set();
  for (const drop of drops) {
    assert.ok(Math.abs(drop.x - 50) <= 6 && Math.abs(drop.y - 50) <= 6, "Drops start in the middle of the token");
    assert.ok(drop.radius > 0 && drop.radius < 6);
    const start = bloodDropPosition(drop, 0);
    assert.equal(start.landed, false);
    assert.equal(start.x, drop.x);
    const flying = bloodDropPosition(drop, drop.delay + (drop.flight / 2));
    assert.ok(flying.lift > 0.9, "Halfway, the drop is at its highest");
    const end = bloodDropPosition(drop, 2);
    assert.equal(end.landed, true, "Every drop lands");
    assert.equal(end.lift, 0);
    const reach = Math.hypot(end.x - 50, end.y - 50);
    assert.ok(reach > 35 && reach < 100, `Stains land around the edge of the token (${reach.toFixed(1)})`);
    assert.deepEqual(bloodDropPosition(drop, 3), end, "A landed drop stays where it fell");
    quarters.add(`${end.x > 50 ? "E" : "W"}${end.y > 50 ? "S" : "N"}`);
  }
  assert.equal(quarters.size, 4, "Stains fall all around the token, not only below it");
}

// A blow on a token: freeze at the impact, then the shake, a red flash and a spray of blood; the
// number is bigger for a hard blow. The token gets its place and size back at the end.
{
  let tick = null;
  const texts = [];
  const graphics = [];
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
  class FakeGraphics {
    constructor() {
      this.position = { set() {} };
      this.scale = { set() {} };
      this.destroyed = false;
      this.calls = 0;
      graphics.push(this);
    }
    beginFill() {}
    endFill() {}
    drawCircle() { this.calls += 1; }
    drawEllipse() { this.calls += 1; }
    clear() { this.calls = 0; }
    lineStyle() {}
    destroy() { this.destroyed = true; }
  }
  const mesh = { x: 50, y: 80, alpha: 1, tint: 0xffffff, scale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } } };
  const refreshes = [];
  const actor = { system: { resources: { pv: { current: 12, max: 12 } } }, getActiveTokens: () => [token] };
  const token = { id: "t1", visible: true, w: 100, h: 100, mesh, actor, addChild() {}, renderFlags: { set: flags => refreshes.push(flags) } };
  let bloodOn = true;
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } }, tokens: { placeables: [token] } }),
    getPixi: () => ({ Text: FakeText, Graphics: FakeGraphics, BLEND_MODES: { ADD: 1 } }),
    isBreathingEnabled: () => false,
    isBloodEnabled: () => bloodOn,
    prefersReducedMotion: () => false
  });
  controller.onDrawToken(token);
  const realNow = Date.now;
  let clock = 1_000_000;
  Date.now = () => clock;
  try {
    actor.system.resources.pv.current = 6;
    controller.onUpdateActor(actor);
    assert.equal(texts.at(-1).label, "−6");
    const bigSize = texts.at(-1).style.fontSize;
    assert.equal(graphics.length, 2, "A red flash and a spray of blood");
    assert.equal(graphics[1].blendMode, undefined);
    assert.equal(graphics[0].blendMode, 1, "The flash adds light");
    clock += 30;
    tick();
    assert.equal(mesh.tint, 0xff4a4a, "During the freeze the token is fully red");
    assert.notEqual(mesh.x, 50, "It jolts aside");
    assert.ok(mesh.scale.x > 1, "It swells a little");
    const frozenX = mesh.x;
    clock += 40;
    tick();
    assert.equal(mesh.x, frozenX, "It holds still during the freeze");
    clock += 300;
    tick();
    assert.ok(graphics[1].calls >= 24, "The drops are drawn");
    clock += 5000;
    tick();
    assert.equal(mesh.x, 50);
    assert.equal(mesh.y, 80);
    assert.equal(mesh.scale.x, 1);
    assert.ok(refreshes.length > 0, "Foundry gets the token back");
    assert.ok(graphics.every(g => g.destroyed), "Flash and blood are cleaned up");

    // A scratch: a smaller number, fewer drops; blood can be turned off.
    actor.system.resources.pv.current = 5;
    controller.onUpdateActor(actor);
    assert.ok(texts.at(-1).style.fontSize < bigSize, "A scratch gives a smaller number");
    bloodOn = false;
    const before = graphics.length;
    actor.system.resources.pv.current = 4;
    controller.onUpdateActor(actor);
    assert.equal(graphics.length, before + 1, "Without blood only the flash is drawn");
  } finally {
    Date.now = realNow;
  }
}

console.log("token-feedback.test.mjs: OK");

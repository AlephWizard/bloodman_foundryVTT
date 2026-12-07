import assert from "node:assert/strict";
import {
  createTokenShotController,
  isShotKind,
  resolveShotKind,
  shotGeometry,
  shotTiming,
  throwHeight,
  tracerSegment
} from "../../src/ui/token-shots.mjs";

// What the blow looks like.
assert.equal(resolveShotKind({ itemType: "arme", weaponCategory: "distance" }), "tracer");
assert.equal(resolveShotKind({ itemType: "arme", weaponCategory: "corps" }), "slash");
assert.equal(resolveShotKind({ itemType: "objet", weaponCategory: "distance" }), "throw", "An item ticked DISTANCE that is not a weapon is thrown");
assert.equal(resolveShotKind({ itemType: "objet", weaponCategory: "corps" }), "slash");
assert.equal(resolveShotKind({ itemType: "pouvoir", weaponCategory: "distance" }), "power", "A power always crackles");
assert.equal(resolveShotKind({ itemType: "pouvoir" }), "power");
assert.equal(resolveShotKind({ gap: 0.2 }), "slash", "Without an item, two tokens that touch fight in melee");
assert.equal(resolveShotKind({ gap: 0.41 }), "slash", "Diagonal neighbours touch too");
assert.equal(resolveShotKind({ gap: 1 }), "tracer", "Without an item, a token one square away shoots");
assert.equal(resolveShotKind({ itemType: "aptitude", gap: 3 }), "tracer");
assert.equal(resolveShotKind(), "tracer");

assert.equal(isShotKind("tracer"), true);
assert.equal(isShotKind("power"), true);
assert.equal(isShotKind("rocket"), false);
assert.equal(isShotKind(""), false);

// From the edge of the attacker to the edge of the target.
{
  const geometry = shotGeometry({ x: 0, y: 0 }, { x: 300, y: 0 }, { sourceRadius: 50, targetRadius: 50 });
  assert.equal(geometry.length, 300);
  assert.equal(geometry.angle, 0);
  assert.deepEqual(geometry.muzzle, { x: 52.5, y: 0 });
  assert.deepEqual(geometry.impact, { x: 252.5, y: 0 });
  assert.deepEqual(geometry.center, { x: 300, y: 0 });
  assert.equal(shotGeometry({ x: 5, y: 5 }, { x: 5, y: 5 }), null, "No shot on its own token");
  assert.equal(shotGeometry({ x: 0, y: 0 }, { x: Number.NaN, y: 0 }), null);
  const close = shotGeometry({ x: 0, y: 0 }, { x: 60, y: 0 }, { sourceRadius: 50, targetRadius: 50 });
  assert.ok(close.start <= close.end, "Two tokens that overlap still give a shot that goes forward");
}

// The tracer goes from the muzzle to the impact and never starts behind the muzzle.
{
  const geometry = shotGeometry({ x: 0, y: 0 }, { x: 300, y: 0 }, { sourceRadius: 50, targetRadius: 50 });
  const start = tracerSegment(0, geometry, 70);
  assert.equal(start.head, 52.5);
  assert.equal(start.tail, 52.5);
  assert.equal(start.alpha, 0);
  const middle = tracerSegment(0.5, geometry, 70);
  assert.equal(middle.head, 152.5);
  assert.equal(middle.tail, 82.5);
  assert.equal(middle.alpha, 1);
  const end = tracerSegment(1, geometry, 70);
  assert.equal(end.head, 252.5);
  assert.equal(end.alpha, 0);
}

// A bullet or a grenade takes a little longer over a big distance, never too long.
{
  const near = shotTiming("tracer", 200, 100);
  const far = shotTiming("tracer", 1100, 100);
  assert.equal(near.flight, 148);
  assert.equal(far.flight, 274);
  assert.equal(far.impact, far.flight + 30, "The tracer leaves just after the flash");
  assert.ok(far.duration > far.impact, "The sparks of the impact come after the blow");
  assert.equal(shotTiming("tracer", 10000, 100).flight, 300);
  assert.equal(shotTiming("tracer", 0, 100).flight, 140);
  assert.equal(shotTiming("tracer", 2200, 200).flight, 274, "Counted in squares, whatever the size of the grid");
  assert.equal(shotTiming("throw", 1100, 100).flight, 622);
  assert.equal(shotTiming("throw", 100000, 100).flight, 760);
  assert.equal(shotTiming("throw", 0, 100).impact, 440);
  assert.equal(shotTiming("slash").impact, 90);
  assert.equal(shotTiming("power").impact, 110);
  assert.equal(shotTiming("rocket").impact, 0);
}

assert.equal(throwHeight(0), 0);
assert.equal(throwHeight(0.5), 1);
assert.ok(throwHeight(1) < 1e-9);

// The controller draws on the map, above the tokens, and cleans up after the shot.
{
  class FakeGraphics {
    constructor() {
      this.calls = 0;
      this.destroyed = false;
    }
    clear() { this.calls = 0; }
    beginFill() { this.calls += 1; }
    endFill() {}
    drawCircle() { this.calls += 1; }
    drawEllipse() { this.calls += 1; }
    drawPolygon() { this.calls += 1; }
    lineStyle() {}
    moveTo() {}
    lineTo() { this.calls += 1; }
    destroy() { this.destroyed = true; }
  }
  class FakeContainer {
    constructor() {
      this.children = [];
      this.destroyed = false;
    }
    addChild(child) {
      this.children.push(child);
      return child;
    }
    destroy() {
      this.destroyed = true;
      for (const child of this.children) child.destroy?.();
    }
  }
  const primary = new FakeContainer();
  const ticker = { callback: null, add(callback) { this.callback = callback; }, remove() { this.callback = null; } };
  let time = 1000;
  let enabled = true;
  let reduced = false;
  const controller = createTokenShotController({
    getCanvas: () => ({ primary }),
    getPixi: () => ({ Container: FakeContainer, Graphics: FakeGraphics, LINE_CAP: { ROUND: "round" } }),
    getTicker: () => ticker,
    now: () => time,
    isEnabled: () => enabled,
    prefersReducedMotion: () => reduced
  });
  const from = { x: 50, y: 50 };
  const to = { x: 450, y: 50 };

  assert.equal(controller.play({ from, to, kind: "tracer", grid: 100 }), shotTiming("tracer", 400, 100).impact);
  assert.equal(primary.children.length, 1);
  const layer = primary.children[0];
  assert.equal(layer.sortLayer, 900, "Above the tokens, under the weather");
  assert.equal(primary.sortDirty, true);
  assert.ok(ticker.callback, "The shot is animated");
  time += 100;
  ticker.callback();
  assert.ok(layer.children[0].calls > 0, "The tracer is drawn while it flies");
  time += 1000;
  ticker.callback();
  assert.equal(layer.destroyed, true, "The shot is taken away when it is over");
  assert.equal(ticker.callback, null, "Nothing left to animate");

  for (const kind of ["slash", "throw", "power"]) {
    assert.equal(controller.play({ from, to, kind, grid: 100, targetRadius: 50 }), shotTiming(kind, 400, 100).impact);
    for (const step of [30, 100, 300, 600, 900]) {
      time += step;
      ticker.callback?.();
    }
  }
  time += 5000;
  ticker.callback?.();
  assert.equal(ticker.callback, null);

  assert.equal(controller.play({ from, to, kind: "rocket" }), 0, "An unknown kind plays nothing");
  assert.equal(controller.play({ from, to: from, kind: "tracer" }), 0, "No shot on its own token");
  enabled = false;
  assert.equal(controller.play({ from, to, kind: "tracer" }), 0, "Switched off in the settings: nothing, and the blow does not wait");
  enabled = true;
  reduced = true;
  assert.equal(controller.play({ from, to, kind: "tracer" }), 0, "Reduced motion: nothing");
  reduced = false;

  controller.play({ from, to, kind: "power" });
  const pending = primary.children.at(-1);
  controller.clearAll();
  assert.equal(pending.destroyed, true, "A new scene takes the shots away");
}

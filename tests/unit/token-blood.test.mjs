import assert from "node:assert/strict";
import {
  BLOOD_COLORS,
  WOUND_STAIN_MAX,
  bloodDropPosition,
  buildBloodDrops,
  buildSplatShape,
  buildWoundStains,
  createBloodFloor,
  createSeededRandom,
  dryingTint,
  hashSeed,
  resolveBloodDropCount,
  resolveWoundStainCount
} from "../../src/ui/token-blood.mjs";

// The same seed gives the same numbers: every client draws the same blood.
{
  const a = createSeededRandom(hashSeed("Scene.s.Token.t", 12, 6));
  const b = createSeededRandom(hashSeed("Scene.s.Token.t", 12, 6));
  const c = createSeededRandom(hashSeed("Scene.s.Token.t", 12, 5));
  const first = [a(), a(), a()];
  assert.deepEqual([b(), b(), b()], first);
  assert.notDeepEqual([c(), c(), c()], first);
  for (const value of first) assert.ok(value >= 0 && value < 1);
  assert.equal(hashSeed("a", 1), hashSeed("a", 1));
  assert.notEqual(hashSeed("a", 1), hashSeed("a", 2));
}

assert.equal(resolveBloodDropCount(1, { fatal: true }), 38, "A fatal blow throws much more blood");

// A slow drop leaves a round stain; a fast one a long stain with a pointed tail the way it flew,
// and small droplets beyond the tail.
{
  const xs = shape => shape.points.filter((_, index) => index % 2 === 0);
  const ys = shape => shape.points.filter((_, index) => index % 2 === 1);
  const spread = values => Math.max(...values) - Math.min(...values);
  const round = buildSplatShape({ radius: 4, angle: 0, stretch: 1, random: createSeededRandom(1), jag: 0 });
  assert.equal(round.points.length, 24, "12 points around the stain");
  assert.ok(Math.abs(spread(xs(round)) - spread(ys(round))) < 0.5, "A slow drop gives a round stain");

  const long = buildSplatShape({ radius: 4, angle: 0, stretch: 2.2, random: createSeededRandom(1), jag: 0 });
  const front = Math.max(...xs(long));
  assert.ok(spread(xs(long)) > 2.5 * spread(ys(long)), "A fast drop gives a long stain");
  assert.ok(front > 2 * -Math.min(...xs(long)), "Its tail points the way the drop flew");
  assert.ok(long.satellites.length >= 2, "with droplets");
  assert.ok(long.satellites.every(droplet => droplet.x > front && droplet.r < 4), "beyond the tail, smaller");

  const down = buildSplatShape({ radius: 4, angle: Math.PI / 2, stretch: 2.2, random: createSeededRandom(1), jag: 0 });
  assert.ok(Math.max(...ys(down)) > 2 * -Math.min(...ys(down)), "The stain turns with the drop");
}

// With a direction, most of the blood flies that way in a fan, a little flies back; far drops leave
// longer stains.
{
  const drops = buildBloodDrops(40, { width: 100, height: 100, intensity: 1, random: createSeededRandom(42), direction: 0 });
  const spots = drops.map(drop => bloodDropPosition(drop, 5));
  const forward = spots.filter(spot => spot.x > 50).length;
  assert.ok(forward >= 30, `Most of the blood flies the way of the blow (${forward}/40)`);
  assert.ok(spots.some(spot => spot.x < 45), "A little flies back towards the attacker");
  assert.ok(Math.max(...spots.map(spot => spot.x)) > 130, "The farthest drops land well past the token");
  for (const drop of drops) assert.ok(BLOOD_COLORS.includes(drop.color));
  const length = drop => {
    const values = drop.shape.points.filter((_, index) => index % 2 === 0).map((x, index) => (
      Math.hypot(x, drop.shape.points[(index * 2) + 1]) / drop.radius
    ));
    return Math.max(...values);
  };
  const solid = drops.filter(drop => !drop.mist).sort((a, b) => a.distance - b.distance);
  assert.ok(length(solid.at(-1)) > length(solid[0]), "A drop that flies far leaves a longer stain");
}

// Blood on a wounded token: none with almost all its PV, more and more, all of it at 0 PV.
{
  assert.equal(resolveWoundStainCount(12, 12), 0);
  assert.equal(resolveWoundStainCount(11, 12), 0, "A scratch leaves no blood on the token");
  assert.ok(resolveWoundStainCount(10, 12) >= 1);
  assert.equal(resolveWoundStainCount(0, 12), WOUND_STAIN_MAX);
  assert.equal(resolveWoundStainCount(-3, 12), WOUND_STAIN_MAX);
  assert.equal(resolveWoundStainCount(5, 0), 0);
  let previous = 0;
  for (let pv = 12; pv >= 0; pv -= 1) {
    const count = resolveWoundStainCount(pv, 12);
    assert.ok(count >= previous && count <= WOUND_STAIN_MAX, "The more PV lost, the more blood");
    previous = count;
  }
  const stains = buildWoundStains(hashSeed("wound", "Token.t"), 100, 100);
  assert.deepEqual(buildWoundStains(hashSeed("wound", "Token.t"), 100, 100), stains, "Always the same stains on a token");
  assert.equal(stains.length, WOUND_STAIN_MAX);
  for (const stain of stains) assert.ok(stain.x >= 22 && stain.x <= 78 && stain.y >= 22 && stain.y <= 78, "On the token, not on its edge");
}

// A stain darkens as it dries.
assert.equal(dryingTint(0), 0xffffff);
assert.equal(dryingTint(25000), 0x6a4646);
assert.equal(dryingTint(90000), 0x6a4646);
assert.ok(dryingTint(12000) !== 0xffffff && dryingTint(12000) !== 0x6a4646);

// The ground: one layer under the tokens; out-of-combat stains fade, combat ones stay until the end
// of the combat; a pool spreads; old stains go when there are too many; a new scene starts clean.
{
  let clock = 0;
  class FakeGraphics {
    constructor() {
      this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
      this.scale = { x: 1, set(x) { this.x = x; } };
      this.alpha = 1;
      this.tint = 0xffffff;
      this.destroyed = false;
    }
    beginFill() {}
    moveTo() {}
    quadraticCurveTo() {}
    closePath() {}
    drawCircle() {}
    endFill() {}
    destroy() { this.destroyed = true; }
  }
  class FakeContainer {
    constructor() {
      this.children = [];
      this.destroyed = false;
    }
    addChild(child) {
      child.parent = this;
      this.children.push(child);
    }
    destroy() {
      this.destroyed = true;
      for (const child of this.children) child.destroy();
    }
  }
  const primary = new FakeContainer();
  let canvas = { primary };
  const floor = createBloodFloor({
    getCanvas: () => canvas,
    getPixi: () => ({ Graphics: FakeGraphics, Container: FakeContainer }),
    now: () => clock,
    maxStains: 5
  });
  const shape = buildSplatShape({ radius: 3, random: createSeededRandom(3) });
  const loose = floor.addStain(200, 300, shape, 0x960b0b);
  assert.equal(primary.children.length, 1, "One layer on the ground");
  const layer = primary.children[0];
  assert.equal(layer.elevation, 0);
  assert.equal(layer.sortLayer, 650, "Between the drawings and the tokens");
  assert.equal(primary.sortDirty, true);
  assert.deepEqual([loose.graphics.position.x, loose.graphics.position.y], [200, 300]);
  const kept = floor.addStain(220, 300, shape, 0x960b0b, { persistent: true });
  const pool = floor.addStain(250, 300, shape, 0x4f0000, { persistent: true, grow: true });
  assert.equal(primary.children.length, 1, "All the stains share the layer");
  assert.equal(pool.graphics.scale.x, 0.25);

  clock = 700;
  assert.equal(floor.tick(), true);
  assert.ok(pool.graphics.scale.x > 0.25 && pool.graphics.scale.x < 1, "The pool spreads");
  assert.ok(loose.graphics.tint !== 0xffffff, "The stains start to dry");
  clock = 31_000;
  floor.tick();
  assert.equal(pool.graphics.scale.x, 1);
  assert.ok(loose.graphics.alpha < 1 && loose.graphics.alpha > 0, "Out of combat a stain fades after half a minute");
  assert.equal(kept.graphics.alpha, 1, "A combat stain stays");
  assert.equal(kept.graphics.tint, 0x6a4646, "dried");
  clock = 35_000;
  floor.tick();
  assert.equal(loose.graphics.destroyed, true);
  assert.equal(floor.size, 2);
  assert.equal(floor.tick(), false, "Dried combat stains need no more drawing");

  assert.equal(floor.fadeAll(), true, "End of the combat");
  clock = 36_000;
  floor.tick();
  assert.ok(Math.abs(kept.graphics.alpha - 0.5) < 1e-9);
  clock = 37_100;
  floor.tick();
  assert.ok(kept.graphics.destroyed && pool.graphics.destroyed);
  assert.equal(floor.size, 0);
  assert.equal(floor.fadeAll(), false);

  const many = Array.from({ length: 7 }, (_, index) => floor.addStain(index, 0, shape, 0x960b0b, { persistent: true }));
  assert.equal(floor.size, 5, "Too many stains: the oldest go");
  assert.ok(many[0].graphics.destroyed && many[1].graphics.destroyed && !many[2].graphics.destroyed);

  floor.reset();
  assert.equal(floor.size, 0);
  assert.equal(layer.destroyed, true, "A new scene starts clean");
  floor.addStain(0, 0, shape, 0x960b0b);
  assert.notEqual(primary.children.at(-1), layer, "with a new layer");

  canvas = null;
  assert.equal(floor.addStain(0, 0, shape, 0x960b0b), null, "No canvas, no stain");
}

console.log("token-blood.test.mjs: OK");

import assert from "node:assert/strict";
import {
  STATUS_ANIMATIONS,
  createTokenStatusFxController,
  flyLift,
  resolveStatusAnimations,
  statusMotion
} from "../../src/ui/token-status-fx.mjs";

// Foundry status ids to animations, each once, shields and auras drawn first.
assert.deepEqual(resolveStatusAnimations(["burning", "poison", "dead", "magicShield"]), ["shield-magic", "fire", "poison"]);
assert.deepEqual(resolveStatusAnimations(new Set(["Burning", "FROZEN"])), ["frost", "fire"], "Ids are read in any case");
assert.deepEqual(resolveStatusAnimations(["fireShield", "coldShield", "holyShield"]), ["shield-fire", "shield-cold", "shield-holy"]);
assert.deepEqual(resolveStatusAnimations(["shock", "corrode", "bleeding", "sleep", "stun", "fear", "rage", "regen"]),
  ["fear", "rage", "regen", "acid", "bleed", "shock", "sleep", "stun"]);
assert.deepEqual(resolveStatusAnimations(["dead", "someModuleState"]), [], "States without an animation keep their icon only");
// Every state of Foundry and of Bloodman has its animation, except dead (already grey and faded).
{
  const all = ["unconscious", "sleep", "stun", "prone", "restrain", "paralysis", "fly", "blind", "deaf", "silence",
    "fear", "burning", "frozen", "shock", "corrode", "bleeding", "disease", "poison", "curse", "regen", "degen", "hover",
    "burrow", "upgrade", "downgrade", "invisible", "target", "eye", "bless", "fireShield", "coldShield", "magicShield",
    "holyShield", "rage", "support", "hide"];
  for (const id of all) assert.ok(STATUS_ANIMATIONS[id], `${id} is animated`);
  assert.equal(resolveStatusAnimations(all).length, all.length, "Each state has its own animation");
  assert.equal(STATUS_ANIMATIONS.dead, undefined);
  assert.deepEqual(resolveStatusAnimations(["stun", "fly", "target", "hide", "blind"]), ["fly", "blind", "hide", "target", "stun"],
    "Shadows first, then what covers the token, what floats over the head last");
}
assert.deepEqual(resolveStatusAnimations(null), []);

// What the states do to the token itself.
assert.equal(statusMotion([], 0), null);
assert.equal(statusMotion(["fire", "bleed"], 0), null, "Fire and bleeding only draw around the token");
{
  const frost = statusMotion(["frost"], 0);
  assert.equal(frost.tint, 0xa8d8ff, "Frost turns the token blue");
  assert.equal(frost.still, true, "A frozen token stops breathing");
  const rage = statusMotion(["rage"], 350);
  assert.ok(Math.abs(rage.scale - 1.06) < 1e-9, "Rage swells the token at each beat");
  assert.equal(statusMotion(["rage"], 0).scale, 1);
  const both = statusMotion(["rage", "frost"], 350);
  assert.equal(both.tint, 0xa8d8ff, "The colour of the frost wins");
  assert.ok(both.scale > 1, "The swelling of the rage stays");
  const poison = statusMotion(["poison"], 1100);
  assert.notEqual(poison.tint, 0xffffff, "Poison turns the token green");
  assert.equal(statusMotion(["sleep"], 0).tint, 0xb4b4cc, "A sleeping token is darker");
  assert.equal(statusMotion(["sleep"], 0).still, false, "A sleeping token still breathes");
  const jolt = statusMotion(["shock"], 0);
  assert.ok(Math.abs(jolt.dx - 0.024) < 1e-9, "A discharge jolts the token");
  const calm = statusMotion(["shock"], 340);
  assert.equal(calm.dx, 0, "Between two discharges the token stays in its place");
  assert.equal(calm.dy, 0);
  assert.ok(Math.abs(statusMotion(["stun"], 500).angle - 5) < 1e-9, "A stunned token sways 5 degrees");
  const fear = statusMotion(["fear"], 0);
  assert.ok(Math.abs(fear.dx - 0.012) < 1e-9, "A frightened token trembles");

  const flying = statusMotion(["fly"], 1200);
  assert.ok(Math.abs(flying.dy + flyLift(1200)) < 1e-9, "A flying token rises");
  assert.ok(flying.dy < -0.08 && flying.scale > 1.08, "Higher and bigger at the top of its flight");
  assert.ok(Math.abs(statusMotion(["fly", "hover"], 1200).dy - flying.dy) < 1e-9, "Flying wins over floating");
  assert.ok(statusMotion(["hover"], 0).dy < 0 && statusMotion(["hover"], 0).dy > flying.dy, "A floating token rises less");
  const prone = statusMotion(["prone"], 0);
  assert.equal(prone.angle, 20, "A token on the ground lies tilted");
  assert.ok(Math.abs(prone.scale - 0.9) < 1e-9);
  assert.ok(Math.abs(statusMotion(["prone", "stun"], 500).angle - 25) < 1e-9, "Tilted and swaying");
  assert.ok(Math.abs(statusMotion(["burrow"], 0).scale - 0.86) < 1e-9, "A buried token sinks");
  assert.equal(statusMotion(["burrow"], 0).tint, 0xb09a80);
  assert.equal(statusMotion(["paralysis"], 0).still, true, "A paralysed token no longer breathes");
  assert.equal(statusMotion(["unconscious"], 0).still, true);
  assert.equal(statusMotion(["unconscious"], 0).tint, 0x9aa0b0, "An unconscious token goes dark");
  assert.equal(statusMotion(["hide"], 0).tint, 0x9a9a9a, "A hiding token is in the shadow");
  assert.equal(statusMotion(["hide"], 2700).dy < 0, true, "It peeks out over its wall");
  assert.equal(statusMotion(["hide"], 0).dy, 0);
  assert.equal(statusMotion(["restrain"], 50).dx !== 0, true, "A chained token struggles");
  assert.equal(statusMotion(["restrain"], 1000).dx, 0, "and rests between two struggles");
  assert.equal(statusMotion(["frost", "hide", "sleep"], 0).tint, 0xa8d8ff, "One colour at a time, frost first");
  assert.equal(statusMotion(["target", "eye", "bless", "support", "curse", "deaf"], 0), null, "Marks around the token do not move it");
}

// The drawings are children of the token, under its bars, icons and name.
{
  class FakeGraphics {
    constructor() {
      this.calls = 0;
      this.destroyed = false;
    }
    clear() { this.calls = 0; }
    beginFill() {}
    endFill() {}
    drawCircle() { this.calls += 1; }
    drawEllipse() { this.calls += 1; }
    drawPolygon() { this.calls += 1; }
    drawRect() { this.calls += 1; }
    lineStyle() {}
    moveTo() {}
    lineTo() { this.calls += 1; }
    arc() { this.calls += 1; }
    destroy() { this.destroyed = true; }
  }
  class FakeContainer {
    constructor() {
      this.children = [];
      this.destroyed = false;
      this.parent = null;
    }
    addChild(child) {
      child.parent = this;
      this.children.push(child);
      return child;
    }
    addChildAt(child, index) {
      child.parent = this;
      this.children.splice(index, 0, child);
      return child;
    }
    getChildIndex(child) {
      const index = this.children.indexOf(child);
      if (index < 0) throw new Error("not a child");
      return index;
    }
    destroy() {
      this.destroyed = true;
      if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
      for (const child of this.children) child.destroy?.();
    }
  }
  class FakeText {
    constructor(label) {
      this.label = label;
      this.alpha = 1;
      this.position = { set: (x, y) => { this.position.x = x; this.position.y = y; } };
      this.scale = { set: value => { this.scale.value = value; } };
      this.anchor = { set() {} };
    }
    destroy() {}
  }
  const makeToken = statuses => {
    const token = new FakeContainer();
    token.id = "tok1";
    token.w = 100;
    token.h = 100;
    token.actor = { statuses: new Set(statuses) };
    token.border = token.addChild(new FakeContainer());
    token.voidMesh = token.addChild(new FakeContainer());
    token.detectionFilterMesh = token.addChild(new FakeContainer());
    token.bars = token.addChild(new FakeContainer());
    token.effects = token.addChild(new FakeContainer());
    return token;
  };
  let enabled = true;
  let reduced = false;
  let dead = false;
  const controller = createTokenStatusFxController({
    getPixi: () => ({ Container: FakeContainer, Graphics: FakeGraphics, Text: FakeText, LINE_CAP: { ROUND: "round" } }),
    isEnabled: () => enabled,
    isDead: () => dead,
    prefersReducedMotion: () => reduced
  });

  const token = makeToken(["burning", "magicShield"]);
  assert.equal(controller.sync(token), true);
  const fx = token.children[3];
  assert.equal(fx.name, "bloodman-status-fx", "Right after the meshes Foundry draws itself");
  assert.equal(token.children[4], token.bars, "Under the bars and the icons");
  assert.equal(controller.tick(1000), true);
  assert.ok(fx.children[0].calls > 0, "Flames and shield are drawn");
  assert.equal(controller.motionOf(token, 0), null, "Fire and shields do not move the token");

  assert.equal(controller.sync(token), true);
  assert.equal(token.children[3], fx, "Nothing changed: the drawing is kept");

  token.actor.statuses = new Set(["burning", "shock"]);
  controller.sync(token);
  assert.equal(fx.destroyed, true, "Other states: the drawing is made again");
  assert.notEqual(token.children[3], fx);
  // Each token has its own rhythm: look for a discharge during one cycle.
  let jolt = null;
  for (let time = 0; time < 1700 && !jolt; time += 10) {
    const motion = controller.motionOf(token, time);
    if (motion?.dx) jolt = motion;
  }
  assert.ok(Math.abs(Math.abs(jolt.dx) - 2.4) < 1e-9, "The jolt is given in pixels of this token");

  token.actor.statuses = new Set(["sleep"]);
  controller.sync(token);
  const sleeping = token.children[3];
  assert.equal(sleeping.children.length, 4, "Three z float over a sleeping token");
  controller.tick(1350);
  assert.ok(sleeping.children.slice(1).some(letter => letter.alpha > 0), "The z appear one after the other");

  token.actor.statuses = new Set(["dead-of-a-module"]);
  assert.equal(controller.sync(token), false);
  assert.equal(sleeping.destroyed, true, "A state without animation: nothing is drawn");
  assert.equal(controller.tick(0), false);

  token.actor.statuses = new Set(["poison"]);
  controller.sync(token);
  enabled = false;
  assert.equal(controller.sync(token), false, "Switched off in the settings");
  assert.equal(token.children.some(child => child.name === "bloodman-status-fx"), false);
  enabled = true;
  reduced = true;
  assert.equal(controller.sync(token), false, "Reduced motion: nothing");
  reduced = false;
  dead = true;
  assert.equal(controller.sync(token), false, "A dead token is not animated");
  dead = false;

  // Foundry redrew the token: its children are gone, the drawing comes back.
  controller.sync(token);
  const before = token.children[3];
  before.destroy();
  assert.equal(controller.sync(token), true);
  assert.equal(token.children[3].name, "bloodman-status-fx");
  assert.notEqual(token.children[3], before);

  // A token without the Foundry meshes still gets the drawing.
  const bare = new FakeContainer();
  bare.id = "tok2";
  bare.w = 100;
  bare.h = 100;
  bare.actor = { statuses: new Set(["regen", "stun", "acid", "corrode", "bleeding", "fear", "rage", "frozen", "coldShield"]) };
  assert.equal(controller.sync(bare), true);
  controller.tick(700);
  // Every animation draws during its cycle (the "z" of the sleep are letters, not drawings).
  for (const id of Object.keys(STATUS_ANIMATIONS).filter(key => key !== "sleep")) {
    bare.actor.statuses = new Set([id]);
    controller.sync(bare);
    const fx = bare.children.find(child => child.name === "bloodman-status-fx");
    let drawn = false;
    for (let time = 0; time < 3000; time += 50) {
      controller.tick(time);
      if (fx.children[0].calls > 0) drawn = true;
    }
    assert.ok(drawn, `${id} is drawn`);
  }
  controller.clearAll();
  assert.equal(bare.children.length, 0);
  assert.equal(controller.tick(0), false);
}

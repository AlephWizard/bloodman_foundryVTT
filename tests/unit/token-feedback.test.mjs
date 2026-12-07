import assert from "node:assert/strict";
import {
  bloodDropPosition,
  breathFactor,
  buildBloodDrops,
  createTokenFeedbackController,
  damageNumberPath,
  heartbeatIntensity,
  isLowPv,
  knockbackEnvelope,
  mixColor,
  readCriticalKind,
  resolveBloodDropCount,
  resolveDamageNumberColor,
  resolveHitIntensity,
  resolveHitTiming,
  resolvePvFeedback,
  slowMotionTime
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
  assert.equal(resolveHitTiming("down", 0.5).duration, Math.round(1100 * 1.4) + 220, "A fatal blow freezes longer and lasts longer");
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
    assert.ok(reach > 35 && reach < 110, `Stains land around the edge of the token (${reach.toFixed(1)})`);
    assert.deepEqual(bloodDropPosition(drop, 3), end, "A landed drop stays where it fell");
    quarters.add(`${end.x > 50 ? "E" : "W"}${end.y > 50 ? "S" : "N"}`);
  }
  assert.equal(quarters.size, 4, "Stains fall all around the token, not only below it");
}

// Fakes of the PIXI objects used by the blows.
const created = { graphics: [], texts: [] };
class FakeText {
  constructor(label, style) {
    this.label = label;
    this.style = style;
    this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
    this.scale = { set() {} };
    this.anchor = { set() {} };
    created.texts.push(this);
  }
}
class FakeGraphics {
  constructor() {
    this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
    this.scale = { x: 1, y: 1, set(x, y = x) { this.x = x; this.y = y; } };
    this.alpha = 1;
    this.destroyed = false;
    this.calls = 0;
    created.graphics.push(this);
  }
  beginFill() {}
  endFill() {}
  moveTo() {}
  lineTo() {}
  closePath() {}
  quadraticCurveTo() { this.calls += 1; }
  drawCircle() { this.calls += 1; }
  clear() { this.calls = 0; }
  lineStyle() {}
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
    for (const child of this.children) child.destroy?.();
  }
}
const FAKE_PIXI = { Text: FakeText, Graphics: FakeGraphics, Container: FakeContainer, BLEND_MODES: { ADD: 1 }, LINE_CAP: { ROUND: "round" } };

function makeToken(id, x, pv) {
  const mesh = { x: x + 50, y: 80, alpha: 1, tint: 0xffffff, scale: { x: 1, y: 1, set(sx, sy) { this.x = sx; this.y = sy; } } };
  const refreshes = [];
  const actor = { system: { resources: { pv: { current: pv, max: pv } } }, statuses: new Set(), getActiveTokens: () => [token] };
  // Foundry's layers that erase the token picture from what is drawn before them.
  const voidMesh = { name: "void" };
  const detectionFilterMesh = { name: "detection" };
  const token = {
    id, x, y: 0, visible: true, w: 100, h: 100, mesh, actor, refreshes, voidMesh, detectionFilterMesh, children: [voidMesh, detectionFilterMesh],
    addChild(child) { child.parent = this; this.children.push(child); },
    addChildAt(child, index) { child.parent = this; this.children.splice(index, 0, child); },
    renderFlags: { set: flags => refreshes.push(flags) }
  };
  return token;
}

// A blow from the left: freeze at the impact, knocked back to the right, red flash, blood thrown to
// the right that lands on the ground under the tokens (none stays on the token), and a dark
// red number that leaps to the right. The token gets its place and size back at the end.
{
  let tick = null;
  created.graphics.length = 0;
  created.texts.length = 0;
  const { graphics, texts } = created;
  const primary = new FakeContainer();
  const token = makeToken("t1", 0, 12);
  const { mesh, actor, refreshes } = token;
  let bloodOn = true;
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } }, primary, tokens: { placeables: [token], get: () => null } }),
    getGame: () => ({ user: { isGM: true }, combat: null }),
    getPixi: () => FAKE_PIXI,
    isBreathingEnabled: () => false,
    isBloodEnabled: () => bloodOn,
    prefersReducedMotion: () => false
  });
  controller.onDrawToken(token);
  const realNow = Date.now;
  let clock = 1_000_000;
  Date.now = () => clock;
  try {
    controller.noteHitSource(token, { x: -100, y: 50 });
    actor.system.resources.pv.current = 6;
    controller.onUpdateActor(actor);
    const number = texts.at(-1);
    assert.equal(number.label, "−6");
    assert.equal(number.style.fill, resolveDamageNumberColor(1), "A terrible blow gives a dark red number");
    const bigSize = number.style.fontSize;
    const flash = graphics.find(g => g.blendMode === 1);
    assert.ok(flash, "The flash adds light");
    const blood = graphics.find(g => g !== flash && g.parent === token);
    assert.ok(blood, "A spray of blood");

    clock += 30;
    tick();
    assert.equal(mesh.tint, 0xff4a4a, "During the freeze the token is fully red");
    assert.ok(mesh.x > 50, "It jolts away from the attacker");
    assert.equal(mesh.y, 80, "Straight along the blow");
    assert.ok(mesh.scale.x > 1, "It swells a little");
    const frozenX = mesh.x;
    clock += 40;
    tick();
    assert.equal(mesh.x, frozenX, "It holds still during the freeze");
    clock += 100;
    tick();
    assert.ok(mesh.x > frozenX, "Then it is knocked back further");
    assert.ok(number.position.x > 50, "The number leaps away from the attacker");
    clock += 300;
    tick();
    clock += 5000;
    tick();
    assert.equal(mesh.x, 50);
    assert.equal(mesh.y, 80);
    assert.equal(mesh.scale.x, 1);
    assert.ok(refreshes.length > 0, "Foundry gets the token back");
    assert.ok(flash.destroyed && blood.destroyed, "Flash and spray are cleaned up");
    assert.equal(token.children.filter(child => child instanceof FakeGraphics && !child.destroyed).length, 0, "No blood stays on the token");

    const layer = primary.children[0];
    assert.ok(layer, "The stains go to a layer on the ground");
    assert.equal(layer.sortLayer, 650, "Under the tokens");
    assert.equal(layer.children.length, 24, "Every drop leaves a stain");
    const right = layer.children.filter(stain => stain.position.x > 50).length;
    assert.ok(right >= 18, `Most of the blood lands on the far side (${right}/24)`);

    // A scratch: a smaller and lighter number.
    actor.system.resources.pv.current = 5;
    controller.onUpdateActor(actor);
    assert.ok(texts.at(-1).style.fontSize < bigSize, "A scratch gives a smaller number");
    assert.notEqual(texts.at(-1).style.fill, resolveDamageNumberColor(1), "and a lighter red");

    // Blood turned off: only the flash.
    bloodOn = false;
    const before = graphics.length;
    actor.system.resources.pv.current = 4;
    controller.onUpdateActor(actor);
    assert.equal(graphics.length, before + 1, "Without blood only the flash is drawn");
    clock += 5000;
    tick();

    // Fatal blow: longer freeze, a pool spreading under the token and much more blood.
    bloodOn = true;
    const stainsBefore = layer.children.length;
    actor.system.resources.pv.current = 0;
    controller.onUpdateActor(actor);
    const pool = layer.children.at(-1);
    assert.equal(layer.children.length, stainsBefore + 1, "The pool lies on the ground at once");
    assert.equal(pool.scale.x, 0.25, "and starts small");
    assert.deepEqual([pool.position.x, pool.position.y], [50, 50], "under the token");
    clock += 150;
    tick();
    assert.equal(mesh.tint, 0xff4a4a, "The freeze of a fatal blow is longer");
    clock += 5000;
    tick();
    assert.equal(pool.scale.x, 1, "The pool has spread");
    assert.equal(layer.children.length, stainsBefore + 1 + 38, "A fatal blow throws much more blood");

    // The killing blow on a token already at 0 PV plays a fatal blow too.
    const flashes = graphics.filter(g => g.blendMode === 1).length;
    actor.statuses.add("dead");
    controller.onUpdateActor(actor);
    assert.equal(graphics.filter(g => g.blendMode === 1).length, flashes + 1, "The killing blow is shown");
  } finally {
    Date.now = realNow;
  }
}

// In a combat, without any announced attacker, the blow comes from the token whose turn it is; its
// stains stay on the ground until the combat ends.
{
  let tick = null;
  const primary = new FakeContainer();
  const target = makeToken("target", 0, 10);
  const attacker = makeToken("attacker", 300, 10);
  const combat = { started: true, scene: null, round: 1, turn: 0, combatant: { tokenId: "attacker" } };
  let game = { user: { isGM: true }, combat };
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } }, primary, tokens: { placeables: [target, attacker], get: id => (id === "attacker" ? attacker : null) } }),
    getGame: () => game,
    getPixi: () => FAKE_PIXI,
    isBreathingEnabled: () => false,
    prefersReducedMotion: () => false
  });
  controller.onDrawToken(target);
  const realNow = Date.now;
  let clock = 2_000_000;
  Date.now = () => clock;
  try {
    target.actor.system.resources.pv.current = 6;
    controller.onUpdateActor(target.actor);
    clock += 30;
    tick();
    assert.ok(target.mesh.x < 50, "Pushed away from the token whose turn it is");
    clock += 60_000;
    tick();
    const layer = primary.children[0];
    const count = layer.children.length;
    assert.ok(count > 0 && layer.children.every(stain => !stain.destroyed && stain.alpha === 1), "A minute later the stains are still there");
    game = { user: { isGM: true }, combat: null };
    controller.onCombatEnd();
    clock += 1000;
    tick();
    assert.ok(layer.children.every(stain => stain.alpha < 1), "The end of the combat makes them fade");
    clock += 1500;
    tick();
    assert.ok(layer.children.every(stain => stain.destroyed), "then they are gone");
  } finally {
    Date.now = realNow;
  }
}

// Out of combat the stains fade after about half a minute.
{
  let tick = null;
  const primary = new FakeContainer();
  const token = makeToken("alone", 0, 10);
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } }, primary, tokens: { placeables: [token], get: () => null } }),
    getGame: () => ({ user: { isGM: true }, combat: null }),
    getPixi: () => FAKE_PIXI,
    isBreathingEnabled: () => false,
    prefersReducedMotion: () => false
  });
  controller.onDrawToken(token);
  const realNow = Date.now;
  let clock = 3_000_000;
  Date.now = () => clock;
  try {
    token.actor.system.resources.pv.current = 7;
    controller.onUpdateActor(token.actor);
    clock += 5000;
    tick();
    const stains = primary.children[0].children;
    assert.ok(stains.length > 0 && stains.every(stain => !stain.destroyed));
    clock += 40_000;
    tick();
    assert.ok(stains.every(stain => stain.destroyed), "Out of combat the stains are gone after a while");
    assert.equal(tick === null, true, "Nothing left to animate: the ticker stops");
  } finally {
    Date.now = realNow;
  }
}

// Under a quarter of its PV, a moving token leaves about one drop per square behind it; every
// client draws the same drops, whatever its frame rate. No trail for a healthy, hidden or
// teleported token.
{
  const makeClient = () => {
    const primary = new FakeContainer();
    const tokens = [];
    const controller = createTokenFeedbackController({
      getCanvas: () => ({ app: { ticker: { add() {}, remove() {} } }, primary, grid: { size: 100 }, tokens: { placeables: tokens, get: () => null } }),
      getGame: () => ({ user: { isGM: true }, combat: null }),
      getPixi: () => FAKE_PIXI,
      isBreathingEnabled: () => false,
      prefersReducedMotion: () => false
    });
    return { primary, tokens, controller, stains: () => (primary.children[0]?.children || []).filter(stain => !stain.destroyed) };
  };
  const realNow = Date.now;
  let clock = 4_000_000;
  Date.now = () => clock;
  try {
    const walk = (client, token, to, step) => {
      while (token.x !== to) {
        token.x = token.x < to ? Math.min(to, token.x + step) : Math.max(to, token.x - step);
        clock += 16;
        client.controller.onRefreshToken(token, { refreshPosition: true });
      }
    };
    const a = makeClient();
    const b = makeClient();
    const tokenA = makeToken("runner", 0, 10);
    const tokenB = makeToken("runner", 0, 10);
    for (const [client, token] of [[a, tokenA], [b, tokenB]]) {
      token.actor.system.resources.pv.current = 2;
      client.tokens.push(token);
      client.controller.onRefreshToken(token, { refreshPosition: true });
    }
    clock += 1000;
    walk(a, tokenA, 350, 7);
    clock += 1000;
    walk(b, tokenB, 350, 23);
    const xs = client => client.stains().map(stain => Math.round(stain.position.x));
    assert.equal(a.stains().length, 4, "Three squares and a half: a drop at half a square, then one per square");
    assert.deepEqual(xs(a).map(x => Math.round(x / 10) * 10), [100, 200, 300, 400], "One drop per square, half a square after the start");
    assert.deepEqual(xs(b), xs(a), "Every client draws the same drops");
    assert.ok(a.stains().every(stain => Math.abs(stain.position.y - 50) <= 15), "Close to the path");

    const healthy = makeToken("healthy", 0, 10);
    a.tokens.push(healthy);
    a.controller.onRefreshToken(healthy, { refreshPosition: true });
    clock += 1000;
    walk(a, healthy, 400, 10);
    assert.equal(a.stains().length, 4, "A token above a quarter of its PV leaves no trail");

    clock += 1000;
    tokenA.x = 2000;
    a.controller.onRefreshToken(tokenA, { refreshPosition: true });
    assert.equal(a.stains().length, 4, "A teleport leaves no trail");

    tokenA.document = { hidden: true, uuid: "" };
    clock += 1000;
    walk(a, tokenA, 2400, 10);
    assert.equal(a.stains().length, 4, "A hidden token leaves no trail");
  } finally {
    Date.now = realNow;
  }
}

// The knock back goes out fast, springs back a little past its place, and stops.
assert.equal(knockbackEnvelope(0), 0);
assert.ok(Math.abs(knockbackEnvelope(0.12) - 1) < 1e-9, "Farthest right after the freeze");
assert.ok(Math.min(...[0.3, 0.4, 0.5, 0.6].map(knockbackEnvelope)) < 0, "It springs back past its place");
assert.ok(Math.abs(knockbackEnvelope(1)) < 0.02, "and ends at rest");

// Slow motion of a fatal blow: half speed at first, then it catches up and ends on time.
assert.equal(slowMotionTime(0.2), 0.1);
assert.ok(Math.abs(slowMotionTime(1) - 1) < 1e-9);
assert.ok(slowMotionTime(0.4) < slowMotionTime(0.7));

// Damage number: lighter red for a scratch, dark red for a terrible blow; it leaps away from the
// attacker, bounces, then rises while it fades.
assert.equal(resolveDamageNumberColor(0.2), 0xff8a7a);
assert.equal(resolveDamageNumberColor(1), 0xb0000e);
{
  const right = damageNumberPath(0.4, 0);
  assert.ok(right.x > 0.2 && right.y < 0, "Away from the attacker and upwards");
  assert.equal(damageNumberPath(0.4, null).x, 0, "Straight up without an attacker");
  const top = damageNumberPath(0.22, null).y;
  const fallen = damageNumberPath(0.42, null).y;
  const bounced = damageNumberPath(0.49, null).y;
  assert.ok(fallen > top && bounced < fallen, "It falls back and bounces");
  assert.equal(damageNumberPath(0.5, null).alpha, 1);
  assert.ok(damageNumberPath(1, null).alpha < 1e-9, "Gone at the end");
}


// A shot on its way: the blow on the target waits for the impact, then plays as usual. A blow
// without a shot plays at once.
{
  created.texts.length = 0;
  const token = makeToken("shot", 0, 12);
  token.document = { uuid: "Scene.s.Token.shot" };
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add() {}, remove() {} } }, primary: new FakeContainer(), tokens: { placeables: [token], get: () => null } }),
    getGame: () => ({ user: { isGM: true }, combat: null }),
    getPixi: () => FAKE_PIXI,
    isBreathingEnabled: () => false,
    prefersReducedMotion: () => false
  });
  controller.onDrawToken(token);
  controller.noteShotLanding("Scene.s.Token.shot", Date.now() + 120);
  token.actor.system.resources.pv.current = 6;
  controller.onUpdateActor(token.actor);
  assert.equal(created.texts.length, 0, "Nothing on the target before the impact");
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.equal(created.texts.at(-1)?.label, "−6", "The blow lands with the shot");
  token.actor.system.resources.pv.current = 5;
  controller.onUpdateActor(token.actor);
  assert.equal(created.texts.at(-1)?.label, "−1", "The next blow without a shot plays at once");
}

// Animated states: what they do to the token itself is applied with the breathing, and Foundry gets
// the token back when they end.
{
  let tick = null;
  const token = makeToken("fx", 0, 12);
  token.center = { x: 50, y: 80 };
  token.document = { uuid: "Scene.s.Token.fx", rotation: 10 };
  let motion = { tint: 0xa8d8ff, dx: 3, dy: -2, angle: 4, scale: 1.05, still: true };
  const synced = [];
  const statusFx = { sync: target => synced.push(target), tick: () => Boolean(motion), motionOf: () => motion };
  const controller = createTokenFeedbackController({
    getCanvas: () => ({ app: { ticker: { add(callback) { tick = callback; }, remove() { tick = null; } } }, primary: new FakeContainer(), tokens: { placeables: [token], get: () => null } }),
    getGame: () => ({ user: { isGM: true }, combat: null }),
    getPixi: () => FAKE_PIXI,
    isBreathingEnabled: () => true,
    prefersReducedMotion: () => false,
    statusFx
  });
  controller.onRefreshToken(token, { refreshMesh: true });
  controller.onDrawToken(token);
  assert.ok(synced.includes(token), "The states of a drawn token are drawn too");
  tick();
  assert.equal(token.mesh.tint, 0xa8d8ff, "The colour of the state");
  assert.equal(token.mesh.x, 53, "The tremble moves the token from its place");
  assert.equal(token.mesh.y, 78);
  assert.equal(token.mesh.angle, 14, "The sway adds to the rotation of the token");
  assert.equal(token.mesh.scale.x, 1.05, "A frozen token does not breathe, it only keeps the swelling");
  motion = { ...motion, still: false, scale: 1 };
  tick();
  assert.notEqual(token.mesh.scale.x, 1.05, "It breathes again without the frost");
  motion = null;
  token.refreshes.length = 0;
  tick();
  assert.ok(token.refreshes.some(flags => flags.refreshRotation && flags.refreshMesh), "The state is over: Foundry gets the token back");
}

console.log("token-feedback.test.mjs: OK");

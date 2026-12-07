// Shots and blows seen on the battle map, between the attacker and its target, just before the target
// is hit (the knock back and the blood come after, src/ui/token-feedback.mjs):
// - distance weapon: a flash at the muzzle, a bright tracer flies to the target, sparks at the impact;
// - melee: a white slash across the target, which turns red and fades;
// - an item that is not a weapon, ticked DISTANCE (a grenade): it flies in an arc while its shadow
//   slides on the ground, then bursts on the target;
// - power: a violet arc of energy crackles between the caster and the target.
// Drawn on the map just above the tokens, under the fog of war. Each client plays it when it is told
// where a blow comes from, and the blow on the target waits for the impact.

export const SHOT_KINDS = Object.freeze(["tracer", "slash", "throw", "power"]);

// A tracer leaves the muzzle this long after the flash.
const TRACER_LAUNCH_MS = 30;
// Above the tokens (700), under the weather (1000).
const SHOT_SORT_LAYER = 900;
// Two tokens this close (edge to edge, in squares) fight in melee when nothing else tells.
const MELEE_GAP = 0.75;

const clamp01 = value => Math.max(0, Math.min(1, Number(value) || 0));

export function isShotKind(kind) {
  return SHOT_KINDS.includes(String(kind || ""));
}

// What the blow looks like: a power crackles, a melee item slashes, a weapon ticked DISTANCE fires a
// tracer and another item ticked DISTANCE is thrown. Without an item (or without a choice), it is a
// slash when the two tokens touch, a tracer otherwise.
export function resolveShotKind({ itemType = "", weaponCategory = "", gap = Infinity } = {}) {
  const type = String(itemType || "").trim();
  const category = String(weaponCategory || "").trim();
  if (type === "pouvoir") return "power";
  if (category === "corps") return "slash";
  if (category === "distance") return !type || type === "arme" ? "tracer" : "throw";
  return Number(gap) <= MELEE_GAP ? "slash" : "tracer";
}

// How long a shot lasts and when its blow lands (ms after the start). A bullet or a grenade takes a
// little longer to cross a big distance, so that the eye can follow it.
export function shotTiming(kind, length = 0, grid = 100) {
  const squares = Math.max(0, Number(length) || 0) / Math.max(1, Number(grid) || 100);
  if (kind === "tracer") {
    const flight = Math.round(Math.min(300, Math.max(140, 120 + (14 * squares))));
    const impact = TRACER_LAUNCH_MS + flight;
    return { flight, impact, duration: impact + 380 };
  }
  if (kind === "throw") {
    const flight = Math.round(Math.min(760, Math.max(420, 380 + (22 * squares))));
    const impact = flight + 20;
    return { flight, impact, duration: impact + 1100 };
  }
  if (kind === "slash") return { flight: 0, impact: 90, duration: 1100 };
  if (kind === "power") return { flight: 0, impact: 110, duration: 700 };
  return { flight: 0, impact: 0, duration: 0 };
}

// Where the shot starts and ends: from the edge of the attacker to the edge of the target.
export function shotGeometry(from, to, { sourceRadius = 50, targetRadius = 50 } = {}) {
  const fx = Number(from?.x);
  const fy = Number(from?.y);
  const tx = Number(to?.x);
  const ty = Number(to?.y);
  if (![fx, fy, tx, ty].every(Number.isFinite)) return null;
  const length = Math.hypot(tx - fx, ty - fy);
  if (length < 1) return null;
  const ux = (tx - fx) / length;
  const uy = (ty - fy) / length;
  const start = Math.min(length * 0.45, Math.max(0, Number(sourceRadius) || 0) * 1.05);
  const end = Math.max(start, length - (Math.max(0, Number(targetRadius) || 0) * 0.95));
  return {
    ux,
    uy,
    length,
    angle: Math.atan2(uy, ux),
    center: { x: tx, y: ty },
    muzzle: { x: fx + (ux * start), y: fy + (uy * start) },
    impact: { x: fx + (ux * end), y: fy + (uy * end) },
    start,
    end
  };
}

// The tracer at a moment of its flight (0 to 1): its head goes from the muzzle to the impact, its
// tail follows at most "streak" behind and never starts before the muzzle.
export function tracerSegment(progress, geometry, streak) {
  const p = clamp01(progress);
  const head = geometry.start + ((geometry.end - geometry.start) * p);
  const tail = Math.max(geometry.start, head - Math.max(0, Number(streak) || 0));
  const alpha = p < 0.1 ? p / 0.1 : (p > 0.9 ? (1 - p) / 0.1 : 1);
  return { head, tail, alpha };
}

// Height of a thrown item over its shadow, 0 at both ends and highest halfway.
export function throwHeight(progress) {
  return Math.sin(Math.PI * clamp01(progress));
}

function easeInOutCubic(t) {
  const p = clamp01(t);
  return p < 0.5 ? 4 * p * p * p : 1 - (((-2 * p) + 2) ** 3) / 2;
}

function mixColor(from, to, amount) {
  const t = clamp01(amount);
  const channel = shift => {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    return Math.round(a + ((b - a) * t)) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

// A small number generator: the arcs of a power keep their shape between two frames of one flash.
function seededRandom(seed) {
  let state = (Math.abs(Math.floor(Number(seed) || 0)) % 2147483646) + 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function glow(graphics, x, y, radius, color, alpha, layers = 6) {
  if (!(alpha > 0) || !(radius > 0)) return;
  for (let layer = 0; layer < layers; layer += 1) {
    graphics.beginFill(color, alpha / layers);
    graphics.drawCircle(x, y, radius * (1 - (layer / layers)));
    graphics.endFill();
  }
}

// A star with "points" branches, the first one along "angle".
function star(graphics, x, y, angle, outer, inner, color, alpha, points = 4) {
  if (!(alpha > 0) || !(outer > 0)) return;
  const path = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 ? inner : outer;
    const theta = angle + ((Math.PI * index) / points);
    path.push(x + (Math.cos(theta) * radius), y + (Math.sin(theta) * radius));
  }
  graphics.beginFill(color, alpha);
  graphics.drawPolygon(path);
  graphics.endFill();
}

function line(graphics, points, width, color, alpha, round) {
  if (!(alpha > 0) || points.length < 2) return;
  graphics.lineStyle({ width, color, alpha, cap: round, join: round });
  graphics.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) graphics.lineTo(points[index].x, points[index].y);
  graphics.lineStyle(0);
}

const along = (geometry, distance) => ({
  x: geometry.muzzle.x + (geometry.ux * (distance - geometry.start)),
  y: geometry.muzzle.y + (geometry.uy * (distance - geometry.start))
});

// The sparks of an impact bounce back towards the attacker, spread over a fan.
const SPARK_ANGLES = [-1.1, -0.6, -0.2, 0.25, 0.7, 1.15];

function drawTracer(graphics, ms, geometry, grid, round, timing) {
  const back = geometry.angle + Math.PI;
  // The flash at the muzzle: a glow and a star along the shot.
  if (ms < 260) {
    const p = ms / 260;
    glow(graphics, geometry.muzzle.x, geometry.muzzle.y, grid * 0.42 * (0.3 + (1.3 * p)), 0xffb050, 0.85 * (1 - p));
  }
  if (ms < 180) {
    const p = ms / 180;
    const size = grid * 0.34 * (0.4 + (1.2 * p));
    star(graphics, geometry.muzzle.x, geometry.muzzle.y, geometry.angle, size, size * 0.22, 0xffd27a, 1 - p);
    star(graphics, geometry.muzzle.x, geometry.muzzle.y, geometry.angle, size * 0.55, size * 0.16, 0xffffff, 1 - p);
  }
  // The tracer: a long bright streak, its white head in front.
  const flown = ms - TRACER_LAUNCH_MS;
  if (flown >= 0 && flown <= timing.flight) {
    const streak = Math.min(grid * 3, Math.max(grid * 1.2, geometry.length * 0.35));
    const segment = tracerSegment(flown / timing.flight, geometry, streak);
    const tail = along(geometry, segment.tail);
    const middle = along(geometry, (segment.tail + segment.head) / 2);
    const head = along(geometry, segment.head);
    line(graphics, [tail, head], grid * 0.18, 0xff9a30, 0.3 * segment.alpha, round);
    line(graphics, [tail, head], grid * 0.075, 0xffc860, 0.75 * segment.alpha, round);
    line(graphics, [middle, head], grid * 0.036, 0xfff6d8, segment.alpha, round);
    glow(graphics, head.x, head.y, grid * 0.12, 0xfff0c0, segment.alpha, 4);
  }
  // The impact: a glow and sparks thrown back.
  const hit = ms - timing.impact + 10;
  if (hit >= 0 && hit < 340) {
    const p = hit / 340;
    if (p < 0.6) glow(graphics, geometry.impact.x, geometry.impact.y, grid * 0.32, 0xffb050, 0.75 * (1 - (p / 0.6)), 5);
    for (const spread of SPARK_ANGLES) {
      const angle = back + spread;
      const out = grid * 0.32 * p;
      const length = grid * 0.2 * (0.4 + (0.6 * p));
      const x = geometry.impact.x + (Math.cos(angle) * out);
      const y = geometry.impact.y + (Math.sin(angle) * out);
      line(graphics, [{ x, y }, { x: x + (Math.cos(angle) * length), y: y + (Math.sin(angle) * length) }], grid * 0.04, 0xffe0a0, 1 - p, round);
    }
  }
}

// The slash across the target, in the frame of the blow (x along the blow), tilted a little.
function slashPoints(geometry, radius, progress) {
  const tilt = geometry.angle + (Math.PI / 6);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const local = [[-0.19, -1], [0.44, 0], [-0.19, 1]];
  const [p0, p1, p2] = local.map(([x, y]) => ({
    x: geometry.center.x + (((x * cos) - (y * sin)) * radius),
    y: geometry.center.y + (((x * sin) + (y * cos)) * radius)
  }));
  const steps = 16;
  const last = Math.round(steps * clamp01(progress));
  const points = [];
  for (let index = 0; index <= last; index += 1) {
    const s = index / steps;
    const a = (1 - s) * (1 - s);
    const b = 2 * (1 - s) * s;
    const c = s * s;
    points.push({ x: (a * p0.x) + (b * p1.x) + (c * p2.x), y: (a * p0.y) + (b * p1.y) + (c * p2.y) });
  }
  return points;
}

function drawSlash(graphics, ms, geometry, radius, round) {
  const drawn = slashPoints(geometry, radius, (ms - 50) / 120);
  if (drawn.length < 2) return;
  const redAlpha = ms < 500 ? 0.9 : 0.9 * (1 - ((ms - 500) / 600));
  line(graphics, drawn, radius * 0.42, 0xff2a2a, 0.22 * redAlpha, round);
  line(graphics, drawn, radius * 0.19, 0xc81818, redAlpha, round);
  // The white edge turns light red, then dark red, and fades.
  let core = 0xffffff;
  let coreAlpha = 1;
  if (ms > 350) {
    const p = clamp01((ms - 350) / 600);
    core = p < 0.4 ? mixColor(0xffffff, 0xff6b63, p / 0.4) : mixColor(0xff6b63, 0x8e0c0c, (p - 0.4) / 0.6);
    coreAlpha = 1 - p;
  }
  line(graphics, drawn, radius * 0.07, core, coreAlpha, round);
}

function drawThrow(graphics, ms, geometry, grid, radius, round, timing) {
  if (ms < timing.flight) {
    const p = easeInOutCubic(ms / timing.flight);
    const distance = geometry.start + ((geometry.length - geometry.start) * p);
    const spot = along(geometry, distance);
    const height = throwHeight(p);
    // Higher arc over a longer throw.
    const arc = grid * Math.min(1.2, Math.max(0.5, geometry.length / grid * 0.08));
    graphics.beginFill(0x000000, 0.55);
    graphics.drawEllipse(spot.x, spot.y, grid * 0.12 * (1 - (0.3 * height)), grid * 0.06 * (1 - (0.3 * height)));
    graphics.endFill();
    const size = grid * 0.12 * (1 + (0.6 * height));
    const y = spot.y - (arc * height);
    graphics.lineStyle({ width: Math.max(1.5, grid * 0.018), color: 0x000000, alpha: 0.95 });
    graphics.beginFill(0x3a3a32, 1);
    graphics.drawCircle(spot.x, y, size);
    graphics.endFill();
    graphics.lineStyle(0);
    graphics.beginFill(0xa09f8c, 0.9);
    graphics.drawCircle(spot.x - (size * 0.3), y - (size * 0.3), size * 0.35);
    graphics.endFill();
    // A red light blinks on it.
    if (Math.floor(ms / 90) % 2 === 0) glow(graphics, spot.x + (size * 0.35), y + (size * 0.2), size * 0.45, 0xff4030, 0.9, 3);
    return;
  }
  const t = ms - timing.flight;
  const center = geometry.center;
  if (t < 300) {
    const p = t / 300;
    glow(graphics, center.x, center.y, grid * 1.05 * (0.3 + (1.3 * p)), 0xffa040, 0.85 * (1 - p));
  }
  if (t < 240) {
    const p = t / 240;
    const size = grid * 0.45 * (0.3 + (1.3 * p));
    star(graphics, center.x, center.y, geometry.angle, size, size * 0.35, 0xffd27a, 1 - p, 6);
    star(graphics, center.x, center.y, geometry.angle, size * 0.5, size * 0.2, 0xffffff, 1 - p, 6);
  }
  if (t < 480) {
    const p = t / 480;
    graphics.lineStyle({ width: Math.max(3, radius * 0.14), color: 0xffa03c, alpha: 1 - p });
    graphics.drawCircle(center.x, center.y, radius * (0.5 + (1.7 * p)));
    graphics.lineStyle(0);
  }
  if (t >= 60 && t < 1060) {
    const p = (t - 60) / 1000;
    for (const [dx, dy] of [[-0.18, -0.05], [0.16, 0.08], [0.02, 0.16]]) {
      glow(graphics, center.x + (dx * grid) + (grid * 0.08 * p), center.y + (dy * grid) - (grid * 0.2 * p), grid * (0.18 + (0.3 * p)), 0x8c8782, 0.5 * (1 - p), 4);
    }
  }
}

function boltPoints(geometry, grid, seed) {
  const random = seededRandom(seed);
  const count = 10;
  const points = [];
  for (let index = 0; index <= count; index += 1) {
    const distance = geometry.start + (((geometry.end - geometry.start) * index) / count);
    const side = index === 0 || index === count ? 0 : (random() - 0.5) * grid * 0.24;
    const spot = along(geometry, distance);
    points.push({ x: spot.x - (geometry.uy * side), y: spot.y + (geometry.ux * side) });
  }
  return points;
}

function drawPower(graphics, ms, geometry, grid, radius, round, seed) {
  if (ms < 260) {
    const p = ms / 260;
    glow(graphics, geometry.muzzle.x, geometry.muzzle.y, grid * 0.38 * (0.3 + (1.3 * p)), 0xbe8cff, 0.85 * (1 - p));
  }
  // Five flashes, each with its own crooked path; the last one goes out at 90 %.
  if (ms < 495) {
    const step = Math.floor(ms / 99);
    const points = boltPoints(geometry, grid, seed + step);
    line(graphics, points, grid * 0.2, 0x8a4cff, 0.3, round);
    line(graphics, points, grid * 0.08, 0xb48cff, 0.8, round);
    line(graphics, points, grid * 0.034, 0xf4ecff, 1, round);
  }
  if (ms >= 100 && ms < 360) {
    const p = (ms - 100) / 260;
    glow(graphics, geometry.impact.x, geometry.impact.y, grid * 0.4 * (0.3 + (1.3 * p)), 0xbe8cff, 0.85 * (1 - p));
  }
  if (ms >= 120 && ms < 600) {
    const p = (ms - 120) / 480;
    graphics.lineStyle({ width: Math.max(3, radius * 0.13), color: 0xaa6eff, alpha: 1 - p });
    graphics.drawCircle(geometry.center.x, geometry.center.y, radius * (0.5 + (1.6 * p)));
    graphics.lineStyle(0);
  }
}

export function createTokenShotController({
  getCanvas = () => globalThis.canvas,
  getPixi = () => globalThis.PIXI,
  getTicker = () => globalThis.foundry?.canvas?.animation?.CanvasAnimation?.ticker || globalThis.canvas?.app?.ticker || null,
  now = () => Date.now(),
  isEnabled = () => true,
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  const shots = new Set();
  let tickerCallback = null;

  function stopTicker() {
    const ticker = getTicker();
    if (ticker && tickerCallback) ticker.remove(tickerCallback);
    tickerCallback = null;
  }

  function tick() {
    const time = now();
    for (const shot of shots) {
      const elapsed = time - shot.startedAt;
      if (elapsed >= shot.duration || shot.container.destroyed) {
        shots.delete(shot);
        if (!shot.container.destroyed) shot.container.destroy({ children: true });
        continue;
      }
      shot.graphics.clear();
      shot.draw(shot.graphics, elapsed);
    }
    if (!shots.size) stopTicker();
  }

  function startTicker() {
    const ticker = getTicker();
    if (!ticker || tickerCallback) return;
    tickerCallback = () => tick();
    ticker.add(tickerCallback);
  }

  // Plays a shot from one point of the scene to another. Returns how long the blow must wait (ms),
  // 0 when nothing is played.
  function play({ from, to, kind, sourceRadius = 50, targetRadius = 50, elevation = 0, grid = 100, seed = 0 } = {}) {
    if (!isShotKind(kind) || !isEnabled() || prefersReducedMotion()) return 0;
    const PIXIClass = getPixi();
    const primary = getCanvas()?.primary;
    if (!primary?.addChild || !PIXIClass?.Container || !PIXIClass?.Graphics) return 0;
    const geometry = shotGeometry(from, to, { sourceRadius, targetRadius });
    if (!geometry) return 0;
    const size = Math.max(20, Number(grid) || 100);
    const radius = Math.max(10, Number(targetRadius) || (size / 2));
    const round = PIXIClass.LINE_CAP?.ROUND;
    const container = new PIXIClass.Container();
    container.elevation = Number(elevation) || 0;
    container.sortLayer = SHOT_SORT_LAYER;
    container.eventMode = "none";
    const graphics = new PIXIClass.Graphics();
    container.addChild(graphics);
    primary.addChild(container);
    primary.sortDirty = true;
    const timing = shotTiming(kind, geometry.length, size);
    const draw = {
      tracer: (g, ms) => drawTracer(g, ms, geometry, size, round, timing),
      slash: (g, ms) => drawSlash(g, ms, geometry, radius, round),
      throw: (g, ms) => drawThrow(g, ms, geometry, size, radius, round, timing),
      power: (g, ms) => drawPower(g, ms, geometry, size, radius, round, seed)
    }[kind];
    shots.add({ container, graphics, draw, startedAt: now(), duration: timing.duration });
    startTicker();
    return timing.impact;
  }

  function clearAll() {
    for (const shot of shots) if (!shot.container.destroyed) shot.container.destroy({ children: true });
    shots.clear();
    stopTicker();
  }

  return { play, clearAll };
}

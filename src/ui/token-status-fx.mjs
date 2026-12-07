// Animated states on the tokens. A state keeps its icon, and also moves on the token so that it is
// seen from afar:
// - fire: flames rise from the token and an orange glow flickers around it;
// - poison: green bubbles rise and pop, the token turns green now and then;
// - frost: the token turns blue, frost rims it, crystals twinkle, and it stops breathing;
// - shock: electric arcs crack on it and it jolts with each discharge;
// - acid: yellow drops fall from it and a greenish fume rises;
// - bleeding: now and then a drop falls beside it and leaves a small stain;
// - sleep: "z" float away and the token is a little darker;
// - stun: three stars turn over its head and it sways;
// - fear: it trembles in a dark shadow that throbs;
// - rage: a red aura beats fast and the token swells a little with each beat;
// - regeneration: small green crosses rise from it;
// - shields: a clear bubble with a turning ring, in the colour of the shield.
// The drawings are children of the token, under its icons. What moves the token itself (colour,
// tremble, sway, swelling, no breathing) is given to src/ui/token-feedback.mjs, which already moves
// the tokens. Nothing is drawn for a dead token.

export const STATUS_ANIMATIONS = Object.freeze({
  burning: "fire",
  poison: "poison",
  frozen: "frost",
  shock: "shock",
  corrode: "acid",
  bleeding: "bleed",
  sleep: "sleep",
  stun: "stun",
  fear: "fear",
  rage: "rage",
  regen: "regen",
  fireShield: "shield-fire",
  coldShield: "shield-cold",
  magicShield: "shield-magic",
  holyShield: "shield-holy"
});

const ANIMATION_ORDER = [
  "shield-fire", "shield-cold", "shield-magic", "shield-holy", "fear", "rage", "regen", "frost",
  "fire", "poison", "acid", "bleed", "shock", "sleep", "stun"
];
const SHIELD_COLORS = Object.freeze({
  "shield-fire": 0xff7a3a,
  "shield-cold": 0x9fd8ff,
  "shield-magic": 0xb9a0ff,
  "shield-holy": 0xffd76a
});
const STATUS_LOOKUP = new Map(Object.entries(STATUS_ANIMATIONS).map(([id, kind]) => [id.toLowerCase(), kind]));
const CONTAINER_NAME = "bloodman-status-fx";

const TAU = Math.PI * 2;
const clamp01 = value => Math.max(0, Math.min(1, Number(value) || 0));
// Position 0..1 in a cycle of "period" ms, shifted by "offset" (a fraction of the cycle).
const cycle = (time, period, offset = 0) => ((((Number(time) || 0) / period) + offset) % 1 + 1) % 1;
// 0 at the ends of the cycle, 1 in its middle, smoothly.
const wave = p => 0.5 - (0.5 * Math.cos(p * TAU));
const fadeInOut = (p, rise) => (p < rise ? p / rise : 1 - ((p - rise) / (1 - rise)));

export function mixColor(from, to, amount) {
  const t = clamp01(amount);
  const channel = shift => {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    return Math.round(a + ((b - a) * t)) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

// The animations of a set of statuses (Foundry ids), each once, in drawing order (shields and auras
// first, under the particles).
export function resolveStatusAnimations(statuses) {
  const kinds = new Set();
  for (const status of statuses || []) {
    const kind = STATUS_LOOKUP.get(String(status || "").toLowerCase());
    if (kind) kinds.add(kind);
  }
  return ANIMATION_ORDER.filter(kind => kinds.has(kind));
}

// Moments of the electric discharges in a 1.7 s cycle: [from, to, jolt x, jolt y] (jolt in token
// sizes).
const SHOCK_PERIOD_MS = 1700;
const SHOCK_JOLTS = [
  [0, 0.05, 0.024, -0.012],
  [0.05, 0.13, -0.024, 0.012],
  [0.4, 0.45, -0.024, 0],
  [0.7, 0.82, 0.024, 0.012]
];

// How the statuses move the token itself at a moment: tint (frost, rage, poison, sleep, in that
// order), tremble and jolts (dx, dy in token sizes), sway (degrees), swelling (scale) and whether it
// still breathes. Null when nothing moves.
export function statusMotion(kinds, time, seed = 0) {
  const set = new Set(kinds || []);
  if (!set.size) return null;
  const motion = { tint: null, dx: 0, dy: 0, angle: 0, scale: 1, still: false };
  let moves = false;
  if (set.has("rage")) {
    const beat = wave(cycle(time, 700, seed));
    motion.scale = 1 + (0.06 * beat);
    motion.tint = mixColor(0xffffff, 0xff7070, 0.6 * beat);
    moves = true;
  }
  if (set.has("poison") && motion.tint === null) {
    motion.tint = mixColor(0xffffff, 0xa6ff90, 0.2 + (0.8 * wave(cycle(time, 2200, seed))));
    moves = true;
  }
  if (set.has("sleep") && motion.tint === null) {
    motion.tint = 0xb4b4cc;
    moves = true;
  }
  if (set.has("frost")) {
    motion.tint = 0xa8d8ff;
    motion.still = true;
    moves = true;
  }
  if (set.has("fear")) {
    const p = cycle(time, 120, seed);
    motion.dx += Math.cos(p * TAU) * 0.012;
    motion.dy += Math.sin(p * TAU) * 0.012;
    moves = true;
  }
  if (set.has("shock")) {
    const p = cycle(time, SHOCK_PERIOD_MS, seed);
    const jolt = SHOCK_JOLTS.find(([from, to]) => p >= from && p < to);
    if (jolt) {
      motion.dx += jolt[2];
      motion.dy += jolt[3];
    }
    moves = true;
  }
  if (set.has("stun")) {
    motion.angle = Math.sin(cycle(time, 2000, seed) * TAU) * 5;
    moves = true;
  }
  return moves ? motion : null;
}

// Positions are in token radii from its centre; the last number shifts the particle in its cycle.
const FLAMES = [[-0.48, 0.48, 0], [0, 0.68, 0.67], [0.48, 0.48, 0.33], [-0.28, -0.04, 0.5], [0.28, 0, 0.83], [0, -0.4, 0.17]];
const BUBBLES = [[-0.4, 0.4, 0], [0.16, 0.2, 0.67], [0.44, 0.56, 0.33], [-0.16, -0.2, 0.5], [0.32, -0.36, 0.83], [-0.52, -0.12, 0.17]];
const CRYSTALS = [[0, -0.92, 0], [0.8, -0.44, 0.65], [0.76, 0.48, 0.3], [0, 0.92, 0.82], [-0.8, 0.44, 0.48], [-0.76, -0.48, 0.15]];
const SHOCK_ARCS = [
  { windows: [[0, 0.05], [0.09, 0.13]], points: [[-0.9, -0.24], [-0.52, -0.43], [-0.62, -0.1], [-0.24, -0.29], [-0.33, 0.05]] },
  { windows: [[0.4, 0.45]], points: [[0.24, -0.95], [0.52, -0.57], [0.24, -0.52], [0.67, -0.24], [0.43, -0.14], [0.76, 0.1]] },
  { windows: [[0.7, 0.74], [0.78, 0.82]], points: [[-0.38, 0.9], [-0.05, 0.57], [-0.05, 0.86], [0.29, 0.62], [0.24, 0.95]] },
  { windows: [[0, 0.05], [0.09, 0.13]], points: [[0.43, 0.43], [0.76, 0.33], [0.67, 0.62]] }
];
const ACID_DROPS = [[-0.24, 0.76, 0], [0.24, 0.68, 0.66], [0, 0.88, 0.31]];
const ACID_FUMES = [[-0.32, -0.12, 0], [0.32, 0.04, 0.67], [0, -0.4, 0.33]];
const BLEED_DROPS = [[0.6, 0.64, 0.24, 0.29, 0], [-0.6, 0.68, -0.24, 0.29, 0.67], [0.88, -0.12, 0.33, 0.1, 0.33]];
const REGEN_CROSSES = [[-0.4, 0.32, 0], [0.24, 0.16, 0.66], [-0.08, -0.28, 0.32], [0.48, -0.4, 0.5]];

function ring(graphics, x, y, radius, width, color, alpha) {
  if (!(alpha > 0) || !(radius > 0)) return;
  graphics.lineStyle({ width, color, alpha });
  graphics.drawCircle(x, y, radius);
  graphics.lineStyle(0);
}

function polyline(graphics, points, width, color, alpha, round) {
  if (!(alpha > 0) || points.length < 2) return;
  graphics.lineStyle({ width, color, alpha, cap: round, join: round });
  graphics.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index += 1) graphics.lineTo(points[index][0], points[index][1]);
  graphics.lineStyle(0);
}

function polygon(graphics, x, y, radius, angle, sides, innerRatio, color, alpha) {
  if (!(alpha > 0) || !(radius > 0)) return;
  const path = [];
  const count = innerRatio ? sides * 2 : sides;
  for (let index = 0; index < count; index += 1) {
    const r = innerRatio && index % 2 ? radius * innerRatio : radius;
    const theta = angle + ((TAU * index) / count);
    path.push(x + (Math.cos(theta) * r), y + (Math.sin(theta) * r));
  }
  graphics.beginFill(color, alpha);
  graphics.drawPolygon(path);
  graphics.endFill();
}

const DRAWERS = {
  fire(g, { cx, cy, R, time, seed }) {
    const flicker = Math.abs(((cycle(time, 1000, seed) * 2) % 2) - 1);
    for (let layer = 0; layer < 4; layer += 1) {
      ring(g, cx, cy, R * (1 + (0.06 * layer)), R * (0.1 + (0.08 * flicker)), 0xff7a1a, (0.22 + (0.18 * flicker)) * (1 - (layer / 4)));
    }
    for (const [x, y, offset] of FLAMES) {
      const p = cycle(time, 900, offset + seed);
      const alpha = p < 0.15 ? p / 0.15 : 1 - ((p - 0.15) / 0.85);
      const s = 1 - (0.75 * p);
      const fx = cx + (x * R);
      const fy = cy + (y * R) - (0.62 * R * p);
      g.beginFill(0xe8420f, 0.85 * alpha);
      g.drawEllipse(fx, fy, 0.19 * R * s, 0.26 * R * s);
      g.endFill();
      g.beginFill(0xffb52e, 0.9 * alpha);
      g.drawEllipse(fx, fy + (0.05 * R * s), 0.13 * R * s, 0.17 * R * s);
      g.endFill();
      g.beginFill(0xfff4b8, alpha);
      g.drawEllipse(fx, fy + (0.09 * R * s), 0.06 * R * s, 0.08 * R * s);
      g.endFill();
    }
  },
  poison(g, { cx, cy, R, time, seed }) {
    for (const [x, y, offset] of BUBBLES) {
      const p = cycle(time, 1800, offset + seed);
      const alpha = p < 0.15 ? p / 0.15 : (p < 0.8 ? 1 : 1 - ((p - 0.8) / 0.2));
      const s = p < 0.8 ? 0.5 + (0.5 * (p / 0.8)) : 1 + (0.6 * ((p - 0.8) / 0.2));
      const rise = p < 0.8 ? 0.52 * (p / 0.8) : 0.52 + (0.1 * ((p - 0.8) / 0.2));
      g.lineStyle({ width: Math.max(1, 0.035 * R), color: 0x9dff7a, alpha });
      g.beginFill(0x78e650, 0.25 * alpha);
      g.drawCircle(cx + (x * R), cy + (y * R) - (rise * R), 0.095 * R * s);
      g.endFill();
      g.lineStyle(0);
    }
  },
  frost(g, { cx, cy, R, time, seed }) {
    for (let layer = 0; layer < 3; layer += 1) ring(g, cx, cy, R * (1.02 + (0.07 * layer)), R * 0.1, 0x96d2ff, 0.22 * (1 - (layer / 3)));
    ring(g, cx, cy, R * 0.97, R * 0.07, 0xd2eeff, 0.85);
    for (const [x, y, offset] of CRYSTALS) {
      const shine = wave(cycle(time, 2000, offset + seed));
      polygon(g, cx + (x * R), cy + (y * R), 0.075 * R * (0.3 + (0.9 * shine)), Math.PI / 4, 4, 0, 0xf0faff, 0.2 + (0.8 * shine));
    }
  },
  shock(g, { cx, cy, R, time, seed, round }) {
    const p = cycle(time, SHOCK_PERIOD_MS, seed);
    for (const arc of SHOCK_ARCS) {
      if (!arc.windows.some(([from, to]) => p >= from && p < to)) continue;
      const points = arc.points.map(([x, y]) => [cx + (x * R), cy + (y * R)]);
      polyline(g, points, R * 0.09, 0x7fdcff, 0.45, round);
      polyline(g, points, Math.max(1, R * 0.035), 0xe8faff, 1, round);
    }
  },
  acid(g, { cx, cy, R, time, seed }) {
    for (const [x, y, offset] of ACID_FUMES) {
      const p = cycle(time, 2400, offset + seed);
      const alpha = fadeInOut(p, 0.25);
      const s = 0.4 + (1.4 * p);
      for (let layer = 0; layer < 3; layer += 1) {
        g.beginFill(0xaadc50, 0.28 * alpha);
        g.drawCircle(cx + (x * R), cy + (y * R) - (0.71 * R * p), 0.29 * R * s * (1 - (layer / 3)));
        g.endFill();
      }
    }
    for (const [x, y, offset] of ACID_DROPS) {
      const p = cycle(time, 1600, offset + seed);
      const s = p < 0.2 ? 0.4 + (3 * p) : 1 - (0.2 * ((p - 0.2) / 0.8));
      const fall = p < 0.2 ? 0 : 0.57 * (((p - 0.2) / 0.8) ** 2);
      const alpha = p < 0.2 ? p / 0.2 : 1 - ((p - 0.2) / 0.8);
      g.lineStyle({ width: Math.max(1, 0.025 * R), color: 0x2c3a00, alpha: 0.7 * alpha });
      g.beginFill(0xc8ff3c, alpha);
      g.drawEllipse(cx + (x * R), cy + (y * R) + (fall * R), 0.095 * R * s, 0.125 * R * s);
      g.endFill();
      g.lineStyle(0);
    }
  },
  bleed(g, { cx, cy, R, time, seed }) {
    for (const [x, y, ox, oy, offset] of BLEED_DROPS) {
      const p = cycle(time, 2400, offset + seed);
      const move = 1 - ((1 - Math.min(1, p / 0.3)) ** 2);
      const splat = p < 0.3 ? 0 : Math.min(1, (p - 0.3) / 0.06);
      const alpha = p < 0.1 ? p / 0.1 : (p < 0.8 ? 1 : 1 - ((p - 0.8) / 0.2));
      g.beginFill(0x9a0e0e, alpha);
      g.drawEllipse(cx + ((x + (ox * move)) * R), cy + ((y + (oy * move)) * R), 0.083 * R * (1 + (0.6 * splat)), 0.083 * R * (1 + (0.3 * splat)));
      g.endFill();
    }
  },
  stun(g, { cx, cy, R, time, seed }) {
    const stars = [0, 1 / 3, 2 / 3].map(offset => {
      const theta = cycle(time, 1500, offset + seed) * TAU;
      return { x: cx + (Math.cos(theta) * 0.71 * R), y: cy - (0.9 * R) + (Math.sin(theta) * 0.21 * R), back: Math.sin(theta) < 0 };
    });
    // The stars behind the head first, a little smaller and paler.
    for (const spot of [...stars.filter(s => s.back), ...stars.filter(s => !s.back)]) {
      const size = 0.13 * R * (spot.back ? 0.85 : 1);
      polygon(g, spot.x, spot.y, size * 1.25, -Math.PI / 2, 5, 0.45, 0x000000, spot.back ? 0.35 : 0.5);
      polygon(g, spot.x, spot.y, size, -Math.PI / 2, 5, 0.42, 0xffd84a, spot.back ? 0.6 : 1);
    }
  },
  fear(g, { cx, cy, R, time, seed }) {
    const beat = wave(cycle(time, 1800, seed));
    const reach = 0.94 + (0.14 * beat);
    for (let layer = 0; layer < 5; layer += 1) {
      ring(g, cx, cy, R * (1 + (0.08 * layer)) * reach, R * 0.1, 0x46004f, (0.3 + (0.25 * beat)) * (1 - (layer / 5)));
    }
  },
  rage(g, { cx, cy, R, time, seed }) {
    const beat = wave(cycle(time, 700, seed));
    for (let layer = 0; layer < 4; layer += 1) {
      ring(g, cx, cy, R * (1.04 + ((0.08 + (0.1 * beat)) * layer)), R * 0.1, 0xff1e1e, (0.3 + (0.4 * beat)) * (1 - (layer / 4)));
    }
  },
  regen(g, { cx, cy, R, time, seed }) {
    const beat = wave(cycle(time, 2000, seed));
    ring(g, cx, cy, R * 1.02, R * 0.12, 0x50e678, 0.15 + (0.35 * beat));
    for (const [x, y, offset] of REGEN_CROSSES) {
      const p = cycle(time, 2200, offset + seed);
      const alpha = fadeInOut(p, 0.2);
      const s = 0.5 + (0.5 * p);
      const px = cx + (x * R);
      const py = cy + (y * R) - (0.67 * R * p);
      const long = 0.26 * R * s;
      const thick = 0.07 * R * s;
      g.beginFill(0x7dff9e, alpha);
      g.drawRect(px - (thick / 2), py - (long / 2), thick, long);
      g.drawRect(px - (long / 2), py - (thick / 2), long, thick);
      g.endFill();
    }
  },
  sleep() {}
};

function drawShield(g, color, { cx, cy, R, time, seed }) {
  const s = 1 + (0.04 * wave(cycle(time, 2600, seed)));
  g.beginFill(color, 0.1);
  g.drawCircle(cx, cy, 1.24 * R * s);
  g.endFill();
  ring(g, cx, cy, 1.1 * R * s, R * 0.05, color, 0.25);
  ring(g, cx, cy, 1.2 * R * s, R * 0.06, color, 0.7);
  g.beginFill(0xffffff, 0.2);
  g.drawEllipse(cx - (0.45 * R), cy - (0.5 * R), 0.3 * R, 0.18 * R);
  g.endFill();
  // A dashed ring turning slowly.
  const turn = cycle(time, 7000, seed) * TAU;
  const dashes = 18;
  const radius = 1.33 * R * s;
  g.lineStyle({ width: Math.max(1, 0.045 * R), color, alpha: 0.85 });
  for (let index = 0; index < dashes; index += 1) {
    const from = turn + ((TAU * index) / dashes);
    const to = from + ((TAU / dashes) * 0.55);
    g.moveTo(cx + (Math.cos(from) * radius), cy + (Math.sin(from) * radius));
    g.arc(cx, cy, radius, from, to);
  }
  g.lineStyle(0);
}

// The "z" of a sleeping token: three letters drifting up and to the right.
function placeSleepLetters(letters, { cx, cy, R, time, seed }) {
  letters.forEach((letter, index) => {
    const p = cycle(time, 2700, (index / 3) + seed);
    letter.position.set(cx + (0.16 * R) + (0.43 * R * p), cy - (0.64 * R) - (0.81 * R * p));
    letter.scale.set(0.6 + (0.8 * p));
    letter.alpha = p < 0.15 ? p / 0.15 : 1 - ((p - 0.15) / 0.85);
  });
}

function seedFromId(id) {
  let hash = 0;
  for (const char of String(id || "")) hash = ((hash * 31) + char.charCodeAt(0)) % 997;
  return hash / 997;
}

export function createTokenStatusFxController({
  getPixi = () => globalThis.PIXI,
  isEnabled = () => true,
  isDead = () => false,
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  const tracked = new Map();

  const kindsOf = token => {
    if (!isEnabled() || prefersReducedMotion() || isDead(token)) return [];
    const statuses = token?.actor?.statuses;
    return statuses && typeof statuses[Symbol.iterator] === "function" ? resolveStatusAnimations(statuses) : [];
  };

  function remove(token) {
    const entry = tracked.get(token);
    tracked.delete(token);
    if (entry?.container && !entry.container.destroyed) entry.container.destroy({ children: true });
  }

  // Right after the meshes Foundry draws itself, under the bars, icons and name of the token.
  function attach(token, container) {
    const anchor = token.detectionFilterMesh || token.voidMesh || null;
    let index = -1;
    try {
      if (anchor && typeof token.getChildIndex === "function") index = token.getChildIndex(anchor) + 1;
    } catch (_error) {
      index = -1;
    }
    if (index > 0 && typeof token.addChildAt === "function") token.addChildAt(container, index);
    else token.addChild(container);
  }

  function build(token, kinds) {
    const PIXIClass = getPixi();
    if (!PIXIClass?.Container || !PIXIClass?.Graphics) return null;
    const container = new PIXIClass.Container();
    container.name = CONTAINER_NAME;
    container.eventMode = "none";
    const graphics = new PIXIClass.Graphics();
    container.addChild(graphics);
    const letters = [];
    if (kinds.includes("sleep") && PIXIClass.Text) {
      const size = Math.max(12, Math.min(token.w || 100, token.h || 100) * 0.19);
      for (let index = 0; index < 3; index += 1) {
        const letter = new PIXIClass.Text("z", {
          fontFamily: "Oswald, Arial Narrow, sans-serif",
          fontSize: size,
          fontWeight: "600",
          fill: 0xcfe0ff,
          stroke: 0x000000,
          strokeThickness: Math.max(2, size * 0.12)
        });
        letter.anchor?.set?.(0.5, 0.5);
        letter.alpha = 0;
        container.addChild(letter);
        letters.push(letter);
      }
    }
    attach(token, container);
    return { container, graphics, letters };
  }

  // Draws what the token's statuses ask for, or takes it away. True while the token is animated.
  function sync(token) {
    if (!token || token.destroyed) {
      if (token) remove(token);
      return false;
    }
    const kinds = kindsOf(token);
    const key = kinds.join("|");
    const entry = tracked.get(token);
    const intact = entry && !entry.container.destroyed && entry.container.parent === token;
    if (!kinds.length) {
      if (entry) remove(token);
      return false;
    }
    if (intact && entry.key === key) return true;
    if (entry) remove(token);
    const parts = build(token, kinds);
    if (!parts) return false;
    tracked.set(token, { ...parts, kinds, key, seed: seedFromId(token.id) });
    return true;
  }

  // How the statuses move the token, the tremble given in pixels.
  function motionOf(token, time) {
    const entry = tracked.get(token);
    if (!entry || token.destroyed) return null;
    const motion = statusMotion(entry.kinds, time, entry.seed);
    if (!motion) return null;
    const size = Math.min(token.w || 100, token.h || 100);
    return { ...motion, dx: motion.dx * size, dy: motion.dy * size };
  }

  // Draws the frame of every animated token. True while one is left.
  function tick(time) {
    const round = getPixi()?.LINE_CAP?.ROUND;
    for (const [token, entry] of tracked) {
      if (token.destroyed || entry.container.destroyed || entry.container.parent !== token) {
        tracked.delete(token);
        continue;
      }
      const w = token.w || 100;
      const h = token.h || 100;
      const frame = { cx: w / 2, cy: h / 2, R: Math.min(w, h) / 2, time, seed: entry.seed, round };
      const g = entry.graphics;
      g.clear();
      for (const kind of entry.kinds) {
        if (SHIELD_COLORS[kind]) drawShield(g, SHIELD_COLORS[kind], frame);
        else DRAWERS[kind]?.(g, frame);
      }
      if (entry.letters.length) placeSleepLetters(entry.letters, frame);
    }
    return tracked.size > 0;
  }

  function clearAll() {
    for (const token of [...tracked.keys()]) remove(token);
  }

  return { sync, motionOf, tick, clearAll, isTracked: token => tracked.has(token) };
}

// Animated states on the tokens. A state keeps its icon, and also moves on the token so that it is
// seen from afar. Each animation follows the icon of the state (images/), in its colour:
// - Brûlant: flames rise from the token and an orange glow flickers around it;
// - Empoisonné: green bubbles rise and pop, the token turns green now and then;
// - Gelé: the token turns blue, frost rims it, crystals twinkle, and it stops breathing;
// - Choqué: electric arcs crack on it and it jolts with each discharge;
// - Corrodé: yellow drops of acid fall from it and a greenish fume rises;
// - Saignement: now and then a drop falls beside it and leaves a small stain;
// - Endormi: "z" float away and the token is a little darker;
// - Etourdi: three stars turn over its head and it sways;
// - Apeuré: it trembles in a dark shadow that throbs;
// - Rage: a red aura beats fast and the token swells a little with each beat;
// - Régénère: small green crosses rise from it; Dégénère: small red crosses sink from it;
// - protections (feu, froid, magique, sacrée): a clear bubble with a turning ring, in their colour;
// - Inconscient: the token goes dark and still, a faint blue wave leaves it slowly;
// - À terre: the token lies tilted and smaller, dust puffs at its feet;
// - Entravé: two chains cross it, and it struggles in them now and then;
// - Paralysé: blue rings close in on it, it no longer breathes;
// - En vol: it rises and falls, two white wings beat and its shadow stays on the ground;
// - En lévitation: it floats gently over its shadow, light drips under it;
// - Enterré: it sinks into a ring of earth, clods of dirt jump around it;
// - Aveugle: a dark blindfold flutters over its eyes;
// - Sourd: sound waves come from both sides and stop against a blue barrier;
// - Réduit au silence: a speech bubble crossed out pops up beside its head;
// - Malade: a red heartbeat line runs across it, the token is pale yellow;
// - Maudit: a purple pentagram turns slowly around it;
// - Amélioré: green chevrons rise on both sides; Affaibli: red chevrons fall;
// - Invisible: a dotted outline turns around it (Foundry already makes the token ghostly);
// - Ciblé: a red sight closes in on it and locks;
// - Marqué: a green scalloped seal turns around it;
// - Béni: a golden halo floats over its head and golden sparkles fall;
// - Support: a yellow star shines over its shoulder in a yellow glow;
// - Hide (caché): a low brick wall hides it, the token is in the shadow and peeks out now and then.
// The drawings are children of the token, under its icons. What moves the token itself (colour,
// tremble, sway, swelling, lift, tilt, no breathing) is given to src/ui/token-feedback.mjs, which
// already moves the tokens. Nothing is drawn for a dead token: it is already grey and faded.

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
  degen: "degen",
  unconscious: "unconscious",
  prone: "prone",
  restrain: "restrain",
  paralysis: "paralysis",
  fly: "fly",
  hover: "hover",
  burrow: "burrow",
  blind: "blind",
  deaf: "deaf",
  silence: "silence",
  disease: "disease",
  curse: "curse",
  upgrade: "upgrade",
  downgrade: "downgrade",
  invisible: "invisible",
  target: "target",
  eye: "eye",
  bless: "bless",
  support: "support",
  hide: "hide",
  fireShield: "shield-fire",
  coldShield: "shield-cold",
  magicShield: "shield-magic",
  holyShield: "shield-holy"
});

// Drawing order: shadows on the ground and auras first, then what is on the token, then what is
// over it (blindfold, chains, wall, sight), and what floats over the head last.
const ANIMATION_ORDER = [
  "fly", "hover", "burrow", "prone",
  "shield-fire", "shield-cold", "shield-magic", "shield-holy", "curse", "eye", "support", "fear", "rage",
  "regen", "degen", "upgrade", "downgrade", "paralysis", "unconscious", "invisible", "frost",
  "fire", "poison", "acid", "disease", "bleed", "shock", "deaf", "restrain", "blind", "hide", "target",
  "silence", "bless", "sleep", "stun"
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

// How high a flying or floating token is, in token sizes.
export const flyLift = (time, seed = 0) => 0.05 + (0.04 * wave(cycle(time, 2400, seed)));
export const hoverLift = (time, seed = 0) => 0.025 + (0.02 * wave(cycle(time, 3400, seed)));
// The token struggling in its chains: a short shake every 2.6 s (0 the rest of the time).
const struggle = (time, seed = 0) => {
  const p = cycle(time, 2600, seed);
  return p < 0.14 ? Math.sin((p / 0.14) * Math.PI * 4) : 0;
};
// A hiding token peeks out over its wall now and then (0 to 1).
const peek = (time, seed = 0) => {
  const p = cycle(time, 4000, seed);
  return p > 0.55 && p < 0.8 ? Math.sin(((p - 0.55) / 0.25) * Math.PI) : 0;
};
const PRONE_ANGLE = 20;

// The colour of the token: the first state of this list that gives one wins.
const TINTS = [
  ["frost", () => 0xa8d8ff],
  ["rage", (time, seed) => mixColor(0xffffff, 0xff7070, 0.6 * wave(cycle(time, 700, seed)))],
  ["poison", (time, seed) => mixColor(0xffffff, 0xa6ff90, 0.2 + (0.8 * wave(cycle(time, 2200, seed))))],
  ["disease", (time, seed) => mixColor(0xffffff, 0xdcdc96, 0.5 + (0.4 * wave(cycle(time, 2600, seed))))],
  ["unconscious", (time, seed) => mixColor(0x9aa0b0, 0x6a7080, wave(cycle(time, 3200, seed)))],
  ["burrow", () => 0xb09a80],
  ["hide", () => 0x9a9a9a],
  ["sleep", () => 0xb4b4cc],
  ["paralysis", () => 0xc4cce0],
  ["blind", () => 0xc8c8c8]
];

// How the statuses move the token itself at a moment: tint, tremble, jolts, lift (dx, dy in token
// sizes), sway and tilt (degrees), swelling or shrinking (scale) and whether it still breathes. Null
// when nothing moves.
export function statusMotion(kinds, time, seed = 0) {
  const set = new Set(kinds || []);
  if (!set.size) return null;
  const motion = { tint: null, dx: 0, dy: 0, angle: 0, scale: 1, still: false };
  let moves = false;
  for (const [kind, tint] of TINTS) {
    if (!set.has(kind)) continue;
    motion.tint = tint(time, seed);
    moves = true;
    break;
  }
  if (set.has("frost") || set.has("paralysis") || set.has("unconscious")) {
    motion.still = true;
    moves = true;
  }
  if (set.has("rage")) {
    motion.scale *= 1 + (0.06 * wave(cycle(time, 700, seed)));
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
  if (set.has("restrain")) {
    motion.dx += 0.015 * struggle(time, seed);
    moves = true;
  }
  if (set.has("fly")) {
    const lift = flyLift(time, seed);
    motion.dy -= lift;
    motion.scale *= 1 + lift;
    moves = true;
  } else if (set.has("hover")) {
    const lift = hoverLift(time, seed);
    motion.dy -= lift;
    motion.scale *= 1 + lift;
    moves = true;
  }
  if (set.has("hide")) {
    motion.dy -= 0.06 * peek(time, seed);
    moves = true;
  }
  if (set.has("burrow")) {
    motion.scale *= 0.86;
    moves = true;
  }
  if (set.has("prone")) {
    motion.angle += PRONE_ANGLE;
    motion.scale *= 0.9;
    moves = true;
  }
  if (set.has("stun")) {
    motion.angle += Math.sin(cycle(time, 2000, seed) * TAU) * 5;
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

// Points of an ellipse turned by "angle", for the shapes PIXI cannot turn by itself.
function ellipsePath(x, y, rx, ry, angle, steps = 16) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const path = [];
  for (let index = 0; index < steps; index += 1) {
    const theta = (TAU * index) / steps;
    const ex = Math.cos(theta) * rx;
    const ey = Math.sin(theta) * ry;
    path.push(x + (ex * cos) - (ey * sin), y + (ex * sin) + (ey * cos));
  }
  return path;
}

function outline(graphics, path, width, color, alpha) {
  if (!(alpha > 0) || path.length < 6) return;
  graphics.lineStyle({ width, color, alpha });
  graphics.drawPolygon(path);
  graphics.lineStyle(0);
}

function fill(graphics, path, color, alpha) {
  if (!(alpha > 0) || path.length < 6) return;
  graphics.beginFill(color, alpha);
  graphics.drawPolygon(path);
  graphics.endFill();
}

// A line with a dark edge under it, so that it is seen on any map.
function stroke(graphics, points, width, color, alpha, round) {
  polyline(graphics, points, width * 1.9, 0x000000, 0.5 * alpha, round);
  polyline(graphics, points, width, color, alpha, round);
}

// A chevron pointing up (dir -1) or down (dir 1).
function chevron(graphics, x, y, width, dir, thick, color, alpha, round) {
  const h = width * 0.45;
  stroke(graphics, [[x - (width / 2), y - (dir * h)], [x, y], [x + (width / 2), y - (dir * h)]], thick, color, alpha, round);
}

// The shadow left on the ground by a token that flies or floats, just under its feet.
function groundShadow(graphics, cx, cy, R, lift) {
  graphics.beginFill(0x000000, Math.max(0.15, 0.42 - (2.2 * lift)));
  graphics.drawEllipse(cx, cy + (1.04 * R), 0.66 * R * (1 - (2 * lift)), 0.13 * R);
  graphics.endFill();
}

// A wing of three white feathers on one side (1 right, -1 left), beating with "flap" (-1..1).
function drawWing(graphics, x, y, side, flap, R) {
  const feathers = [[-0.95, 0.58], [-0.5, 0.52], [-0.08, 0.42]];
  for (const [base, length] of feathers) {
    const lifted = base - (0.4 * flap);
    const angle = side > 0 ? lifted : Math.PI - lifted;
    const len = length * R;
    const fx = x + (Math.cos(angle) * len * 0.5);
    const fy = y + (Math.sin(angle) * len * 0.5);
    const path = ellipsePath(fx, fy, len * 0.5, 0.1 * R, angle);
    fill(graphics, path, 0xf6f6f6, 0.95);
    outline(graphics, path, Math.max(1, 0.025 * R), 0x3a3a3a, 0.8);
  }
}

// Two chains across the token, from one corner to the other; "shake" moves the links sideways.
function drawChain(graphics, x0, y0, x1, y1, R, shake) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / length;
  const uy = (y1 - y0) / length;
  const angle = Math.atan2(uy, ux);
  const spacing = 0.19 * R;
  const count = Math.floor(length / spacing);
  for (let index = 0; index < count; index += 1) {
    const t = (index + 0.5) * spacing;
    const side = shake * Math.sin(index * 1.7) * 0.05 * R;
    const x = x0 + (ux * t) - (uy * side);
    const y = y0 + (uy * t) + (ux * side);
    if (index % 2 === 0) {
      const path = ellipsePath(x, y, 0.13 * R, 0.075 * R, angle, 14);
      outline(graphics, path, 0.08 * R, 0x1e1e1e, 0.85);
      outline(graphics, path, 0.04 * R, 0xc4c4c4, 1);
    } else {
      const bar = [[x - (ux * 0.12 * R), y - (uy * 0.12 * R)], [x + (ux * 0.12 * R), y + (uy * 0.12 * R)]];
      polyline(graphics, bar, 0.08 * R, 0x1e1e1e, 0.85);
      polyline(graphics, bar, 0.045 * R, 0xdedede, 1);
    }
  }
}

const easeOut = t => 1 - ((1 - clamp01(t)) ** 3);
const PRONE_DUST = [[-0.55, 0], [0, 0.33], [0.55, 0.66]];
const SPARKLES = [[-0.62, 0], [-0.2, 0.42], [0.3, 0.2], [0.66, 0.7], [0.05, 0.86]];
const HOVER_DRIPS = [[-0.36, 0], [-0.12, 0.5], [0.12, 0.25], [0.36, 0.75]];
// Heartbeat line, in token radii: x from left to right, y up from the line.
const HEARTBEAT = [[-1, 0], [-0.42, 0], [-0.34, 0.12], [-0.26, 0], [-0.16, 0], [-0.1, -0.22], [-0.02, 0.62], [0.07, -0.38], [0.14, 0], [0.32, 0], [0.42, 0.16], [0.52, 0], [1, 0]];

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
  degen(g, { cx, cy, R, time, seed, round }) {
    const beat = wave(cycle(time, 2000, seed));
    ring(g, cx, cy, R * 1.02, R * 0.12, 0xd01818, 0.15 + (0.35 * beat));
    for (const [x, y, offset] of REGEN_CROSSES) {
      const p = cycle(time, 2200, offset + seed);
      const alpha = fadeInOut(p, 0.2);
      const size = 0.12 * R * (1 - (0.4 * p));
      const px = cx + (x * R);
      const py = cy - (y * R) + (0.67 * R * p);
      stroke(g, [[px - size, py - size], [px + size, py + size]], 0.07 * R, 0xff2a2a, alpha, round);
      stroke(g, [[px + size, py - size], [px - size, py + size]], 0.07 * R, 0xff2a2a, alpha, round);
    }
  },
  unconscious(g, { cx, cy, R, time, seed }) {
    const p = cycle(time, 3200, seed);
    ring(g, cx, cy, R * (1 + (0.4 * p)), R * 0.06, 0x7fb0ff, 0.55 * (1 - p));
    ring(g, cx, cy, R * 0.98, R * 0.1, 0x10141e, 0.35);
  },
  prone(g, { cx, cy, R, time, seed }) {
    for (const [x, offset] of PRONE_DUST) {
      const p = cycle(time, 2400, offset + seed);
      for (let layer = 0; layer < 3; layer += 1) {
        g.beginFill(0xd2c6b2, 0.22 * (1 - p));
        g.drawCircle(cx + (x * R) + (x * 0.3 * R * p), cy + (0.9 * R) - (0.15 * R * p), R * (0.12 + (0.22 * p)) * (1 - (layer / 3)));
        g.endFill();
      }
    }
  },
  restrain(g, { cx, cy, R, time, seed }) {
    const shake = struggle(time, seed);
    const d = 0.78 * R;
    drawChain(g, cx - d, cy - d, cx + d, cy + d, R, shake);
    drawChain(g, cx + d, cy - d, cx - d, cy + d, R, -shake);
  },
  paralysis(g, { cx, cy, R, time, seed }) {
    ring(g, cx, cy, R, R * 0.08, 0x2a90ff, 0.35);
    for (const offset of [0, 1 / 3, 2 / 3]) {
      const p = cycle(time, 1500, offset + seed);
      ring(g, cx, cy, R * (1.45 - (0.43 * p)), R * 0.05, 0x2a90ff, 0.85 * Math.sin(Math.PI * p));
    }
  },
  fly(g, { cx, cy, R, time, seed }) {
    const lift = flyLift(time, seed);
    groundShadow(g, cx, cy, R, lift);
    const flap = Math.sin(cycle(time, 650, seed) * TAU);
    const y = cy - (0.15 * R) - (lift * 2 * R);
    drawWing(g, cx + (0.92 * R), y, 1, flap, R);
    drawWing(g, cx - (0.92 * R), y, -1, flap, R);
  },
  hover(g, { cx, cy, R, time, seed, kinds, round }) {
    if (kinds?.includes("fly")) return;
    const lift = hoverLift(time, seed);
    groundShadow(g, cx, cy, R, lift);
    const glowAlpha = 0.18 + (0.14 * wave(cycle(time, 3400, seed)));
    for (let layer = 0; layer < 3; layer += 1) {
      g.beginFill(0xa8e4ff, glowAlpha * (1 - (layer / 3)));
      g.drawEllipse(cx, cy + (1.0 * R), 0.75 * R * (1 - (layer * 0.22)), 0.2 * R * (1 - (layer * 0.22)));
      g.endFill();
    }
    for (const [x, offset] of HOVER_DRIPS) {
      const p = cycle(time, 1300, offset + seed);
      const top = cy + (0.98 * R) + (0.22 * R * p);
      polyline(g, [[cx + (x * R), top], [cx + (x * R), top + (0.16 * R)]], 0.05 * R, 0xe0f4ff, 0.85 * fadeInOut(p, 0.2), round);
    }
  },
  burrow(g, { cx, cy, R, time, seed }) {
    ring(g, cx, cy, R, R * 0.18, 0x6b4a2a, 0.9);
    ring(g, cx, cy, R * 0.9, R * 0.05, 0x22140a, 0.7);
    for (let index = 0; index < 6; index += 1) {
      const p = cycle(time, 1500, (index / 6) + seed);
      const theta = (TAU * index) / 6 + (seed * TAU);
      const out = R * (0.98 + (0.3 * p));
      const x = cx + (Math.cos(theta) * out);
      const y = cy + (Math.sin(theta) * out) - (0.28 * R * Math.sin(Math.PI * p));
      const alpha = p > 0.8 ? (1 - p) / 0.2 : 1;
      g.lineStyle({ width: Math.max(1, 0.02 * R), color: 0x1e120a, alpha: 0.8 * alpha });
      g.beginFill(0x9a6a3c, alpha);
      g.drawCircle(x, y, 0.08 * R);
      g.endFill();
      g.lineStyle(0);
    }
  },
  blind(g, { cx, cy, R, time, seed }) {
    const t = cycle(time, 1800, seed) * TAU;
    const top = [];
    const bottom = [];
    for (let step = 0; step <= 20; step += 1) {
      const x = -1 + (step / 10);
      const y = cy - (0.42 * R) + (0.03 * R * Math.sin((x * 3) + t));
      top.push(cx + (x * R), y);
      bottom.unshift(cx + (x * R), y + (0.28 * R));
    }
    const band = [...top, ...bottom];
    fill(g, band, 0x161616, 0.9);
    outline(g, band, Math.max(1, 0.025 * R), 0x3c3c3c, 0.9);
    // The knot on the side and its two tails in the wind.
    const kx = cx + (0.96 * R);
    const ky = cy - (0.28 * R);
    for (const [spread, length] of [[0.35, 0.42], [0.85, 0.36]]) {
      const angle = spread + (0.18 * Math.sin(t + spread * 3));
      const ex = kx + (Math.cos(angle) * length * R);
      const ey = ky + (Math.sin(angle) * length * R);
      const nx = -Math.sin(angle) * 0.06 * R;
      const ny = Math.cos(angle) * 0.06 * R;
      fill(g, [kx + nx, ky + ny, ex + (nx * 0.4), ey + (ny * 0.4), ex - (nx * 0.4), ey - (ny * 0.4), kx - nx, ky - ny], 0x161616, 0.9);
    }
    g.beginFill(0x161616, 0.95);
    g.drawCircle(kx, ky, 0.09 * R);
    g.endFill();
  },
  deaf(g, { cx, cy, R, time, seed }) {
    const y = cy - (0.15 * R);
    for (const side of [1, -1]) {
      const middle = side > 0 ? 0 : Math.PI;
      for (const offset of [0, 1 / 3, 2 / 3]) {
        const p = cycle(time, 1500, offset + seed);
        const radius = R * (1.75 - (0.6 * p));
        g.lineStyle({ width: 0.055 * R, color: 0x2a90ff, alpha: 0.9 * Math.sin(Math.PI * p) * (1 - (0.5 * p)) });
        g.moveTo(cx + (Math.cos(middle - 0.5) * radius), y + (Math.sin(middle - 0.5) * radius));
        g.arc(cx, y, radius, middle - 0.5, middle + 0.5);
        g.lineStyle(0);
      }
      // The barrier the sound does not cross.
      g.lineStyle({ width: 0.075 * R, color: 0x0a5ad0, alpha: 0.9 });
      g.moveTo(cx + (Math.cos(middle - 0.4) * 1.08 * R), y + (Math.sin(middle - 0.4) * 1.08 * R));
      g.arc(cx, y, 1.08 * R, middle - 0.4, middle + 0.4);
      g.lineStyle(0);
    }
  },
  silence(g, { cx, cy, R, time, seed, round }) {
    const p = cycle(time, 2400, seed);
    const pop = p < 0.12 ? easeOut(p / 0.12) * (1 + (0.15 * Math.sin(Math.PI * (p / 0.12)))) : 1;
    const alpha = p > 0.85 ? (1 - p) / 0.15 : 1;
    const size = 0.3 * R * pop;
    const bx = cx + (0.72 * R);
    const by = cy - (0.8 * R);
    if (!(size > 0)) return;
    fill(g, [bx - (0.45 * size), by + (0.6 * size), bx - (1.05 * size), by + (1.2 * size), bx - (0.05 * size), by + (0.75 * size)], 0xe6d23a, alpha);
    g.lineStyle({ width: Math.max(1, 0.03 * R), color: 0x1a1a1a, alpha });
    g.beginFill(0xe6d23a, alpha);
    g.drawEllipse(bx, by, 1.15 * size, 0.9 * size);
    g.endFill();
    g.lineStyle(0);
    const x = 0.42 * size;
    polyline(g, [[bx - x, by - x], [bx + x, by + x]], 0.09 * R * pop, 0x1a1a1a, alpha, round);
    polyline(g, [[bx + x, by - x], [bx - x, by + x]], 0.09 * R * pop, 0x1a1a1a, alpha, round);
  },
  disease(g, { cx, cy, R, time, seed, round }) {
    const p = cycle(time, 1700, seed);
    const head = -1 + (2 * Math.min(1, p / 0.75));
    const alpha = p > 0.75 ? 1 - ((p - 0.75) / 0.25) : 1;
    const base = cy + (0.5 * R);
    const points = [];
    for (let index = 0; index < HEARTBEAT.length; index += 1) {
      const [x, y] = HEARTBEAT[index];
      if (x <= head) {
        points.push([cx + (x * R), base - (y * 0.6 * R)]);
        continue;
      }
      const [px, py] = HEARTBEAT[index - 1];
      const t = (head - px) / (x - px);
      points.push([cx + (head * R), base - ((py + ((y - py) * t)) * 0.6 * R)]);
      break;
    }
    stroke(g, points, 0.055 * R, 0xff2a2a, alpha, round);
    const [hx, hy] = points.at(-1);
    g.beginFill(0xffe0e0, alpha);
    g.drawCircle(hx, hy, 0.05 * R);
    g.endFill();
  },
  curse(g, { cx, cy, R, time, seed }) {
    const pulse = 0.6 + (0.4 * wave(cycle(time, 2600, seed)));
    const turn = cycle(time, 12000, seed) * TAU;
    const radius = 1.1 * R;
    ring(g, cx, cy, radius, R * 0.18, 0x9010e0, 0.2 * pulse);
    ring(g, cx, cy, radius, R * 0.05, 0xd050ff, 0.9 * pulse);
    const corners = [0, 2, 4, 1, 3, 0].map(index => {
      const theta = turn - (Math.PI / 2) + ((TAU * index) / 5);
      return [cx + (Math.cos(theta) * radius), cy + (Math.sin(theta) * radius)];
    });
    polyline(g, corners, 0.035 * R, 0xc040ff, 0.55 * pulse);
  },
  upgrade(g, { cx, cy, R, time, seed, round }) {
    for (const [side, offset] of [[-0.66, 0], [0.66, 0.25], [-0.66, 0.5], [0.66, 0.75]]) {
      const p = cycle(time, 1600, offset + seed);
      const y = cy + ((0.6 - (1.45 * p)) * R);
      const alpha = fadeInOut(p, 0.2);
      chevron(g, cx + (side * R), y, 0.34 * R, -1, 0.075 * R, 0x2aff4a, alpha, round);
      chevron(g, cx + (side * R), y + (0.17 * R), 0.34 * R, -1, 0.075 * R, 0x2aff4a, alpha, round);
    }
  },
  downgrade(g, { cx, cy, R, time, seed, round }) {
    for (const [side, offset] of [[-0.66, 0], [0.66, 0.25], [-0.66, 0.5], [0.66, 0.75]]) {
      const p = cycle(time, 1600, offset + seed);
      const y = cy + ((-0.85 + (1.45 * p)) * R);
      const alpha = fadeInOut(p, 0.2);
      chevron(g, cx + (side * R), y, 0.34 * R, 1, 0.075 * R, 0xff2a2a, alpha, round);
      chevron(g, cx + (side * R), y - (0.17 * R), 0.34 * R, 1, 0.075 * R, 0xff2a2a, alpha, round);
    }
  },
  invisible(g, { cx, cy, R, time, seed }) {
    const turn = cycle(time, 8000, seed) * TAU;
    const shine = 0.5 + (0.35 * wave(cycle(time, 2000, seed)));
    for (let index = 0; index < 28; index += 1) {
      const theta = turn + ((TAU * index) / 28);
      g.beginFill(0xffffff, shine);
      g.drawCircle(cx + (Math.cos(theta) * 1.04 * R), cy + (Math.sin(theta) * 1.04 * R), 0.035 * R);
      g.endFill();
    }
  },
  target(g, { cx, cy, R, time, seed, round }) {
    const p = cycle(time, 2600, seed);
    const lock = easeOut(p / 0.35);
    const radius = R * (1.55 - (0.45 * lock));
    const turn = (1 - lock) * 0.9;
    const alpha = p > 0.9 ? (1 - p) / 0.1 : Math.min(1, p / 0.08);
    ring(g, cx, cy, radius, R * 0.1, 0x000000, 0.45 * alpha);
    ring(g, cx, cy, radius, R * 0.05, 0xff3010, alpha);
    for (let index = 0; index < 4; index += 1) {
      const theta = turn + ((Math.PI / 2) * index);
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      stroke(g, [[cx + (c * radius * 0.72), cy + (sn * radius * 0.72)], [cx + (c * radius * 1.22), cy + (sn * radius * 1.22)]], 0.05 * R, 0xff3010, alpha, round);
    }
    ring(g, cx, cy, R * 0.16, R * 0.035, 0xff3010, 0.7 * alpha);
  },
  eye(g, { cx, cy, R, time, seed }) {
    const turn = cycle(time, 10000, seed) * TAU;
    const pulse = 0.6 + (0.4 * wave(cycle(time, 2200, seed)));
    const path = [];
    for (let index = 0; index < 80; index += 1) {
      const theta = (TAU * index) / 80;
      const radius = R * (1.1 + (0.05 * Math.sin((theta * 10) + turn)));
      path.push(cx + (Math.cos(theta + turn) * radius), cy + (Math.sin(theta + turn) * radius));
    }
    outline(g, path, 0.14 * R, 0x00ff99, 0.2 * pulse);
    outline(g, path, 0.045 * R, 0x00ff99, 0.9 * pulse);
  },
  bless(g, { cx, cy, R, time, seed }) {
    const bob = wave(cycle(time, 2200, seed));
    const hy = cy - (1.02 * R) - (0.05 * R * bob);
    g.lineStyle({ width: 0.17 * R, color: 0xffd84a, alpha: 0.25 });
    g.drawEllipse(cx, hy, 0.4 * R, 0.12 * R);
    g.lineStyle({ width: 0.065 * R, color: 0xffe680, alpha: 0.95 });
    g.drawEllipse(cx, hy, 0.4 * R, 0.12 * R);
    g.lineStyle(0);
    for (const [x, offset] of SPARKLES) {
      const p = cycle(time, 2600, offset + seed);
      const twinkle = wave(cycle(time, 500, offset * 3));
      polygon(g, cx + (x * R), cy + ((-0.7 + (1.5 * p)) * R), 0.11 * R * (0.5 + (0.5 * twinkle)), 0, 4, 0.3, 0xffe680, fadeInOut(p, 0.2));
    }
  },
  support(g, { cx, cy, R, time, seed }) {
    const beat = wave(cycle(time, 1800, seed));
    ring(g, cx, cy, R * 1.06, R * 0.1, 0xffe600, 0.18 + (0.25 * beat));
    const size = 0.21 * R * (1 + (0.12 * beat));
    const angle = -Math.PI / 2 + (0.3 * Math.sin(cycle(time, 3600, seed) * TAU));
    const sx = cx + (0.8 * R);
    const sy = cy - (0.8 * R);
    polygon(g, sx, sy, size * 1.25, angle, 5, 0.45, 0x000000, 0.5);
    polygon(g, sx, sy, size, angle, 5, 0.45, 0xffe600, 1);
  },
  hide(g, { cx, cy, R }) {
    // A low wall of bricks in front of the token, its two rows offset by half a brick.
    const top = cy + (0.36 * R);
    const height = 0.31 * R;
    const brick = 0.5 * R;
    const gap = 0.035 * R;
    g.beginFill(0x2a1a12, 0.95);
    g.drawRect(cx - R, top, 2 * R, 2 * height);
    g.endFill();
    const shades = [0xc4501c, 0xb04416, 0xd25a22];
    for (let row = 0; row < 2; row += 1) {
      const y = top + (row * height);
      for (let index = -1; index < 5; index += 1) {
        const left = Math.max(cx - R, cx - R + (index * brick) - (row * brick / 2));
        const right = Math.min(cx + R, cx - R + ((index + 1) * brick) - (row * brick / 2));
        if (right - left <= gap * 2) continue;
        g.beginFill(shades[(index + (row * 2) + 3) % 3], 1);
        g.drawRect(left + gap, y + gap, right - left - (2 * gap), height - (2 * gap));
        g.endFill();
      }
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
      const frame = { cx: w / 2, cy: h / 2, R: Math.min(w, h) / 2, time, seed: entry.seed, round, kinds: entry.kinds };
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

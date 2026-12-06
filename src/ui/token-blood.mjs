// Blood on the battle map, seen from above.
// - A blow throws drops away from the attacker, in a fan (a few fly back), or all around when the
//   attacker is unknown. In the air a drop leaves a short streak; on the ground it becomes a stain.
// - Stains have the shape of real blood stains: round for a slow drop, longer with a pointed tail and
//   a few small droplets beyond it for a fast one, always pointing the way the drop flew.
// - Stains stay on the ground, under the tokens, and darken as they dry: until the end of the combat,
//   or about half a minute out of combat. A fatal blow also leaves a pool that spreads under the token.
// - A wounded token keeps some blood on itself, more as its PV go down, gone once healed.
// Every client draws the same blood: the random numbers come from a seed shared by all of them.

export const BLOOD_COLORS = Object.freeze([0x5c0000, 0x7a0505, 0x960b0b, 0xb01414]);
const WOUND_COLORS = [0x4f0000, 0x6b0303, 0x850909];
const DRY_MS = 25000;
const DRY_TINT = 0x6a4646;
const LOOSE_STAIN_MS = 30000;
const FADE_MS = 4000;
const COMBAT_END_FADE_MS = 2000;
const POOL_GROW_MS = 1400;
// Between the drawings (600) and the tokens (700) of Foundry's primary canvas group.
const FLOOR_SORT_LAYER = 650;
export const WOUND_STAIN_MAX = 8;

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function mix(from, to, amount) {
  const t = clamp01(amount);
  const channel = shift => {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    return Math.round(a + ((b - a) * t)) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

// A small seeded random generator (mulberry32): the same seed gives the same numbers everywhere.
export function createSeededRandom(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(...parts) {
  let hash = 0x811c9dc5;
  for (const char of parts.map(part => String(part ?? "")).join("|")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function resolveBloodDropCount(intensity, { fatal = false } = {}) {
  const level = Number(intensity);
  if (!Number.isFinite(level) || level <= 0) return 0;
  const count = Math.round(4 + (20 * Math.min(1, level)));
  return fatal ? Math.round(count * 1.6) : count;
}

/**
 * The shape of a stain, in its own frame: x points the way the drop flew. "stretch" 1 is a round
 * stain; above 1 the stain gets longer, with a pointed tail and droplets beyond it. Returns the
 * outline points (rotated by "angle") and the droplets around it.
 */
export function buildSplatShape({ radius = 3, angle = 0, stretch = 1, random = Math.random, jag = 0.18 } = {}) {
  const size = Math.max(0.5, Number(radius) || 0);
  const long = Math.max(1, Math.min(2.6, Number(stretch) || 1));
  const tail = long > 1.15 ? 0.5 + ((long - 1) * 0.9) : 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotate = (x, y) => [(x * cos) - (y * sin), (x * sin) + (y * cos)];
  const sides = 12;
  const points = [];
  for (let index = 0; index < sides; index += 1) {
    const theta = (index / sides) * Math.PI * 2;
    const rough = 1 + (jag * ((random() * 2) - 1));
    let x = Math.cos(theta) * size * long * rough;
    let y = Math.sin(theta) * size * rough;
    if (tail) {
      // The front narrows into a point, the back stays round.
      const front = Math.max(0, Math.cos(theta));
      x += front ** 3 * size * long * tail;
      y *= 1 - (front ** 2 * 0.45);
    }
    points.push(...rotate(x, y));
  }
  const satellites = [];
  const extra = Math.min(3, Math.floor((random() * 2) + ((long - 1) * 2.2)));
  for (let index = 0; index < extra; index += 1) {
    const reach = size * long * (1.6 + (random() * 1.3)) + (size * long * tail);
    const side = ((random() * 2) - 1) * size * 0.7;
    const [x, y] = rotate(reach, side);
    satellites.push({ x, y, r: size * (0.18 + (random() * 0.22)) });
  }
  return { points, satellites };
}

/**
 * Drops thrown by a blow, in token pixels and seconds. With a direction (radians, the way the blow
 * pushes), most drops fly in a fan that way and a few fly back; without one they go all around.
 */
export function buildBloodDrops(count, {
  width = 100,
  height = 100,
  intensity = 0.5,
  random = Math.random,
  direction = null
} = {}) {
  const drops = [];
  const size = Math.min(width, height);
  const level = Math.max(0.2, Math.min(1, Number(intensity) || 0));
  const aimed = Number.isFinite(direction);
  const step = (Math.PI * 2) / Math.max(1, count);
  const turn = random() * Math.PI * 2;
  for (let index = 0; index < count; index += 1) {
    const mist = random() < 0.28;
    let angle;
    let distance;
    if (aimed) {
      const pick = random();
      if (pick < 0.65) {
        // The main fan, tighter in its middle.
        angle = direction + (((random() + random()) - 1) * 0.6);
        distance = size * (0.6 + (random() * 0.65)) * (0.75 + (0.45 * level));
      } else if (pick < 0.9) {
        angle = direction + ((random() < 0.5 ? -1 : 1) * (0.6 + (random() * 1.0)));
        distance = size * (0.45 + (random() * 0.35));
      } else {
        // Back spatter: short, towards the attacker.
        angle = direction + Math.PI + (((random() * 2) - 1) * 0.6);
        distance = size * (0.35 + (random() * 0.2));
      }
    } else {
      angle = turn + (index * step) + ((random() - 0.5) * step * 1.6);
      distance = size * (0.42 + (random() * (0.24 + (0.2 * level))));
    }
    if (mist) distance *= 1.15;
    const radius = size * (mist ? 0.01 + (random() * 0.008) : 0.018 + (random() * 0.02));
    // A drop that flies far hits the ground fast and leaves a long stain.
    const stretch = mist ? 1 : 1 + Math.min(1.3, Math.max(0, (distance / size) - 0.4) * 1.4) + (random() * 0.2);
    drops.push({
      x: (width / 2) + ((random() - 0.5) * size * 0.12),
      y: (height / 2) + ((random() - 0.5) * size * 0.12),
      angle,
      distance,
      flight: 0.16 + (random() * 0.18) + (distance / size) * 0.08,
      radius,
      color: BLOOD_COLORS[Math.floor(random() * BLOOD_COLORS.length) % BLOOD_COLORS.length],
      delay: random() * 0.05,
      mist,
      shape: buildSplatShape({ radius: radius * (mist ? 1 : 1.2), angle, stretch, random })
    });
  }
  return drops;
}

// Where a drop is after some time. "lift" (0 to 1) is how high it flies: a drop in the air looks a
// little bigger, as it comes closer to the eye, then lands.
export function bloodDropPosition(drop, seconds) {
  const time = Math.max(0, (Number(seconds) || 0) - (drop.delay || 0));
  const progress = Math.min(1, time / Math.max(0.01, drop.flight));
  const travelled = drop.distance * (1 - ((1 - progress) ** 3));
  return {
    x: drop.x + (Math.cos(drop.angle) * travelled),
    y: drop.y + (Math.sin(drop.angle) * travelled),
    landed: progress >= 1,
    lift: progress >= 1 ? 0 : Math.sin(Math.PI * progress),
    progress
  };
}

// A stain soaked in: a wider, paler edge under a darker heart, so it does not look stuck on.
export function drawSoakedSplat(graphics, x, y, shape, color, alpha = 1, scale = 1, spread = 1.18) {
  drawSplat(graphics, x, y, shape, color, alpha * 0.4, scale * spread);
  drawSplat(graphics, x, y, shape, mix(color, 0x1a0000, 0.25), alpha, scale * 0.9);
}

// A closed outline drawn with curves through the middle of each side: a soft, liquid edge.
export function drawSplat(graphics, x, y, shape, color, alpha = 1, scale = 1) {
  const points = shape?.points || [];
  if (points.length < 6) return;
  const count = points.length / 2;
  const px = index => x + (points[(index % count) * 2] * scale);
  const py = index => y + (points[((index % count) * 2) + 1] * scale);
  graphics.beginFill(color, alpha);
  graphics.moveTo((px(count - 1) + px(0)) / 2, (py(count - 1) + py(0)) / 2);
  for (let index = 0; index < count; index += 1) {
    graphics.quadraticCurveTo(px(index), py(index), (px(index) + px(index + 1)) / 2, (py(index) + py(index + 1)) / 2);
  }
  graphics.closePath?.();
  for (const droplet of shape.satellites || []) {
    graphics.drawCircle(x + (droplet.x * scale), y + (droplet.y * scale), droplet.r * scale);
  }
  graphics.endFill();
}

// Blood kept on a wounded token: none above 85 % of its PV, then more and more, all of it at 0 PV.
export function resolveWoundStainCount(current, max) {
  const value = Number(current);
  const maximum = Number(max);
  if (!Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) return 0;
  const lost = 1 - (Math.max(0, value) / maximum);
  if (lost < 0.15) return 0;
  if (value <= 0) return WOUND_STAIN_MAX;
  return Math.min(WOUND_STAIN_MAX, Math.ceil((lost - 0.1) * WOUND_STAIN_MAX * 1.15));
}

// The same stains for a token every time (seeded by the token): new ones are added as it loses PV.
export function buildWoundStains(seed, width = 100, height = 100) {
  const random = createSeededRandom(seed);
  const size = Math.min(width, height);
  const stains = [];
  for (let index = 0; index < WOUND_STAIN_MAX; index += 1) {
    const radius = size * (0.03 + (random() * 0.045));
    const angle = random() * Math.PI * 2;
    stains.push({
      x: width * (0.22 + (random() * 0.56)),
      y: height * (0.22 + (random() * 0.56)),
      color: WOUND_COLORS[Math.floor(random() * WOUND_COLORS.length) % WOUND_COLORS.length],
      // Mostly round blots, a few with a short tail, with droplets around them.
      shape: buildSplatShape({ radius, angle, stretch: 1 + (random() * 0.4), random, jag: 0.24 })
    });
  }
  return stains;
}

// Colour filter of a drying stain: bright red when fresh, browner after DRY_MS.
export function dryingTint(ageMs) {
  return mix(0xffffff, DRY_TINT, clamp01((Number(ageMs) || 0) / DRY_MS));
}

/**
 * The stains on the ground of the current scene, under the tokens. Each client keeps its own, drawn
 * from the same seeds. A stain made during a combat stays until the combat ends; one made out of
 * combat fades away after about half a minute.
 */
export function createBloodFloor({
  getCanvas = () => globalThis.canvas,
  getPixi = () => globalThis.PIXI,
  now = () => Date.now(),
  maxStains = 300
} = {}) {
  let container = null;
  let stains = [];

  function ensureContainer() {
    const canvas = getCanvas();
    const PIXIClass = getPixi();
    const primary = canvas?.primary;
    if (!primary?.addChild || !PIXIClass?.Container) return null;
    if (container && !container.destroyed && container.parent === primary) return container;
    container = new PIXIClass.Container();
    container.elevation = 0;
    container.sortLayer = FLOOR_SORT_LAYER;
    container.eventMode = "none";
    primary.addChild(container);
    primary.sortDirty = true;
    stains = [];
    return container;
  }

  function removeStain(stain) {
    if (!stain.graphics.destroyed) stain.graphics.destroy?.();
  }

  // sceneX/sceneY: where the stain lies on the scene. "grow": a pool that spreads from small.
  function addStain(sceneX, sceneY, shape, color, { persistent = false, grow = false, alpha = 0.92 } = {}) {
    const PIXIClass = getPixi();
    const layer = ensureContainer();
    if (!layer || !PIXIClass?.Graphics) return null;
    const graphics = new PIXIClass.Graphics();
    // A pool soaks into the ground: a paler edge around it.
    if (grow) drawSoakedSplat(graphics, 0, 0, shape, color, alpha, 1, 1.08);
    else drawSplat(graphics, 0, 0, shape, color, alpha);
    graphics.position.set(sceneX, sceneY);
    if (grow) graphics.scale?.set?.(0.25);
    layer.addChild(graphics);
    const stain = {
      graphics,
      createdAt: now(),
      persistent,
      grow,
      fadeFrom: persistent ? null : LOOSE_STAIN_MS,
      fadeLength: FADE_MS
    };
    stains.push(stain);
    while (stains.length > maxStains) removeStain(stains.shift());
    return stain;
  }

  // Drying, growing pools and fading stains. Returns true while something still changes.
  function tick() {
    const time = now();
    let busy = false;
    const kept = [];
    for (const stain of stains) {
      if (stain.graphics.destroyed) continue;
      const age = time - stain.createdAt;
      if (age < DRY_MS) {
        stain.graphics.tint = dryingTint(age);
        busy = true;
      } else if (stain.graphics.tint !== DRY_TINT) {
        stain.graphics.tint = DRY_TINT;
      }
      if (stain.grow) {
        const grown = clamp01(age / POOL_GROW_MS);
        stain.graphics.scale?.set?.(0.25 + (0.75 * (1 - ((1 - grown) ** 2))));
        if (grown < 1) busy = true;
      }
      if (stain.fadeFrom !== null && age >= stain.fadeFrom) {
        const left = 1 - ((age - stain.fadeFrom) / stain.fadeLength);
        if (left <= 0) {
          removeStain(stain);
          continue;
        }
        stain.graphics.alpha = left;
      }
      if (stain.fadeFrom !== null) busy = true;
      kept.push(stain);
    }
    stains = kept;
    return busy;
  }

  // End of the combat: every stain fades out quickly.
  function fadeAll(fadeMs = COMBAT_END_FADE_MS) {
    const time = now();
    for (const stain of stains) {
      const age = time - stain.createdAt;
      stain.fadeFrom = stain.fadeFrom === null ? age : Math.min(stain.fadeFrom, age);
      stain.fadeLength = fadeMs;
    }
    return stains.length > 0;
  }

  // A new scene: the old stains belong to the old one.
  function reset() {
    for (const stain of stains) removeStain(stain);
    stains = [];
    if (container && !container.destroyed) container.destroy?.({ children: true });
    container = null;
  }

  return {
    addStain,
    tick,
    fadeAll,
    reset,
    get size() {
      return stains.length;
    }
  };
}

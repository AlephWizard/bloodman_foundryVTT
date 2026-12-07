// Token animations on the battle map, in the spirit of the sheet portrait:
// - PV lost: the blow lands with a very short freeze (the token turns fully red and swells), then
//   it is knocked back away from the attacker, squashed on that side, and springs back with a small
//   wobble, while a red flash bursts. Drops of blood fly the way of the blow and land as stains on
//   the ground (src/ui/token-blood.mjs). All of it grows with the damage compared to the PV maximum.
//   The damage number leaps away from the attacker, bounces, trembles for a hard blow, and goes from
//   light red to dark red as the blow gets harder.
// - Fatal blow (PV falling to 0, or the killing blow on a token already at 0): a longer freeze, then
//   the blow plays in slow motion, with a bigger flash, much more blood and a pool spreading under
//   the token.
// - PV regained: soft green glow and a green number. A hit with no damage (all stopped by the
//   armour) shows a silver "0".
// - PV at 0: the character is down, not dead (a second blow kills): the token keeps a little of its
//   colour, a bit transparent, and still breathes. Dead: fully grey, more transparent, no breathing.
// - Under a quarter of its PV, a token that moves leaves a few drops behind it, about one per
//   square of the grid, which stay on the ground like the other stains.
// - Tokens breathe slowly (client setting, can be turned off).
// - PV under a quarter: slow red pulse, shown to the GM and the owners only.
// - Critical roll: a ring spreads around the token, gold for a success, red for a failure.
// - Hovering a chat card highlights the token that sent it.
// - Animated states (src/ui/token-status-fx.mjs): their drawings are ticked here, and what they do to
//   the token itself (colour, tremble, sway, swelling, no breathing) is applied with the breathing.
// - A shot on its way (src/ui/token-shots.mjs): the blow on the target waits for its impact.
// Everything is played locally by each client from the data changes, and the token is handed back
// to Foundry at the end (it restores tint, alpha, scale and position itself). The only message sent
// is where a blow comes from, just before the damage, so every client pushes the token the same way.

import {
  BLOOD_COLORS,
  bloodDropPosition,
  buildBloodDrops,
  buildSplatShape,
  createBloodFloor,
  createSeededRandom,
  drawSplat,
  hashSeed,
  resolveBloodDropCount
} from "./token-blood.mjs";

export { bloodDropPosition, buildBloodDrops, resolveBloodDropCount } from "./token-blood.mjs";

const HIT_MS = 600;
const BURST_MS = 340;
const FATAL_BURST_MS = 520;
const BLOOD_FLIGHT_MS = 1000;
const HEAL_MS = 900;
const DOWN_MS = 1100;
const RING_MS = 900;
const NUMBER_MS = 1300;
const DAMAGE_NUMBER_MS = 1500;
const HIT_HINT_MS = 4000;
const DEAD_AFTER_BLOW_MS = 1500;
// A blow never waits longer than this for a shot to land.
const SHOT_WAIT_MAX_MS = 2000;
// Trail of a badly wounded token: one drop per square, a new move after a short pause, and a jump
// of several squares in one frame is a teleport (no drops).
const TRAIL_PV_RATIO = 0.25;
const TRAIL_SPACING = 1;
const TRAIL_JUMP = 4;
const TRAIL_PAUSE_MS = 400;
const LOW_PV_PERIOD_MS = 1400;
const BREATH_PERIOD_MS = 3800;
const BREATH_AMPLITUDE = 0.014;
const HIT_TINT = 0xff4a4a;
const ZERO_DAMAGE_FILL = 0xc9ced6;
const HEAL_TINT = 0x7dffa0;
const LOW_TINT = 0xff6060;
const DOWN_ALPHA = 0.8;
const DOWN_SATURATION = -0.65;
const DEAD_ALPHA = 0.55;
const FILTER_FLAG = "__bloodmanZeroPvFilter";
const BASE_SCALE = "__bloodmanBaseScale";

export function mixColor(from, to, amount) {
  const t = Math.max(0, Math.min(1, Number(amount) || 0));
  const channel = shift => {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    return Math.round(a + ((b - a) * t)) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export function resolvePvFeedback(previous, next) {
  const before = Number(previous);
  const after = Number(next);
  if (!Number.isFinite(before) || !Number.isFinite(after) || before === after) return null;
  if (after <= 0 && before > 0) return "down";
  return after < before ? "hit" : "heal";
}

// How hard a blow feels, from 0.2 (a scratch) to 1 (half the PV maximum or more). Without a PV
// maximum, 10 damage count as a full blow.
export function resolveHitIntensity(damage, pvMax) {
  const amount = Number(damage);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const maximum = Number(pvMax);
  const ratio = Number.isFinite(maximum) && maximum > 0 ? amount / maximum : amount / 20;
  return Math.max(0.2, Math.min(1, 0.2 + (ratio * 1.6)));
}

// Length of a blow: the freeze at the impact, then the knock back. Both grow with the intensity.
// A fatal blow freezes longer and then plays in slow motion.
export function resolveHitTiming(kind, intensity = 0.35) {
  const level = Math.max(0, Math.min(1, Number(intensity) || 0));
  if (kind === "down") {
    const holdMs = 220;
    return { holdMs, duration: Math.round(DOWN_MS * 1.4) + holdMs };
  }
  const holdMs = Math.round(40 + (80 * level));
  return { holdMs, duration: Math.round(HIT_MS * (0.85 + (0.55 * level))) + holdMs };
}

// How far the token is pushed, 0 to 1, along the blow (u: 0 to 1, after the freeze): out fast,
// then back like a spring, a little past its place, and still.
export function knockbackEnvelope(u) {
  const time = Number(u);
  if (!Number.isFinite(time) || time <= 0) return 0;
  if (time < 0.12) return 1 - ((1 - (time / 0.12)) ** 2);
  const rest = Math.min(1, (time - 0.12) / 0.88);
  return Math.exp(-4.5 * rest) * Math.cos(rest * Math.PI * 2.5);
}

// Slow motion of a fatal blow: its first part runs at half speed, then it catches up.
export function slowMotionTime(u) {
  const time = Math.max(0, Math.min(1, Number(u) || 0));
  return time < 0.4 ? time * 0.5 : 0.2 + ((time - 0.4) * (0.8 / 0.6));
}

// Damage number colour: light red for a scratch, dark red for a terrible blow.
export function resolveDamageNumberColor(intensity) {
  return mixColor(0xff8a7a, 0xb0000e, (Math.max(0.2, Math.min(1, Number(intensity) || 0)) - 0.2) / 0.8);
}

// Path of a damage number, in token sizes from its start: it leaps away from the attacker (or
// straight up), falls back, bounces once, then rises slowly while it fades.
export function damageNumberPath(t, direction = null) {
  const p = Math.max(0, Math.min(1, Number(t) || 0));
  const aimed = Number.isFinite(direction);
  const dx = aimed ? Math.cos(direction) : 0;
  const dy = aimed ? Math.sin(direction) : 0;
  const out = 1 - ((1 - Math.min(1, p / 0.45)) ** 3);
  let height;
  if (p < 0.22) height = 1 - ((1 - (p / 0.22)) ** 2);
  else if (p < 0.42) height = 1 - (0.55 * (((p - 0.22) / 0.2) ** 2));
  else if (p < 0.56) height = 0.45 + (0.14 * Math.sin(Math.PI * ((p - 0.42) / 0.14)));
  else height = 0.45 + (0.25 * ((p - 0.56) / 0.44));
  return {
    x: dx * 0.3 * out,
    y: (dy * 0.18 * out) - (0.42 * height),
    alpha: p < 0.68 ? 1 : 1 - ((p - 0.68) / 0.32)
  };
}

export function isLowPv(current, max) {
  const value = Number(current);
  const maximum = Number(max);
  return Number.isFinite(value) && Number.isFinite(maximum) && maximum > 0 && value > 0 && value / maximum <= 0.25;
}

// Two beats then a rest, like the gauge of the sheet: 0..1 for a position 0..1 in the period.
export function heartbeatIntensity(phase) {
  const p = ((Number(phase) % 1) + 1) % 1;
  const beat = (center, width) => Math.max(0, 1 - Math.abs(p - center) / width);
  return Math.max(beat(0.12, 0.1), beat(0.3, 0.1) * 0.7);
}

// Breathing scale factor of a token: a slow sine, shifted per token so they do not move together.
export function breathFactor(now, seed = 0) {
  const phase = ((Number(now) || 0) / BREATH_PERIOD_MS) + (Number(seed) || 0);
  return 1 + (Math.sin(phase * Math.PI * 2) * BREATH_AMPLITUDE);
}

export function readCriticalKind(message) {
  const flavor = String(message?.flavor || "");
  if (flavor.includes("bm-char-roll-title--crit-success")) return "success";
  if (flavor.includes("bm-char-roll-title--crit-failure")) return "failure";
  return null;
}

function seedFromId(id) {
  let hash = 0;
  for (const char of String(id || "")) hash = ((hash * 31) + char.charCodeAt(0)) % 997;
  return hash / 997;
}

export function createTokenFeedbackController({
  getCanvas = () => globalThis.canvas,
  getGame = () => globalThis.game,
  getPixi = () => globalThis.PIXI,
  isBreathingEnabled = () => true,
  isBloodEnabled = () => true,
  getDeadStatusIds = () => ["dead"],
  statusFx = null,
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  const pvCache = new Map();
  const deadCache = new Map();
  const lastBlowAt = new Map();
  const hitHints = new Map();
  const transient = new Map();
  const overlays = new Set();
  const highlights = new Map();
  const floor = createBloodFloor({ getCanvas, getPixi });
  const trails = new Map();
  const shotLandings = new Map();
  let floorBusy = false;
  let pulsing = new Set();
  let breathing = new Set();
  let posed = new Set();
  let tickerCallback = null;

  const tokenKey = token => String(token?.document?.uuid || token?.id || "");
  const readPv = token => token?.actor?.system?.resources?.pv || null;
  const isDead = token => {
    const statuses = token?.actor?.statuses;
    if (!statuses || typeof statuses.has !== "function") return false;
    const ids = Array.from(getDeadStatusIds() || []).map(id => String(id || "").toLowerCase()).filter(Boolean);
    return Array.from(statuses).some(status => ids.includes(String(status || "").toLowerCase()));
  };
  const canBreathe = token => Boolean(readPv(token)) && !isDead(token);
  const tokenSize = token => Math.min(token?.w || 100, token?.h || 100);
  const tokenCenter = token => ({
    x: Number(token?.center?.x ?? ((token?.x || 0) + ((token?.w || 100) / 2))),
    y: Number(token?.center?.y ?? ((token?.y || 0) + ((token?.h || 100) / 2)))
  });

  function getTicker() {
    return globalThis.foundry?.canvas?.animation?.CanvasAnimation?.ticker || getCanvas()?.app?.ticker || null;
  }

  function placeables() {
    return getCanvas()?.tokens?.placeables || [];
  }

  function canSeeLowPv(token) {
    const user = getGame()?.user;
    return Boolean(user?.isGM || token?.actor?.isOwner);
  }

  // A combat running on the scene shown: its stains stay on the ground until it ends.
  function isCombatRunning() {
    const combat = getGame()?.combat;
    if (!combat?.started) return false;
    const sceneId = combat.scene?.id ?? combat.scene;
    return !sceneId || sceneId === getCanvas()?.scene?.id;
  }

  // Foundry puts tint, alpha, scale and position back from the token data.
  function handBack(token) {
    if (!token || token.destroyed) return;
    token.renderFlags?.set?.({ refreshMesh: true, refreshPosition: true, refreshRotation: true, refreshState: true });
  }

  // "finish" runs once when the drawing ends, even if frames were skipped.
  function addOverlay(token, graphics, update, duration, kind = "", finish = null) {
    token.addChild(graphics);
    overlays.add({ token, kind, graphics, update, duration, finish, startedAt: Date.now() });
    startTicker();
  }

  // Numbers started at the same moment on a token (a reroll gives back PV and shows its "0") are
  // stacked under each other instead of being drawn on top of each other.
  function countRecentNumbers(token) {
    const now = Date.now();
    let count = 0;
    for (const overlay of overlays) {
      if (overlay.token === token && overlay.kind === "number" && now - overlay.startedAt < NUMBER_MS * 0.5) count += 1;
    }
    return count;
  }

  // Where a blow comes from: the attacker announced just before the damage, or else the token
  // whose turn it is in the combat. Returns the angle the blow pushes, or null.
  function resolveHitDirection(token) {
    const key = tokenKey(token);
    const center = tokenCenter(token);
    let source = null;
    const hint = hitHints.get(key);
    if (hint && Date.now() - hint.at < HIT_HINT_MS) source = hint;
    hitHints.delete(key);
    if (!source && isCombatRunning()) {
      const tokenId = getGame()?.combat?.combatant?.tokenId;
      const attacker = tokenId ? getCanvas()?.tokens?.get?.(tokenId) : null;
      if (attacker && attacker !== token && tokenKey(attacker) !== key) source = tokenCenter(attacker);
    }
    if (!source) return null;
    const dx = center.x - Number(source.x);
    const dy = center.y - Number(source.y);
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1) return null;
    return Math.atan2(dy, dx);
  }

  function gridSize() {
    const canvas = getCanvas();
    return Number(canvas?.grid?.size) || Number(canvas?.dimensions?.size) || 100;
  }

  function bleedsWhenMoving(token) {
    if (!isBloodEnabled() || token?.document?.hidden) return false;
    const pv = readPv(token);
    const current = Number(pv?.current);
    const max = Number(pv?.max);
    return Number.isFinite(current) && Number.isFinite(max) && max > 0 && current / max <= TRAIL_PV_RATIO;
  }

  // One drop of the trail, a little to the side of the path. Its shape comes from its place, so
  // every client draws the same drop.
  function dropTrail(token, x, y, angle, grid) {
    const random = createSeededRandom(hashSeed("trail", tokenKey(token), Math.round(x / 4), Math.round(y / 4)));
    const side = (random() - 0.5) * grid * 0.3;
    const radius = grid * (0.03 + (random() * 0.02));
    const shape = buildSplatShape({ radius, angle, stretch: 1.1 + (random() * 0.5), random });
    const color = BLOOD_COLORS[Math.floor(random() * BLOOD_COLORS.length) % BLOOD_COLORS.length];
    const placed = floor.addStain(x - (Math.sin(angle) * side), y + (Math.cos(angle) * side), shape, color, {
      persistent: isCombatRunning(),
      alpha: 0.85
    });
    if (placed) {
      floorBusy = true;
      startTicker();
    }
  }

  // Follows a token along its way (Foundry moves it frame by frame) and drops blood at each square.
  function trackTrail(token) {
    if (!token || token.isPreview || token.destroyed) return;
    const key = tokenKey(token);
    if (!key) return;
    const center = tokenCenter(token);
    const time = Date.now();
    const grid = gridSize();
    const spacing = grid * TRAIL_SPACING;
    const last = trails.get(key);
    if (!last) {
      trails.set(key, { x: center.x, y: center.y, since: spacing / 2, at: time });
      return;
    }
    const dx = center.x - last.x;
    const dy = center.y - last.y;
    const step = Math.hypot(dx, dy);
    if (!(step >= 0.5)) return;
    // After a pause, a new move: its first drop half a square from the start, on every client.
    const since = time - last.at > TRAIL_PAUSE_MS ? spacing / 2 : last.since;
    const next = { x: center.x, y: center.y, since, at: time };
    trails.set(key, next);
    if (step > grid * TRAIL_JUMP || !bleedsWhenMoving(token)) {
      next.since = spacing / 2;
      return;
    }
    const angle = Math.atan2(dy, dx);
    let along = spacing - since;
    while (along <= step) {
      dropTrail(token, last.x + ((dx / step) * along), last.y + ((dy / step) * along), angle, grid);
      along += spacing;
    }
    next.since = step - (along - spacing);
  }

  function tick() {
    const now = Date.now();
    const reduced = prefersReducedMotion();
    const touched = new Set();
    for (const [token, effect] of transient) {
      if (!token?.mesh || token.destroyed) {
        transient.delete(token);
        continue;
      }
      const t = (now - effect.startedAt) / effect.duration;
      if (t >= 1) {
        transient.delete(token);
        if (effect.baseX !== undefined) token.mesh.x = effect.baseX;
        if (effect.baseY !== undefined) token.mesh.y = effect.baseY;
        if (effect.baseScale) token.mesh.scale.set(effect.baseScale.x, effect.baseScale.y);
        handBack(token);
        continue;
      }
      touched.add(token);
      if (effect.kind === "hit" || effect.kind === "down") {
        const elapsed = now - effect.startedAt;
        const level = effect.intensity;
        const hold = effect.holdMs || 0;
        const swell = 1 + (0.08 * level);
        if (elapsed < hold) {
          // Freeze at the impact: the token is jolted the way of the blow, swells a little, turns
          // fully red and holds still.
          token.mesh.tint = HIT_TINT;
          token.mesh.x = effect.baseX + (effect.dirX * effect.jolt);
          token.mesh.y = effect.baseY + (effect.dirY * effect.jolt);
          if (effect.baseScale) token.mesh.scale.set(effect.baseScale.x * swell, effect.baseScale.y * swell);
          continue;
        }
        const real = Math.min(1, (elapsed - hold) / Math.max(1, effect.duration - hold));
        const after = effect.fatal ? slowMotionTime(real) : real;
        const strength = after < 0.1 ? 1 : 1 - ((after - 0.1) / 0.9);
        token.mesh.tint = mixColor(0xffffff, HIT_TINT, strength * (0.7 + (0.25 * level)));
        // Knocked back the way of the blow, then springs back; a small tremble across it.
        const envelope = knockbackEnvelope(after);
        const push = envelope * effect.knock;
        const trembleSize = tokenSize(token) * (0.012 + (0.025 * level)) * Math.max(0, 1 - (after / 0.6));
        const tremble = Math.sin(after * Math.PI * 14) * trembleSize;
        const offsetX = (effect.dirX * push) - (effect.dirY * tremble);
        const offsetY = (effect.dirY * push) + (effect.dirX * tremble);
        token.mesh.x = effect.baseX + offsetX;
        token.mesh.y = effect.baseY + offsetY;
        if (effect.baseScale) {
          // Squashed on the side of the blow, a little wider across, while it is pushed.
          const back = 1 + ((swell - 1) * Math.max(0, 1 - (after / 0.25)));
          const squash = 0.14 * level * Math.max(0, envelope);
          const ax = Math.abs(effect.dirX);
          const ay = Math.abs(effect.dirY);
          const sx = back * (1 - (squash * ax) + (0.6 * squash * ay));
          const sy = back * (1 - (squash * ay) + (0.6 * squash * ax));
          token.mesh.scale.set(effect.baseScale.x * sx, effect.baseScale.y * sy);
        }
        if (effect.kind === "down") {
          // The token fades a little towards its "down" state.
          const fade = Math.max(0, (t - 0.25) / 0.75);
          token.mesh.alpha = Math.max(DOWN_ALPHA, effect.baseAlpha * (1 - fade) + (DOWN_ALPHA * fade));
        }
      } else if (effect.kind === "heal") {
        token.mesh.tint = mixColor(0xffffff, HEAL_TINT, Math.sin(t * Math.PI) * 0.7);
      }
    }

    const lowTokens = reduced ? [] : placeables().filter(token => {
      const pv = readPv(token);
      return token?.visible && token?.mesh && canSeeLowPv(token) && isLowPv(pv?.current, pv?.max);
    });
    for (const token of lowTokens) {
      if (touched.has(token)) continue;
      const intensity = heartbeatIntensity((now % LOW_PV_PERIOD_MS) / LOW_PV_PERIOD_MS);
      token.mesh.tint = mixColor(0xffffff, LOW_TINT, intensity * 0.5);
    }
    // A token back above a quarter of its PV gets its own tint again.
    const stillLow = new Set(lowTokens);
    for (const token of pulsing) if (!stillLow.has(token) && !transient.has(token)) handBack(token);
    pulsing = stillLow;

    // Animated states: their drawings, then what they do to the token itself.
    const motions = new Map();
    const statusBusy = statusFx ? Boolean(statusFx.tick(now)) : false;
    if (statusBusy && !reduced) {
      for (const token of placeables()) {
        if (!token?.visible || !token?.mesh || transient.has(token)) continue;
        const motion = statusFx.motionOf(token, now);
        if (motion) motions.set(token, motion);
      }
    }

    const breathers = (reduced || !isBreathingEnabled()) ? [] : placeables().filter(token => (
      token?.visible && token?.mesh && token[BASE_SCALE] && canBreathe(token) && !transient.has(token)
      && !motions.get(token)?.still
    ));
    for (const token of breathers) {
      const base = token[BASE_SCALE];
      const factor = breathFactor(now, seedFromId(token.id)) * (motions.get(token)?.scale ?? 1);
      token.mesh.scale.set(base.x * factor, base.y * factor);
    }
    const stillBreathing = new Set(breathers);
    for (const token of breathing) if (!stillBreathing.has(token) && !transient.has(token)) handBack(token);
    breathing = stillBreathing;

    for (const [token, motion] of motions) {
      const base = token[BASE_SCALE];
      if (base && !stillBreathing.has(token)) token.mesh.scale.set(base.x * motion.scale, base.y * motion.scale);
      // The pulse of a token under a quarter of its PV keeps its own colour.
      if (motion.tint !== null && !stillLow.has(token)) token.mesh.tint = motion.tint;
      // Set at every frame, so that a jolt or a sway that ends leaves the token in its place.
      const center = tokenCenter(token);
      token.mesh.x = center.x + motion.dx;
      token.mesh.y = center.y + motion.dy;
      const rotation = token.document?.lockRotation ? 0 : (Number(token.document?.rotation) || 0);
      token.mesh.angle = rotation + motion.angle;
    }
    const stillPosed = new Set(motions.keys());
    for (const token of posed) if (!stillPosed.has(token) && !transient.has(token)) handBack(token);
    posed = stillPosed;

    for (const overlay of overlays) {
      const t = (now - overlay.startedAt) / overlay.duration;
      if (t >= 1 || overlay.graphics.destroyed) {
        overlays.delete(overlay);
        overlay.finish?.();
        overlay.graphics.destroy?.();
        continue;
      }
      overlay.update(overlay.graphics, t);
    }
    for (const [token, { graphics, element }] of highlights) {
      // The chat card was deleted or redrawn under the pointer: no "mouseleave" will come.
      if (graphics.destroyed || token.destroyed || element?.isConnected === false) {
        if (!graphics.destroyed) graphics.destroy?.();
        highlights.delete(token);
        continue;
      }
      graphics.alpha = 0.55 + (Math.sin((now / 500) * Math.PI) * 0.35);
    }

    floorBusy = floor.tick();

    if (!transient.size && !overlays.size && !highlights.size && !lowTokens.length && !breathers.length && !floorBusy && !statusBusy) stopTicker();
  }

  function startTicker() {
    const ticker = getTicker();
    if (!ticker || tickerCallback) return;
    tickerCallback = () => tick();
    ticker.add(tickerCallback);
  }

  function stopTicker() {
    const ticker = getTicker();
    if (ticker && tickerCallback) ticker.remove(tickerCallback);
    tickerCallback = null;
    for (const token of [...pulsing, ...breathing, ...posed]) handBack(token);
    pulsing = new Set();
    breathing = new Set();
    posed = new Set();
  }

  // A shot is flying to this token: its blow waits for the impact. The killing blow that may follow
  // counts from that moment, so it is not played twice.
  function whenShotLands(key, play) {
    const at = shotLandings.get(key) || 0;
    shotLandings.delete(key);
    const wait = at - Date.now();
    if (!(wait > 0) || wait > SHOT_WAIT_MAX_MS) {
      play();
      return;
    }
    lastBlowAt.set(key, at);
    setTimeout(play, wait);
  }

  function playTransient(token, kind, intensity = 0.35, { angle = null, fatal = false } = {}) {
    if (!token?.mesh || !token.visible || prefersReducedMotion()) return;
    const previous = transient.get(token);
    const isBlow = kind === "hit" || kind === "down";
    const level = Math.max(0.2, Math.min(1, Number(intensity) || 0));
    const timing = isBlow ? resolveHitTiming(fatal ? "down" : kind, level) : { holdMs: 0, duration: HEAL_MS };
    const baseScale = token[BASE_SCALE] || { x: token.mesh.scale?.x ?? 1, y: token.mesh.scale?.y ?? 1 };
    // The map is seen from above: the blow pushes the way it was given, or any way if unknown.
    const pushAngle = Number.isFinite(angle) ? angle : Math.random() * Math.PI * 2;
    const size = tokenSize(token);
    transient.set(token, {
      kind,
      fatal,
      intensity: fatal ? 1 : (kind === "down" ? Math.max(0.8, level) : level),
      startedAt: Date.now(),
      duration: timing.duration,
      holdMs: timing.holdMs,
      dirX: Math.cos(pushAngle),
      dirY: Math.sin(pushAngle),
      jolt: Math.max(2, size * (0.02 + (0.03 * level))),
      knock: Math.max(3, size * (fatal ? 0.2 : 0.06 + (0.12 * level))),
      baseX: previous?.baseX ?? token.mesh.x,
      baseY: previous?.baseY ?? token.mesh.y,
      baseScale: previous?.baseScale ?? (token.mesh.scale ? { x: baseScale.x, y: baseScale.y } : null),
      baseAlpha: previous?.baseAlpha ?? token.mesh.alpha
    });
    startTicker();
  }

  // Red flash bursting from the token at the impact, brighter for a harder blow, huge for a fatal one.
  function playBurst(token, intensity, { fatal = false } = {}) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion()) return;
    const graphics = new PIXIClass.Graphics();
    const radius = tokenSize(token) * (fatal ? 0.8 : 0.55);
    // Rings of light stacked from the edge to the middle: a soft glow, brightest in its heart.
    const layers = 12;
    for (let layer = 0; layer < layers; layer += 1) {
      graphics.beginFill?.(0xff2020, 1 / layers);
      graphics.drawCircle(0, 0, radius * (1 - (layer / layers)));
      graphics.endFill?.();
    }
    graphics.position.set((token.w || 100) / 2, (token.h || 100) / 2);
    const addMode = PIXIClass.BLEND_MODES?.ADD;
    if (addMode !== undefined) graphics.blendMode = addMode;
    const peak = fatal ? 1 : 0.35 + (0.65 * intensity);
    graphics.alpha = peak;
    addOverlay(token, graphics, (burst, t) => {
      burst.scale.set(0.75 + (t * (0.45 + (0.35 * intensity))));
      burst.alpha = peak * (1 - t) * (1 - t);
    }, fatal ? FATAL_BURST_MS : BURST_MS, "burst");
  }

  // Drops of blood fly the way of the blow once the freeze is over, leave a short streak, and land
  // as stains on the ground. Without the ground layer, the stains are drawn on the token for a while.
  function playBlood(token, intensity, { direction = null, random = Math.random, fatal = false, holdMs = 0 } = {}) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion() || !isBloodEnabled()) return;
    const count = resolveBloodDropCount(intensity, { fatal });
    if (!count) return;
    const width = token.w || 100;
    const height = token.h || 100;
    const drops = buildBloodDrops(count, { width, height, intensity, random, direction });
    const persistent = isCombatRunning();
    const originX = Number(token.x) || 0;
    const originY = Number(token.y) || 0;
    const total = BLOOD_FLIGHT_MS + holdMs;
    const round = PIXIClass.LINE_CAP?.ROUND;
    const graphics = new PIXIClass.Graphics();
    const land = (drop, spot) => {
      drop.landed = true;
      drop.onFloor = Boolean(floor.addStain(originX + spot.x, originY + spot.y, drop.shape, drop.color, { persistent }));
      if (drop.onFloor) floorBusy = true;
    };
    // A drop still in the air when the spray ends (frames skipped) lands where it was going.
    const landAll = () => {
      if (token.destroyed) return;
      for (const drop of drops) if (!drop.landed) land(drop, bloodDropPosition(drop, Infinity));
    };
    const draw = (blood, t) => {
      const seconds = ((t * total) - holdMs) / 1000;
      blood.clear();
      if (seconds < 0) return;
      for (const drop of drops) {
        const spot = bloodDropPosition(drop, seconds);
        if (spot.landed) {
          if (!drop.landed) land(drop, spot);
          if (!drop.onFloor) drawSplat(blood, spot.x, spot.y, drop.shape, drop.color, 0.92 * (1 - Math.max(0, (t - 0.7) / 0.3)));
          continue;
        }
        if (seconds < (drop.delay || 0)) continue;
        // A short streak behind the drop, longer while it is fast.
        const streak = drop.radius * (1.5 + (5 * (1 - spot.progress)));
        blood.lineStyle?.({ width: drop.radius * 1.3 * (1 + (0.4 * spot.lift)), color: drop.color, alpha: 0.85, cap: round });
        blood.moveTo?.(spot.x - (Math.cos(drop.angle) * streak), spot.y - (Math.sin(drop.angle) * streak));
        blood.lineTo?.(spot.x, spot.y);
        blood.lineStyle?.(0);
        blood.beginFill(drop.color, 0.95);
        blood.drawCircle(spot.x, spot.y, drop.radius * (1 + (0.6 * spot.lift)));
        blood.endFill();
      }
    };
    addOverlay(token, graphics, draw, total, "blood", landAll);
  }

  // A fatal blow leaves a pool that spreads on the ground under the token.
  function playPool(token, { random = Math.random, angle = 0 } = {}) {
    if (!token?.visible || prefersReducedMotion() || !isBloodEnabled()) return;
    const size = tokenSize(token);
    const center = tokenCenter(token);
    // A pool has no droplets around it: it spreads slowly, it is not thrown.
    const shape = { ...buildSplatShape({ radius: size * 0.62, angle, stretch: 1.15, random, jag: 0.12 }), satellites: [] };
    if (floor.addStain(center.x, center.y, shape, 0x4f0000, { persistent: isCombatRunning(), grow: true, alpha: 0.85 })) {
      floorBusy = true;
      startTicker();
    }
  }

  // A blow: freeze, knock back and red flash, then the blood, all of it stronger for a harder blow.
  // Every client draws the same blow: its random numbers come from the token and its PV.
  function playBlow(token, kind, damage, { fatal = false, seedParts = [] } = {}) {
    const pv = readPv(token);
    const isFatal = fatal || kind === "down";
    const intensity = isFatal ? 1 : Math.max(0.2, resolveHitIntensity(damage, pv?.max));
    const combat = getGame()?.combat;
    const random = createSeededRandom(hashSeed(tokenKey(token), ...seedParts, combat?.round ?? "", combat?.turn ?? ""));
    const direction = resolveHitDirection(token);
    const angle = Number.isFinite(direction) ? direction : random() * Math.PI * 2;
    const timing = resolveHitTiming(isFatal ? "down" : "hit", intensity);
    lastBlowAt.set(tokenKey(token), Date.now());
    playTransient(token, isFatal ? "down" : kind, intensity, { angle, fatal: isFatal });
    playBurst(token, intensity, { fatal: isFatal });
    playBlood(token, intensity, { direction, random, fatal: isFatal, holdMs: timing.holdMs });
    if (isFatal) playPool(token, { random, angle });
    return { intensity, direction };
  }

  // Floating number: "-5" rises over the token and fades away; "+3" in green for PV regained. A "0"
  // (hit with no damage) is silver, the colour of the armour. A damage number leaps away from the
  // attacker, bounces, trembles for a hard blow and gets darker red for a harder blow.
  function playNumber(token, delta, intensity = 0, direction = null) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Text || !Number.isFinite(delta) || prefersReducedMotion()) return;
    const damage = delta < 0;
    const level = Math.max(0, Math.min(1, Number(intensity) || 0));
    const boost = damage ? 1 + (0.45 * level) : 1;
    const size = Math.max(18, tokenSize(token) * 0.3) * boost;
    const label = delta === 0 ? "0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`;
    const text = new PIXIClass.Text(label, {
      fontFamily: "Oswald, Arial Narrow, sans-serif",
      fontSize: size,
      fontWeight: "700",
      fill: delta === 0 ? ZERO_DAMAGE_FILL : (delta > 0 ? 0x6fe39a : resolveDamageNumberColor(level)),
      stroke: 0x000000,
      strokeThickness: Math.max(3, size * 0.12)
    });
    text.anchor?.set?.(0.5, 1);
    const startX = (token.w || 100) / 2;
    const startY = ((token.h || 100) * 0.1) + (countRecentNumbers(token) * size * 0.95);
    const span = tokenSize(token);
    text.position.set(startX, startY);
    const pop = 0.5 + (0.25 * (boost - 1));
    const popScale = t => (t < 0.12 ? 0.6 + (t / 0.12) * pop : (0.6 + pop) - Math.min(pop - 0.4, (t - 0.12) * (pop - 0.4) * 10));
    if (!damage) {
      addOverlay(token, text, (graphics, t) => {
        graphics.position.y = startY - ((token.h || 100) * 0.35 * t);
        graphics.alpha = t < 0.6 ? 1 : 1 - ((t - 0.6) / 0.4);
        graphics.scale.set(popScale(t));
      }, NUMBER_MS, "number");
      return;
    }
    const trembles = level > 0.6;
    addOverlay(token, text, (graphics, t) => {
      const path = damageNumberPath(t, direction);
      const shiver = trembles && t < 0.5 ? Math.sin(t * 90) * span * 0.02 * level * (1 - (t / 0.5)) : 0;
      graphics.position.set(startX + (path.x * span) + shiver, startY + (path.y * span));
      graphics.alpha = path.alpha;
      graphics.scale.set(popScale(t));
    }, DAMAGE_NUMBER_MS, "number");
  }

  function playRing(token, kind) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion()) return;
    const graphics = new PIXIClass.Graphics();
    const radius = tokenSize(token) * 0.55;
    graphics.lineStyle(Math.max(3, radius * 0.08), kind === "success" ? 0xe3bd4f : 0xf55656, 1);
    graphics.drawCircle(0, 0, radius);
    graphics.position.set((token.w || 100) / 2, (token.h || 100) / 2);
    addOverlay(token, graphics, (ring, t) => {
      ring.scale.set(1 + t * 0.6);
      ring.alpha = 1 - t;
    }, RING_MS);
    if (kind === "failure") playTransient(token, "hit");
  }

  // PV at 0 ("down"): a little colour left and slightly transparent. Dead: fully grey and more
  // transparent. The filter is added next to the other filters of the token (outline...).
  function applyZeroPvState(token) {
    const mesh = token?.mesh;
    if (!mesh) return;
    if (transient.get(token)?.kind === "down") return;
    const pv = readPv(token);
    const dead = isDead(token);
    const down = !dead && pv && Number(pv.max) > 0 && Number(pv.current) <= 0;
    const mode = dead ? "dead" : (down ? "down" : "");
    const filters = Array.isArray(mesh.filters) ? mesh.filters : [];
    const existing = filters.find(filter => filter?.[FILTER_FLAG]);
    if (existing && existing[FILTER_FLAG] !== mode) {
      const others = filters.filter(filter => filter !== existing);
      mesh.filters = others.length ? others : null;
    }
    if (!mode) return;
    const current = (Array.isArray(mesh.filters) ? mesh.filters : []).find(filter => filter?.[FILTER_FLAG]);
    const PIXIClass = getPixi();
    if (!current && PIXIClass?.ColorMatrixFilter) {
      const filter = new PIXIClass.ColorMatrixFilter();
      if (mode === "dead") filter.desaturate();
      else filter.saturate(DOWN_SATURATION);
      filter[FILTER_FLAG] = mode;
      mesh.filters = [...(Array.isArray(mesh.filters) ? mesh.filters : []), filter];
    }
    mesh.alpha = Math.min(mesh.alpha, mode === "dead" ? DEAD_ALPHA : DOWN_ALPHA);
  }

  function checkToken(token) {
    if (!token) return;
    const key = tokenKey(token);
    const pv = readPv(token);
    const current = Number(pv?.current);
    if (key && Number.isFinite(current)) {
      const previous = pvCache.get(key);
      const feedback = pvCache.has(key) ? resolvePvFeedback(previous, current) : null;
      pvCache.set(key, current);
      if (feedback === "hit" || feedback === "down") {
        whenShotLands(key, () => {
          if (token.destroyed) return;
          const blow = playBlow(token, feedback, previous - current, { seedParts: [previous, current] });
          playNumber(token, current - previous, blow.intensity, blow.direction);
        });
      } else if (feedback) {
        playTransient(token, feedback);
        playNumber(token, current - previous);
      }
    }
    if (key) {
      // The killing blow on a token already at 0 PV: its PV do not move, it becomes dead.
      const dead = isDead(token);
      const wasDead = deadCache.get(key);
      deadCache.set(key, dead);
      if (wasDead === false && dead && Date.now() - (lastBlowAt.get(key) || 0) > DEAD_AFTER_BLOW_MS) {
        whenShotLands(key, () => {
          if (!token.destroyed) playBlow(token, "down", 0, { fatal: true, seedParts: ["dead", current] });
        });
      }
    }
    applyZeroPvState(token);
    statusFx?.sync(token);
    startTicker();
  }

  function tokensOfActor(actor) {
    if (!actor) return [];
    if (actor.isToken) return actor.token?.object ? [actor.token.object] : [];
    return typeof actor.getActiveTokens === "function" ? actor.getActiveTokens() : [];
  }

  function speakerToken(message) {
    const canvas = getCanvas();
    const speaker = message?.speaker || {};
    let token = null;
    if (speaker.token && (!speaker.scene || speaker.scene === canvas?.scene?.id)) token = canvas?.tokens?.get?.(speaker.token) || null;
    if (!token && speaker.actor) token = tokensOfActor(getGame()?.actors?.get?.(speaker.actor))[0] || null;
    return token;
  }

  function setHighlight(token, on, element = null) {
    const existing = highlights.get(token);
    if (!on) {
      if (existing) {
        existing.graphics.destroy?.();
        highlights.delete(token);
      }
      return;
    }
    const PIXIClass = getPixi();
    if (existing || !token?.visible || !PIXIClass?.Graphics) return;
    const graphics = new PIXIClass.Graphics();
    const radius = tokenSize(token) * 0.58;
    graphics.lineStyle(Math.max(3, radius * 0.07), 0xffffff, 1);
    graphics.drawCircle(0, 0, radius);
    graphics.position.set((token.w || 100) / 2, (token.h || 100) / 2);
    token.addChild(graphics);
    highlights.set(token, { graphics, element });
    startTicker();
  }

  return {
    onCanvasReady() {
      pvCache.clear();
      deadCache.clear();
      hitHints.clear();
      shotLandings.clear();
      trails.clear();
      floor.reset();
      for (const token of placeables()) checkToken(token);
    },
    onDrawToken(token) {
      checkToken(token);
    },
    onRefreshToken(token, flags = {}) {
      // Foundry has just set the token from its data: the scale it computed is the base of the
      // breathing, and the 0 PV state is applied again.
      if (token?.mesh && (flags.refreshMesh || flags.refreshSize || !token[BASE_SCALE])) {
        token[BASE_SCALE] = { x: token.mesh.scale.x, y: token.mesh.scale.y };
      }
      if (flags.refreshPosition) trackTrail(token);
      applyZeroPvState(token);
    },
    onUpdateActor(actor) {
      for (const token of tokensOfActor(actor)) checkToken(token);
    },
    onUpdateToken(tokenDocument) {
      checkToken(tokenDocument?.object);
    },
    // Where the next blow on a token comes from (a point of the scene), told just before the damage.
    noteHitSource(targetToken, point) {
      const key = typeof targetToken === "string" ? targetToken : tokenKey(targetToken);
      const x = Number(point?.x);
      const y = Number(point?.y);
      if (!key || !Number.isFinite(x) || !Number.isFinite(y)) return;
      hitHints.set(key, { x, y, at: Date.now() });
    },
    // End of a combat: its stains fade away.
    onCombatEnd() {
      if (floor.fadeAll()) {
        floorBusy = true;
        startTicker();
      }
    },
    // Hit with no damage: the PV do not change, so the "0" is played on request.
    onDamageAbsorbed(actor) {
      for (const token of tokensOfActor(actor)) {
        whenShotLands(tokenKey(token), () => {
          if (!token.destroyed) playNumber(token, 0);
        });
      }
    },
    // A shot flies to this token (its uuid) and lands at "at" (Date.now() time).
    noteShotLanding(targetToken, at) {
      const key = typeof targetToken === "string" ? targetToken : tokenKey(targetToken);
      const time = Number(at);
      if (key && Number.isFinite(time)) shotLandings.set(key, time);
    },
    // The animated states were turned on or off: every token of the scene is drawn again.
    refreshStatusAnimations() {
      for (const token of placeables()) statusFx?.sync(token);
      startTicker();
    },
    onCreateChatMessage(message) {
      const kind = readCriticalKind(message);
      if (!kind) return;
      const token = speakerToken(message);
      if (token) playRing(token, kind);
    },
    // Hovering a chat card lights up the token that sent it, as long as the pointer stays on it.
    onChatMessageHover(message, on, element = null) {
      const token = speakerToken(message);
      if (token) setHighlight(token, on, element);
    },
    refreshBreathing() {
      startTicker();
    }
  };
}

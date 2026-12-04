// Token animations on the battle map, in the spirit of the sheet portrait:
// - PV lost: the blow lands with a very short freeze (the token jolts, swells and turns red), then
//   it shakes, a red flash bursts and drops of blood spray out all around it and land as stains in a
//   ring, as seen from above. All of it
//   grows with the damage compared to the PV maximum, and so does the red number rising over the
//   token. PV regained: soft green glow and a green number. A hit with no damage (all stopped by
//   the armour) shows a silver "0".
// - PV falling to 0: the character is down, not dead (a second blow kills): shake, red flash, then
//   the token keeps a little of its colour, a bit transparent, and still breathes.
// - Dead (the "dead" status of the system): fully grey, more transparent, no more breathing.
// - Tokens breathe slowly (client setting, can be turned off).
// - PV under a quarter: slow red pulse, shown to the GM and the owners only.
// - Critical roll: a ring spreads around the token, gold for a success, red for a failure.
// - Hovering a chat card highlights the token that sent it.
// Everything is played locally by each client from the data changes (no network traffic), and the
// token is handed back to Foundry at the end (it restores tint, alpha, scale and position itself).

const HIT_MS = 600;
const BURST_MS = 340;
const BLOOD_MS = 1500;
const BLOOD_COLORS = [0x6e0000, 0x8f0606, 0xb10f0f, 0xc81d1d];
const HEAL_MS = 900;
const DOWN_MS = 1100;
const RING_MS = 900;
const NUMBER_MS = 1300;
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

// Length of a blow: the freeze at the impact, then the shake. Both grow with the intensity.
export function resolveHitTiming(kind, intensity = 0.35) {
  const level = Math.max(0, Math.min(1, Number(intensity) || 0));
  if (kind === "down") {
    const holdMs = 130;
    return { holdMs, duration: DOWN_MS + holdMs };
  }
  const holdMs = Math.round(40 + (80 * level));
  return { holdMs, duration: Math.round(HIT_MS * (0.85 + (0.55 * level))) + holdMs };
}

export function resolveBloodDropCount(intensity) {
  const level = Number(intensity);
  if (!Number.isFinite(level) || level <= 0) return 0;
  return Math.round(4 + (20 * Math.min(1, level)));
}

// Drops of blood seen from above: thrown from the middle of the token all around it, they fly out
// fast, slow down and land as stains in a ring around the token. A harder blow throws them farther.
// Sizes are in token pixels, times in seconds.
export function buildBloodDrops(count, { width = 100, height = 100, intensity = 0.5, random = Math.random } = {}) {
  const drops = [];
  const size = Math.min(width, height);
  const level = Math.max(0.2, Math.min(1, Number(intensity) || 0));
  const step = (Math.PI * 2) / Math.max(1, count);
  const turn = random() * Math.PI * 2;
  for (let index = 0; index < count; index += 1) {
    const mist = random() < 0.3;
    drops.push({
      x: (width / 2) + ((random() - 0.5) * size * 0.12),
      y: (height / 2) + ((random() - 0.5) * size * 0.12),
      // Spread evenly all around, each drop a little off its share so the ring is not regular.
      angle: turn + (index * step) + ((random() - 0.5) * step * 1.6),
      distance: size * (0.42 + (random() * (0.24 + (0.2 * level)))) * (mist ? 1.15 : 1),
      flight: 0.16 + (random() * 0.18),
      radius: size * (mist ? 0.01 + (random() * 0.008) : 0.018 + (random() * 0.02)),
      color: BLOOD_COLORS[Math.floor(random() * BLOOD_COLORS.length) % BLOOD_COLORS.length],
      delay: random() * 0.05,
      mist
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
    lift: progress >= 1 ? 0 : Math.sin(Math.PI * progress)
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
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  const pvCache = new Map();
  const transient = new Map();
  const overlays = new Set();
  const highlights = new Map();
  let pulsing = new Set();
  let breathing = new Set();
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

  // Foundry puts tint, alpha, scale and position back from the token data.
  function handBack(token) {
    if (!token || token.destroyed) return;
    token.renderFlags?.set?.({ refreshMesh: true, refreshPosition: true, refreshState: true });
  }

  function addOverlay(token, graphics, update, duration, kind = "") {
    token.addChild(graphics);
    overlays.add({ token, kind, graphics, update, duration, startedAt: Date.now() });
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
          // Freeze at the impact: the token jolts aside, swells a little, turns fully red and holds.
          token.mesh.tint = HIT_TINT;
          token.mesh.x = effect.baseX + effect.joltX;
          token.mesh.y = effect.baseY + effect.joltY;
          if (effect.baseScale) token.mesh.scale.set(effect.baseScale.x * swell, effect.baseScale.y * swell);
          continue;
        }
        const after = Math.min(1, (elapsed - hold) / Math.max(1, effect.duration - hold));
        const strength = after < 0.1 ? 1 : 1 - ((after - 0.1) / 0.9);
        token.mesh.tint = mixColor(0xffffff, HIT_TINT, strength * (0.7 + (0.25 * level)));
        const shakeEnd = effect.kind === "down" ? 0.45 : 1;
        const shake = Math.max(0, 1 - (after / shakeEnd));
        const amplitude = Math.max(2, (token.w || 100) * (0.03 + (0.07 * level))) * shake;
        token.mesh.x = effect.baseX + Math.sin(after * Math.PI * 9) * amplitude;
        token.mesh.y = effect.baseY + Math.sin((after * Math.PI * 7) + 1) * amplitude * 0.35 * level;
        if (effect.baseScale) {
          const back = 1 + ((swell - 1) * Math.max(0, 1 - (after / 0.25)));
          token.mesh.scale.set(effect.baseScale.x * back, effect.baseScale.y * back);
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

    const breathers = (reduced || !isBreathingEnabled()) ? [] : placeables().filter(token => (
      token?.visible && token?.mesh && token[BASE_SCALE] && canBreathe(token) && !transient.has(token)
    ));
    for (const token of breathers) {
      const base = token[BASE_SCALE];
      const factor = breathFactor(now, seedFromId(token.id));
      token.mesh.scale.set(base.x * factor, base.y * factor);
    }
    const stillBreathing = new Set(breathers);
    for (const token of breathing) if (!stillBreathing.has(token) && !transient.has(token)) handBack(token);
    breathing = stillBreathing;

    for (const overlay of overlays) {
      const t = (now - overlay.startedAt) / overlay.duration;
      if (t >= 1 || overlay.graphics.destroyed) {
        overlays.delete(overlay);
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

    if (!transient.size && !overlays.size && !highlights.size && !lowTokens.length && !breathers.length) stopTicker();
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
    for (const token of [...pulsing, ...breathing]) handBack(token);
    pulsing = new Set();
    breathing = new Set();
  }

  function playTransient(token, kind, intensity = 0.35) {
    if (!token?.mesh || !token.visible || prefersReducedMotion()) return;
    const previous = transient.get(token);
    const isBlow = kind === "hit" || kind === "down";
    const level = Math.max(0.2, Math.min(1, Number(intensity) || 0));
    const timing = isBlow ? resolveHitTiming(kind, level) : { holdMs: 0, duration: HEAL_MS };
    const baseScale = token[BASE_SCALE] || { x: token.mesh.scale?.x ?? 1, y: token.mesh.scale?.y ?? 1 };
    // The jolt of the impact goes in any direction: the map is seen from above.
    const joltAngle = Math.random() * Math.PI * 2;
    const jolt = Math.max(2, (token.w || 100) * (0.025 + (0.05 * level)));
    transient.set(token, {
      kind,
      intensity: kind === "down" ? Math.max(0.8, level) : level,
      startedAt: Date.now(),
      duration: timing.duration,
      holdMs: timing.holdMs,
      joltX: Math.cos(joltAngle) * jolt,
      joltY: Math.sin(joltAngle) * jolt,
      baseX: previous?.baseX ?? token.mesh.x,
      baseY: previous?.baseY ?? token.mesh.y,
      baseScale: previous?.baseScale ?? (token.mesh.scale ? { x: baseScale.x, y: baseScale.y } : null),
      baseAlpha: previous?.baseAlpha ?? token.mesh.alpha
    });
    startTicker();
  }

  // Red flash bursting from the token at the impact, brighter for a harder blow.
  function playBurst(token, intensity) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion()) return;
    const graphics = new PIXIClass.Graphics();
    const radius = Math.min(token.w || 100, token.h || 100) * 0.55;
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
    const peak = 0.35 + (0.65 * intensity);
    graphics.alpha = peak;
    addOverlay(token, graphics, (burst, t) => {
      burst.scale.set(0.75 + (t * (0.45 + (0.35 * intensity))));
      burst.alpha = peak * (1 - t) * (1 - t);
    }, BURST_MS, "burst");
  }

  // Drops of blood spray from the token and fall back around its feet, more for a harder blow.
  function playBlood(token, intensity) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion() || !isBloodEnabled()) return;
    const count = resolveBloodDropCount(intensity);
    if (!count) return;
    const width = token.w || 100;
    const height = token.h || 100;
    const drops = buildBloodDrops(count, { width, height, intensity });
    const graphics = new PIXIClass.Graphics();
    addOverlay(token, graphics, (blood, t) => {
      const seconds = (t * BLOOD_MS) / 1000;
      const fade = t < 0.55 ? 1 : 1 - ((t - 0.55) / 0.45);
      blood.clear();
      for (const drop of drops) {
        const spot = bloodDropPosition(drop, seconds);
        blood.beginFill(drop.color, 0.95 * fade);
        if (!spot.landed) {
          blood.drawCircle(spot.x, spot.y, drop.radius * (1 + (0.6 * spot.lift)));
        } else {
          // A landed drop spreads into a stain, with a smaller splash thrown a little farther out.
          blood.drawCircle(spot.x, spot.y, drop.radius * (drop.mist ? 1.1 : 1.35));
          if (!drop.mist) {
            const reach = drop.radius * 1.6;
            blood.drawCircle(spot.x + (Math.cos(drop.angle) * reach), spot.y + (Math.sin(drop.angle) * reach), drop.radius * 0.55);
          }
        }
        blood.endFill();
      }
    }, BLOOD_MS, "blood");
  }

  // A blow: freeze, shake and red flash, then the blood. The harder the blow, the stronger all of it.
  function playBlow(token, kind, damage) {
    const pv = readPv(token);
    const intensity = Math.max(kind === "down" ? 0.8 : 0.2, resolveHitIntensity(damage, pv?.max));
    playTransient(token, kind, intensity);
    playBurst(token, intensity);
    playBlood(token, intensity);
    return intensity;
  }

  // Floating number: "-5" in red or "+3" in green rises over the token and fades away. A "0" (hit
  // with no damage) is silver, the colour of the armour. A hard blow gives a bigger number.
  function playNumber(token, delta, intensity = 0) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Text || !Number.isFinite(delta) || prefersReducedMotion()) return;
    const boost = delta < 0 ? 1 + (0.45 * Math.max(0, Math.min(1, Number(intensity) || 0))) : 1;
    const size = Math.max(18, Math.min(token.w || 100, token.h || 100) * 0.3) * boost;
    const label = delta === 0 ? "0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`;
    const text = new PIXIClass.Text(label, {
      fontFamily: "Oswald, Arial Narrow, sans-serif",
      fontSize: size,
      fontWeight: "700",
      fill: delta === 0 ? ZERO_DAMAGE_FILL : (delta > 0 ? 0x6fe39a : 0xff5a5a),
      stroke: 0x000000,
      strokeThickness: Math.max(3, size * 0.12)
    });
    text.anchor?.set?.(0.5, 1);
    const startY = ((token.h || 100) * 0.1) + (countRecentNumbers(token) * size * 0.95);
    text.position.set((token.w || 100) / 2, startY);
    addOverlay(token, text, (graphics, t) => {
      graphics.position.y = startY - ((token.h || 100) * 0.35 * t);
      graphics.alpha = t < 0.6 ? 1 : 1 - ((t - 0.6) / 0.4);
      // Pops up then settles to its size; a hard blow pops a little more.
      const pop = 0.5 + (0.25 * (boost - 1));
      graphics.scale.set(t < 0.12 ? 0.6 + (t / 0.12) * pop : (0.6 + pop) - Math.min(pop - 0.4, (t - 0.12) * (pop - 0.4) * 10));
    }, NUMBER_MS, "number");
  }

  function playRing(token, kind) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion()) return;
    const graphics = new PIXIClass.Graphics();
    const radius = Math.min(token.w || 100, token.h || 100) * 0.55;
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
        const intensity = playBlow(token, feedback, previous - current);
        playNumber(token, current - previous, intensity);
      } else if (feedback) {
        playTransient(token, feedback);
        playNumber(token, current - previous);
      }
    }
    applyZeroPvState(token);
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
    const radius = Math.min(token.w || 100, token.h || 100) * 0.58;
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
      applyZeroPvState(token);
    },
    onUpdateActor(actor) {
      for (const token of tokensOfActor(actor)) checkToken(token);
    },
    onUpdateToken(tokenDocument) {
      checkToken(tokenDocument?.object);
    },
    // Hit with no damage: the PV do not change, so the "0" is played on request.
    onDamageAbsorbed(actor) {
      for (const token of tokensOfActor(actor)) playNumber(token, 0);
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

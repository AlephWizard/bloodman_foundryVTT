// Token animations on the battle map, in the spirit of the sheet portrait:
// - PV lost: short shake and red flash; PV regained: soft green glow.
// - PV at 0: grey and partly transparent, as long as the PV stay at 0.
// - PV under a quarter: slow red pulse, shown to the GM and the owners only.
// - Critical roll: a ring that spreads around the token, gold for a success, red for a failure.
// Everything is played locally by each client from the data changes (no network traffic), and the
// token is handed back to Foundry at the end (it restores tint, alpha and position itself).

const HIT_MS = 600;
const HEAL_MS = 900;
const RING_MS = 900;
const LOW_PV_PERIOD_MS = 1400;
const HIT_TINT = 0xff4a4a;
const HEAL_TINT = 0x7dffa0;
const LOW_TINT = 0xff6060;
const ZERO_PV_ALPHA = 0.55;
const FILTER_FLAG = "__bloodmanZeroPvFilter";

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
  return after < before ? "hit" : "heal";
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

export function readCriticalKind(message) {
  const flavor = String(message?.flavor || "");
  if (flavor.includes("bm-char-roll-title--crit-success")) return "success";
  if (flavor.includes("bm-char-roll-title--crit-failure")) return "failure";
  return null;
}

export function createTokenFeedbackController({
  getCanvas = () => globalThis.canvas,
  getGame = () => globalThis.game,
  getPixi = () => globalThis.PIXI,
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
} = {}) {
  const pvCache = new Map();
  const transient = new Map();
  const rings = new Set();
  let pulsing = new Set();
  let tickerCallback = null;

  const tokenKey = token => String(token?.document?.uuid || token?.id || "");
  const readPv = token => token?.actor?.system?.resources?.pv || null;

  function getTicker() {
    return globalThis.foundry?.canvas?.animation?.CanvasAnimation?.ticker || getCanvas()?.app?.ticker || null;
  }

  function canSeeLowPv(token) {
    const user = getGame()?.user;
    return Boolean(user?.isGM || token?.actor?.isOwner);
  }

  function lowPvTokens() {
    const canvas = getCanvas();
    return (canvas?.tokens?.placeables || []).filter(token => {
      const pv = readPv(token);
      return token?.visible && token?.mesh && canSeeLowPv(token) && isLowPv(pv?.current, pv?.max);
    });
  }

  // Foundry puts tint, alpha and position back from the token data.
  function handBack(token) {
    if (!token || token.destroyed) return;
    token.renderFlags?.set?.({ refreshMesh: true, refreshPosition: true, refreshState: true });
  }

  function tick() {
    const now = Date.now();
    const lowTokens = prefersReducedMotion() ? [] : lowPvTokens();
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
        handBack(token);
        continue;
      }
      touched.add(token);
      if (effect.kind === "hit") {
        const strength = t < 0.15 ? t / 0.15 : 1 - ((t - 0.15) / 0.85);
        token.mesh.tint = mixColor(0xffffff, HIT_TINT, strength * 0.85);
        const amplitude = Math.max(2, (token.w || 100) * 0.05) * (1 - t);
        token.mesh.x = effect.baseX + Math.sin(t * Math.PI * 9) * amplitude;
      } else if (effect.kind === "heal") {
        token.mesh.tint = mixColor(0xffffff, HEAL_TINT, Math.sin(t * Math.PI) * 0.7);
      }
    }
    for (const token of lowTokens) {
      if (touched.has(token)) continue;
      const intensity = heartbeatIntensity((now % LOW_PV_PERIOD_MS) / LOW_PV_PERIOD_MS);
      token.mesh.tint = mixColor(0xffffff, LOW_TINT, intensity * 0.5);
      touched.add(token);
    }
    // A token back above a quarter of its PV gets its own tint again.
    const stillLow = new Set(lowTokens);
    for (const token of pulsing) if (!stillLow.has(token) && !transient.has(token)) handBack(token);
    pulsing = stillLow;
    for (const ring of rings) {
      const t = (now - ring.startedAt) / RING_MS;
      if (t >= 1 || ring.graphics.destroyed) {
        rings.delete(ring);
        ring.graphics.destroy?.();
        continue;
      }
      ring.graphics.scale.set(1 + t * 0.6);
      ring.graphics.alpha = 1 - t;
    }
    if (!transient.size && !rings.size && !lowTokens.length) stopTicker();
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
    // Tokens that stopped pulsing get their own tint back.
    for (const token of getCanvas()?.tokens?.placeables || []) if (token?.mesh) handBack(token);
  }

  function playTransient(token, kind) {
    if (!token?.mesh || !token.visible || prefersReducedMotion()) return;
    const previous = transient.get(token);
    const baseX = previous?.baseX ?? token.mesh.x;
    transient.set(token, { kind, startedAt: Date.now(), duration: kind === "hit" ? HIT_MS : HEAL_MS, baseX });
    startTicker();
  }

  function playRing(token, kind) {
    const PIXIClass = getPixi();
    if (!token?.visible || !PIXIClass?.Graphics || prefersReducedMotion()) return;
    const graphics = new PIXIClass.Graphics();
    const radius = Math.min(token.w || 100, token.h || 100) * 0.55;
    graphics.lineStyle(Math.max(3, radius * 0.08), kind === "success" ? 0xe3bd4f : 0xf55656, 1);
    graphics.drawCircle(0, 0, radius);
    graphics.position.set((token.w || 100) / 2, (token.h || 100) / 2);
    token.addChild(graphics);
    rings.add({ graphics, startedAt: Date.now() });
    if (kind === "failure") playTransient(token, "hit");
    startTicker();
  }

  // PV at 0: grey (filter added next to the other filters of the token) and partly transparent.
  function applyZeroPvState(token) {
    const mesh = token?.mesh;
    if (!mesh) return;
    const pv = readPv(token);
    const isZero = pv && Number(pv.max) > 0 && Number(pv.current) <= 0;
    const filters = Array.isArray(mesh.filters) ? mesh.filters : [];
    const existing = filters.find(filter => filter?.[FILTER_FLAG]);
    if (isZero) {
      const PIXIClass = getPixi();
      if (!existing && PIXIClass?.ColorMatrixFilter) {
        const filter = new PIXIClass.ColorMatrixFilter();
        filter.desaturate();
        filter[FILTER_FLAG] = true;
        mesh.filters = [...filters, filter];
      }
      mesh.alpha = Math.min(mesh.alpha, ZERO_PV_ALPHA);
    } else if (existing) {
      const others = filters.filter(filter => filter !== existing);
      mesh.filters = others.length ? others : null;
    }
  }

  function checkToken(token) {
    if (!token) return;
    const key = tokenKey(token);
    const pv = readPv(token);
    const current = Number(pv?.current);
    if (key && Number.isFinite(current)) {
      const feedback = pvCache.has(key) ? resolvePvFeedback(pvCache.get(key), current) : null;
      pvCache.set(key, current);
      if (feedback) playTransient(token, feedback);
    }
    applyZeroPvState(token);
    if (!prefersReducedMotion() && canSeeLowPv(token) && isLowPv(pv?.current, pv?.max)) startTicker();
  }

  function tokensOfActor(actor) {
    if (!actor) return [];
    if (actor.isToken) return actor.token?.object ? [actor.token.object] : [];
    return typeof actor.getActiveTokens === "function" ? actor.getActiveTokens() : [];
  }

  return {
    onCanvasReady() {
      pvCache.clear();
      for (const token of getCanvas()?.tokens?.placeables || []) checkToken(token);
    },
    onDrawToken(token) {
      checkToken(token);
    },
    onRefreshToken(token) {
      // Foundry has just set the alpha back: the 0 PV state is applied again.
      applyZeroPvState(token);
    },
    onUpdateActor(actor) {
      for (const token of tokensOfActor(actor)) checkToken(token);
    },
    onUpdateToken(tokenDocument) {
      checkToken(tokenDocument?.object);
    },
    onCreateChatMessage(message) {
      const kind = readCriticalKind(message);
      if (!kind) return;
      const canvas = getCanvas();
      const speaker = message?.speaker || {};
      let token = null;
      if (speaker.token && (!speaker.scene || speaker.scene === canvas?.scene?.id)) token = canvas?.tokens?.get?.(speaker.token) || null;
      if (!token && speaker.actor) token = tokensOfActor(getGame()?.actors?.get?.(speaker.actor))[0] || null;
      if (token) playRing(token, kind);
    }
  };
}

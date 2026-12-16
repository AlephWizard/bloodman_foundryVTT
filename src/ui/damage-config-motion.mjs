import { readDamagePower } from "../rules/damage-power.mjs";

// Animations of the damage settings menu, chosen by the game master on 16/12/2026 from the demos:
// - the value rolls up or down in its circle;
// - sparks leave the circle on each step (more and further in a high range), grey embers are
//   sucked in when going down;
// - the row and the window heat up with the power ranges (rules/damage-power.mjs), the window
//   beats when going up and sinks when going down;
// - the top range boils (pulsing halo, rising embers), the lowest one is cold and grey;
// - LANCER locks the three circles one after the other, then a slash crosses the button and
//   stains it with blood, then the menu closes.
// Only transform and opacity move: the halos and the heat are fixed layers whose opacity changes,
// so the browser never has to repaint the whole window.

const FIELDS = ["degats", "bonus_brut", "penetration"];
const SPARK_COUNT = 14;
const EASE = "cubic-bezier(.2,.8,.2,1)";
export const DAMAGE_LAUNCH_DURATION = 1260;

const NO_MOTION = Object.freeze({
  enabled: false,
  refresh: () => null,
  step: () => {},
  typed: () => {},
  limit: () => {},
  press: () => {},
  launch: async () => {},
  isLaunching: () => false,
  destroy: () => {}
});

function canAnimateIn(root) {
  const doc = root?.ownerDocument;
  const ElementClass = doc?.defaultView?.Element;
  return Boolean(doc && typeof root.querySelector === "function" && typeof ElementClass?.prototype?.animate === "function");
}

function layer(doc, className) {
  const element = doc.createElement("span");
  element.className = className;
  element.setAttribute("aria-hidden", "true");
  return element;
}

function play(element, keyframes, options) {
  try {
    return element?.animate?.(keyframes, options) || null;
  } catch (_error) {
    return null;
  }
}

/**
 * Decorates the rendered damage menu (root: its content, appElement: the window) and returns the
 * calls the dialog makes when a value changes. With enabled false, or without the Web Animations
 * API, every call does nothing and the menu stays as it was.
 */
export function createDamageConfigMotion({ root = null, appElement = null, enabled = true, rollFactory = null } = {}) {
  if (!enabled || !canAnimateIn(root)) return NO_MOTION;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const win = appElement || root.closest?.(".application") || null;
  const entries = new Map();
  const held = [];
  let power = null;
  let turn = 0;
  let launching = false;

  for (const field of FIELDS) {
    const input = root.querySelector(`input[name='${field}']`);
    const orb = input?.closest?.(".bm-damage-orb");
    const row = input?.closest?.(".bm-damage-row");
    if (!input || !orb || !row) continue;
    const embers = layer(doc, "bm-dmg-embers");
    embers.append(doc.createElement("i"), doc.createElement("i"), doc.createElement("i"));
    const sparkBox = layer(doc, "bm-dmg-sparks");
    const sparks = Array.from({ length: SPARK_COUNT }, () => doc.createElement("i"));
    sparkBox.append(...sparks);
    const lock = layer(doc, "bm-dmg-lock");
    orb.prepend(layer(doc, "bm-dmg-halo"), lock, embers, sparkBox);
    const rollBox = layer(doc, "bm-dmg-roll");
    orb.append(rollBox);
    const heatBox = layer(doc, "bm-dmg-heatbox");
    const heat = layer(doc, "bm-dmg-heat");
    heatBox.append(heat);
    row.prepend(heatBox);
    row.classList.add("bm-dmg-animated");
    entries.set(field, { field, input, orb, row, heat, lock, sparkBox, sparks, rollBox, endRoll: null, font: null, fontKey: "", heatValue: "" });
  }

  let dim = null;
  if (win) {
    win.classList.add("bm-dmg-motion");
    for (const old of win.querySelectorAll(":scope > .bm-dmg-glow, :scope > .bm-dmg-edge, :scope > .bm-dmg-dim")) old.remove();
    dim = layer(doc, "bm-dmg-dim");
    win.append(layer(doc, "bm-dmg-glow"), layer(doc, "bm-dmg-edge"), dim);
  }
  // Middle of the window for the beat, measured once: its size does not change while it is open.
  const center = win ? { x: win.offsetWidth / 2, y: win.offsetHeight / 2 } : null;

  // Puts every class and heat level in line with the values; returns the range of each field
  // before and after.
  function refresh(values) {
    const before = power;
    power = readDamagePower(values, { rollFactory, previousDamageTier: before?.degats?.tier ?? 0 });
    for (const [field, entry] of entries) {
      const state = power[field];
      entry.orb.classList.toggle("is-boiling", state.top);
      entry.orb.classList.toggle("is-cold", state.low);
      const heatValue = state.level.toFixed(3);
      if (heatValue !== entry.heatValue) {
        entry.heatValue = heatValue;
        entry.heat.style.transform = `scaleX(${(0.22 + 0.78 * state.level).toFixed(3)})`;
        entry.heat.style.opacity = state.level > 0 ? (0.35 + 0.65 * state.level).toFixed(2) : "0";
      }
    }
    win?.style?.setProperty?.("--bm-dmg-heat", power.heat.toFixed(3));
    const changes = {};
    for (const field of FIELDS) changes[field] = { before: before ? before[field].tier : null, after: power[field].tier };
    return changes;
  }

  function roll(entry, oldText, up) {
    if (typeof entry.endRoll === "function") entry.endRoll();
    // The look of the text is read again only when the field changes size or colour (long
    // formula, pill, cold value), not on every step.
    const fontKey = `${entry.input.className}|${entry.orb.classList.contains("is-cold")}`;
    if (fontKey !== entry.fontKey || !entry.font) {
      const style = view.getComputedStyle(entry.input);
      entry.fontKey = fontKey;
      entry.font = {
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        letterSpacing: style.letterSpacing,
        textTransform: style.textTransform,
        color: style.color,
        borderRadius: style.borderRadius
      };
    }
    const font = entry.font;
    const text = value => {
      const element = doc.createElement("span");
      element.textContent = value;
      element.style.fontFamily = font.fontFamily;
      element.style.fontSize = font.fontSize;
      element.style.fontWeight = font.fontWeight;
      element.style.letterSpacing = font.letterSpacing;
      element.style.textTransform = font.textTransform;
      element.style.color = font.color;
      return element;
    };
    const oldLabel = text(oldText);
    const newText = text(entry.input.value);
    entry.rollBox.style.borderRadius = font.borderRadius;
    entry.rollBox.replaceChildren(oldLabel, newText);
    entry.input.classList.add("bm-dmg-rolling");
    const shift = up ? 75 : -75;
    const out = play(oldLabel, [{ transform: "none", opacity: 1 }, { transform: `translateY(${-shift}%)`, opacity: 0 }], { duration: 280, easing: EASE, fill: "forwards" });
    const into = play(newText, [{ transform: `translateY(${shift}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 280, easing: EASE, fill: "forwards" });
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      out?.cancel?.();
      into?.cancel?.();
      entry.rollBox.replaceChildren();
      entry.input.classList.remove("bm-dmg-rolling");
      if (entry.endRoll === end) entry.endRoll = null;
    };
    entry.endRoll = end;
    if (into) into.onfinish = end;
    else end();
  }

  function sparkle(entry, up, level) {
    turn += 23;
    const count = up ? 6 + Math.round(8 * level) : 6;
    const size = 0.85 + 0.5 * level;
    entry.sparkBox.classList.toggle("is-cold", !up);
    entry.sparks.forEach((spark, index) => {
      if (index >= count) return;
      const angle = Math.round(index * 360 / count + (index % 2 ? 9 : -9) + turn);
      spark.bmAnimation?.cancel?.();
      spark.bmAnimation = up
        ? play(spark, [
          { transform: `rotate(${angle}deg) translateX(24px) scale(${size})`, opacity: 1 },
          { transform: `rotate(${angle}deg) translateX(54px) scale(${0.2 * size})`, opacity: 0 }
        ], { duration: 520 + (index % 3) * 70, easing: "ease-out" })
        : play(spark, [
          { transform: `rotate(${angle}deg) translateX(58px) scale(.5)`, opacity: 0 },
          { opacity: 0.9, offset: 0.4 },
          { transform: `rotate(${angle}deg) translateX(26px) scale(.9)`, opacity: 0 }
        ], { duration: 480, easing: "ease-out" });
    });
  }

  // The window beats when the power goes up and sinks when it goes down. Foundry may already scale
  // the window, so the beat is added on top of it, around the middle of the window.
  function beat(up) {
    if (!win || !center) return;
    const { x, y } = center;
    const around = scale => `translate(${x}px, ${y}px) scale(${scale}) translate(${-x}px, ${-y}px)`;
    const peak = up ? 1.018 : 0.985;
    play(win, [
      { transform: around(1) },
      { transform: around(peak), offset: up ? 0.3 : 0.35 },
      { transform: around(1) }
    ], { duration: 380, easing: "ease-out", composite: "add" });
    if (!up && dim) play(dim, [{ opacity: 0 }, { opacity: 0.25, offset: 0.35 }, { opacity: 0 }], { duration: 380, easing: "ease-out" });
  }

  // A step with + or -: the value has already changed in its field.
  function step(field, oldText, up) {
    const entry = entries.get(field);
    if (!entry || launching) return;
    roll(entry, String(oldText ?? ""), up);
    sparkle(entry, up, power?.[field]?.level ?? 0);
    beat(up);
  }

  // A value typed by hand: no roll (it was just written), but the effects play when its range changes.
  function typed(field, change) {
    const entry = entries.get(field);
    if (!entry || launching || !change || change.before === null || change.before === change.after) return;
    const up = change.after > change.before;
    sparkle(entry, up, power?.[field]?.level ?? 0);
    beat(up);
  }

  // + or - at the end of the road: the circle shakes.
  function limit(field) {
    const entry = entries.get(field);
    if (!entry || launching) return;
    play(entry.orb, [
      { transform: "none" },
      { transform: "translateX(-5px)" },
      { transform: "translateX(5px)" },
      { transform: "translateX(-3px)" },
      { transform: "translateX(2px)" },
      { transform: "none" }
    ], { duration: 340 });
  }

  function press(button) {
    if (!button || launching) return;
    play(button, [{ transform: "scale(1)" }, { transform: "scale(.7)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 200 });
  }

  // LANCER: the circles lock one after the other, then the slash crosses the button and stains it.
  // Resolves when the menu can close.
  function launch(button = null) {
    if (launching) return Promise.resolve();
    launching = true;
    win?.classList?.add?.("bm-dmg-launching");
    Array.from(entries.values()).forEach((entry, index) => {
      entry.endRoll?.();
      const options = { duration: 520, delay: index * 150, easing: "ease-out", fill: "forwards" };
      held.push(play(entry.lock, [{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0.6 }], options));
      held.push(play(entry.input, [
        { transform: "scale(1.1)", borderColor: "#d24a42", offset: 0.45 },
        { transform: "scale(1)", borderColor: "#b32229" }
      ], options));
    });
    const target = button || win?.querySelector?.(".form-footer button[data-action='roll']") || null;
    if (target) {
      let slash = target.querySelector(":scope > .bm-dmg-slash");
      if (!slash) {
        slash = layer(doc, "bm-dmg-slash");
        target.prepend(slash);
      }
      target.classList.add("bm-dmg-launch-button");
      held.push(play(slash, [
        { transform: "translateX(-160%) skewX(-24deg)" },
        { transform: "translateX(560%) skewX(-24deg)" }
      ], { duration: 380, delay: 760, easing: "ease-in", fill: "forwards" }));
      held.push(play(target, [
        { backgroundColor: "#b32229", borderColor: "#b32229", color: "#ffffff" }
      ], { duration: 240, delay: 900, easing: "ease-out", fill: "forwards" }));
    }
    return new Promise(resolve => setTimeout(resolve, DAMAGE_LAUNCH_DURATION));
  }

  function destroy() {
    for (const entry of entries.values()) entry.endRoll?.();
    held.splice(0).forEach(animation => animation?.cancel?.());
    launching = false;
    win?.classList?.remove?.("bm-dmg-launching");
  }

  return {
    enabled: true,
    refresh,
    step,
    typed,
    limit,
    press,
    launch,
    isLaunching: () => launching,
    destroy
  };
}

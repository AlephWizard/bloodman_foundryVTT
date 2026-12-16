// How strong the damage settings are, for the animations of the damage menu. Ranges chosen with
// the game master on 16/12/2026: the damage by the average of its formula rounded down
// (1-3, 4-5, 6-8, 9-11, 12-17, 18 and more), raw damage and penetration by their own value
// (0, 1-2, 3-5, 6-9, 10 and more). The last range of each one "boils".

export const DAMAGE_POWER_TOP = 6;
export const FLAT_POWER_TOP = 4;

const SIMPLE_FORMULA = /^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/;
const SIMPLE_TERM = /([+-]?)(\d*d\d+|\d+)/g;
const MAX_DICE = 1000;

function cleanFormula(formula) {
  return String(formula ?? "").toLowerCase().replace(/\s+/g, "");
}

// Exact average of dice and numbers joined by + or - ("3d4", "1d10+1d6", "2d10-3"), else null.
export function averageSimpleDamageFormula(formula) {
  const text = cleanFormula(formula);
  if (!text || !SIMPLE_FORMULA.test(text)) return null;
  let total = 0;
  for (const match of text.matchAll(SIMPLE_TERM)) {
    const sign = match[1] === "-" ? -1 : 1;
    const term = match[2];
    let value = Number(term);
    if (term.includes("d")) {
      const [countText, facesText] = term.split("d");
      const count = countText === "" ? 1 : Number(countText);
      const faces = Number(facesText);
      if (!Number.isFinite(count) || !Number.isFinite(faces) || faces < 1 || count > MAX_DICE) return null;
      value = count * (faces + 1) / 2;
    }
    total += sign * value;
  }
  return Number.isFinite(total) ? total : null;
}

/**
 * Average of a damage formula. Simple sums are worked out here; anything else ("2d6*2", "4d6kh3")
 * is asked to the dice engine (rollFactory builds a Foundry Roll), as the middle of its lowest and
 * highest results. Null when the formula cannot be read, for instance while it is being typed.
 */
export function averageDamageFormula(formula, { rollFactory = null } = {}) {
  const simple = averageSimpleDamageFormula(formula);
  if (simple !== null) return simple;
  const text = String(formula ?? "").trim();
  if (!text || typeof rollFactory !== "function") return null;
  try {
    const low = Number(rollFactory(text)?.evaluateSync?.({ minimize: true })?.total);
    const high = Number(rollFactory(text)?.evaluateSync?.({ maximize: true })?.total);
    if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
    return (low + high) / 2;
  } catch (_error) {
    return null;
  }
}

// 0 when there is nothing to roll, then 1 to 6.
export function getDamagePowerTier(average) {
  if (average === null || average === undefined || !Number.isFinite(Number(average))) return 0;
  const value = Math.floor(Number(average));
  if (value <= 0) return 0;
  if (value <= 3) return 1;
  if (value <= 5) return 2;
  if (value <= 8) return 3;
  if (value <= 11) return 4;
  if (value <= 17) return 5;
  return DAMAGE_POWER_TOP;
}

// Raw damage and penetration: 0 is off, then 1 to 4.
export function getFlatPowerTier(value) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number <= 0) return 0;
  if (number <= 2) return 1;
  if (number <= 5) return 2;
  if (number <= 9) return 3;
  return FLAT_POWER_TOP;
}

// Share of the top range, from 0 to 1, that drives the heat of the row and of the window.
export function getPowerLevel(tier, top) {
  const t = Number(tier);
  const max = Number(top);
  if (!Number.isFinite(t) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, t / max));
}

function flatPower(value) {
  const number = Math.max(0, Math.floor(Number(value) || 0));
  const tier = getFlatPowerTier(number);
  return { tier, level: getPowerLevel(tier, FLAT_POWER_TOP), top: tier === FLAT_POWER_TOP, low: number === 0 };
}

/**
 * Power of the three values of the damage menu (degats, bonus_brut, penetration). A damage formula
 * that cannot be read yet (being typed) keeps the previous damage range. heat is the mean level of
 * the three, for the window.
 */
export function readDamagePower(values = {}, { rollFactory = null, previousDamageTier = 0 } = {}) {
  const average = averageDamageFormula(values.degats, { rollFactory });
  const damageTier = average === null ? Math.max(0, Number(previousDamageTier) || 0) : getDamagePowerTier(average);
  const power = {
    degats: {
      tier: damageTier,
      level: getPowerLevel(damageTier, DAMAGE_POWER_TOP),
      top: damageTier === DAMAGE_POWER_TOP,
      low: damageTier <= 1,
      average
    },
    bonus_brut: flatPower(values.bonus_brut),
    penetration: flatPower(values.penetration)
  };
  power.heat = (power.degats.level + power.bonus_brut.level + power.penetration.level) / 3;
  return power;
}

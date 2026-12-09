// What a player types in the money box of a sheet, worked out from the amount they have.
// - A whole calculation gives the new amount: "100-50" gives 50, "250" gives 250.
// - A calculation that starts with a sign starts from the current amount. With 100, "+50" gives
//   150, "-20" gives 80, "*2" gives 200, "/2" gives 50.
// Only digits, + - * / ( ), spaces and the comma or the dot are read ("x" and ":" are not, by the
// GM's choice). The result is rounded to the cent and must stay between 0 and the maximum.
import { parseSimpleArithmeticInput } from "./numeric-input.mjs";

const RELATIVE_START = /^[+\-*/]/;
const PLAIN_NUMBER = /^\d+(?:[.,]\d+)?$/;

function roundMoney(value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * @returns {{ok: boolean, empty: boolean, reason: ""|"empty"|"unreadable"|"negative"|"too-big",
 *   value: number, calculation: boolean, relative: boolean}}
 *   calculation: the text is a calculation and not a plain amount (worth showing its result).
 */
export function resolveCurrencyEntry(text, current = 0, { max = 1_000_000 } = {}) {
  const base = roundMoney(Math.max(0, Number(current) || 0));
  const compact = String(text ?? "").replace(/\s+/g, "");
  if (!compact) {
    return { ok: false, empty: true, reason: "empty", value: base, calculation: false, relative: false };
  }
  const relative = RELATIVE_START.test(compact);
  const calculation = relative || !PLAIN_NUMBER.test(compact);
  const parsed = parseSimpleArithmeticInput(relative ? `(${base})${compact}` : compact);
  if (!parsed.ok || parsed.empty) {
    return { ok: false, empty: false, reason: "unreadable", value: Number.NaN, calculation, relative };
  }
  const value = roundMoney(parsed.value);
  if (value < 0) return { ok: false, empty: false, reason: "negative", value, calculation, relative };
  if (value > max) return { ok: false, empty: false, reason: "too-big", value, calculation, relative };
  return { ok: true, empty: false, reason: "", value, calculation, relative };
}

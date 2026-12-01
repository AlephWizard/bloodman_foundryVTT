import { isItemCharacteristicBonusEnabled } from "../rules/item-bonus-toggles.mjs";

const CHARACTERISTIC_CHIP_ORDER = ["MEL", "VIS", "PHY", "ESP", "MOU", "ADR", "PER", "SOC", "SAV"];
const CHARACTERISTIC_CHIP_ITEM_TYPES = new Set(["arme", "objet", "protection", "aptitude", "pouvoir"]);

// Active characteristic bonuses and maluses of an item, as chips of its row ("MOU −10" for the
// movement malus of a protection, "ADR +5"...).
export function buildCharacteristicChips(item) {
  if (!CHARACTERISTIC_CHIP_ITEM_TYPES.has(String(item?.type || ""))) return [];
  const system = item?.system || {};
  const chips = [];
  for (const key of CHARACTERISTIC_CHIP_ORDER) {
    const value = Math.round(Number(system?.characteristicBonuses?.[key]));
    if (!Number.isFinite(value) || value === 0 || !isItemCharacteristicBonusEnabled(system, key)) continue;
    chips.push({
      key,
      value,
      label: `${key} ${value > 0 ? "+" : "−"}${Math.abs(value)}`,
      className: value > 0 ? "bm-btn-bonus" : "bm-btn-malus",
      tooltip: value > 0 ? `Bonus de ${key}` : `Malus de ${key}`
    });
  }
  return chips;
}

export function createItemDisplayDataBuilder({
  isPowerUsableEnabled = value => Boolean(value),
  formatMultilineTextToHtml = value => String(value || ""),
  resolveItemSingleUseDisplayData = () => ({ show: false, label: "" }),
  normalizeRollDieFormula = (value, fallback = "d4") => String(value || fallback || "d4"),
  toCheckboxBoolean = (value, fallback = false) => (value == null ? Boolean(fallback) : Boolean(value)),
  // Note shown on the sheets; the system hides notes marked hidden from players.
  resolveItemNote = item => String(item?.system?.note || item?.system?.notes || "")
} = {}) {
  return function buildItemDisplayData(item) {
    const data = typeof item?.toObject === "function" ? item.toObject() : { ...(item || {}) };
    data._id = data._id ?? item?.id;
    data.usableEnabled = isPowerUsableEnabled(item?.system?.usableEnabled);
    data.displayNoteHtml = formatMultilineTextToHtml(resolveItemNote(item));
    data.characteristicChips = buildCharacteristicChips(item);

    const singleUseDisplay = resolveItemSingleUseDisplayData(data.system || item?.system || {});
    data.showSingleUseCount = singleUseDisplay.show;
    data.singleUseCountLabel = singleUseDisplay.label;
    data.singleUseCountClass = "item-chip item-meta bm-btn-usage-count";

    if (item?.system?.damageEnabled && item?.system?.damageDie) {
      const rawDie = item.system.damageDie.toString();
      data.displayDamageDie = normalizeRollDieFormula(rawDie, "d4");
    }
    if (toCheckboxBoolean(item?.system?.healEnabled, false) && item?.system?.healDie) {
      const rawHealDie = item.system.healDie.toString();
      data.displayHealDie = normalizeRollDieFormula(rawHealDie, "d4");
    }

    return data;
  };
}

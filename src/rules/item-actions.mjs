// One rule for every item of a sheet, whatever its type. The type only gives the colour and the list
// where the item shows; each switch of the item sheet does the same thing on a weapon, an object, a
// protection, a heal, a ration, an ability or a power.
//
// USABLE on: a USE button (EAT for a ration). It pays the PP cost and tells the GM. When the item
// also has a die (damage or heal), the die appears after USE, like the powers always did. Without a
// die, USE is the whole action: the item sound plays and one use is spent.
// USABLE off: the dice are there at once, and the PP cost is paid when the roll is confirmed.

function defaultToCheckboxBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === "") return Boolean(fallback);
  if (typeof value === "number") return value !== 0;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "on", "yes", "oui"].includes(normalized)) return true;
  if (["false", "0", "off", "no", "non"].includes(normalized)) return false;
  return Boolean(fallback);
}

function defaultNormalizeRollDieFormula(value, fallback = "d4") {
  const source = String(value ?? fallback ?? "d4").trim();
  if (!source) return "1d4";
  return source.replace(/(^|[+\-*/(])\s*d(\d+)/ig, "$11d$2").replace(/\s+/g, "");
}

function defaultNormalizeWeaponType(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw.includes("distance")) return "distance";
  if (raw.includes("corps")) return "corps";
  return "";
}

export function createItemActionRules({
  toCheckboxBoolean = defaultToCheckboxBoolean,
  normalizeRollDieFormula = defaultNormalizeRollDieFormula,
  normalizeWeaponType = defaultNormalizeWeaponType
} = {}) {
  const toCheckbox = typeof toCheckboxBoolean === "function" ? toCheckboxBoolean : defaultToCheckboxBoolean;
  const normalizeFormula = typeof normalizeRollDieFormula === "function" ? normalizeRollDieFormula : defaultNormalizeRollDieFormula;
  const normalizeType = typeof normalizeWeaponType === "function" ? normalizeWeaponType : defaultNormalizeWeaponType;

  function getType(item, runtimeType = "") {
    return String(runtimeType || item?.type || "").trim().toLowerCase();
  }

  // Same defaults as the item sheet shows them: what the switch shows is what happens.
  function isItemUsable(item, runtimeType = "") {
    const type = getType(item, runtimeType);
    // A ration is always usable (locked on its sheet); its button is EAT.
    if (type === "ration") return true;
    if (type === "pouvoir") {
      const value = item?.system?.usableEnabled;
      return value == null || value === "" ? true : toCheckbox(value, false);
    }
    return toCheckbox(item?.system?.useEnabled, false);
  }

  function isItemDamageEnabled(item, runtimeType = "") {
    // Weapons predate the damage switch: missing means on.
    if (getType(item, runtimeType) === "arme") return item?.system?.damageEnabled !== false;
    return toCheckbox(item?.system?.damageEnabled, false);
  }

  function isItemHealEnabled(item, runtimeType = "") {
    // The heal switch of a heal item is locked on.
    if (getType(item, runtimeType) === "soin") return true;
    return toCheckbox(item?.system?.healEnabled, false);
  }

  // Damage needs a written die. A heal without a die heals 1d4, like the placeholder of its sheet.
  function resolveItemDamageFormula(item, runtimeType = "") {
    if (!isItemDamageEnabled(item, runtimeType)) return "";
    const die = String(item?.system?.damageDie ?? "").trim();
    return die ? normalizeFormula(die, "d4") : "";
  }

  function resolveItemHealFormula(item, runtimeType = "") {
    if (!isItemHealEnabled(item, runtimeType)) return "";
    const die = String(item?.system?.healDie ?? "").trim();
    return normalizeFormula(die || "d4", "d4");
  }

  function resolveItemActionState({
    item = null,
    runtimeType = "",
    activated = false,
    isPlayerActor = false
  } = {}) {
    const type = getType(item, runtimeType);
    if (!item) {
      return {
        type, usable: false, useKind: "use", damageFormula: "", healFormula: "", hasDice: false,
        showUse: false, showDamage: false, showHeal: false, showGmButton: false
      };
    }
    const usable = isItemUsable(item, type);
    const damageFormula = resolveItemDamageFormula(item, type);
    const healFormula = resolveItemHealFormula(item, type);
    const diceReady = !usable || Boolean(activated);
    return {
      type,
      usable,
      useKind: type === "ration" ? "eat" : "use",
      damageFormula,
      healFormula,
      hasDice: Boolean(damageFormula || healFormula),
      showUse: usable,
      showDamage: Boolean(damageFormula) && diceReady,
      showHeal: Boolean(healFormula) && diceReady,
      // An ability shows itself to the GM; once usable, USE already tells the GM.
      showGmButton: type === "aptitude" && Boolean(isPlayerActor) && !usable
    };
  }

  // Distance or melee as ticked on the item sheet. A weapon without a choice is a distance weapon
  // (its sheet shows it so); another item without a choice is neither.
  function resolveItemWeaponCategory(item, runtimeType = "") {
    const normalized = normalizeType(item?.system?.weaponType);
    if (normalized === "corps" || normalized === "distance") return normalized;
    return getType(item, runtimeType) === "arme" ? "distance" : "";
  }

  function itemConsumesAmmo(item, runtimeType = "") {
    return resolveItemWeaponCategory(item, runtimeType) === "distance"
      && !toCheckbox(item?.system?.infiniteAmmo, false);
  }

  return {
    isItemUsable,
    isItemDamageEnabled,
    isItemHealEnabled,
    resolveItemDamageFormula,
    resolveItemHealFormula,
    resolveItemActionState,
    resolveItemWeaponCategory,
    itemConsumesAmmo
  };
}

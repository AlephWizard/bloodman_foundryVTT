function defaultToFiniteNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number(fallback) || 0;
}

function hasOwn(object, key) {
  return Boolean(object && Object.prototype.hasOwnProperty.call(object, key));
}

export function createActorModifierRules({
  characteristics = [],
  toFiniteNumber
} = {}) {
  const characteristicKeys = (Array.isArray(characteristics) ? characteristics : [])
    .map(characteristic => String(characteristic?.key || "").trim())
    .filter(Boolean);
  const modifierKeys = ["all", ...characteristicKeys];
  const toFinite = typeof toFiniteNumber === "function"
    ? toFiniteNumber
    : defaultToFiniteNumber;

  function buildEmptyModifierBucket() {
    return Object.fromEntries(modifierKeys.map(key => [key, 0]));
  }

  function getManualModifierTotals(modifiers = {}) {
    const totals = buildEmptyModifierBucket();
    for (const key of modifierKeys) totals[key] = toFinite(modifiers?.[key], 0);
    return totals;
  }

  function getStateModifierTotals(modifiers = {}) {
    const totals = buildEmptyModifierBucket();
    for (const key of modifierKeys) totals[key] = toFinite(modifiers?.state?.[key], 0);
    return totals;
  }

  function getEffectiveModifierTotals(modifiers = {}) {
    const manual = getManualModifierTotals(modifiers);
    const state = getStateModifierTotals(modifiers);
    const totals = { label: String(modifiers?.label || "") };
    for (const key of modifierKeys) totals[key] = manual[key] + state[key];
    return totals;
  }

  function getManualValueFromDisplayed(modifiers, key, displayedValue) {
    if (!modifierKeys.includes(key)) return toFinite(displayedValue, 0);
    return toFinite(displayedValue, 0) - getStateModifierTotals(modifiers)[key];
  }

  function buildManualModifierResetUpdateData() {
    return Object.fromEntries(modifierKeys.map(key => [`system.modifiers.${key}`, 0]));
  }

  function buildModifierSourceNormalizationUpdates(modifiers = {}, stateTotals = {}) {
    const current = modifiers && typeof modifiers === "object" ? modifiers : {};
    const hasSeparatedStateSource = toFinite(current.sourceVersion, 0) >= 1
      && hasOwn(current, "state")
      && current.state
      && typeof current.state === "object";
    const updates = current.sourceVersion === 1
      ? {}
      : { "system.modifiers.sourceVersion": 1 };

    for (const key of modifierKeys) {
      const derivedStateValue = toFinite(stateTotals?.[key], 0);
      const currentManualOrLegacyValue = toFinite(current?.[key], 0);
      const manualValue = hasSeparatedStateSource
        ? currentManualOrLegacyValue
        : currentManualOrLegacyValue - derivedStateValue;
      const currentStateValue = toFinite(current?.state?.[key], 0);

      if (!hasOwn(current, key) || currentManualOrLegacyValue !== manualValue || current[key] !== manualValue) {
        updates[`system.modifiers.${key}`] = manualValue;
      }
      if (!hasSeparatedStateSource || !hasOwn(current.state, key) || currentStateValue !== derivedStateValue || current.state[key] !== derivedStateValue) {
        updates[`system.modifiers.state.${key}`] = derivedStateValue;
      }
    }

    return updates;
  }

  return {
    buildEmptyModifierBucket,
    getManualModifierTotals,
    getStateModifierTotals,
    getEffectiveModifierTotals,
    getManualValueFromDisplayed,
    buildManualModifierResetUpdateData,
    buildModifierSourceNormalizationUpdates
  };
}

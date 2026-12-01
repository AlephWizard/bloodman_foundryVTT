// Each characteristic bonus and each raw bonus (PV, PP) of an item has its own activation lock,
// stored in system.characteristicBonusToggles.<KEY> and system.rawBonusToggles.<pv|pp>.
// Items saved before that split only carry the old group switch (characteristicBonusEnabled,
// rawBonusEnabled): a value with no lock of its own follows that switch, so existing items keep
// working without any data migration.

function readFlag(value) {
  if (value === true || value === false) return value;
  if (value === 1 || value === "1") return true;
  if (value === 0 || value === "0") return false;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "on" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "off" || normalized === "no") return false;
  }
  return null;
}

// ownValue is the lock of the value itself, groupEnabled the already resolved old group switch.
export function resolveItemBonusToggle(ownValue, groupEnabled) {
  const own = readFlag(ownValue);
  if (own !== null) return own;
  return groupEnabled === true;
}

function resolveToggle(ownValue, groupValue) {
  return resolveItemBonusToggle(ownValue, readFlag(groupValue) === true);
}

export function isItemCharacteristicBonusEnabled(system, key) {
  const characteristicKey = String(key || "").trim().toUpperCase();
  if (!characteristicKey) return false;
  return resolveToggle(system?.characteristicBonusToggles?.[characteristicKey], system?.characteristicBonusEnabled);
}

export function isItemRawBonusEnabled(system, key) {
  const resourceKey = String(key || "").trim().toLowerCase();
  if (!resourceKey) return false;
  return resolveToggle(system?.rawBonusToggles?.[resourceKey], system?.rawBonusEnabled);
}

// A protection stored in the bag (objects column of the sheet) is carried, not worn: its armour
// points do not count. Only the protections of the left column count. The column is the item's
// carryColumn flag; a protection without that flag sits in the left column.
// This only feeds the armour total. It must never be used to hide items from the sheet.
export function isProtectionStowedInBag(item) {
  if (String(item?.type || "").trim().toLowerCase() !== "protection") return false;
  const column = item?.flags?.bloodman?.carryColumn ?? item?.getFlag?.("bloodman", "carryColumn");
  return /^objects-[123]$/.test(String(column || "").trim().toLowerCase());
}

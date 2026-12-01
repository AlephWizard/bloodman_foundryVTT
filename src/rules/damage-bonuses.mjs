// Raw damage (BRUT) and penetration (PÉN) of an attack, read from the items instead of the damage
// settings window:
// - the item that attacks (weapon, power, aptitude) adds its own BRUT and PÉN;
// - aptitudes and powers can also be passive bonuses for the character's other attacks, for all
//   attacks or only melee or ranged ones (e.g. "Vétéran": +1 raw damage on melee attacks).
// Each value has its own lock on the item sheet (locked = inactive, as for the other values).

export const DAMAGE_BONUS_SCOPES = Object.freeze(["self", "all", "melee", "ranged"]);
const PASSIVE_BONUS_ITEM_TYPES = new Set(["aptitude", "pouvoir"]);

function toNonNegativeInt(value) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function isEnabled(value) {
  return value === true || value === 1 || value === "true" || value === "on" || value === "1";
}

export function normalizeDamageBonusScope(value) {
  const scope = String(value || "").trim().toLowerCase();
  return DAMAGE_BONUS_SCOPES.includes(scope) ? scope : "self";
}

export function readItemDamageBonuses(system = {}) {
  return {
    brut: isEnabled(system?.damageBonusEnabled) ? toNonNegativeInt(system?.damageBonus) : 0,
    penetration: isEnabled(system?.damagePenetrationEnabled) ? toNonNegativeInt(system?.damagePenetration) : 0,
    scope: normalizeDamageBonusScope(system?.damageBonusScope)
  };
}

// Does a passive bonus apply to an attack of this category ("melee", "ranged" or "" for a power)?
export function damageBonusScopeMatches(scope, attackCategory = "") {
  if (scope === "all") return true;
  if (scope === "melee") return attackCategory === "melee";
  if (scope === "ranged") return attackCategory === "ranged";
  return false;
}

// Category of an attack made with an item: weapons are melee or ranged, the rest has none.
export function resolveAttackCategory(item) {
  if (item?.type !== "arme") return "";
  const weaponType = String(item?.system?.weaponType || "").trim().toLowerCase();
  return weaponType === "corps" || weaponType === "melee" ? "melee" : "ranged";
}

export function computeAttackDamageBonuses({
  item = null,
  items = [],
  attackCategory = "",
  isPassiveSource = () => true
} = {}) {
  let brut = 0;
  let penetration = 0;
  if (item) {
    const own = readItemDamageBonuses(item.system);
    brut += own.brut;
    penetration += own.penetration;
  }
  for (const other of items || []) {
    if (!other || (item && other.id === item.id)) continue;
    if (!PASSIVE_BONUS_ITEM_TYPES.has(other.type) || !isPassiveSource(other)) continue;
    const bonus = readItemDamageBonuses(other.system);
    if (!damageBonusScopeMatches(bonus.scope, attackCategory)) continue;
    brut += bonus.brut;
    penetration += bonus.penetration;
  }
  return { brut, penetration };
}

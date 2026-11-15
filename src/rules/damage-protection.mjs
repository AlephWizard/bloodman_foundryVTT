import { toBooleanFlag } from "./damage-payload-fields.mjs";

// Effective protection belongs to one damage application; never change stored PA.
export function getEffectiveProtectionPA(paInitial, penetration = 0, ignoreArmor = false) {
  if (toBooleanFlag(ignoreArmor)) return 0;
  return Math.max(0, paInitial - penetration);
}

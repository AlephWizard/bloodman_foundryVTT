let rollHelpersModulePromise = null;

export function loadRollHelpers() {
  if (!rollHelpersModulePromise) {
    rollHelpersModulePromise = import("./roll-helpers.mjs").catch(error => {
      rollHelpersModulePromise = null;
      throw error;
    });
  }
  return rollHelpersModulePromise;
}

export async function postDamageTakenChatMessage(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.postDamageTakenChatMessage(...args);
}

export async function doCharacteristicRoll(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.doCharacteristicRoll(...args);
}

export async function applyDamageToActor(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.applyDamageToActor(...args);
}

export async function doDamageRoll(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.doDamageRoll(...args);
}

export async function doHealRoll(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.doHealRoll(...args);
}

export async function doDirectDamageRoll(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.doDirectDamageRoll(...args);
}

export async function doGrowthRoll(...args) {
  const rollHelpers = await loadRollHelpers();
  return rollHelpers.doGrowthRoll(...args);
}

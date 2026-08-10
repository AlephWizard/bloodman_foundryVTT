export function registerTokenCombatHooks({
  hooks = globalThis.Hooks,
  tokenCombatHooks = null,
  clearResolvedActorDocumentCaches = () => {},
  syncNpcDeadStatusToZeroPvFromActiveEffect = async () => {},
  logWarn = () => {}
} = {}) {
  if (!hooks || typeof hooks.on !== "function" || !tokenCombatHooks) return [];

  const registrations = [
    ["preCreateToken", tokenCombatHooks.onPreCreateToken],
    ["drawToken", tokenCombatHooks.onDrawToken],
    ["refreshToken", tokenCombatHooks.onRefreshToken],
    ["createToken", tokenCombatHooks.onCreateToken, true],
    ["deleteToken", tokenCombatHooks.onDeleteToken, true],
    ["createToken", clearResolvedActorDocumentCaches],
    ["updateToken", clearResolvedActorDocumentCaches],
    ["deleteToken", clearResolvedActorDocumentCaches],
    ["preCreateCombatant", tokenCombatHooks.onPreCreateCombatant],
    ["createCombatant", tokenCombatHooks.onCreateCombatant],
    ["updateCombatant", tokenCombatHooks.onUpdateCombatant],
    ["deleteCombatant", tokenCombatHooks.onDeleteCombatant],
    ["updateCombat", tokenCombatHooks.onUpdateCombat],
    ["combatTurnChange", tokenCombatHooks.onCombatTurnChange],
    ["combatStart", tokenCombatHooks.onCombatStart],
    ["deleteCombat", tokenCombatHooks.onDeleteCombat],
    ["canvasReady", tokenCombatHooks.onCanvasReady],
    ["preUpdateToken", tokenCombatHooks.onPreUpdateToken],
    ["updateToken", tokenCombatHooks.onUpdateToken, true],
    ["createActiveEffect", async effectDoc => {
      await syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc);
    }, true],
    ["updateActiveEffect", async effectDoc => {
      await syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc);
    }, true]
  ];

  const registeredHooks = [];
  for (const [hookName, handler, guardAsync = false] of registrations) {
    if (typeof handler !== "function") continue;
    const registeredHandler = guardAsync
      ? (...args) => {
        try {
          return Promise.resolve(handler(...args)).catch(error => {
            logWarn(`hook:${hookName} async task failed`, { error });
          });
        } catch (error) {
          logWarn(`hook:${hookName} task failed`, { error });
          return undefined;
        }
      }
      : handler;
    hooks.on(hookName, registeredHandler);
    registeredHooks.push(hookName);
  }
  return registeredHooks;
}

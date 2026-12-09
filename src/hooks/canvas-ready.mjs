export function buildCanvasReadyHooks({
  installTokenEffectBackgroundPatch,
  installTokenHudRenderPatch,
  installTokenHudDomObserver,
  scheduleTokenHudDomEnhancement,
  applyTransparentTokenEffectBackground,
  refreshBossSoloNpcPvMax,
  repairTokenTextureSource,
  shouldApplyTokenHudPatches,
  // One client only: the lone boss counts the players of the scene this client looks at.
  isPrimaryPrivilegedOperator = () => Boolean(globalThis.game?.user?.isGM)
} = {}) {
  const canApplyTokenHudPatches = typeof shouldApplyTokenHudPatches === "function"
    ? shouldApplyTokenHudPatches
    : () => true;

  function applyCanvasReadyTokenHudEnhancements() {
    if (!canApplyTokenHudPatches()) return;
    installTokenEffectBackgroundPatch();
    installTokenHudRenderPatch();
    installTokenHudDomObserver();
    scheduleTokenHudDomEnhancement();
    for (const token of globalThis.canvas?.tokens?.placeables || []) {
      applyTransparentTokenEffectBackground(token);
    }
  }

  async function applyCanvasReadyBossSoloRefresh() {
    if (!isPrimaryPrivilegedOperator()) return;
    await refreshBossSoloNpcPvMax();
  }

  async function applyCanvasReadyTokenTextureRepair() {
    for (const token of globalThis.canvas?.tokens?.placeables || []) {
      await repairTokenTextureSource(token);
    }
  }

  async function onCanvasReady() {
    applyCanvasReadyTokenHudEnhancements();
    await applyCanvasReadyBossSoloRefresh();
    await applyCanvasReadyTokenTextureRepair();
  }

  return {
    applyCanvasReadyTokenHudEnhancements,
    applyCanvasReadyBossSoloRefresh,
    applyCanvasReadyTokenTextureRepair,
    onCanvasReady
  };
}

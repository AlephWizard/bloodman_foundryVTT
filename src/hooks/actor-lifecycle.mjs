export function createActorLifecycleHooks({
  clearResolvedActorDocumentCaches = () => {},
  onUpdateActorCore = async () => {},
  logWarn = () => {}
} = {}) {
  async function onUpdateActor(actor, changes = {}, options = {}, userId = "") {
    clearResolvedActorDocumentCaches();
    try {
      await onUpdateActorCore(actor, changes, options, userId);
    } catch (error) {
      logWarn("actor:update async hook failed", { actorId: actor?.id || "", error });
    }
  }

  function onActorDocumentCacheInvalidated() {
    clearResolvedActorDocumentCaches();
  }

  return {
    onUpdateActor,
    onActorDocumentCacheInvalidated
  };
}

export function buildDamageCurrentHelpers({
  getProperty
} = {}) {
  const readProperty = typeof getProperty === "function"
    ? getProperty
    : (object, path) => {
      if (!object || !path) return undefined;
      return path.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), object);
    };

  function resolveDamageCurrent(tokenDoc, tokenActor, fallbackCurrent) {
    const tokenActorCurrent = Number(tokenActor?.system?.resources?.pv?.current);
    if (Number.isFinite(tokenActorCurrent)) return tokenActorCurrent;
    const tokenDeltaCurrent = Number(readProperty(tokenDoc, "delta.system.resources.pv.current"));
    if (Number.isFinite(tokenDeltaCurrent)) return tokenDeltaCurrent;
    const legacyCurrent = Number(readProperty(tokenDoc, "actorData.system.resources.pv.current"));
    if (Number.isFinite(legacyCurrent)) return legacyCurrent;
    return Number.isFinite(fallbackCurrent) ? fallbackCurrent : Number.NaN;
  }

  return {
    resolveDamageCurrent
  };
}

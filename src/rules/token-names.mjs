function readChangePath(changes, path) {
  if (!changes || typeof changes !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(changes, path)) return changes[path];
  return String(path || "")
    .split(".")
    .reduce((cursor, key) => (cursor == null ? undefined : cursor[key]), changes);
}

function hasChangePath(changes, path) {
  if (!changes || typeof changes !== "object") return false;
  if (Object.prototype.hasOwnProperty.call(changes, path)) return true;
  const segments = String(path || "").split(".").filter(Boolean);
  let cursor = changes;
  for (const segment of segments) {
    if (cursor == null || typeof cursor !== "object") return false;
    if (!Object.prototype.hasOwnProperty.call(cursor, segment)) return false;
    cursor = cursor[segment];
  }
  return true;
}

function normalizeName(value) {
  return String(value ?? "").trim();
}

export function planPreUpdateActorNamePropagation({
  actorName = "",
  prototypeTokenName = "",
  changes = {},
  forcePrototypeMatch = false
} = {}) {
  if (!hasChangePath(changes, "name")) return { kind: "none" };

  const previousActorName = normalizeName(actorName);
  const previousPrototypeName = normalizeName(prototypeTokenName);
  const nextActorName = normalizeName(readChangePath(changes, "name"));
  const hasExplicitPrototypeName = hasChangePath(changes, "prototypeToken.name");
  const propagateInheritedName = Boolean(
    nextActorName
    && previousActorName
    && (
      forcePrototypeMatch
      || (previousPrototypeName === previousActorName && !hasExplicitPrototypeName)
    )
  );

  return {
    kind: "rename",
    previousActorName,
    previousPrototypeName,
    nextActorName,
    hasExplicitPrototypeName,
    propagateInheritedName,
    prototypeTokenNameUpdate: propagateInheritedName ? nextActorName : null
  };
}

export function planPlacedTokenNamePropagation({
  tokenName = "",
  actorLink = false,
  deltaName = null,
  previousActorName = "",
  nextActorName = "",
  propagateInheritedName = false,
  forceMatch = false
} = {}) {
  const previousName = normalizeName(previousActorName);
  const nextName = normalizeName(nextActorName);
  if (!nextName) return {};
  if (!forceMatch && (!propagateInheritedName || !previousName)) return {};
  if (!forceMatch && normalizeName(tokenName) !== previousName) return {};

  const updates = {};
  if (normalizeName(tokenName) !== nextName) updates.name = nextName;
  if (
    !actorLink
    && normalizeName(deltaName) !== nextName
    && (forceMatch || (deltaName != null && normalizeName(deltaName) === previousName))
  ) {
    updates["delta.name"] = nextName;
  }
  return updates;
}

export function planNpcActorNameConsistency({
  actorType = "",
  actorName = "",
  prototypeTokenName = ""
} = {}) {
  const nextName = normalizeName(actorName);
  const previousPrototypeName = normalizeName(prototypeTokenName);
  if (actorType !== "personnage-non-joueur" || !nextName || previousPrototypeName === nextName) {
    return { kind: "none" };
  }
  return {
    kind: "repair",
    previousPrototypeName,
    nextActorName: nextName,
    updates: { "prototypeToken.name": nextName }
  };
}

export function planDuplicatedActorPrototypeName({
  actorName = "",
  prototypeTokenName = "",
  addSource = false,
  duplicateSource = ""
} = {}) {
  const isDuplicate = addSource === true || Boolean(normalizeName(duplicateSource));
  const nextName = normalizeName(actorName);
  if (!isDuplicate || !nextName) return {};
  if (normalizeName(prototypeTokenName) === nextName) return {};
  return { "prototypeToken.name": nextName };
}

export function planLegacyDuplicatedActorNameRepair({
  actorName = "",
  prototypeTokenName = "",
  duplicateSource = "",
  sourceActorName = "",
  sourcePrototypeTokenName = ""
} = {}) {
  const nextName = normalizeName(actorName);
  const inheritedName = normalizeName(prototypeTokenName);
  if (!normalizeName(duplicateSource) || !nextName || !inheritedName || inheritedName === nextName) {
    return { kind: "none" };
  }
  const sourceNames = new Set([
    normalizeName(sourceActorName),
    normalizeName(sourcePrototypeTokenName)
  ].filter(Boolean));
  if (!sourceNames.has(inheritedName)) return { kind: "none" };
  return {
    kind: "repair",
    previousPrototypeName: inheritedName,
    nextActorName: nextName,
    updates: { "prototypeToken.name": nextName }
  };
}

export function createTokenNameController({
  getGame = () => globalThis.game,
  getTokenDocumentsForActor = () => [],
  getProperty = (source, path) => readChangePath(source, path),
  isCharacterLikeActorType = () => false
} = {}) {
  async function syncSceneTokenNamesFromActorName(actor, options = {}) {
    const game = getGame();
    if (!game?.user?.isGM) return 0;
    if (!actor || actor.isToken || !isCharacterLikeActorType(actor.type)) return 0;

    const previousActorName = normalizeName(options.previousActorName);
    const nextActorName = normalizeName(options.nextActorName || actor.name);
    const propagateInheritedName = options.propagateInheritedName === true;
    const forceMatch = options.forceMatch === true || actor.type === "personnage-non-joueur";
    let updatedCount = 0;

    for (const tokenDoc of getTokenDocumentsForActor(actor)) {
      if (!tokenDoc?.update) continue;
      const updates = planPlacedTokenNamePropagation({
        tokenName: tokenDoc.name,
        actorLink: tokenDoc.actorLink === true,
        deltaName: getProperty(tokenDoc, "delta.name"),
        previousActorName,
        nextActorName,
        propagateInheritedName,
        forceMatch
      });
      if (!Object.keys(updates).length) continue;
      try {
        await tokenDoc.update(updates, { bloodmanActorNameSync: true });
        updatedCount += 1;
      } catch (_error) {
        // A token on another scene may be unavailable; continue with the others.
      }
    }
    return updatedCount;
  }

  function getDuplicatedActorPrototypeNameUpdates(actor, options = {}) {
    return planDuplicatedActorPrototypeName({
      actorName: actor?.name,
      prototypeTokenName: actor?.prototypeToken?.name,
      addSource: options?.addSource === true,
      duplicateSource: getProperty(actor, "_stats.duplicateSource")
        || getProperty(actor, "_source._stats.duplicateSource")
    });
  }

  function getLegacyDuplicatedActorNameRepair(actor) {
    const game = getGame();
    const duplicateSource = normalizeName(
      getProperty(actor, "_stats.duplicateSource")
      || getProperty(actor, "_source._stats.duplicateSource")
    );
    const sourceActorId = duplicateSource.startsWith("Actor.")
      ? duplicateSource.slice("Actor.".length).split(".")[0]
      : "";
    const sourceActor = sourceActorId ? game?.actors?.get?.(sourceActorId) : null;
    if (!sourceActor) return { kind: "none" };
    return planLegacyDuplicatedActorNameRepair({
      actorName: actor?.name,
      prototypeTokenName: actor?.prototypeToken?.name,
      duplicateSource,
      sourceActorName: sourceActor.name,
      sourcePrototypeTokenName: sourceActor.prototypeToken?.name
    });
  }

  function getNpcActorNameConsistencyUpdates(actor) {
    return planNpcActorNameConsistency({
      actorType: actor?.type,
      actorName: actor?.name,
      prototypeTokenName: actor?.prototypeToken?.name
    });
  }

  return {
    getDuplicatedActorPrototypeNameUpdates,
    getLegacyDuplicatedActorNameRepair,
    getNpcActorNameConsistencyUpdates,
    syncSceneTokenNamesFromActorName
  };
}

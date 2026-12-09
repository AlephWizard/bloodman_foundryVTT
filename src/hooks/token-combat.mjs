function isCharacterLikeActorType(actorType) {
  return actorType === "personnage" || actorType === "personnage-non-joueur";
}

function getWorldActorForToken(tokenDoc) {
  return (tokenDoc?.actorId ? globalThis.game?.actors?.get?.(tokenDoc.actorId) : null)
    || tokenDoc?.baseActor
    || tokenDoc?.actor
    || null;
}

function getCombatantTokenId(combatant) {
  return String(combatant?.tokenId || combatant?.token?.id || combatant?.token?._id || "");
}

function userOwnsToken(tokenDoc, user) {
  if (!tokenDoc || !user) return false;
  const actor = tokenDoc.actor
    || (tokenDoc.actorId ? globalThis.game?.actors?.get?.(tokenDoc.actorId) : null)
    || null;
  for (const document of [tokenDoc, actor]) {
    if (typeof document?.testUserPermission !== "function") continue;
    try {
      if (document.testUserPermission(user, "OWNER")) return true;
    } catch (_error) {
      // Fall back to the current-client ownership getters below.
    }
  }

  const userId = String(user.id || "");
  const currentUserId = String(globalThis.game?.user?.id || "");
  if (!userId || userId !== currentUserId) return false;
  return Boolean(tokenDoc.isOwner || actor?.isOwner);
}

function clonePlainUpdateData(value) {
  const foundryUtils = globalThis.foundry?.utils;
  if (typeof foundryUtils?.deepClone === "function") return foundryUtils.deepClone(value);
  if (typeof globalThis.structuredClone === "function") {
    try {
      return globalThis.structuredClone(value);
    } catch (_error) {
      // Fall through to the JSON clone for plain update data.
    }
  }
  return JSON.parse(JSON.stringify(value ?? {}));
}

export function buildTokenCombatHooks({
  bmLog,
  getTokenActorType,
  isMissingTokenImage,
  getSafeTokenTextureFallback,
  repairTokenTextureSource,
  applyTransparentTokenEffectBackground,
  refreshBossSoloNpcPvMax,
  getCombatantDisplayName,
  focusActiveCombatantToken,
  resetActiveCombatantMoveGauge,
  resetCombatMovementHistory,
  decrementActiveCombatantTokenHudCounters,
  resetCombatRuntimeKeys,
  isAssistantOrHigherRole,
  stripUpdatePaths,
  tokenImageUpdatePaths,
  getStartedActiveCombat,
  getCombatantForToken,
  getActiveCombatant = combat => combat?.combatant || null,
  normalizeActorMoveGauge,
  getTokenMoveDistanceInCells,
  tokenMoveLimitEpsilon,
  safeWarn,
  t,
  confirmGmMoveLimitOverride,
  setActorMoveGauge,
  syncActorAndPrototypeImageFromTokenImage,
  syncCombatantNameForToken,
  getTokenPvFromUpdate,
  getTokenCurrentPv,
  syncZeroPvStatusForToken,
  syncNpcDeadStatusToZeroPvForToken,
  refreshTokenActionMarkers,
  refreshAllTokenActionMarkers,
  removeTokenActionMarkers,
  ensureActiveCombatantActionMarkers,
  initializeCombatantActionMarkers,
  refreshCombatantActionMarkers,
  clearAllTokenActionMarkers,
  // Only one privileged client must persist shared side effects.
  isPrimaryPrivilegedOperator = () => Boolean(globalThis.game?.user?.isGM)
} = {}) {
  const syncNpcDeadStatusToZeroPv = typeof syncNpcDeadStatusToZeroPvForToken === "function"
    ? syncNpcDeadStatusToZeroPvForToken
    : async () => false;

  function runCombatLifecycleRefresh(combat) {
    focusActiveCombatantToken(combat);
    Promise.resolve(ensureActiveCombatantActionMarkers?.(combat)).catch(error => {
      bmLog.warn("[bloodman] action marker turn reset failed", error);
    });
    resetActiveCombatantMoveGauge(combat).catch(error => {
      bmLog.warn("[bloodman] move:gauge reset failed", error);
    });
    resetCombatMovementHistory(combat).catch(error => {
      bmLog.warn("[bloodman] combat move history reset failed", error);
    });
    decrementActiveCombatantTokenHudCounters(combat).catch(error => {
      bmLog.warn("[bloodman] token HUD turn counter update failed", error);
    });
  }

  function onPreCreateToken(doc) {
    const sourceUpdates = {};
    const actorType = getTokenActorType(doc);
    const worldActor = getWorldActorForToken(doc);
    if (actorType === "personnage") sourceUpdates.actorLink = true;
    if (actorType === "personnage-non-joueur") {
      const actorName = String(worldActor?.name || "").trim();
      if (actorName) {
        sourceUpdates.name = actorName;
        // Match TokenDocument._preCreate: a nested delta initializes its model
        // defaults, while a dotted path can leave required fields undefined.
        if (doc?.actorLink !== true) sourceUpdates.delta = { name: actorName };
      }
    }
    const tokenSrc = String(
      foundry.utils.getProperty(doc, "texture.src")
      || foundry.utils.getProperty(doc, "img")
      || ""
    ).trim();
    const actorImg = String(
      doc?.actor?.img
      || (doc?.actorId ? game.actors?.get(doc.actorId)?.img : "")
      || ""
    ).trim();
    const isCharacterTokenType = isCharacterLikeActorType(actorType);

    if (isCharacterTokenType && actorImg) {
      if (tokenSrc !== actorImg) {
        sourceUpdates["texture.src"] = actorImg;
      }
    } else if (isMissingTokenImage(tokenSrc)) {
      const fallbackSrc = getSafeTokenTextureFallback(doc);
      if (fallbackSrc && fallbackSrc !== tokenSrc) {
        sourceUpdates["texture.src"] = fallbackSrc;
      }
    }
    if (Object.keys(sourceUpdates).length) doc.updateSource(sourceUpdates);
  }

  function onDrawToken(token) {
    void Promise.resolve(repairTokenTextureSource(token)).catch(error => {
      bmLog.warn("[bloodman] draw token texture repair failed", error);
    });
    applyTransparentTokenEffectBackground(token);
    refreshTokenActionMarkers?.(token);
  }

  function onRefreshToken(token) {
    void Promise.resolve(repairTokenTextureSource(token)).catch(error => {
      bmLog.warn("[bloodman] refresh token texture repair failed", error);
    });
    applyTransparentTokenEffectBackground(token);
    refreshTokenActionMarkers?.(token);
  }

  // A lone boss's PV max counts the player characters on its level: placing, removing or moving a
  // player or a lone boss to another level counts again.
  function affectsBossPlayerCount(tokenDoc) {
    const actorType = getTokenActorType(tokenDoc);
    if (actorType === "personnage") return true;
    if (actorType !== "personnage-non-joueur") return false;
    const actor = tokenDoc?.actor || (tokenDoc?.actorId ? game.actors?.get(tokenDoc.actorId) : null);
    return String(actor?.system?.npcRole || "") === "boss-seul";
  }

  async function onCreateToken(tokenDoc) {
    await repairTokenTextureSource(tokenDoc);
    if (!isPrimaryPrivilegedOperator()) return;
    if (!affectsBossPlayerCount(tokenDoc)) return;
    await refreshBossSoloNpcPvMax();
  }

  async function onDeleteToken(tokenDoc) {
    removeTokenActionMarkers?.(tokenDoc?.object);
    if (!isPrimaryPrivilegedOperator()) return;
    if (!affectsBossPlayerCount(tokenDoc)) return;
    await refreshBossSoloNpcPvMax();
  }

  function onPreCreateCombatant(combatant) {
    const name = getCombatantDisplayName(combatant);
    if (name && name !== combatant.name) {
      combatant.updateSource({ name });
    }
  }

  function onCreateCombatant(combatant) {
    Promise.resolve(initializeCombatantActionMarkers?.(combatant)).catch(error => {
      bmLog.warn("[bloodman] action marker combatant init failed", error);
    });
  }

  function onUpdateCombatant(combatant) {
    refreshCombatantActionMarkers?.(combatant);
  }

  function onDeleteCombatant(combatant) {
    const token = combatant?.token?.object || null;
    if (token) removeTokenActionMarkers?.(token);
    else refreshAllTokenActionMarkers?.();
  }

  function onUpdateCombat(combat, changes) {
    if (!changes) return;
    if (changes.active === false) {
      resetCombatRuntimeKeys();
      clearAllTokenActionMarkers?.();
    }
    if (changes.round != null || changes.turn != null || changes.active != null) {
      runCombatLifecycleRefresh(combat);
    }
  }

  function onCombatTurnChange(combat) {
    runCombatLifecycleRefresh(combat);
  }

  function onCombatStart(combat) {
    runCombatLifecycleRefresh(combat);
    refreshAllTokenActionMarkers?.();
  }

  function onDeleteCombat() {
    resetCombatRuntimeKeys();
    clearAllTokenActionMarkers?.();
  }

  function onCanvasReady() {
    refreshAllTokenActionMarkers?.();
  }

  function requestConfirmedGmMoveLimitOverride(tokenDoc, changes, options, context = {}) {
    if (typeof confirmGmMoveLimitOverride !== "function" || typeof tokenDoc?.update !== "function") {
      safeWarn(t("BLOODMAN.Notifications.MoveLimitExceeded", {
        max: context.remaining ?? 0,
        attempted: context.moveCost ?? 0
      }));
      return;
    }

    const confirmedChanges = clonePlainUpdateData(changes || {});
    const confirmedOptions = clonePlainUpdateData(options || {});
    delete confirmedOptions.bloodmanMoveCost;
    delete confirmedOptions.bloodmanMoveCombatId;
    confirmedOptions.bloodmanGmMoveLimitOverrideConfirmed = true;

    void Promise.resolve(confirmGmMoveLimitOverride({
      tokenDoc,
      changes: confirmedChanges,
      options: confirmedOptions,
      ...context
    }))
      .then(confirmed => {
        if (!confirmed) return null;
        return tokenDoc.update(confirmedChanges, confirmedOptions);
      })
      .catch(error => {
        bmLog.warn("[bloodman] GM move limit override confirmation failed", error);
      });
  }

  function onPreUpdateToken(tokenDoc, changes, options, userId) {
    if (!options || typeof options !== "object") options = {};
    const tokenActorType = getTokenActorType(tokenDoc);
    if (tokenActorType === "personnage-non-joueur") {
      const actorName = String(getWorldActorForToken(tokenDoc)?.name || "").trim();
      const hasNameChange = foundry.utils.getProperty(changes, "name") != null;
      const hasDeltaNameChange = foundry.utils.getProperty(changes, "delta.name") != null;
      if (actorName && (hasNameChange || hasDeltaNameChange)) {
        foundry.utils.setProperty(changes, "name", actorName);
        if (tokenDoc?.actorLink !== true) foundry.utils.setProperty(changes, "delta.name", actorName);
      }
    }
    const sourceUserId = String(userId || "");
    const currentUserId = String(game.user?.id || "");
    const sourceUser = sourceUserId ? game.users?.get?.(sourceUserId) : null;
    const updaterUser = sourceUser || (!sourceUserId || sourceUserId === currentUserId ? game.user : null);
    const updaterRole = updaterUser?.role ?? game.user?.role;
    const updaterIsGM = Boolean(updaterUser?.isGM);
    if (!isAssistantOrHigherRole(updaterRole)) {
      const blockedTokenImageUpdate = stripUpdatePaths(changes, tokenImageUpdatePaths);
      if (blockedTokenImageUpdate) {
        const hasRemainingChanges = Object.keys(foundry.utils.flattenObject(changes || {})).length > 0;
        if (!hasRemainingChanges) return false;
      }
    }

    const hasX = foundry.utils.getProperty(changes, "x") != null;
    const hasY = foundry.utils.getProperty(changes, "y") != null;
    if (!hasX && !hasY) return;

    const combat = getStartedActiveCombat();
    if (!combat) return;
    const combatant = getCombatantForToken(combat, tokenDoc);

    if (sourceUserId && currentUserId && sourceUserId !== currentUserId) return;

    if (!updaterIsGM) {
      const activeCombatant = getActiveCombatant(combat);
      const tokenId = String(tokenDoc?.id || tokenDoc?._id || "");
      const isActiveToken = Boolean(
        combatant
        && tokenId
        && getCombatantTokenId(activeCombatant) === tokenId
      );
      if (!isActiveToken || !userOwnsToken(tokenDoc, updaterUser)) {
        safeWarn(t("BLOODMAN.Notifications.MoveRestrictedToActiveTurn"));
        return false;
      }
    }

    if (!combatant) return;

    const actorType = getTokenActorType(tokenDoc);
    if (!isCharacterLikeActorType(actorType)) return;
    const actor = tokenDoc?.actor || (tokenDoc?.actorId ? game.actors?.get(tokenDoc.actorId) : null);
    if (!actor) return;

    const gauge = normalizeActorMoveGauge(actor, { initializeWhenMissing: true });
    const remaining = gauge.value;
    const movedCells = getTokenMoveDistanceInCells(tokenDoc, changes);
    if (!Number.isFinite(movedCells)) return;
    const moveCost = Math.max(0, Math.ceil(Math.max(0, movedCells) - tokenMoveLimitEpsilon));
    if (moveCost <= tokenMoveLimitEpsilon) return;
    if (moveCost > remaining + tokenMoveLimitEpsilon) {
      if (updaterIsGM && options?.bloodmanGmMoveLimitOverrideConfirmed) {
        options.bloodmanMoveCost = moveCost;
        options.bloodmanMoveCombatId = String(combat.id || "");
        return;
      }
      if (updaterIsGM) {
        requestConfirmedGmMoveLimitOverride(tokenDoc, changes, options, {
          actor,
          actorType,
          combat,
          combatant,
          remaining,
          moveCost
        });
        return false;
      }
      safeWarn(t("BLOODMAN.Notifications.MoveLimitExceeded", { max: remaining, attempted: moveCost }));
      return false;
    }

    options.bloodmanMoveCost = moveCost;
    options.bloodmanMoveCombatId = String(combat.id || "");
  }

  async function onUpdateToken(tokenDoc, changes, options, userId) {
    const hasTokenImageChange = foundry.utils.getProperty(changes, "texture.src") != null
      || foundry.utils.getProperty(changes, "img") != null;
    const sourceUserId = String(userId || "");
    const currentUserId = String(game.user?.id || "");
    const isSourceUser = sourceUserId ? sourceUserId === currentUserId : Boolean(game.user?.isGM);
    if (hasTokenImageChange && !options?.bloodmanSkipActorImageSync && isPrimaryPrivilegedOperator()) {
      await syncActorAndPrototypeImageFromTokenImage(tokenDoc);
    }
    const moveCost = Number(options?.bloodmanMoveCost);
    const startedCombat = getStartedActiveCombat();
    const isCombatMove = startedCombat
      && String(options?.bloodmanMoveCombatId || "") === String(startedCombat.id || "")
      && Boolean(getCombatantForToken(startedCombat, tokenDoc));
    if (isCombatMove && Number.isFinite(moveCost) && moveCost > tokenMoveLimitEpsilon && isSourceUser) {
      const actorType = getTokenActorType(tokenDoc);
      if (isCharacterLikeActorType(actorType)) {
        const actor = tokenDoc?.actor || (tokenDoc?.actorId ? game.actors?.get(tokenDoc.actorId) : null);
        if (actor) {
          const gauge = normalizeActorMoveGauge(actor, { initializeWhenMissing: true });
          const nextValue = Math.max(0, gauge.value - moveCost);
          await setActorMoveGauge(actor, nextValue, gauge.max);
        }
      }
    }

    if (!isPrimaryPrivilegedOperator()) return;
    if (foundry.utils.getProperty(changes, "name") != null) {
      await syncCombatantNameForToken(tokenDoc);
    }
    if (Object.prototype.hasOwnProperty.call(changes || {}, "level") && affectsBossPlayerCount(tokenDoc)) {
      await refreshBossSoloNpcPvMax();
    }
    const actorType = getTokenActorType(tokenDoc);
    if (!isCharacterLikeActorType(actorType)) return;
    const hasStatusUpdate = Object.prototype.hasOwnProperty.call(changes || {}, "statuses")
      || foundry.utils.getProperty(changes, "statuses") != null;
    const pvFromUpdate = getTokenPvFromUpdate(tokenDoc, changes);
    if (pvFromUpdate != null) {
      const pvCurrent = Number.isFinite(pvFromUpdate) ? pvFromUpdate : getTokenCurrentPv(tokenDoc);
      if (Number.isFinite(pvCurrent)) {
        await syncZeroPvStatusForToken(tokenDoc, actorType, pvCurrent);
      }
    }
    if (actorType === "personnage-non-joueur" && hasStatusUpdate) {
      await syncNpcDeadStatusToZeroPv(tokenDoc, actorType);
    }
  }

  return {
    onPreCreateToken,
    onDrawToken,
    onRefreshToken,
    onCreateToken,
    onDeleteToken,
    onPreCreateCombatant,
    onCreateCombatant,
    onUpdateCombatant,
    onDeleteCombatant,
    onUpdateCombat,
    onCombatTurnChange,
    onCombatStart,
    onDeleteCombat,
    onCanvasReady,
    onPreUpdateToken,
    onUpdateToken
  };
}

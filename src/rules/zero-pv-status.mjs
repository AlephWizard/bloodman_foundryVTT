import { bmLog } from "../core/logger.mjs";
import { withDamageDocumentLock } from "./damage-reroll-application.mjs";
import {
  PLAYER_ZERO_PV_STATUS_CANDIDATES,
  ZERO_PV_AUTOMATIC_STATUS_FLAG,
  actorHasStatusInFamily,
  buildStatusFamilyIds,
  getActiveEffectStatusIds,
  getActorStatusEffectDocumentsByFamily,
  getBleedingStatusEffect,
  getDeadStatusEffect,
  getNpcDeadStatusFamilyIds,
  getStatusEffectSyncLockKey,
  getTokenStatusesList,
  isLiveActorEffectDocument,
  removeTokenStatusOverrides,
  runStatusEffectSyncLocked,
  setTokenStatusEffect,
  tokenHasStatusInFamily
} from "./status-effect-sync.mjs";

function defaultGetProperty(source, path) {
  return globalThis.foundry?.utils?.getProperty?.(source, path);
}

function defaultGetGame() {
  return globalThis.game;
}

export function createZeroPvStatusController({
  logger = bmLog,
  getProperty = defaultGetProperty,
  getGame = defaultGetGame,
  getTokenDocumentsForActor = () => [],
  setActorStatePresetActive = async () => false,
  resolveStatePresetSelection = () => ({ ids: [] }),
  applyTransparentTokenEffectBackground = () => {},
  playerZeroPvStatePresetId = "body-injured",
  // Active effect hooks run on every client: only one privileged client may react.
  isPrimaryPrivilegedOperator = () => Boolean(getGame()?.user?.isGM)
} = {}) {
  function getTokenActorType(tokenDoc) {
    const actorType = tokenDoc?.actor?.type;
    if (actorType) return actorType;
    const game = getGame();
    const worldActorType = tokenDoc?.actorId ? game?.actors?.get?.(tokenDoc.actorId)?.type : "";
    return worldActorType || "";
  }

  function isPvBarAttribute(attribute) {
    if (!attribute) return false;
    return /(^|\.)resources\.pv(\.|$)/.test(String(attribute));
  }

  function getTokenBarPvValue(tokenDoc) {
    const bar1Value = Number(getProperty(tokenDoc, "bar1.value"));
    const bar1Attr = getProperty(tokenDoc, "bar1.attribute");
    if (Number.isFinite(bar1Value) && isPvBarAttribute(bar1Attr)) return bar1Value;
    const bar2Value = Number(getProperty(tokenDoc, "bar2.value"));
    const bar2Attr = getProperty(tokenDoc, "bar2.attribute");
    if (Number.isFinite(bar2Value) && isPvBarAttribute(bar2Attr)) return bar2Value;
    return NaN;
  }

  function getTokenCurrentPv(tokenDoc) {
    const deltaCurrent = Number(getProperty(tokenDoc, "delta.system.resources.pv.current"));
    const actorDataCurrent = Number(getProperty(tokenDoc, "actorData.system.resources.pv.current"));
    const actorCurrent = Number(tokenDoc?.actor?.system?.resources?.pv?.current);
    const barCurrent = getTokenBarPvValue(tokenDoc);
    const isLinked = tokenDoc?.actorLink === true;
    if (isLinked) {
      if (Number.isFinite(actorCurrent)) return actorCurrent;
      if (Number.isFinite(deltaCurrent)) return deltaCurrent;
      if (Number.isFinite(actorDataCurrent)) return actorDataCurrent;
    } else {
      if (Number.isFinite(deltaCurrent)) return deltaCurrent;
      if (Number.isFinite(actorDataCurrent)) return actorDataCurrent;
      if (Number.isFinite(barCurrent)) return barCurrent;
      if (Number.isFinite(actorCurrent)) return actorCurrent;
    }
    if (Number.isFinite(barCurrent)) return barCurrent;
    const game = getGame();
    const worldActorCurrent = Number(game?.actors?.get?.(tokenDoc?.actorId)?.system?.resources?.pv?.current);
    return worldActorCurrent;
  }

  function getTokenPvFromUpdate(tokenDoc, changes) {
    const deltaCurrent = getProperty(changes, "delta.system.resources.pv.current");
    if (deltaCurrent != null) return Number(deltaCurrent);
    const actorDataCurrent = getProperty(changes, "actorData.system.resources.pv.current");
    if (actorDataCurrent != null) return Number(actorDataCurrent);
    const legacyCurrent = getProperty(changes, "system.resources.pv.current");
    if (legacyCurrent != null) return Number(legacyCurrent);
    const bar1Value = getProperty(changes, "bar1.value");
    const bar1Attr = getProperty(tokenDoc, "bar1.attribute");
    if (bar1Value != null && isPvBarAttribute(bar1Attr)) return Number(bar1Value);
    const bar2Value = getProperty(changes, "bar2.value");
    const bar2Attr = getProperty(tokenDoc, "bar2.attribute");
    if (bar2Value != null && isPvBarAttribute(bar2Attr)) return Number(bar2Value);
    return null;
  }

  async function syncZeroPvStatusForToken(tokenDoc, actorType, pvCurrent) {
    if (!tokenDoc) return;
    if (actorType !== "personnage" && actorType !== "personnage-non-joueur") return;
    const actor = tokenDoc.actor;
    const key = getStatusEffectSyncLockKey(tokenDoc, actor, ["bloodman-zero-pv-state"]);
    return runStatusEffectSyncLocked(key, async () => {
      // Hooks may reach this queue after a later HP update. Re-read the document,
      // and reconcile again if HP changed while an effect was being created.
      let current = getTokenCurrentPv(tokenDoc);
      if (!Number.isFinite(current)) current = Number(pvCurrent);
      if (!Number.isFinite(current)) return;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await syncZeroPvStatusForTokenUnlocked(tokenDoc, actorType, current);
        const latest = getTokenCurrentPv(tokenDoc);
        if (!Number.isFinite(latest) || (latest <= 0) === (current <= 0)) return;
        current = latest;
      }
    });
  }

  async function syncZeroPvStatusForTokenUnlocked(tokenDoc, actorType, pvCurrent) {
    const isZeroOrLess = Number(pvCurrent) <= 0;
    const automaticOptions = {
      automaticZeroPv: true,
      isCurrent: () => {
        const current = getTokenCurrentPv(tokenDoc);
        return !Number.isFinite(current) || (current <= 0) === isZeroOrLess;
      }
    };
    await syncZeroPvBodyStateForToken(tokenDoc, actorType, isZeroOrLess);
    const bleeding = getBleedingStatusEffect();
    const dead = getDeadStatusEffect();

    const bleedingFamily = buildStatusFamilyIds(bleeding, PLAYER_ZERO_PV_STATUS_CANDIDATES);
    const deadFamily = getNpcDeadStatusFamilyIds(dead);

    if (tokenDoc.actorLink === true) {
      await removeTokenStatusOverrides(tokenDoc, [...bleedingFamily, ...deadFamily]);
    }

    if (actorType === "personnage") {
      // A character killed by a blow taken at 0 PV stays dead while the PV stay at 0: no bleeding
      // then, and the dead status is only removed once the PV come back above 0.
      const tokenActor = tokenDoc?.actor || null;
      const alreadyDead = isZeroOrLess && Boolean(
        (tokenActor && actorHasStatusInFamily(tokenActor, deadFamily)) || tokenHasStatusInFamily(tokenDoc, deadFamily)
      );
      if (bleeding) {
        const okBleed = await setTokenStatusEffect(tokenDoc, bleeding, isZeroOrLess && !alreadyDead, bleedingFamily, automaticOptions);
        if (!okBleed) logger.warn("[bloodman] status:bleeding sync failed", { tokenId: tokenDoc.id, pvCurrent, actorType });
      }
      if (dead && !alreadyDead) {
        const okDeadClear = await setTokenStatusEffect(tokenDoc, dead, false, deadFamily, automaticOptions);
        if (!okDeadClear) logger.warn("[bloodman] status:dead clear failed", { tokenId: tokenDoc.id, pvCurrent, actorType });
      }
    } else {
      if (dead) {
        const okDead = await setTokenStatusEffect(tokenDoc, dead, isZeroOrLess, deadFamily, automaticOptions);
        if (!okDead) logger.warn("[bloodman] status:dead sync failed", { tokenId: tokenDoc.id, pvCurrent, actorType });
      }
      if (bleeding) {
        const okBleedClear = await setTokenStatusEffect(tokenDoc, bleeding, false, bleedingFamily, automaticOptions);
        if (!okBleedClear) logger.warn("[bloodman] status:bleeding clear failed", { tokenId: tokenDoc.id, pvCurrent, actorType });
      }
    }

    if (typeof tokenDoc?.object?.drawEffects === "function") {
      tokenDoc.object.drawEffects();
      applyTransparentTokenEffectBackground(tokenDoc.object);
    }
  }

  async function syncNpcDeadStatusToZeroPvForToken(tokenDoc, actorType = "") {
    if (!tokenDoc) return false;
    const resolvedActorType = String(actorType || getTokenActorType(tokenDoc) || "").trim();
    if (resolvedActorType !== "personnage-non-joueur") return false;

    const deadFamily = getNpcDeadStatusFamilyIds();
    if (!deadFamily.length || !tokenHasStatusInFamily(tokenDoc, deadFamily)) return false;
    const game = getGame();
    const actor = tokenDoc.actor || (tokenDoc.actorId ? game?.actors?.get?.(tokenDoc.actorId) : null);
    const document = tokenDoc.actorLink === true ? actor : tokenDoc;
    if (!document?.update) return false;
    let changed;
    try {
      changed = await withDamageDocumentLock(document, async () => {
        if (!hasManualDeadStatus(tokenDoc, actor, deadFamily)) return false;
        const pvCurrent = getTokenCurrentPv(tokenDoc);
        if (!Number.isFinite(pvCurrent) || pvCurrent <= 0) return false;
        const path = tokenDoc.actorLink === true ? "system.resources.pv.current" : "delta.system.resources.pv.current";
        await document.update({ [path]: 0 }, { bloodmanAllowVitalResourceUpdate: true });
        return true;
      });
    } catch (error) {
      logger.warn("[bloodman] npc dead status HP sync failed", {
        tokenId: tokenDoc.id,
        actorType: resolvedActorType,
        error
      });
      return false;
    }
    if (!changed) return false;
    await syncZeroPvStatusForToken(tokenDoc, resolvedActorType, 0);
    return true;
  }

  async function syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc) {
    const game = getGame();
    if (!game?.user?.isGM || !isPrimaryPrivilegedOperator() || !effectDoc) return false;
    const actor = effectDoc.parent && String(effectDoc.parent.documentName || "") === "Actor"
      ? effectDoc.parent
      : null;
    if (!actor || actor.type !== "personnage-non-joueur") return false;
    const deadFamily = getNpcDeadStatusFamilyIds();
    if (!getActiveEffectStatusIds(effectDoc).some(id => deadFamily.includes(id))) return false;
    if (effectDoc.flags?.bloodman?.[ZERO_PV_AUTOMATIC_STATUS_FLAG] === true) return false;
    if (!isLiveActorEffectDocument(effectDoc)) return false;

    if (actor.isToken) {
      const tokenDoc = actor.token || actor.parent || null;
      if (!tokenDoc) return false;
      return syncNpcDeadStatusToZeroPvForToken(tokenDoc, actor.type);
    }

    if (!deadFamily.length || !actorHasStatusInFamily(actor, deadFamily)) return false;
    const changed = await withDamageDocumentLock(actor, async () => {
      if (!isLiveActorEffectDocument(effectDoc)) return false;
      const pvCurrent = Number(actor.system?.resources?.pv?.current);
      if (!Number.isFinite(pvCurrent) || pvCurrent <= 0) return false;
      await actor.update({ "system.resources.pv.current": 0 }, { bloodmanAllowVitalResourceUpdate: true });
      return true;
    });
    if (!changed) return false;
    await syncZeroPvStatusForActor(actor);
    return true;
  }

  function hasManualDeadStatus(tokenDoc, actor, deadFamily) {
    const effects = getActorStatusEffectDocumentsByFamily(actor, deadFamily);
    if (effects.some(effect => effect.flags?.bloodman?.[ZERO_PV_AUTOMATIC_STATUS_FLAG] !== true)) return true;
    const automatic = tokenDoc.flags?.bloodman?.zeroPvAutomaticStatuses || [];
    return getTokenStatusesList(tokenDoc).some(id => deadFamily.includes(id) && !automatic.includes(id));
  }

  // Killing blow: a character or an NPC hit while already at 0 PV dies. The bleeding drop is
  // replaced by the skull of the dead status, on every token of the actor.
  async function markActorDead(actor) {
    const actorType = actor?.type || "";
    if (actorType !== "personnage" && actorType !== "personnage-non-joueur") return false;
    const dead = getDeadStatusEffect();
    if (!dead) return false;
    const bleeding = getBleedingStatusEffect();
    const bleedingFamily = buildStatusFamilyIds(bleeding, PLAYER_ZERO_PV_STATUS_CANDIDATES);
    const deadFamily = getNpcDeadStatusFamilyIds(dead);
    const tokenDocs = actor.isToken ? [actor.token].filter(Boolean) : getTokenDocumentsForActor(actor);
    if (!tokenDocs.length) {
      if (typeof actor.toggleStatusEffect !== "function") return false;
      if (bleeding?.id) await actor.toggleStatusEffect(bleeding.id, { active: false });
      await actor.toggleStatusEffect(dead.id, { active: true, overlay: false });
      return true;
    }
    for (const tokenDoc of tokenDocs) {
      const lockKey = getStatusEffectSyncLockKey(tokenDoc, tokenDoc?.actor || actor, ["bloodman-zero-pv-state"]);
      await runStatusEffectSyncLocked(lockKey, async () => {
        if (bleeding) await setTokenStatusEffect(tokenDoc, bleeding, false, bleedingFamily);
        await setTokenStatusEffect(tokenDoc, dead, true, deadFamily);
      });
      if (typeof tokenDoc?.object?.drawEffects === "function") {
        tokenDoc.object.drawEffects();
        applyTransparentTokenEffectBackground(tokenDoc.object);
      }
      // A linked actor carries the status for all its tokens: one pass is enough.
      if (tokenDoc.actorLink) break;
    }
    return true;
  }

  // A reroll replaces a killing blow by a hit with no damage: the character is down again, not dead
  // (dead removed, bleeding back while the PV stay at 0). An NPC at 0 PV stays dead by its own rule.
  async function clearKillingBlowDeath(actor) {
    if (actor?.type !== "personnage") return false;
    const dead = getDeadStatusEffect();
    if (!dead) return false;
    const bleeding = getBleedingStatusEffect();
    const bleedingFamily = buildStatusFamilyIds(bleeding, PLAYER_ZERO_PV_STATUS_CANDIDATES);
    const deadFamily = getNpcDeadStatusFamilyIds(dead);
    const tokenDocs = actor.isToken ? [actor.token].filter(Boolean) : getTokenDocumentsForActor(actor);
    if (!tokenDocs.length) {
      if (typeof actor.toggleStatusEffect !== "function") return false;
      await actor.toggleStatusEffect(dead.id, { active: false });
      if (bleeding?.id && Number(actor.system?.resources?.pv?.current) <= 0) {
        await actor.toggleStatusEffect(bleeding.id, { active: true, overlay: false });
      }
      return true;
    }
    for (const tokenDoc of tokenDocs) {
      const lockKey = getStatusEffectSyncLockKey(tokenDoc, tokenDoc?.actor || actor, ["bloodman-zero-pv-state"]);
      await runStatusEffectSyncLocked(lockKey, async () => {
        await setTokenStatusEffect(tokenDoc, dead, false, deadFamily);
        if (bleeding && getTokenCurrentPv(tokenDoc) <= 0) await setTokenStatusEffect(tokenDoc, bleeding, true, bleedingFamily);
      });
      if (typeof tokenDoc?.object?.drawEffects === "function") {
        tokenDoc.object.drawEffects();
        applyTransparentTokenEffectBackground(tokenDoc.object);
      }
      if (tokenDoc.actorLink) break;
    }
    return true;
  }

  async function syncZeroPvStatusForActor(actor) {
    const actorType = actor?.type || "";
    if (actorType !== "personnage" && actorType !== "personnage-non-joueur") return;
    const pvCurrent = Number(actor.system?.resources?.pv?.current);
    if (!Number.isFinite(pvCurrent)) return;
    for (const tokenDoc of getTokenDocumentsForActor(actor)) {
      if (!tokenDoc?.actorLink) continue;
      await syncZeroPvStatusForToken(tokenDoc, actorType, pvCurrent);
    }
  }

  async function syncInjuredStateStatusForActor(actor, active, { automaticZeroPv = false } = {}) {
    const actorType = actor?.type || "";
    if (actorType !== "personnage" && actorType !== "personnage-non-joueur") return false;
    const bleeding = getBleedingStatusEffect();
    const dead = getDeadStatusEffect();
    const primaryEffect = actorType === "personnage" ? bleeding : dead;
    const secondaryEffect = actorType === "personnage" ? dead : bleeding;
    if (!primaryEffect) return false;
    const bleedingFamily = buildStatusFamilyIds(bleeding, PLAYER_ZERO_PV_STATUS_CANDIDATES);
    const deadFamily = getNpcDeadStatusFamilyIds(dead);
    const primaryFamily = actorType === "personnage" ? bleedingFamily : deadFamily;
    const secondaryFamily = actorType === "personnage" ? deadFamily : bleedingFamily;
    const tokenDocs = actor.isToken
      ? [actor.token || actor.parent || null].filter(Boolean)
      : getTokenDocumentsForActor(actor);
    let changed = false;
    const targetDocs = tokenDocs.length ? tokenDocs : [{ actor, actorLink: true, id: actor.id }];

    for (const tokenDoc of targetDocs) {
      // Same queue as the 0 PV sync and the killing blow, so they never cross each other.
      const lockKey = getStatusEffectSyncLockKey(tokenDoc, tokenDoc?.actor || actor, ["bloodman-zero-pv-state"]);
      const result = await runStatusEffectSyncLocked(lockKey, async () => {
        const pvCurrent = getTokenCurrentPv(tokenDoc);
        const desired = automaticZeroPv && Number.isFinite(pvCurrent) ? pvCurrent <= 0 : Boolean(active);
        const options = { automaticZeroPv,
          isCurrent: automaticZeroPv ? () => (getTokenCurrentPv(tokenDoc) <= 0) === desired : undefined };
        // A character killed by a blow taken at 0 PV keeps the dead status: no bleeding then.
        const tokenActor = tokenDoc?.actor || actor;
        const keepDead = actorType === "personnage" && desired && Number.isFinite(pvCurrent) && pvCurrent <= 0
          && Boolean((tokenActor && actorHasStatusInFamily(tokenActor, deadFamily)) || tokenHasStatusInFamily(tokenDoc, deadFamily));
        let stepChanged = await setTokenStatusEffect(tokenDoc, primaryEffect, keepDead ? false : desired, primaryFamily, options);
        if (secondaryEffect && !keepDead) {
          const okSecondary = await setTokenStatusEffect(tokenDoc, secondaryEffect, false, secondaryFamily, options);
          stepChanged = stepChanged || okSecondary;
        }
        return stepChanged;
      });
      changed = changed || Boolean(result);
      if (typeof tokenDoc?.object?.drawEffects === "function") {
        tokenDoc.object.drawEffects();
        applyTransparentTokenEffectBackground(tokenDoc.object);
      }
    }
    return changed;
  }

  function resolveInjuredStateActive(label) {
    return resolveStatePresetSelection(label).ids.includes(playerZeroPvStatePresetId);
  }

  async function syncZeroPvBodyStateForToken(tokenDoc, actorType, isZeroOrLess) {
    if (!tokenDoc) return;

    const game = getGame();
    const actor = tokenDoc.actorLink === true
      ? (tokenDoc.actor || (tokenDoc.actorId ? game?.actors?.get?.(tokenDoc.actorId) : null))
      : (tokenDoc.actor || null);
    if (!actor) return;

    await syncZeroPvBodyStateForActor(actor, actorType, isZeroOrLess);
  }

  async function syncZeroPvBodyStateForActor(actor, actorType, isZeroOrLess) {
    if (!actor) return;
    const resolvedActorType = String(actorType || actor.type || "").trim();
    if (resolvedActorType !== "personnage" && resolvedActorType !== "personnage-non-joueur") return;
    const current = Number(actor.system?.resources?.pv?.current);
    const active = Number.isFinite(current) ? current <= 0 : isZeroOrLess;
    await setActorStatePresetActive(actor, playerZeroPvStatePresetId, active, { bloodmanAutomaticZeroPv: true });
  }

  return {
    getTokenActorType,
    isPvBarAttribute,
    getTokenBarPvValue,
    getTokenCurrentPv,
    getTokenPvFromUpdate,
    syncZeroPvStatusForToken,
    syncNpcDeadStatusToZeroPvForToken,
    syncNpcDeadStatusToZeroPvFromActiveEffect,
    syncZeroPvStatusForActor,
    markActorDead,
    clearKillingBlowDeath,
    syncInjuredStateStatusForActor,
    resolveInjuredStateActive,
    syncZeroPvBodyStateForToken,
    syncZeroPvBodyStateForActor
  };
}

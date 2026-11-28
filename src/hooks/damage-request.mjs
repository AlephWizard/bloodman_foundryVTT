import { buildAppliedDamageUpdate, rememberAppliedDamage, withDamageDocumentLock } from "../rules/damage-reroll-application.mjs";
import { getEffectiveProtectionPA } from "../rules/damage-protection.mjs";
import { toBooleanFlag } from "../rules/damage-payload-fields.mjs";

export function buildDamageRequestHooks({
  toFiniteNumber,
  wasDamageRequestProcessed,
  rememberDamageRequest,
  resolveDamageTokenDocument,
  resolveDamageActors,
  resolveDamageCurrent,
  resolveCombatTargetName,
  postDamageTakenChatMessage,
  emitDamageAppliedMessage,
  applyDamageToActor,
  getProtectionPA = null,
  safeWarn,
  t,
  bmLog
} = {}) {
  async function handleIncomingDamageRequest(data, source = "socket") {
    if (!data || !globalThis.game?.user?.isGM) return;
    const requestId = typeof data.requestId === "string" ? data.requestId : "";
    if (requestId && wasDamageRequestProcessed(requestId)) return;
    if (requestId) rememberDamageRequest(requestId);

    bmLog.debug("damage:recv", { source, ...data });

    const tokenDoc = await resolveDamageTokenDocument(data);
    const { tokenActor, uuidActor, worldActor } = await resolveDamageActors(tokenDoc, data);
    const share = Number(data.damage);
    if (!Number.isFinite(share) || share <= 0) return;
    const penetration = Math.max(0, Math.floor(toFiniteNumber(data.penetration ?? data.penetration_plus, 0)));
    const ignoreArmor = toBooleanFlag(data.ignoreArmor);
    const tokenIsLinked = tokenDoc ? tokenDoc.actorLink === true : data.targetActorLink === true;
    const fallbackCurrent = Number(data.targetPvCurrent);
    const fallbackPA = Number(data.targetPA);
    const fallbackName = resolveCombatTargetName(
      data.targetName || tokenDoc?.name,
      tokenActor?.name || uuidActor?.name || worldActor?.name,
      "Cible"
    );
    const attackerName = String(data.attackerName || "").trim();
    const sourceName = String(data.itemName || data.sourceName || "").trim();
    const formula = String(data.damageFormula || data.formula || "").trim() || "1d4";
    const rollResults = Array.isArray(data.rollResults) ? data.rollResults : [];
    const bonusBrut = Math.max(0, Math.floor(toFiniteNumber(data.bonus_brut ?? data.bonusBrut, 0)));
    const rolledTotalDamage = Number.isFinite(Number(data.totalDamage)) ? Number(data.totalDamage) : share;
    const confirmDamage = async (result, { remember = true } = {}) => {
      const actor = tokenActor || uuidActor || worldActor;
      const document = tokenDoc && !tokenIsLinked ? tokenDoc : actor;
      const target = { tokenUuid: tokenDoc?.uuid || data.tokenUuid || "",
        tokenId: tokenDoc?.id || data.tokenId || "", actorId: tokenDoc?.actorId || data.actorId || "" };
      if (remember) await rememberAppliedDamage(document, data, target, result, share);
      emitDamageAppliedMessage(data, result, tokenDoc, share);
    };
    const postDamageSummary = async (result, targetName, assignedDamage) => {
      if (!result) return;
      await postDamageTakenChatMessage({
        name: targetName,
        amount: result.finalDamage,
        pa: result.paEffective,
        speakerAlias: attackerName || targetName,
        attackerName,
        formula,
        rollResults,
        bonusBrut,
        penetration: result.penetration,
        rolledTotalDamage,
        assignedDamage,
        paInitial: result.paInitial,
        paEffective: result.paEffective,
        finalDamage: result.finalDamage,
        hpBefore: result.hpBefore,
        hpAfter: result.hpAfter,
        sourceName,
        ignoreArmor: result.ignoreArmor === true
      });
    };

    if (tokenDoc && !tokenIsLinked) {
      let result;
      try {
        result = await withDamageDocumentLock(tokenDoc, async () => {
          // TokenDocument.actor can be replaced when its delta changes: read it inside the lock.
          const currentActor = tokenDoc.actor || tokenActor;
          const current = resolveDamageCurrent(tokenDoc, currentActor, fallbackCurrent);
          if (!Number.isFinite(current)) return null;
          const pa = currentActor && typeof getProtectionPA === "function"
            ? Number(getProtectionPA(currentActor)) : fallbackPA;
          const paInitial = Number.isFinite(pa) ? pa : 0;
          const paEffective = getEffectiveProtectionPA(paInitial, penetration, ignoreArmor);
          const finalDamage = Math.max(0, share - paEffective);
          const hpAfter = Math.max(0, current - finalDamage);
          const applied = { finalDamage, penetration, ignoreArmor, paInitial, paEffective, hpBefore: current, hpAfter };
          const target = { tokenUuid: tokenDoc.uuid || data.tokenUuid || "",
            tokenId: tokenDoc.id || data.tokenId || "", actorId: tokenDoc.actorId || data.actorId || "" };
          // Save HP and the contribution replaced by a future reroll together.
          await tokenDoc.update({
            "delta.system.resources.pv.current": hpAfter,
            ...buildAppliedDamageUpdate(data, target, applied, share, tokenDoc)
          }, { bloodmanAllowVitalResourceUpdate: true });
          return applied;
        });
      } catch (error) {
        bmLog.error("damage:update tokenDoc failed", { error });
        safeWarn(t("BLOODMAN.Notifications.DamageApplyFailed"));
        return;
      }
      if (!result) return;
      const { paInitial, paEffective, finalDamage, hpBefore: current, hpAfter: nextValue } = result;
      await postDamageSummary(result, fallbackName, share);
      await confirmDamage(result, { remember: false });
      bmLog.debug("damage:output", {
        degats_selectionnes: String(data.degats || data.damageLabel || data.damageFormula || "").toUpperCase(),
        jet_de: Array.isArray(data.rollResults) ? data.rollResults : [],
        bonus_brut: Math.max(0, Math.floor(toFiniteNumber(data.bonus_brut ?? data.bonusBrut, 0))),
        penetration,
        armure_initiale: paInitial,
        armure_effective: paEffective,
        degats_totaux: finalDamage,
        points_de_vie_avant: current,
        points_de_vie_apres: nextValue,
        icones_a_afficher: nextValue <= 0 ? [(tokenActor?.type === "personnage-non-joueur" ? "mort" : "sang")] : [],
        erreur: null
      });
      return;
    }

    if (tokenActor) {
      bmLog.debug("damage:apply token-actor", { share, actorId: tokenActor.id, actorName: tokenActor.name });
      const result = await applyDamageToActor(tokenActor, share, {
        targetName: fallbackName,
        penetration,
        ignoreArmor,
        speakerAlias: attackerName || fallbackName,
        attackerName,
        formula,
        rollResults,
        bonusBrut,
        rolledTotalDamage,
        assignedDamage: share,
        sourceName
      });
      if (result) {
        await confirmDamage(result);
        bmLog.debug("damage:output", {
          degats_selectionnes: String(data.degats || data.damageLabel || data.damageFormula || "").toUpperCase(),
          jet_de: Array.isArray(data.rollResults) ? data.rollResults : [],
          bonus_brut: Math.max(0, Math.floor(toFiniteNumber(data.bonus_brut ?? data.bonusBrut, 0))),
          penetration: result.penetration,
          armure_initiale: result.paInitial,
          armure_effective: result.paEffective,
          degats_totaux: result.finalDamage,
          points_de_vie_avant: result.hpBefore,
          points_de_vie_apres: result.hpAfter,
          icones_a_afficher: result.hpAfter <= 0 ? [(tokenActor.type === "personnage-non-joueur" ? "mort" : "sang")] : [],
          erreur: null
        });
      }
      return;
    }
    if (uuidActor) {
      bmLog.debug("damage:apply uuid-actor", { share, actorId: uuidActor.id, actorName: uuidActor.name });
      const result = await applyDamageToActor(uuidActor, share, {
        targetName: fallbackName,
        penetration,
        ignoreArmor,
        speakerAlias: attackerName || fallbackName,
        attackerName,
        formula,
        rollResults,
        bonusBrut,
        rolledTotalDamage,
        assignedDamage: share,
        sourceName
      });
      if (result) {
        await confirmDamage(result);
      }
      return;
    }
    if (worldActor) {
      bmLog.debug("damage:apply world-actor", { share, actorId: worldActor.id, actorName: worldActor.name });
      const result = await applyDamageToActor(worldActor, share, {
        targetName: fallbackName,
        penetration,
        ignoreArmor,
        speakerAlias: attackerName || fallbackName,
        attackerName,
        formula,
        rollResults,
        bonusBrut,
        rolledTotalDamage,
        assignedDamage: share,
        sourceName
      });
      if (result) {
        await confirmDamage(result);
      }
      return;
    }
    if (Number.isFinite(fallbackCurrent)) {
      const paInitial = Number.isFinite(fallbackPA) ? fallbackPA : 0;
      const paEffective = getEffectiveProtectionPA(paInitial, penetration, ignoreArmor);
      const finalDamage = Math.max(0, share - paEffective);
      const result = {
        finalDamage,
        penetration,
        ignoreArmor,
        paInitial,
        paEffective,
        hpBefore: fallbackCurrent,
        hpAfter: Math.max(0, fallbackCurrent - finalDamage)
      };
      await postDamageSummary(result, fallbackName, share);
      return;
    }
    safeWarn(t("BLOODMAN.Notifications.DamageTargetResolveFailed"));
  }

  return {
    handleIncomingDamageRequest
  };
}

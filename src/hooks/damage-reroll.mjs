import { applyDamageReroll } from "../rules/damage-reroll-application.mjs";

export function buildDamageRerollHooks({
  toFiniteNumber,
  validateNumericEquality,
  resolveAttackerActorInstancesForDamageApplied,
  normalizeRerollTarget,
  getRerollTargetKey,
  isSameRerollTarget,
  getActorInstancesById,
  wasRerollRequestProcessed,
  rememberRerollRequest,
  isDamageRerollItemType,
  normalizeRerollTargets,
  resolveDamageTokenDocument,
  toBooleanFlag,
  getTokenCurrentPv,
  getProtectionPA,
  resolveCombatTargetName,
  applyDamageToActor,
  postDamageTakenChatMessage,
  getTokenActorType,
  syncZeroPvStatusForToken,
  logDamageRerollValidation,
  emitDamageAppliedMessage,
  bmLog
} = {}) {
  async function handleDamageAppliedMessage(data) {
    if (!data) return;
    const attackerUserId = String(data.attackerUserId || "");
    const localUserId = String(globalThis.game?.user?.id || "");
    if (attackerUserId && attackerUserId !== localUserId) return;
    const attackers = resolveAttackerActorInstancesForDamageApplied(data);
    if (!attackers.length) return;
    if (!attackerUserId && !attackers.some(actor => actor.isOwner)) return;
    const rollId = String(data.rollId || "");
    const itemId = String(data.itemId || "");
    const target = normalizeRerollTarget(data.target || {});
    const key = getRerollTargetKey(target);

    let context = attackers[0]?._lastDamageReroll;
    if (!context || context.rollId !== rollId) {
      context = {
        kind: String(data.kind || "item-damage"),
        rollId,
        itemId,
        itemType: String(data.itemType || ""),
        itemName: String(data.itemName || ""),
        attackerId: String(data.attackerId || data.attaquant_id || attackers[0]?.id || ""),
        attackerUserId: String(data.attackerUserId || ""),
        attackerUuid: String(data.attackerUuid || ""),
        formula: String(data.damageFormula || "1d4"),
        degats: String(data.damageLabel || data.degats || "").trim().toUpperCase(),
        bonusBrut: Math.max(0, Math.floor(toFiniteNumber(data.bonusBrut ?? data.bonus_brut, 0))),
        rollKeepHighest: data.rollKeepHighest === true,
        penetration: Math.max(0, Math.floor(toFiniteNumber(data.penetration, 0))),
        ignoreArmor: toBooleanFlag(data.ignoreArmor),
        totalDamage: Number(data.totalDamage),
        targets: []
      };
    }
    if (!context.itemId) context.itemId = itemId;
    if (!context.itemType && data.itemType) context.itemType = String(data.itemType);
    if (!context.itemType && context.itemId) {
      for (const attacker of attackers) {
        const candidateType = attacker?.items?.get(context.itemId)?.type;
        if (candidateType) {
          context.itemType = String(candidateType);
          break;
        }
      }
    }
    context.itemType = String(context.itemType || "").toLowerCase();
    context.kind = String(context.kind || "item-damage");
    if (!context.itemName && data.itemName) context.itemName = String(data.itemName);
    if (!context.formula && data.damageFormula) context.formula = String(data.damageFormula);
    if (!context.degats && (data.damageLabel || data.degats)) context.degats = String(data.damageLabel || data.degats).trim().toUpperCase();
    if (!Number.isFinite(Number(context.bonusBrut)) && Number.isFinite(Number(data.bonusBrut ?? data.bonus_brut))) {
      context.bonusBrut = Math.max(0, Math.floor(toFiniteNumber(data.bonusBrut ?? data.bonus_brut, 0)));
    }
    if (typeof context.rollKeepHighest !== "boolean") {
      context.rollKeepHighest = data.rollKeepHighest === true;
    }
    if (typeof context.ignoreArmor !== "boolean") {
      context.ignoreArmor = toBooleanFlag(data.ignoreArmor);
    }
    if (!Number.isFinite(Number(context.penetration)) && Number.isFinite(Number(data.penetration))) {
      context.penetration = Math.max(0, Math.floor(toFiniteNumber(data.penetration, 0)));
    }
    if (!Number.isFinite(Number(context.totalDamage)) && Number.isFinite(Number(data.totalDamage))) {
      context.totalDamage = Number(data.totalDamage);
    }

    const existing = context.targets.find(entry => isSameRerollTarget(entry, target));
    if (existing) {
      if (Number(target.revision || 0) < Number(existing.revision || 0)) return;
      Object.assign(existing, target, { pending: false,
        confirmedRevision: Number(target.revision || 0), confirmedShare: target.share });
      if (!Number.isFinite(Number(existing.baseShare))) {
        existing.baseShare = Math.max(0, Math.floor(Number(existing.share || 0)));
      }
    } else if (key || target.actorId || target.tokenId || target.tokenUuid) {
      context.targets.push({
        ...target,
        pending: false,
        confirmedRevision: Number(target.revision || 0), confirmedShare: target.share,
        baseShare: Math.max(0, Math.floor(Number(target.share || 0)))
      });
    }

    const itemRerollState = {
      itemId: context.itemId,
      rollId: context.rollId,
      at: Date.now(),
      damage: context
    };
    const actorInstances = [];
    const seen = new Set();
    for (const actor of attackers) {
      for (const instance of getActorInstancesById(actor.id)) {
        const keyRef = String(instance.uuid || `${instance.id}:${instance.parent?.uuid || instance.parent?.id || "world"}`);
        if (seen.has(keyRef)) continue;
        seen.add(keyRef);
        actorInstances.push(instance);
      }
    }
    if (!actorInstances.length) {
      for (const actor of attackers) {
        const keyRef = String(actor.uuid || `${actor.id}:${actor.parent?.uuid || actor.parent?.id || "world"}`);
        if (seen.has(keyRef)) continue;
        seen.add(keyRef);
        actorInstances.push(actor);
      }
    }
    for (const actorInstance of actorInstances) {
      actorInstance._lastDamageReroll = context;
      actorInstance._lastItemReroll = itemRerollState;
      if (actorInstance.sheet?.rendered) actorInstance.sheet.render(false);
    }
  }

  async function handleDamageRerollRequest(data) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requestId = String(data.requestId || "");
    const kind = String(data.kind || "item-damage");
    if (kind !== "item-damage") return;
    const attackerActor = currentGame.actors?.get(String(data.attackerId || "")) || null;
    let itemType = String(data.itemType || "").toLowerCase();
    if (!isDamageRerollItemType(itemType)) {
      const attacker = attackerActor;
      const item = attacker?.items?.get(String(data.itemId || ""));
      itemType = String(item?.type || itemType).toLowerCase();
    }
    if (!isDamageRerollItemType(itemType)) {
      bmLog.warn("reroll:ignored non-damage item", {
        rollId: data.rollId,
        itemId: data.itemId,
        itemType
      });
      return;
    }
    const targets = normalizeRerollTargets(data.targets);
    if (!targets.length) return;
    const penetration = Math.max(0, Math.floor(toFiniteNumber(data.penetration, 0)));
    const attackerName = String(data.attackerName || attackerActor?.name || "").trim();
    const sourceName = String(data.itemName || "").trim();
    const formula = String(data.damageFormula || "").trim() || "1d4";
    const rollResults = Array.isArray(data.rollResults) ? data.rollResults : [];
    const bonusBrut = Math.max(0, Math.floor(toFiniteNumber(data.bonusBrut ?? data.bonus_brut, 0)));
    const rolledTotalDamage = Number.isFinite(Number(data.totalDamage)) ? Number(data.totalDamage) : 0;
    bmLog.debug("reroll:recv", {
      attackerUserId: data.attackerUserId,
      attackerId: data.attackerId,
      rollId: data.rollId,
      itemId: data.itemId,
      totalDamage: data.totalDamage,
      penetration,
      targetCount: targets.length
    });

    let complete = true;
    for (const target of targets) {
      const tokenDoc = await resolveDamageTokenDocument(target);
      const linked = tokenDoc ? Boolean(tokenDoc.actorLink) : toBooleanFlag(target.targetActorLink);
      const actor = tokenDoc?.actor || currentGame.actors?.get(target.actorId) || null;
      const document = linked ? actor : tokenDoc;
      const result = await applyDamageReroll({
        document, data, target,
        currentHp: () => linked ? actor?.system?.resources?.pv?.current : getTokenCurrentPv(tokenDoc),
        maxHp: () => actor?.system?.resources?.pv?.max,
        hpPath: linked ? "system.resources.pv.current" : "delta.system.resources.pv.current",
        paInitial: getProtectionPA(actor), penetration, share: target.share
      });
      if (!result) {
        complete = false;
        bmLog.warn("reroll:missing or stale confirmed application", { rollId: data.rollId, target });
        continue;
      }
      if (!result.duplicate) {
        const targetName = resolveCombatTargetName(target.targetName || tokenDoc?.name, actor?.name, "Cible");
        await postDamageTakenChatMessage({
          name: targetName, amount: result.finalDamage, pa: result.paEffective,
          speakerAlias: attackerName || targetName, attackerName, formula, rollResults, bonusBrut,
          penetration, rolledTotalDamage, assignedDamage: target.share,
          paInitial: result.paInitial, paEffective: result.paEffective,
          finalDamage: result.finalDamage, hpBefore: result.hpBefore, hpAfter: result.hpAfter, sourceName,
          ignoreArmor: result.ignoreArmor === true, isReroll: true
        });
        if (tokenDoc) {
          const actorType = getTokenActorType(tokenDoc);
          if (actorType) await syncZeroPvStatusForToken(tokenDoc, actorType, result.hpAfter);
        }
        logDamageRerollValidation("gm-socket-target", {
          rollId: data.rollId, itemId: data.itemId, itemType,
          previousFinalDamage: result.previousFinalDamage, finalDamage: result.finalDamage,
          damageDelta: result.damageDelta, hpBefore: result.hpBefore, hpAfter: result.hpAfter
        });
      }
      emitDamageAppliedMessage({ ...data, ...target }, result, tokenDoc, result.share);
    }
    if (complete && requestId) rememberRerollRequest?.(requestId);
  }

  return {
    handleDamageAppliedMessage,
    handleDamageRerollRequest
  };
}

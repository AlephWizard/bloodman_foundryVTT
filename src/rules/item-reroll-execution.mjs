import { applyDamageReroll } from "./damage-reroll-application.mjs";

function defaultNormalizeRerollTarget(target) {
  return target && typeof target === "object" ? target : {};
}

export function createItemRerollExecutionRules({
  normalizeRerollTarget,
  normalizeRerollTargets,
  resolveDamageTokenDocument,
  toBooleanFlag,
  getActorById,
  getProtectionPA,
  getTokenCurrentPv,
  estimateRerollHpBefore,
  validateNumericEquality,
  getTokenActorType,
  syncZeroPvStatusForToken,
  resolveCombatTargetName,
  applyDamageToActor,
  buildLocalTokenRerollResult,
  postDamageTakenChatMessage,
  computeExpectedHpAfter,
  logDamageRerollValidation,
  buildItemDamageRerollPayload,
  hasSocket,
  socketEmit,
  systemSocket,
  getActiveGMUserIds,
  enableChatTransportFallback,
  createChatMessage,
  rerollRequestChatMarkup,
  logDebug,
  createRequestId
} = {}) {
  const normalizeTarget = typeof normalizeRerollTarget === "function"
    ? normalizeRerollTarget
    : defaultNormalizeRerollTarget;
  const normalizeTargets = typeof normalizeRerollTargets === "function"
    ? normalizeRerollTargets
    : targets => (Array.isArray(targets) ? targets : []);
  const resolveTokenDocument = typeof resolveDamageTokenDocument === "function"
    ? resolveDamageTokenDocument
    : async () => null;
  const toBool = typeof toBooleanFlag === "function"
    ? toBooleanFlag
    : value => Boolean(value);
  const resolveActorById = typeof getActorById === "function"
    ? getActorById
    : () => null;
  const getPa = typeof getProtectionPA === "function"
    ? getProtectionPA
    : () => 0;
  const getTokenPv = typeof getTokenCurrentPv === "function"
    ? getTokenCurrentPv
    : () => Number.NaN;
  const estimateHpBefore = typeof estimateRerollHpBefore === "function"
    ? estimateRerollHpBefore
    : () => Number.NaN;
  const validateEqual = typeof validateNumericEquality === "function"
    ? validateNumericEquality
    : (a, b) => Number(a) === Number(b);
  const getActorType = typeof getTokenActorType === "function"
    ? getTokenActorType
    : () => "";
  const syncZeroPv = typeof syncZeroPvStatusForToken === "function"
    ? syncZeroPvStatusForToken
    : async () => {};
  const resolveTargetName = typeof resolveCombatTargetName === "function"
    ? resolveCombatTargetName
    : (tokenName, actorName, fallback = "Cible") => tokenName || actorName || fallback;
  const applyActorDamage = typeof applyDamageToActor === "function"
    ? applyDamageToActor
    : async () => null;
  const buildLocalResult = typeof buildLocalTokenRerollResult === "function"
    ? buildLocalTokenRerollResult
    : () => null;
  const postDamageMessage = typeof postDamageTakenChatMessage === "function"
    ? postDamageTakenChatMessage
    : async () => {};
  const computeExpectedHp = typeof computeExpectedHpAfter === "function"
    ? computeExpectedHpAfter
    : () => Number.NaN;
  const logValidation = typeof logDamageRerollValidation === "function"
    ? logDamageRerollValidation
    : () => {};
  const buildPayload = typeof buildItemDamageRerollPayload === "function"
    ? buildItemDamageRerollPayload
    : payload => payload;
  const hasSocketTransport = typeof hasSocket === "function"
    ? hasSocket
    : () => false;
  const emitSocket = typeof socketEmit === "function"
    ? socketEmit
    : () => {};
  const resolveGMIds = typeof getActiveGMUserIds === "function"
    ? getActiveGMUserIds
    : () => [];
  const shouldUseChatFallback = Boolean(enableChatTransportFallback);
  const createChat = typeof createChatMessage === "function"
    ? createChatMessage
    : async () => null;
  const rerollRequestMarkup = String(rerollRequestChatMarkup || "");
  const debugLog = typeof logDebug === "function"
    ? logDebug
    : () => {};
  const randomId = typeof createRequestId === "function"
    ? createRequestId
    : () => Math.random().toString(36).slice(2);

  async function relayItemRerollToGMs({
    context = null,
    itemId = "",
    itemType = "",
    itemName = "",
    actorId = "",
    attackerUserId = "",
    totalDamage = 0,
    rollResults = [],
    allocations = []
  } = {}) {
    const requestId = randomId();
    const socketTargets = normalizeTargets(allocations, { includeAliases: true });
    const rerollPayload = buildPayload({
      requestId,
      attackerUserId,
      attackerId: actorId,
      context,
      itemId,
      itemType,
      itemName,
      totalDamage,
      rollResults,
      targets: socketTargets
    });

    let sent = hasSocketTransport() && emitSocket(systemSocket, rerollPayload) !== false;
    const gmIds = resolveGMIds();
    if (shouldUseChatFallback && gmIds.length) {
      const message = await createChat({
        content: rerollRequestMarkup,
        whisper: gmIds,
        flags: { bloodman: { rerollDamageRequest: rerollPayload } }
      }).catch(() => null);
      sent = sent || Boolean(message);
    }
    if (!sent) for (const target of allocations) target.pending = false;

    debugLog("reroll:send", {
      requestId,
      attackerUserId: attackerUserId || "",
      attackerId: context?.attackerId || actorId || "",
      rollId: context?.rollId,
      itemId: context?.itemId || itemId || "",
      itemType: context?.itemType || itemType || "",
      totalDamage,
      penetration: context?.penetration,
      targets: socketTargets
    });

    return { requestId, socketTargets, rerollPayload, sent };
  }

  async function applyLocalItemRerollTargets({
    allocations = [],
    penetrationValue = 0,
    damageContext = {},
    validationMeta = {},
    defaultTargetName = "Cible"
  } = {}) {
    const attackerName = String(damageContext?.attackerName || "").trim();
    const sourceName = String(damageContext?.sourceName || "").trim();
    const formula = String(damageContext?.formula || "").trim() || "1d4";
    const rollResults = Array.isArray(damageContext?.rollResults) ? damageContext.rollResults : [];
    const bonusBrut = Math.max(0, Math.floor(Number(damageContext?.bonusBrut) || 0));
    const rolledTotalDamage = Number.isFinite(Number(damageContext?.totalDamage))
      ? Number(damageContext.totalDamage)
      : 0;
    for (const rawTarget of allocations) {
      const target = normalizeTarget(rawTarget);
      const tokenDoc = await resolveTokenDocument(target);
      const linked = tokenDoc ? Boolean(tokenDoc.actorLink) : toBool(target.targetActorLink);
      const actor = tokenDoc?.actor || resolveActorById(target.actorId) || null;
      const result = await applyDamageReroll({
        document: linked ? actor : tokenDoc,
        data: { ...validationMeta, attackerId: damageContext.attackerId || validationMeta.attackerId },
        target,
        currentHp: () => linked ? actor?.system?.resources?.pv?.current : getTokenPv(tokenDoc),
        maxHp: () => actor?.system?.resources?.pv?.max,
        hpPath: linked ? "system.resources.pv.current" : "delta.system.resources.pv.current",
        paInitial: getPa(actor), penetration: penetrationValue, share: target.share
      });
      if (!result) throw new Error("Relance impossible : application initiale non confirmee ou revision perimee.");
      Object.assign(rawTarget, { share: result.share, finalDamage: result.finalDamage,
        hpBefore: result.hpBefore, hpAfter: result.hpAfter, revision: result.revision,
        confirmedRevision: result.revision, confirmedShare: result.share, pending: false });
      if (result.duplicate) continue;
      const targetName = resolveTargetName(target.targetName || tokenDoc?.name, actor?.name, defaultTargetName);
      await postDamageMessage({
        name: targetName, amount: result.finalDamage, pa: result.paEffective,
        speakerAlias: attackerName || targetName, attackerName, formula, rollResults, bonusBrut,
        penetration: penetrationValue, rolledTotalDamage, assignedDamage: target.share,
        paInitial: result.paInitial, paEffective: result.paEffective, finalDamage: result.finalDamage,
        hpBefore: result.hpBefore, hpAfter: result.hpAfter, sourceName,
        ignoreArmor: result.ignoreArmor === true, isReroll: true
      });
      if (tokenDoc) {
        const actorType = getActorType(tokenDoc);
        if (actorType) await syncZeroPv(tokenDoc, actorType, result.hpAfter);
      }
      logValidation("local-target", { ...validationMeta,
        previousFinalDamage: result.previousFinalDamage, finalDamage: result.finalDamage,
        damageDelta: result.damageDelta, hpBefore: result.hpBefore, hpAfter: result.hpAfter });
    }
  }

  return {
    relayItemRerollToGMs,
    applyLocalItemRerollTargets
  };
}

import { toCheckboxBoolean } from "../core/value-normalization.mjs";
import { validateRollFormula } from "../rules/roll-formula.mjs";

const ACTOR_REQUEST_TYPES = new Set([
  "updateVitalResources", "updateActorSheetData", "deleteActorItem",
  "reorderActorItems", "transferActorItem", "consumeCombatActionMarker", "healActor"
]);

export function isPrivilegedRequester(user) {
  return Boolean(user?.isGM || Number(user?.role ?? 0) >= Number(globalThis.CONST?.USER_ROLES?.ASSISTANT ?? 3));
}

export function getAuthenticatedRequestContext(senderId, gameRef = globalThis.game) {
  const id = String(senderId || "").trim();
  const requester = id ? gameRef?.users?.get?.(id) : null;
  if (!requester || String(requester.id || "") !== id || requester.active === false
    || (!requester.isGM && Number(requester.role ?? 0) <= 0)) return null;
  return { senderId: id, requester };
}

export function getRequestUser(context, gameRef = globalThis.game) {
  const authenticated = getAuthenticatedRequestContext(context?.senderId, gameRef);
  return authenticated && authenticated.requester === context?.requester ? authenticated.requester : null;
}

export function userOwnsDocument(document, user) {
  if (!document || !user) return false;
  if (isPrivilegedRequester(user)) return true;
  const ownerLevel = Number(globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
  try {
    return typeof document.testUserPermission === "function"
      && document.testUserPermission(user, ownerLevel, { exact: false }) === true;
  } catch (_error) {
    return false;
  }
}

export async function resolveRequestActor({ uuid = "", id = "" } = {}, gameRef = globalThis.game) {
  const actorId = String(id || "").trim();
  const actorUuid = String(uuid || "").trim();
  if (actorUuid) {
    if (typeof globalThis.fromUuid !== "function") return null;
    try {
      const resolved = await globalThis.fromUuid(actorUuid);
      const actor = resolved?.documentName === "Actor" ? resolved : resolved?.actor;
      if (!actor || (actorId && actor.id !== actorId)) return null;
      return actor;
    } catch (_error) {
      return null;
    }
  }
  return actorId ? gameRef?.actors?.get?.(actorId) || null : null;
}

export function getRequestItemRuntimeType(item) {
  const rawType = String(item?.type || "").trim().toLowerCase();
  if (rawType !== "objet" || !String(item?.system?.link?.parentItemId || "").trim()) return rawType;
  const originalType = String(item?.system?.link?.originalItemType || "").trim().toLowerCase();
  if (originalType === "pouvoir" || originalType === "aptitude") return originalType;
  if (Object.hasOwn(item.system || {}, "usableEnabled") && !Object.hasOwn(item.system || {}, "useEnabled")) return "pouvoir";
  return rawType;
}

export function isHealingRequestItem(item) {
  const type = getRequestItemRuntimeType(item);
  return type === "soin" || (
    ["pouvoir", "aptitude", "objet"].includes(type)
    && toCheckboxBoolean(item?.system?.healEnabled, false)
    && Boolean(String(item?.system?.healDie || "").trim())
  );
}

export function getHealingRequestMaximum(formula) {
  const validation = validateRollFormula(formula, "d4");
  if (!validation.valid) return Number.NaN;
  const normalized = validation.normalized;
  // Additions/subtractions of plain dice have an exact finite bound. Richer
  // formulas (including exploding dice) can legitimately exceed a maximized
  // base die, so do not invent a ceiling for those existing item formulas.
  if (!/^[+-]?(?:\d+d\d+|\d+(?:\.\d+)?)(?:[+-](?:\d+d\d+|\d+(?:\.\d+)?))*$/.test(normalized)) return Infinity;
  let maximum = 0;
  for (const term of normalized.match(/[+-]?(?:\d+d\d+|\d+(?:\.\d+)?)/g) || []) {
    const match = term.match(/^([+-]?)(\d+)d(\d+)$/);
    if (!match) maximum += Number(term);
    else {
      const count = Number(match[2]);
      const faces = Number(match[3]);
      maximum += match[1] === "-" ? -count : count * faces;
    }
  }
  return maximum;
}

// Foundry appends the authenticated sender id as a separate socket argument.
// Payload identity fields are display data, never evidence of who sent a request.
export async function authorizeSystemRequest(rawData, senderId, gameRef = globalThis.game) {
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) return null;
  const context = getAuthenticatedRequestContext(senderId, gameRef);
  if (!context) return null;
  const { requester } = context;
  const data = { ...rawData, requesterId: context.senderId, requesterUserId: context.senderId };
  const type = String(data.type || "");
  if (ACTOR_REQUEST_TYPES.has(type)) return { data, context };
  if (type === "damageApplied") return isPrivilegedRequester(requester) ? { data, context } : null;
  // Visual only: the "0" over a token after a hit with no damage. Sent by whoever applied the
  // damage, the GM or the owner of the target.
  if (type === "tokenDamageAbsorbed") {
    const actor = await resolveRequestActor({ uuid: data.actorUuid }, gameRef);
    return actor && userOwnsDocument(actor, requester) ? { data, context } : null;
  }
  // Visual only: where a blow comes from, sent by the attacker just before the damage.
  if (type === "tokenHitSource") {
    if (!Number.isFinite(Number(data.x)) || !Number.isFinite(Number(data.y)) || !String(data.targetTokenUuid || "")) return null;
    if (isPrivilegedRequester(requester)) return { data, context };
    const actor = await resolveRequestActor({ uuid: data.sourceActorUuid }, gameRef);
    return actor && userOwnsDocument(actor, requester) ? { data, context } : null;
  }
  if (type === "adjustChaosDice") {
    const delta = Number(data.delta);
    if (!Number.isFinite(delta) || delta === 0) return null;
    if (isPrivilegedRequester(requester)) return { data, context };
    const actor = await resolveRequestActor({ uuid: data.actorUuid, id: data.actorId }, gameRef);
    if (data.operation !== "playerReroll" || delta !== 1 || actor?.type !== "personnage" || !userOwnsDocument(actor, requester)) return null;
    return { data, context };
  }
  const isDamage = type === "applyDamage" || type === "rerollDamage";
  const isPopup = ["damageConfigPopup", "damageSplitPopup", "powerUsePopup"].includes(type);
  if (!isDamage && !isPopup) return null;
  const actor = await resolveRequestActor({
    uuid: isDamage ? data.attackerUuid : data.actorUuid,
    id: isDamage ? (data.attackerId || data.attaquant_id) : data.actorId
  }, gameRef);
  if (!userOwnsDocument(actor, requester)) return null;
  if (isDamage) {
    data.attackerId = actor.id;
    data.attaquant_id = actor.id;
    data.attackerName = actor.name;
    data.attackerUserId = context.senderId;
  } else {
    data.actorName = actor.name;
    for (const field of ["requestId", "eventId"]) {
      const id = String(rawData[field] || "").trim();
      if (id) data[field] = `${context.senderId}:${id}`;
    }
    if (type === "powerUsePopup") {
      const item = actor.items?.get?.(String(data.itemId || data.powerId || ""));
      if (!["pouvoir", "aptitude"].includes(getRequestItemRuntimeType(item))) return null;
    }
  }
  return { data, context };
}

import {
  getRequestUser, isPrivilegedRequester, isHealingRequestItem, getHealingRequestMaximum,
  resolveRequestActor, userOwnsDocument
} from "./request-security.mjs";
import { createRequestRetentionTracker } from "../rules/request-dedupe.mjs";
import { withDamageDocumentLock } from "../rules/damage-reroll-application.mjs";
import { isSameActor } from "../rules/actor-identity.mjs";

function flattenRequestUpdate(source, prefix = "", target = {}) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return target;
  for (const [key, value] of Object.entries(source)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (path.split(".").some(part => ["__proto__", "prototype", "constructor"].includes(part))) continue;
    if (value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype) {
      flattenRequestUpdate(value, path, target);
    } else target[path] = value;
  }
  return target;
}

function readActorPath(actor, path) {
  return path.split(".").reduce((value, key) => value?.[key], actor);
}

// Relay permissions come from the authenticated owner and the requested fields,
// not client-supplied allow* flags which execute under the receiving GM account.
function prepareSheetRelayUpdate(source, actor, requester) {
  const privileged = isPrivilegedRequester(requester);
  const basicPlayer = Number(requester.role ?? 0) <= Number(globalThis.CONST?.USER_ROLES?.PLAYER ?? 1);
  const update = flattenRequestUpdate(source);
  if (!requester.isGM) {
    for (const path of Object.keys(update)) {
      if (path === "system.equipment" || path === "system.-=equipment"
        || /^system\.equipment\.(?:-=)?carriedItemsMax(?:\.|$)/.test(path)) delete update[path];
    }
  }
  if (!privileged) {
    for (const path of Object.keys(update)) {
      if (path !== "name" && !path.startsWith("system.")) delete update[path];
      if (basicPlayer && /^system\.resources\.(pv|pp)\.max$/.test(path)) delete update[path];
      if (/^system\.resources\.(pv|pp)\.current$/.test(path)) {
        const value = Number(update[path]);
        const max = Number(readActorPath(actor, path.replace(/current$/, "max")));
        if (!Number.isFinite(value) || !Number.isFinite(max)) delete update[path];
        else update[path] = Math.max(0, Math.min(Math.floor(value), Math.max(0, max)));
      }
      if (basicPlayer && /^system\.characteristics\.[^.]+\.base$/.test(path)) {
        const root = path.slice(0, -5);
        const oldBase = Number(readActorPath(actor, path));
        const oldXp = readActorPath(actor, `${root}.xp`);
        const nextXp = update[`${root}.xp`];
        const growth = Number(update[path]) === oldBase + 1 || Number(update[path]) === oldBase;
        const xpReady = Array.isArray(oldXp) && oldXp.length === 3 && oldXp.every(value => value === true);
        const xpReset = Array.isArray(nextXp) && nextXp.length === 3 && nextXp.every(value => value === false);
        if (!growth || !xpReady || !xpReset) delete update[path];
      }
    }
  }
  return {
    update,
    allowCharacteristicBase: Object.keys(update).some(path => /^system\.characteristics\.[^.]+\.base$/.test(path)),
    allowVitalResourceUpdate: Object.keys(update).some(path => /^system\.resources\.(pv|pp)\.(current|max)$/.test(path)),
    allowAmmoUpdate: Object.keys(update).some(path => /^system\.(ammo(?:\.|$)|ammoPool(?:\.|$)|ammoActiveIndex$)/.test(path))
  };
}

function isCharacterLikeActor(actor) {
  return actor?.type === "personnage" || actor?.type === "personnage-non-joueur";
}

export function buildActorSocketRequestHandlers({
  canUserRoleEditCharacteristics,
  vitalResourcePaths,
  resolveActorForVitalResourceUpdate,
  resolveActorForSheetRequest,
  normalizeVitalResourceValue,
  sanitizeActorUpdateForRole,
  hasActorUpdatePayload,
  flattenObject,
  toFiniteNumber,
  applyActorItemTransfer,
  getActorById,
  fromUuid,
  getHealingRollMaximum = getHealingRequestMaximum
} = {}) {
  const healRequests = createRequestRetentionTracker({ retentionMs: 120_000 });

  async function handleVitalResourceUpdateRequest(data, context) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requester = getRequestUser(context, currentGame);
    if (!requester) return;
    const requesterRole = requester?.role ?? 0;
    if (typeof canUserRoleEditCharacteristics === "function") {
      if (!canUserRoleEditCharacteristics(requesterRole)) return;
    } else {
      return;
    }

    const path = String(data.path || "");
    if (!vitalResourcePaths?.has(path)) return;

    const actor = await resolveActorForVitalResourceUpdate(data);
    if (!isCharacterLikeActor(actor) || !userOwnsDocument(actor, requester)) return;

    const normalizedValue = typeof normalizeVitalResourceValue === "function"
      ? normalizeVitalResourceValue({
        path,
        value: data.value,
        pvMax: actor.system?.resources?.pv?.max,
        ppMax: actor.system?.resources?.pp?.max
      })
      : data.value;
    await actor.update({ [path]: normalizedValue });
  }

  async function handleActorSheetUpdateRequest(data, context) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requester = getRequestUser(context, currentGame);
    if (!requester) return;
    const requesterRole = requester?.role ?? 0;
    const actor = await resolveActorForSheetRequest(data);
    if (!isCharacterLikeActor(actor) || !userOwnsDocument(actor, requester)) return;

    const { update, allowCharacteristicBase, allowVitalResourceUpdate, allowAmmoUpdate } = prepareSheetRelayUpdate(data.updateData || {}, actor, requester);
    const sanitized = typeof sanitizeActorUpdateForRole === "function"
      ? sanitizeActorUpdateForRole(update, requesterRole, {
        actor,
        allowCharacteristicBase,
        allowVitalResourceUpdate,
        allowAmmoUpdate,
        enforceCharacteristicBaseRange: actor.type === "personnage"
      })
      : update;

    const hasPayload = typeof hasActorUpdatePayload === "function"
      ? hasActorUpdatePayload(sanitized, flattenObject)
      : Boolean(sanitized && typeof sanitized === "object" && Object.keys(sanitized).length > 0);
    if (!hasPayload) return;

    await actor.update(sanitized, {
      bloodmanAllowCharacteristicBase: allowCharacteristicBase,
      bloodmanAllowVitalResourceUpdate: allowVitalResourceUpdate,
      bloodmanAllowAmmoUpdate: allowAmmoUpdate
    });
  }

  async function handleDeleteItemRequest(data, context) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requester = getRequestUser(context, currentGame);
    if (!requester) return;
    const initialActor = await resolveActorForSheetRequest(data);
    if (!initialActor) return;

    const extractItemIdFromUuid = uuid => {
      const raw = String(uuid || "");
      const match = raw.match(/Item\.([^\.]+)$/);
      return match?.[1] || "";
    };

    const actorCandidates = [];
    const addActor = candidate => {
      if (!candidate) return;
      if (actorCandidates.some(existing => existing?.id === candidate?.id && existing?.uuid === candidate?.uuid)) return;
      actorCandidates.push(candidate);
    };

    addActor(initialActor);
    const worldActorId = String(data.actorBaseId || data.actorId || "");
    if (worldActorId) addActor(currentGame.actors?.get(worldActorId) || null);
    if (initialActor?.isToken && initialActor?.token?.actorId) {
      addActor(currentGame.actors?.get(initialActor.token.actorId) || null);
    }

    const requestedItemId = String(data.itemId || "") || extractItemIdFromUuid(data.itemUuid);
    const candidateItemIds = [];
    if (requestedItemId) candidateItemIds.push(requestedItemId);
    const uuidItemId = extractItemIdFromUuid(data.itemUuid);
    if (uuidItemId && !candidateItemIds.includes(uuidItemId)) candidateItemIds.push(uuidItemId);

    const deleteFromActorById = async (actor, itemId) => {
      if (!actor || !itemId) return false;
      if (!userOwnsDocument(actor, requester)) return false;
      if (!actor.items?.has(itemId)) return false;
      try {
        await actor.deleteEmbeddedDocuments("Item", [itemId], { render: false });
        return true;
      } catch (_error) {
        const item = actor.items?.get(itemId);
        if (!item) return false;
        try {
          await item.delete();
          return true;
        } catch (_fallbackError) {
          return false;
        }
      }
    };

    for (const actor of actorCandidates) {
      for (const itemId of candidateItemIds) {
        if (await deleteFromActorById(actor, itemId)) return;
      }
    }

    const itemName = String(data.itemName || "").trim().toLowerCase();
    const itemType = String(data.itemType || "").trim().toLowerCase();
    if (itemName) {
      for (const actor of actorCandidates) {
        const match = actor?.items?.find(item => {
          if (!item) return false;
          if (String(item.name || "").trim().toLowerCase() !== itemName) return false;
          if (itemType && String(item.type || "").trim().toLowerCase() !== itemType) return false;
          return true;
        });
        if (match && await deleteFromActorById(actor, match.id)) return;
      }
    }
  }

  async function handleReorderActorItemsRequest(data, context) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requester = getRequestUser(context, currentGame);
    if (!requester) return;
    const actor = await resolveActorForSheetRequest(data);
    if (!isCharacterLikeActor(actor)) return;
    const ownerLevel = Number(globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
    const hasOwnerAccess = typeof actor.testUserPermission === "function"
      ? actor.testUserPermission(requester, ownerLevel, { exact: false })
      : false;
    if (!hasOwnerAccess) return;

    const requestedUpdates = Array.isArray(data.updates) ? data.updates : [];
    if (!requestedUpdates.length) return;

    const normalizeNumber = typeof toFiniteNumber === "function"
      ? toFiniteNumber
      : (value, fallback = 0) => {
        const numeric = Number(value);
        return Number.isFinite(numeric) ? numeric : Number(fallback) || 0;
      };
    const safeUpdates = requestedUpdates
      .map(entry => {
        const itemId = String(entry?._id || entry?.id || "").trim();
        if (!itemId || !actor.items?.has(itemId)) return null;
        const fallbackSort = normalizeNumber(actor.items.get(itemId)?.sort, 0);
        const sortValue = Math.max(0, Math.floor(normalizeNumber(entry?.sort, fallbackSort)));
        return { _id: itemId, sort: sortValue };
      })
      .filter(Boolean);
    if (!safeUpdates.length) return;

    await actor.updateEmbeddedDocuments("Item", safeUpdates);
  }

  async function resolveActorReference({ uuid = "", id = "", baseId = "" } = {}) {
    const worldActorId = String(baseId || id || "").trim();
    const worldActor = worldActorId ? getActorById?.(worldActorId) || null : null;
    const actorUuid = String(uuid || "").trim();
    if (actorUuid && typeof fromUuid === "function") {
      const resolved = await fromUuid(actorUuid).catch(() => null);
      const actor = resolved?.documentName === "Actor"
        ? resolved
        : (resolved?.actor?.documentName === "Actor" ? resolved.actor : null);
      if (actor) {
        if (actor.isToken && actor.token?.actorLink && worldActor) return worldActor;
        return actor;
      }
    }
    return worldActor;
  }

  async function handleActorItemTransferRequest(data, context) {
    const currentGame = globalThis.game;
    if (!data || !currentGame?.user?.isGM) return;
    const requester = getRequestUser(context, currentGame);
    if (!requester) return;

    const targetActor = await resolveActorReference({
      uuid: data.targetActorUuid,
      id: data.targetActorId,
      baseId: data.targetActorBaseId
    });
    if (!isCharacterLikeActor(targetActor)) return;

    const ownerLevel = Number(globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
    const canManageTarget = typeof targetActor.testUserPermission === "function"
      ? targetActor.testUserPermission(requester, ownerLevel, { exact: false })
      : Boolean(targetActor.isOwner);
    if (!canManageTarget) return;

    const entries = [];
    for (const entry of Array.isArray(data.entries) ? data.entries : []) {
      const sourceActor = await resolveActorReference({
        uuid: entry?.sourceActorUuid,
        id: entry?.sourceActorId,
        baseId: entry?.sourceActorBaseId
      });
      if (!sourceActor || isSameActor(sourceActor, targetActor)) continue;

      if (!userOwnsDocument(sourceActor, requester)) continue;

      const itemId = String(entry?.itemId || "").trim();
      let droppedItem = itemId ? sourceActor.items?.get?.(itemId) || null : null;
      if (!droppedItem && entry?.itemUuid && typeof fromUuid === "function") {
        const resolvedItem = await fromUuid(entry.itemUuid).catch(() => null);
        if (isSameActor(resolvedItem?.parent, sourceActor)) droppedItem = resolvedItem;
      }
      if (!droppedItem) {
        const itemName = String(entry?.itemName || "").trim();
        const itemType = String(entry?.itemType || "").trim().toLowerCase();
        droppedItem = sourceActor.items?.find?.(item => {
          if (!item || String(item.name || "").trim() !== itemName) return false;
          if (itemType && String(item.type || "").trim().toLowerCase() !== itemType) return false;
          return true;
        }) || null;
      }
      if (!droppedItem) continue;
      entries.push({ droppedItem, sourceActor });
    }

    if (!entries.length || typeof applyActorItemTransfer !== "function") return;
    await applyActorItemTransfer({
      targetActor,
      transferEntries: entries,
      currentUser: currentGame.user,
      ownerLevel,
      isGM: true
    });
  }

  async function handleHealActorRequest(data, context) {
    const currentGame = globalThis.game;
    const requester = getRequestUser(context, currentGame);
    if (!data || !requester || !currentGame?.user?.isGM) return;
    const requestId = String(data.requestId || "").trim();
    if (!requestId) return;
    const key = `${context.senderId}:${requestId}`;
    if (healRequests.wasRequestProcessed(key)) return;
    const sourceActor = await resolveRequestActor({ uuid: data.sourceActorUuid, id: data.sourceActorId }, currentGame);
    if (!userOwnsDocument(sourceActor, requester)) return;
    const item = sourceActor.items?.get?.(String(data.itemId || ""));
    if (!isHealingRequestItem(item)) return;
    const amount = Number(data.amount);
    const maximum = Number(getHealingRollMaximum(String(item.system?.healDie || "d4")));
    if (!Number.isFinite(amount) || amount <= 0 || Number.isNaN(maximum) || amount > maximum) return;
    const target = await resolveRequestActor({ uuid: data.targetActorUuid, id: data.targetActorId }, currentGame);
    if (!isCharacterLikeActor(target)) return;
    if (healRequests.wasRequestProcessed(key)) return;
    healRequests.rememberRequest(key);
    const targetDocument = target.isToken && target.token?.actorLink !== true ? target.token : target;
    await withDamageDocumentLock(targetDocument || target, async () => {
      const current = Number(target.system?.resources?.pv?.current);
      const max = Number(target.system?.resources?.pv?.max);
      if (!Number.isFinite(current) || !Number.isFinite(max)) return;
      const next = max > 0 ? Math.min(current + amount, max) : current + amount;
      await target.update({ "system.resources.pv.current": Math.max(0, next) }, { bloodmanAllowVitalResourceUpdate: true });
    });
  }

  return {
    handleVitalResourceUpdateRequest,
    handleActorSheetUpdateRequest,
    handleDeleteItemRequest,
    handleReorderActorItemsRequest,
    handleActorItemTransferRequest,
    handleHealActorRequest
  };
}

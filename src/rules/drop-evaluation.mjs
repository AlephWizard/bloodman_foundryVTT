import { normalizeCarriedItemInventorySlots } from "./carried-item-slots.mjs";
import { isSameActor } from "./actor-identity.mjs";

export function createDropEvaluationRules({
  fromDropData,
  roundCurrencyValue,
  getDropItemQuantity,
  getDroppedItemUnitPrice,
  getDropItemTemplateChildren,
  carriedItemTypes,
  shouldCountCarriedItem,
  getCarriedItemSlots
} = {}) {
  const resolveDropData = typeof fromDropData === "function"
    ? fromDropData
    : async () => null;
  const roundCurrency = typeof roundCurrencyValue === "function"
    ? roundCurrencyValue
    : value => Number(value) || 0;
  const getQuantity = typeof getDropItemQuantity === "function"
    ? getDropItemQuantity
    : () => 1;
  const getUnitPrice = typeof getDroppedItemUnitPrice === "function"
    ? getDroppedItemUnitPrice
    : () => ({ ok: true, value: 0 });
  const getTemplateChildren = typeof getDropItemTemplateChildren === "function"
    ? getDropItemTemplateChildren
    : item => {
      const linkData = item?.system?.link;
      if (!linkData || typeof linkData !== "object") return [];
      const normalizedEnabled = String(linkData.equiperAvecEnabled ?? "").trim().toLowerCase();
      const enabled = linkData.equiperAvecEnabled === true
        || linkData.equiperAvecEnabled === 1
        || normalizedEnabled === "true"
        || normalizedEnabled === "1"
        || normalizedEnabled === "on"
        || normalizedEnabled === "yes";
      return enabled && Array.isArray(linkData.equiperAvecTemplates)
        ? linkData.equiperAvecTemplates.filter(entry => entry && typeof entry === "object")
        : [];
    };
  const carriedTypes = carriedItemTypes instanceof Set
    ? carriedItemTypes
    : new Set(Array.isArray(carriedItemTypes) ? carriedItemTypes : []);
  const shouldCountCarried = typeof shouldCountCarriedItem === "function"
    ? shouldCountCarriedItem
    : () => true;
  const resolveCarriedItemSlots = typeof getCarriedItemSlots === "function"
    ? getCarriedItemSlots
    : () => 1;

  function resolveDroppedItemSourceActor(droppedItem) {
    if (!droppedItem) return null;
    if (droppedItem.actor) return droppedItem.actor;

    const parent = droppedItem.parent || null;
    if (!parent) return null;
    if (parent.documentName === "Actor") return parent;
    if (parent.actor?.documentName === "Actor") return parent.actor;
    if (
      parent.items
      && (
        typeof parent.createEmbeddedDocuments === "function"
        || typeof parent.updateEmbeddedDocuments === "function"
        || typeof parent.deleteEmbeddedDocuments === "function"
      )
    ) {
      return parent;
    }
    return null;
  }

  async function resolveActorTransferEntries({
    entries = [],
    targetActorId = "",
    targetActorUuid = ""
  } = {}) {
    const transfers = [];
    for (const entry of entries) {
      const droppedItem = await resolveDropData(entry).catch(() => null);
      if (!droppedItem) continue;
      const sourceActor = resolveDroppedItemSourceActor(droppedItem);
      if (!sourceActor || isSameActor(sourceActor, { id: targetActorId, uuid: targetActorUuid })) continue;
      transfers.push({ entry, droppedItem, sourceActor });
    }
    return transfers;
  }

  async function resolveDropPermissionState({
    entries = [],
    targetActorId = "",
    targetActorUuid = "",
    currentUser = null,
    isGM = false,
    canDropMenuItems = false,
    limitedLevel = 1
  } = {}) {
    if (isGM) return { allowed: true };

    for (const entry of entries) {
      const droppedItem = await resolveDropData(entry).catch(() => null);
      if (!droppedItem) continue;
      const sourceActor = resolveDroppedItemSourceActor(droppedItem);
      if (isSameActor(sourceActor, { id: targetActorId, uuid: targetActorUuid })) continue;
      const isMenuSource = !sourceActor;
      if (isMenuSource && !canDropMenuItems) return { allowed: false, reason: "role" };
      if (sourceActor) continue;
      if (String(droppedItem.pack || "").trim()) continue;

      const hasLimitedAccess = typeof droppedItem.testUserPermission === "function"
        ? droppedItem.testUserPermission(currentUser, limitedLevel, { exact: false })
        : Number(droppedItem.permission ?? 0) >= limitedLevel;
      if (!hasLimitedAccess) return { allowed: false, reason: "permission" };
    }

    return { allowed: true };
  }

  async function resolveDropPurchaseSummary({
    entries = [],
    targetActorId = "",
    targetActorUuid = ""
  } = {}) {
    let totalCost = 0;
    let hasInvalidPrice = false;

    for (const entry of entries) {
      const droppedItem = await resolveDropData(entry).catch(() => null);
      if (!droppedItem) continue;
      const sourceActor = resolveDroppedItemSourceActor(droppedItem);
      if (isSameActor(sourceActor, { id: targetActorId, uuid: targetActorUuid })) continue;
      if (sourceActor) continue;
      const priceState = getUnitPrice(droppedItem);
      if (!priceState.ok) {
        hasInvalidPrice = true;
      } else if (priceState.value > 0) {
        const quantity = getQuantity(entry, droppedItem);
        totalCost += priceState.value * quantity;
      }
      const quantity = getQuantity(entry, droppedItem);
      const templateChildren = getTemplateChildren(droppedItem);
      for (const templateChild of templateChildren) {
        const childPriceState = getUnitPrice(templateChild);
        if (!childPriceState.ok) {
          hasInvalidPrice = true;
          continue;
        }
        if (!(childPriceState.value > 0)) continue;
        totalCost += childPriceState.value * quantity;
      }
    }

    return {
      hasInvalidPrice,
      totalCost: roundCurrency(totalCost)
    };
  }

  async function computeIncomingCarriedItemCount({
    entries = [],
    targetActorId = "",
    targetActorUuid = ""
  } = {}) {
    let incomingCarriedItemCount = 0;
    for (const entry of entries) {
      const droppedItem = await resolveDropData(entry).catch(() => null);
      if (!droppedItem || !carriedTypes.has(droppedItem.type)) continue;
      if (!shouldCountCarried(droppedItem)) continue;
      const sourceActor = resolveDroppedItemSourceActor(droppedItem);
      if (isSameActor(sourceActor, { id: targetActorId, uuid: targetActorUuid })) continue;
      incomingCarriedItemCount += normalizeCarriedItemInventorySlots(resolveCarriedItemSlots(droppedItem));
    }
    return incomingCarriedItemCount;
  }

  return {
    resolveDroppedItemSourceActor,
    resolveActorTransferEntries,
    resolveDropPermissionState,
    resolveDropPurchaseSummary,
    computeIncomingCarriedItemCount
  };
}

import { isSameActor } from "../rules/actor-identity.mjs";
function isHTMLElementLike(value, HTMLElementClass) {
  if (!value) return false;
  if (typeof HTMLElementClass === "function" && value instanceof HTMLElementClass) return true;
  return typeof value.matches === "function" || typeof value.closest === "function";
}

function toItemArray(items) {
  if (!items) return [];
  if (Array.isArray(items)) return items;
  if (Array.isArray(items.contents)) return items.contents;
  return Array.from(items);
}

// The rows a player can drag: a row of a list, and an item "equipped with" another one, shown
// inside the row of that other item.
const LIST_ROW_SELECTOR = "li.item[data-item-id]";
const CHILD_ROW_SELECTOR = "li.equiper-avec-item[data-linked-child-item-id]";
const DRAGGABLE_ROW_SELECTOR = `${LIST_ROW_SELECTOR}, ${CHILD_ROW_SELECTOR}`;

// Several lists of updates sent as one: the updates of one item are joined together.
function mergeItemUpdates(...lists) {
  const byId = new Map();
  for (const update of lists.flat()) {
    const itemId = String(update?._id || "").trim();
    if (!itemId) continue;
    byId.set(itemId, { ...(byId.get(itemId) || {}), ...update, _id: itemId });
  }
  return [...byId.values()];
}

// Order of the rows on the sheet: by sort value, then by id when two values are equal.
function compareItemsForDisplay(left, right, toNumber) {
  const leftSort = toNumber(left?.sort, 0);
  const rightSort = toNumber(right?.sort, 0);
  if (leftSort !== rightSort) return leftSort - rightSort;
  return String(left?.id || "").localeCompare(String(right?.id || ""));
}

export function createActorItemDndController({
  getHTMLElementClass = () => globalThis.HTMLElement,
  getSheetElementWrapper = () => null,
  getGame = () => globalThis.game,
  getUi = () => globalThis.ui,
  getFoundryGeneration = () => 14,
  getDragEventData = () => ({}),
  toFiniteNumber = (value, fallback = 0) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : Number(fallback) || 0;
  },
  startPerfTimer = () => 0,
  endPerfTimer = () => 0,
  logSheetPerformance = () => {},
  requestReorderActorItems = () => false,
  safeWarn = () => {},
  translateWithFallback = (_key, fallback) => fallback,
  getCarriedItemInventorySlots = () => 1,
  sumCarriedItemInventorySlots = items => toItemArray(items).length,
  carriedItemTypes = new Set(),
  carryColumnSet = new Set(),
  carryColumnCapacity = {},
  carryColumnEquipment = "equipment",
  carryColumnObjectsOne = "objects-1",
  carryColumnObjectsTwo = "objects-2",
  carryColumnObjectsThree = "objects-3",
  carryColumnFullReason = "colonne pleine",
  // Scrolls the sheet while a row is dragged near its top or bottom edge (drag-autoscroll.mjs).
  dragAutoscroll = null
} = {}) {
  function getListElement(element) {
    return element?.matches?.(".item-list")
      ? element
      : element?.closest?.(".item-list");
  }

  function getItemListColumnCountFromElement(_sheet, element) {
    const list = getListElement(element);
    if (!list) return 1;
    if (list.classList?.contains("item-list-three-columns")) return 3;
    if (list.classList?.contains("item-list-two-columns")) return 2;
    const rawColumns = Number(list.dataset?.gridColumns || list.getAttribute?.("data-grid-columns") || 1);
    if (!Number.isFinite(rawColumns)) return 1;
    return Math.max(1, Math.floor(rawColumns));
  }

  function getClosestItemListInContainer(container, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    if (!isHTMLElementLike(container, HTMLElementClass)) return null;
    const lists = Array.from(container.querySelectorAll?.("ol.item-list") || [])
      .filter(list => isHTMLElementLike(list, HTMLElementClass));
    if (!lists.length) return null;
    if (lists.length === 1) return lists[0];

    const nativeEvent = eventLike?.originalEvent || eventLike;
    const pointerX = Number(nativeEvent?.clientX);
    const pointerY = Number(nativeEvent?.clientY);
    if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) return lists[0];

    let closest = lists[0];
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const list of lists) {
      const rect = list.getBoundingClientRect?.();
      if (!rect) continue;
      const left = Number(rect.left);
      const right = Number(rect.right);
      const top = Number(rect.top);
      const bottom = Number(rect.bottom);
      if (![left, right, top, bottom].every(Number.isFinite)) continue;
      if (pointerX >= left && pointerX <= right && pointerY >= top && pointerY <= bottom) return list;

      const clampedX = Math.max(left, Math.min(pointerX, right));
      const clampedY = Math.max(top, Math.min(pointerY, bottom));
      const distance = Math.hypot(pointerX - clampedX, pointerY - clampedY);
      if (distance < closestDistance) {
        closest = list;
        closestDistance = distance;
      }
    }
    return closest;
  }

  function getItemListDropTargetFromEvent(sheet, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const currentTarget = isHTMLElementLike(eventLike?.currentTarget, HTMLElementClass)
      ? eventLike.currentTarget
      : null;
    if (currentTarget?.matches?.("ol.item-list")) return currentTarget;
    // Only a block made to receive drops stands for its list: the whole window or the body of the
    // sheet would otherwise stand for whichever list is the closest.
    if (currentTarget?.matches?.("[data-item-list-drop-target='true']")) {
      const currentList = getClosestItemListInContainer(currentTarget, eventLike);
      if (isHTMLElementLike(currentList, HTMLElementClass)) return currentList;
    }
    const target = isHTMLElementLike(nativeEvent?.target, HTMLElementClass) ? nativeEvent.target : null;
    const targetList = target?.closest?.("ol.item-list");
    if (isHTMLElementLike(targetList, HTMLElementClass)) return targetList;
    const dropContainer = target?.closest?.("[data-item-list-drop-target='true']");
    const containerList = getClosestItemListInContainer(dropContainer, eventLike);
    if (isHTMLElementLike(containerList, HTMLElementClass)) return containerList;
    return getItemListBelowDropTarget(sheet, eventLike);
  }

  // Under the last block of a column (empty end of the column, bottom margin of the sheet): the end
  // of the list of that block. Only the blocks marked data-item-list-drop-below count. Without it,
  // an item brought down to the very bottom of a long list fell into that margin and stayed put.
  function getItemListBelowDropTarget(_sheet, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const pointerX = Number(nativeEvent?.clientX);
    const pointerY = Number(nativeEvent?.clientY);
    if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) return null;
    const target = isHTMLElementLike(nativeEvent?.target, HTMLElementClass) ? nativeEvent.target : null;
    const body = target?.closest?.(".sheet-body");
    if (!body?.querySelectorAll) return null;
    let best = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const zone of body.querySelectorAll("[data-item-list-drop-below='true']")) {
      const rect = zone.getBoundingClientRect?.();
      // A block of a closed tab has no size.
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) continue;
      if (pointerX < rect.left || pointerX > rect.right || pointerY < rect.bottom) continue;
      const gap = pointerY - rect.bottom;
      if (gap < bestGap) {
        best = zone;
        bestGap = gap;
      }
    }
    if (!best) return null;
    const list = getClosestItemListInContainer(best, eventLike);
    return isHTMLElementLike(list, HTMLElementClass) ? list : null;
  }

  // A drag of a row of this sheet over the empty part of the sheet body, below a block that takes
  // such drops (see getItemListBelowDropTarget).
  function isBelowItemListDragEvent(sheet, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const target = isHTMLElementLike(nativeEvent?.target, HTMLElementClass) ? nativeEvent.target : null;
    if (!target) return false;
    if (target.closest?.("ol.item-list, [data-item-list-drop-target='true'], [data-equiper-avec-drop='true']")) return false;
    const payload = getItemReorderPayloadFromEvent(sheet, eventLike);
    if (!payload || !isItemReorderPayloadForCurrentActor(sheet, payload)) return false;
    return Boolean(getItemListBelowDropTarget(sheet, eventLike));
  }

  // The rows of a list (not the "equipped with" rows inside them), in their order on the sheet.
  function getListRows(list) {
    return Array.from(list?.children || [])
      .filter(node => node?.matches?.("li.item[data-item-id]"));
  }

  /**
   * Where a dragged row lands in a list:
   * - over a row: before or after it, by the half of the row under the pointer;
   * - over its own row: nowhere (self), it stays where it is;
   * - elsewhere (title, notes, space around the list): above the first row -> first place,
   *   otherwise -> last place.
   * `accepts(item)` tells which rows can serve as a landmark.
   */
  function resolveDropPlacement(sheet, eventLike, list, { sourceId = "", accepts = () => true } = {}) {
    const HTMLElementClass = getHTMLElementClass();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const source = String(sourceId || "");
    let targetLi = nativeEvent?.target?.closest?.("li.item[data-item-id]") || null;
    if (targetLi && !list?.contains?.(targetLi)) targetLi = null;
    if (targetLi) {
      const targetItem = sheet.getItemFromListElement(targetLi);
      if (targetItem && String(targetItem.id || "") === source) {
        return { targetLi, targetItem, sortBefore: false, edge: "", self: true };
      }
      if (targetItem && accepts(targetItem)) {
        const sortBefore = getItemReorderSortBefore(sheet, nativeEvent, targetLi, getItemListColumnCountFromElement(sheet, list));
        return { targetLi, targetItem, sortBefore, edge: "", self: false };
      }
    }
    const rows = getListRows(list)
      .map(li => ({ li, item: sheet.getItemFromListElement(li) }))
      .filter(entry => entry.item && String(entry.item.id || "") !== source && accepts(entry.item));
    if (!rows.length) return { targetLi: null, targetItem: null, sortBefore: false, edge: "end", self: false };
    const pointerY = Number(nativeEvent?.clientY);
    const firstRect = isHTMLElementLike(rows[0].li, HTMLElementClass) ? rows[0].li.getBoundingClientRect?.() : null;
    if (Number.isFinite(pointerY) && firstRect && (firstRect.height > 0) && pointerY < firstRect.top) {
      return { targetLi: rows[0].li, targetItem: rows[0].item, sortBefore: true, edge: "start", self: false };
    }
    const last = rows[rows.length - 1];
    return { targetLi: last.li, targetItem: last.item, sortBefore: false, edge: "end", self: false };
  }

  // The row goes to its new place at once, before the server answers: a player far from the server
  // saw it come back to its old place for a moment. The next drawing of the sheet confirms it.
  // Only within one list; a row that changes list waits for the drawing.
  function moveListRowInPlace(sheet, list, sourceId, placement) {
    const targetLi = placement?.targetLi;
    if (!targetLi || placement.self || typeof list?.insertBefore !== "function") return false;
    const rows = getListRows(list);
    const sourceLi = rows.find(li => String(li.dataset?.itemId || "") === String(sourceId || ""));
    if (!sourceLi || sourceLi === targetLi) return false;
    const wrapper = getSheetElementWrapper(sheet);
    const root = wrapper?.[0] || null;
    const motion = root ? sheet.getSheetMotion?.() : null;
    try {
      motion?.captureBeforeRender?.(root);
      list.insertBefore(sourceLi, placement.sortBefore ? targetLi : targetLi.nextSibling);
      motion?.afterRender?.(root);
    } catch (_error) {
      return false;
    }
    return true;
  }

  // One drop after the other: a drop computed while the previous one is still on its way to the
  // server would start from the old order.
  function queueItemDropWork(sheet, work) {
    const previous = sheet._itemDropQueue || null;
    const task = (previous ? previous.catch(() => null) : Promise.resolve()).then(work);
    sheet._itemDropQueue = task;
    const release = () => {
      if (sheet._itemDropQueue === task) sheet._itemDropQueue = null;
    };
    task.then(release, release);
    return task;
  }

  function shouldSkipItemListContainerDelegate(_sheet, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    const currentTarget = eventLike?.currentTarget;
    if (!isHTMLElementLike(currentTarget, HTMLElementClass)) return false;
    if (!currentTarget.matches?.("[data-item-list-drop-target='true']")) return false;
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const eventTarget = isHTMLElementLike(nativeEvent?.target, HTMLElementClass) ? nativeEvent.target : null;
    if (!eventTarget) return false;
    const nestedItemList = eventTarget.closest?.("ol.item-list");
    return isHTMLElementLike(nestedItemList, HTMLElementClass) && currentTarget.contains?.(nestedItemList);
  }

  function getItemListReorderScopeFromElement(_sheet, element) {
    const list = getListElement(element);
    if (!list) return "";
    return String(list.dataset?.reorderScope || list.getAttribute?.("data-reorder-scope") || "").trim().toLowerCase();
  }

  function getItemListAcceptedTypesFromElement(_sheet, element) {
    const list = getListElement(element);
    if (!list) return null;
    const raw = String(list.dataset?.acceptedTypes || list.getAttribute?.("data-accepted-types") || "").trim().toLowerCase();
    if (!raw) return null;
    const types = raw.split(",").map(entry => String(entry || "").trim().toLowerCase()).filter(Boolean);
    return types.length ? new Set(types) : null;
  }

  function normalizeCarryColumn(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return carryColumnSet.has(normalized) ? normalized : "";
  }

  function isCarryColumnAllowedForItemType(sheet, column, itemType, options = {}) {
    const normalizedColumn = normalizeCarryColumn(column);
    const normalizedType = String(itemType || "").trim().toLowerCase();
    if (!normalizedColumn || !normalizedType || !carriedItemTypes.has(normalizedType)) return false;
    if (normalizedColumn === carryColumnEquipment) {
      return normalizedType === "arme" || normalizedType === "protection";
    }
    return (
      normalizedColumn === carryColumnObjectsOne
      || normalizedColumn === carryColumnObjectsTwo
      || normalizedColumn === carryColumnObjectsThree
    );
  }

  function getItemListCarryColumnFromElement(_sheet, element) {
    const list = getListElement(element);
    if (!list) return "";
    return normalizeCarryColumn(list.dataset?.carryColumn || list.getAttribute?.("data-carry-column") || "");
  }

  function getCarryColumnCapacity(sheet, column, options = {}) {
    const normalizedColumn = normalizeCarryColumn(column);
    if (!normalizedColumn) return Number.POSITIVE_INFINITY;
    if (Object.prototype.hasOwnProperty.call(carryColumnCapacity, normalizedColumn)) {
      return carryColumnCapacity[normalizedColumn];
    }
    return Number.POSITIVE_INFINITY;
  }

  function getItemListColumnCapacityFromElement(sheet, element) {
    const list = getListElement(element);
    const carryColumn = getItemListCarryColumnFromElement(sheet, list);
    const raw = Number(list?.dataset?.columnCapacity || list?.getAttribute?.("data-column-capacity"));
    if (Number.isFinite(raw) && raw > 0) return Math.max(1, Math.floor(raw));
    if (!carryColumn) return Number.POSITIVE_INFINITY;
    return getCarryColumnCapacity(sheet, carryColumn);
  }

  function normalizeItemReorderPayload(_sheet, payloadLike) {
    const actorId = String(payloadLike?.actorId || "").trim();
    const actorUuid = String(payloadLike?.actorUuid || "").trim();
    const itemId = String(payloadLike?.itemId || "").trim();
    const itemType = String(payloadLike?.itemType || "").trim().toLowerCase();
    if (!actorId || !itemId || !itemType) return null;
    return { actorId, actorUuid, itemId, itemType };
  }

  function buildItemReorderPayloadFromDocumentDragData(sheet, dataLike) {
    const rawData = dataLike && typeof dataLike === "object" ? dataLike : null;
    if (!rawData) return null;
    const rawUuid = String(rawData.uuid || rawData.documentUuid || "").trim();
    let itemId = String(rawData.itemId || rawData._id || "").trim();
    if (!itemId && rawUuid) {
      const itemMatch = rawUuid.match(/Item\.([^\.]+)/);
      itemId = String(itemMatch?.[1] || "").trim();
    }
    if (!itemId) return null;

    const actorItem = sheet.actor?.items?.get?.(itemId) || null;
    let actorId = String(rawData.actorId || "").trim();
    let uuidReferencesActor = false;
    if (!actorId && rawUuid) {
      const tokenActorMatch = rawUuid.match(/Token\.[^\.]+\.Actor\.([^\.]+)/);
      if (tokenActorMatch?.[1]) {
        actorId = String(tokenActorMatch[1]).trim();
        uuidReferencesActor = true;
      }
      if (!actorId) {
        const actorMatch = rawUuid.match(/Actor\.([^\.]+)/);
        if (actorMatch?.[1]) {
          actorId = String(actorMatch[1]).trim();
          uuidReferencesActor = true;
        }
      }
    }
    const hasExplicitActorReference = Boolean(
      String(rawData.actorId || rawData.actorUuid || "").trim()
      || uuidReferencesActor
    );
    if (!hasExplicitActorReference) return null;
    if (!actorId && actorItem) actorId = String(sheet.actor?.id || "").trim();

    let itemType = String(rawData.itemType || rawData.type || "").trim().toLowerCase();
    if (itemType === "item" || !itemType) itemType = String(actorItem?.type || "").trim().toLowerCase();
    if (!itemType) return null;
    return normalizeItemReorderPayload(sheet, {
      actorId,
      actorUuid: String(rawData.actorUuid || rawUuid.match(/^(.+)\.Item\.[^.]+$/)?.[1] || "").trim(),
      itemId,
      itemType
    });
  }

  function isFoundryItemDocumentDragData(dataLike) {
    const rawData = dataLike && typeof dataLike === "object" ? dataLike : null;
    if (!rawData) return false;
    const type = String(rawData.type || "").trim().toLowerCase();
    if (type === "item") return true;
    const uuid = String(rawData.uuid || rawData.documentUuid || "").trim();
    return Boolean(uuid && /(?:^|\.)Item\.[^\.]+/.test(uuid));
  }

  function isItemReorderPayloadForCurrentActor(sheet, payloadLike) {
    const payload = payloadLike && typeof payloadLike === "object" ? payloadLike : null;
    if (!payload || !sheet.actor) return false;
    // Explicit UUIDs take precedence over both model ids and inherited item ids.
    if (payload.actorUuid) return isSameActor(sheet.actor, { id: payload.actorId, uuid: payload.actorUuid });
    const actorId = String(sheet.actor?.id || "").trim();
    const payloadActorId = String(payload.actorId || "").trim();
    const payloadItemId = String(payload.itemId || "").trim();
    if (payloadActorId && actorId && payloadActorId === actorId) return true;
    if (payloadItemId && sheet.actor.items?.has?.(payloadItemId)) return true;
    return false;
  }

  function getItemFromDraggableRow(sheet, row) {
    if (!row) return null;
    const childId = String(row.dataset?.linkedChildItemId || "").trim();
    if (childId) return sheet.actor?.items?.get?.(childId) || null;
    return sheet.getItemFromListElement(row);
  }

  function getActiveItemReorderPayloadFromDom(sheet) {
    const root = getSheetElementWrapper(sheet);
    if (!root?.length) return null;
    const draggingNode = root.find(`${LIST_ROW_SELECTOR}.is-reorder-dragging, ${CHILD_ROW_SELECTOR}.is-reorder-dragging`).first();
    if (!draggingNode.length) return null;
    const li = draggingNode.get(0);
    const item = getItemFromDraggableRow(sheet, li);
    if (!item) return null;
    return normalizeItemReorderPayload(sheet, {
      actorId: String(sheet.actor?.id || "").trim(),
      actorUuid: String(sheet.actor?.uuid || "").trim(),
      itemId: String(item.id || "").trim(),
      itemType: String(item.type || "").trim().toLowerCase()
    });
  }

  function getGlobalItemReorderPayload(sheet) {
    const payload = globalThis.__bloodmanActiveItemDragPayload || null;
    const normalized = normalizeItemReorderPayload(sheet, payload);
    if (!normalized) return null;
    if ((Date.now() - Number(payload?.startedAt || 0)) > 10_000) return null;
    return normalized;
  }

  function getItemReorderPayloadFromEvent(sheet, eventLike) {
    const event = eventLike?.originalEvent || eventLike;
    const transfer = event?.dataTransfer;
    let sawFoundryItemDocumentPayload = false;
    if (transfer) {
      let rawPayload = "";
      try {
        rawPayload = transfer.getData("application/x-bloodman-item-reorder");
      } catch (_error) {
        rawPayload = "";
      }
      if (rawPayload) {
        try {
          const normalized = normalizeItemReorderPayload(sheet, JSON.parse(rawPayload));
          if (normalized) return normalized;
        } catch (_error) {
          // Fall back below.
        }
      }

      for (const type of ["text/plain", "text"]) {
        let rawText = "";
        try {
          rawText = transfer.getData(type);
        } catch (_error) {
          rawText = "";
        }
        if (!rawText) continue;
        try {
          const parsed = JSON.parse(rawText);
          if (isFoundryItemDocumentDragData(parsed)) sawFoundryItemDocumentPayload = true;
          const normalized = buildItemReorderPayloadFromDocumentDragData(sheet, parsed);
          if (normalized) return normalized;
        } catch (_error) {
          // Not JSON or not a Foundry item payload.
        }
      }
    }
    const dragData = getDragEventData(event);
    if (isFoundryItemDocumentDragData(dragData)) {
      sawFoundryItemDocumentPayload = true;
      const normalized = buildItemReorderPayloadFromDocumentDragData(sheet, dragData);
      if (normalized) return normalized;
    }
    if (sawFoundryItemDocumentPayload) return null;

    return normalizeItemReorderPayload(sheet, sheet._activeItemReorderPayload)
      || getGlobalItemReorderPayload(sheet)
      || getActiveItemReorderPayloadFromDom(sheet);
  }

  function buildFoundryItemDragPayload(sheet, item) {
    if (!item) return null;
    const uuid = String(item.uuid || "").trim();
    const itemId = String(item.id || item._id || "").trim();
    if (!uuid && !itemId) return null;
    return {
      type: "Item",
      uuid,
      id: itemId,
      itemId,
      itemType: String(item.type || ""),
      actorId: String(sheet.actor?.id || ""),
      actorUuid: String(sheet.actor?.uuid || "")
    };
  }

  function setDragTransferData(_sheet, dataTransfer, mimeType, payload) {
    if (!dataTransfer || !payload) return false;
    try {
      dataTransfer.setData(mimeType, JSON.stringify(payload));
      return true;
    } catch (_error) {
      return false;
    }
  }

  function getExternalItemDragTypeFromData(_sheet, data) {
    for (const candidate of [data?.itemType, data?.item?.type, data?.data?.type, data?.document?.type, data?.type]) {
      const normalized = String(candidate || "").trim().toLowerCase();
      if (!normalized || normalized === "item") continue;
      return normalized;
    }
    return "";
  }

  function getExternalItemDropEffect(data = null, payloadOverride = null) {
    const override = payloadOverride && typeof payloadOverride === "object" ? payloadOverride : null;
    const hasExplicitActorId = Boolean(String(override?.actorId || data?.actorId || "").trim());
    const sourceRefs = [
      override?.actorUuid,
      data?.actorUuid,
      data?.parentUuid,
      data?.uuid,
      data?.documentUuid
    ].map(value => String(value || "").trim()).filter(Boolean);

    const hasActorSource = hasExplicitActorId || sourceRefs.some(ref => (
      ref.startsWith("Actor.")
      || ref.includes(".Actor.")
    ));
    return hasActorSource ? "move" : "copy";
  }

  function getItemDropInFlightKeys(sheet) {
    if (!(sheet._itemDropInFlightKeys instanceof Set)) sheet._itemDropInFlightKeys = new Set();
    return sheet._itemDropInFlightKeys;
  }

  function buildExternalItemDropKey(sheet, data, list = null) {
    const HTMLElementClass = getHTMLElementClass();
    const itemRef = String(data?.uuid || data?.documentUuid || data?.itemId || data?.id || data?._id || "").trim();
    const targetRef = [
      String(sheet.actor?.uuid || sheet.actor?.id || "").trim(),
      isHTMLElementLike(list, HTMLElementClass) ? String(list.dataset?.carryColumn || "") : "",
      isHTMLElementLike(list, HTMLElementClass) ? String(list.dataset?.reorderScope || "") : ""
    ].join("|");
    return `${targetRef}|${itemRef || JSON.stringify(data || {})}`;
  }

  function clearItemReorderVisualState(sheet, rootLike = null) {
    const root = rootLike?.find ? rootLike : getSheetElementWrapper(sheet);
    if (!root?.length) return;
    clearItemReorderDropMarks(sheet, root);
    root.find(".is-reorder-dragging").removeClass("is-reorder-dragging");
  }

  // The marks of the place where the row would land. The dragged row stays dimmed until the end
  // of the drag (it used to light up again at the first movement).
  function clearItemReorderDropMarks(sheet, rootLike = null) {
    const root = rootLike?.find ? rootLike : getSheetElementWrapper(sheet);
    if (!root?.length) return;
    root.find(".item-list.is-reorder-target").removeClass("is-reorder-target");
    root.find(".item.is-reorder-drop-before").removeClass("is-reorder-drop-before");
    root.find(".item.is-reorder-drop-after").removeClass("is-reorder-drop-after");
  }

  function getItemReorderSortBefore(_sheet, eventLike, targetLi, columns = 1) {
    const HTMLElementClass = getHTMLElementClass();
    const event = eventLike?.originalEvent || eventLike;
    const target = isHTMLElementLike(targetLi, HTMLElementClass) ? targetLi : null;
    if (!target) return true;
    const rect = target.getBoundingClientRect?.();
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return true;
    const pointerX = Number(event?.clientX);
    const pointerY = Number(event?.clientY);
    if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) return true;
    const midX = rect.left + (rect.width / 2);
    const midY = rect.top + (rect.height / 2);
    if (columns <= 1) return pointerY < midY;
    const distanceX = Math.abs(pointerX - midX) / rect.width;
    const distanceY = Math.abs(pointerY - midY) / rect.height;
    return distanceX >= distanceY ? pointerX < midX : pointerY < midY;
  }

  function buildItemReorderUpdates(sheet, sourceItem, targetItem, options = {}) {
    if (!sourceItem || !targetItem || !sheet.actor) return [];
    const sourceId = String(sourceItem.id || "");
    const targetId = String(targetItem.id || "");
    if (!sourceId || !targetId || sourceId === targetId) return [];
    const sortBefore = options.sortBefore !== false;
    const sourceType = String(sourceItem.type || "").trim().toLowerCase();
    const targetType = String(targetItem.type || "").trim().toLowerCase();
    const restrictToItemType = options.restrictToItemType !== false;
    const scopeFilter = typeof options.scopeFilter === "function" ? options.scopeFilter : null;
    if (!sourceType || !targetType) return [];
    if (restrictToItemType && sourceType !== targetType) return [];
    if (scopeFilter && (!scopeFilter(sourceItem) || !scopeFilter(targetItem))) return [];

    // In the order of the sheet: Foundry sorts again by sort value only, keeping this order for
    // equal values. A full renumbering then keeps the rows as the player sees them.
    const scopedSiblings = toItemArray(sheet.actor.items).filter(entry => {
      if (!entry) return false;
      if (String(entry.id || "") === sourceId) return false;
      if (restrictToItemType && String(entry.type || "").trim().toLowerCase() !== sourceType) return false;
      if (scopeFilter && !scopeFilter(entry)) return false;
      return true;
    }).sort((left, right) => compareItemsForDisplay(left, right, toFiniteNumber));

    const performIntegerSort = globalThis.foundry?.utils?.performIntegerSort
      || globalThis.foundry?.utils?.SortingHelpers?.performIntegerSort
      || (getFoundryGeneration() < 13 ? globalThis.SortingHelpers?.performIntegerSort : null);
    if (typeof performIntegerSort === "function") {
      try {
        // Foundry finds the target among the siblings by identity, so the siblings must be the
        // same item documents (not copies). It answers with {target, update} pairs, turned here
        // into the {_id, sort} updates sent to the actor.
        const sortResults = performIntegerSort(sourceItem, {
          target: targetItem,
          siblings: scopedSiblings,
          sortBefore,
          sortKey: "sort"
        });
        const updates = (Array.isArray(sortResults) ? sortResults : [])
          .map(entry => {
            const document = entry?.target;
            const itemId = String(document?._id || document?.id || "").trim();
            const nextSort = Number(entry?.update?.sort);
            return itemId && Number.isFinite(nextSort) ? { _id: itemId, sort: nextSort } : null;
          })
          .filter(Boolean);
        // Put first, Foundry goes below the first value, under 0 when the first row is at 0 (an item
        // made on the sheet). Values under 0 are brought back to 0 when saved, a tie with the first
        // row: the whole list is numbered again instead.
        if (updates.length && updates.every(update => update.sort >= 0)) return updates;
      } catch (_error) {
        // Fallback below if Foundry helper fails in synthetic contexts.
      }
    }

    const ordered = [...scopedSiblings].sort((left, right) => {
      const leftSort = toFiniteNumber(left?.sort, 0);
      const rightSort = toFiniteNumber(right?.sort, 0);
      if (leftSort !== rightSort) return leftSort - rightSort;
      return String(left?.id || "").localeCompare(String(right?.id || ""));
    });
    if (!ordered.length) return [];

    let insertIndex = ordered.findIndex(entry => String(entry?.id || "") === targetId);
    if (insertIndex < 0) insertIndex = ordered.length - 1;
    if (!sortBefore) insertIndex += 1;
    insertIndex = Math.max(0, Math.min(insertIndex, ordered.length));
    ordered.splice(insertIndex, 0, sourceItem);

    return ordered
      .map((entry, index) => {
        const normalizedSort = (index + 1) * 1000;
        const currentSort = Math.floor(toFiniteNumber(entry?.sort, 0));
        if (currentSort === normalizedSort) return null;
        return { _id: String(entry?.id || ""), sort: normalizedSort };
      })
      .filter(Boolean);
  }

  // The item goes after the last row of its list (nothing to send when it is already there).
  function buildMoveToEndUpdates(sheet, sourceItem, inScope = () => true) {
    const sourceId = String(sourceItem?.id || "");
    if (!sourceId) return [];
    const others = toItemArray(sheet.actor?.items)
      .filter(entry => entry && String(entry.id || "") !== sourceId && inScope(entry));
    if (!others.length) return [];
    const maxSort = others.reduce((max, entry) => Math.max(max, Math.floor(toFiniteNumber(entry?.sort, 0))), 0);
    const sourceSort = Math.floor(toFiniteNumber(sourceItem?.sort, 0));
    return sourceSort <= maxSort ? [{ _id: sourceId, sort: maxSort + 1000 }] : [];
  }

  async function applyActorItemOrderUpdates(sheet, updates = []) {
    const startedAt = startPerfTimer();
    if (!sheet.actor || !Array.isArray(updates) || !updates.length) return false;
    const sanitizedUpdates = updates
      .map(entry => {
        const itemId = String(entry?._id || entry?.id || "").trim();
        if (!itemId) return null;
        return { _id: itemId, sort: Math.max(0, Math.floor(toFiniteNumber(entry?.sort, 0))) };
      })
      .filter(Boolean);
    if (!sanitizedUpdates.length) return false;

    const game = getGame();
    if (sheet.actor?.isOwner || game?.user?.isGM) {
      await sheet.actor.updateEmbeddedDocuments("Item", sanitizedUpdates);
      logSheetPerformance("actor-sheet.update.item-order", {
        actorId: sheet.actor?.id || "",
        updateCount: sanitizedUpdates.length,
        mode: "owner",
        durationMs: Number(endPerfTimer(startedAt).toFixed(2))
      });
      return true;
    }
    const sent = requestReorderActorItems(sheet.actor, sanitizedUpdates);
    if (!sent) safeWarn(translateWithFallback("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
    logSheetPerformance("actor-sheet.update.item-order", {
      actorId: sheet.actor?.id || "",
      updateCount: sanitizedUpdates.length,
      mode: sent ? "socket" : "socket-failed",
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
    return sent;
  }

  function shouldManuallyRenderAfterUpdate(sheet) {
    return !(sheet.actor?.isOwner || getGame()?.user?.isGM);
  }

  async function handleCarryColumnDrop(sheet, {
    eventLike,
    nativeEvent,
    sourceItem,
    list,
    targetColumn
  } = {}) {
    const HTMLElementClass = getHTMLElementClass();
    if (!sourceItem || !isHTMLElementLike(list, HTMLElementClass)) return sheet.buildCarryDropErrorResult("operation invalide");
    if (typeof eventLike?.preventDefault === "function") eventLike.preventDefault();
    else nativeEvent?.preventDefault?.();
    if (typeof eventLike?.stopPropagation === "function") eventLike.stopPropagation();
    else nativeEvent?.stopPropagation?.();

    const itemType = String(sourceItem.type || "").trim().toLowerCase();
    if (!carriedItemTypes.has(itemType)) return sheet.buildCarryDropErrorResult("operation invalide");
    const acceptedTypes = getItemListAcceptedTypesFromElement(sheet, list);
    if (acceptedTypes && !acceptedTypes.has(itemType)) {
      clearItemReorderVisualState(sheet);
      return sheet.buildCarryDropErrorResult("type non autorise");
    }

    const destinationColumn = normalizeCarryColumn(targetColumn);
    if (!destinationColumn) return sheet.buildCarryDropErrorResult("operation invalide");
    if (!isCarryColumnAllowedForItemType(sheet, destinationColumn, itemType)) {
      clearItemReorderVisualState(sheet);
      return sheet.buildCarryDropErrorResult("type non autorise");
    }

    const stateBefore = sheet.getCarriedColumnState();
    const sourceId = String(sourceItem.id || "").trim();
    const sourceColumn = sheet.getItemCarryColumn(sourceItem, { fallbackById: stateBefore.byId });
    // An item inside another one is in no list yet: it takes its room in the list it goes to.
    const sourceIsChild = Boolean(sheet.isLinkedChildItem?.(sourceItem));
    const destinationCapacity = getItemListColumnCapacityFromElement(sheet, list);
    if ((destinationColumn !== sourceColumn || sourceIsChild) && Number.isFinite(destinationCapacity) && destinationCapacity > 0) {
      const destinationCount = sumCarriedItemInventorySlots(
        (stateBefore.columns[destinationColumn] || [])
          .filter(entry => String(entry?.id || "").trim() !== sourceId)
      );
      if ((destinationCount + getCarriedItemInventorySlots(sourceItem)) > destinationCapacity) {
        getUi()?.notifications?.warn(translateWithFallback("BLOODMAN.Notifications.CarryColumnFull", "Colonne pleine."));
        clearItemReorderVisualState(sheet);
        return sheet.buildCarryDropErrorResult(carryColumnFullReason);
      }
    }

    const changesColumn = destinationColumn !== sourceColumn;
    const isListedType = entry => {
      const entryType = String(entry?.type || "").trim().toLowerCase();
      return carriedItemTypes.has(entryType) && (!acceptedTypes || acceptedTypes.has(entryType));
    };
    // Where the row lands is read now, from the rows the player sees: the sheet may be drawn again
    // while a previous drop finishes.
    const placement = resolveDropPlacement(sheet, nativeEvent, list, { sourceId, accepts: isListedType });
    if (placement.self && !changesColumn) {
      // Dropped on itself: it stays where it is (it used to go to the end of the list).
      clearItemReorderVisualState(sheet);
      return sheet.buildCarryDropSuccessResult();
    }
    const targetId = placement.self ? "" : String(placement.targetItem?.id || "");
    const sortBefore = placement.sortBefore;
    const movedInPlace = !changesColumn
      && canUpdateActorItemsDirectly(sheet)
      && moveListRowInPlace(sheet, list, sourceId, placement);
    clearItemReorderVisualState(sheet);

    return queueItemDropWork(sheet, async () => {
      let applied = false;
      let movedAcrossColumns = false;
      try {
        const currentSource = sheet.actor?.items?.get?.(sourceId) || null;
        if (!currentSource) return sheet.buildCarryDropErrorResult("operation invalide");
        // Taken out of the item it was inside: it leaves it, goes to its column and to its place in
        // one update (the sheet is drawn once, with the row at its place).
        const detachUpdates = sheet.getLinkedChildDetachUpdates?.(currentSource, {
          carryColumn: changesColumn ? destinationColumn : ""
        }) || [];
        if (changesColumn && !detachUpdates.length) {
          const moved = await sheet.setItemCarryColumn(currentSource, destinationColumn);
          if (!moved) return sheet.buildCarryDropErrorResult("deplacement impossible");
          movedAcrossColumns = true;
        }

        const latestSourceItem = sheet.actor?.items?.get?.(sourceId) || currentSource;
        const stateAfterMove = sheet.getCarriedColumnState();
        // The rows of the list it goes to (an item inside another one is no row), and the item itself.
        const isInDestination = entry => Boolean(entry) && (
          String(entry.id || "") === sourceId
          || (isListedType(entry)
            && !sheet.isLinkedChildItem?.(entry)
            && sheet.getItemCarryColumn(entry, { fallbackById: stateAfterMove.byId }) === destinationColumn)
        );
        const targetItem = targetId ? (sheet.actor?.items?.get?.(targetId) || null) : null;
        const orderUpdates = targetItem && isInDestination(targetItem)
          ? buildItemReorderUpdates(sheet, latestSourceItem, targetItem, {
            sortBefore,
            restrictToItemType: false,
            scopeFilter: isInDestination
          })
          // No row to land next to (empty list): last place.
          : buildMoveToEndUpdates(sheet, latestSourceItem, isInDestination);

        if (detachUpdates.length) {
          applied = Boolean(await sheet.applyItemLinkUpdates(mergeItemUpdates(detachUpdates, orderUpdates)));
          return applied ? sheet.buildCarryDropSuccessResult() : sheet.buildCarryDropErrorResult("deplacement impossible");
        }
        if (orderUpdates.length) applied = await applyActorItemOrderUpdates(sheet, orderUpdates);
        return sheet.buildCarryDropSuccessResult();
      } finally {
        // A row moved ahead of the server that nothing confirmed goes back to the stored order.
        if (movedInPlace && !applied) sheet.render?.(false);
        else if ((applied || movedAcrossColumns) && shouldManuallyRenderAfterUpdate(sheet)) sheet.render(false);
      }
    });
  }

  // A list of one type (abilities, powers): the row moves among the rows of its type.
  async function handleTypedListDrop(sheet, {
    eventLike,
    nativeEvent,
    sourceItem,
    list
  } = {}) {
    const HTMLElementClass = getHTMLElementClass();
    if (!sourceItem || !isHTMLElementLike(list, HTMLElementClass)) return sheet.buildCarryDropErrorResult("operation invalide");
    const sourceId = String(sourceItem.id || "").trim();
    const sourceType = String(sourceItem.type || "").trim().toLowerCase();
    const acceptedTypes = getItemListAcceptedTypesFromElement(sheet, list);
    if (acceptedTypes && !acceptedTypes.has(sourceType)) {
      clearItemReorderVisualState(sheet);
      return sheet.buildCarryDropErrorResult("type non autorise");
    }
    if (typeof eventLike?.preventDefault === "function") eventLike.preventDefault();
    else nativeEvent?.preventDefault?.();
    if (typeof eventLike?.stopPropagation === "function") eventLike.stopPropagation();
    else nativeEvent?.stopPropagation?.();

    const placement = resolveDropPlacement(sheet, nativeEvent, list, {
      sourceId,
      accepts: entry => String(entry?.type || "").trim().toLowerCase() === sourceType
    });
    // An item inside another one leaves it even with no row to land next to (empty list).
    const sourceIsChild = Boolean(sheet.isLinkedChildItem?.(sourceItem));
    if (placement.self || (!placement.targetItem && !sourceIsChild)) {
      clearItemReorderVisualState(sheet);
      return sheet.buildCarryDropSuccessResult();
    }
    const targetId = String(placement.targetItem?.id || "");
    const sortBefore = placement.sortBefore;
    const movedInPlace = canUpdateActorItemsDirectly(sheet) && moveListRowInPlace(sheet, list, sourceId, placement);
    clearItemReorderVisualState(sheet);

    return queueItemDropWork(sheet, async () => {
      let applied = false;
      try {
        const latestSourceItem = sheet.actor?.items?.get?.(sourceId) || null;
        if (!latestSourceItem) return sheet.buildCarryDropSuccessResult();
        const targetItem = targetId ? (sheet.actor?.items?.get?.(targetId) || null) : null;
        // The rows of the list (an item inside another one is no row), and the item itself.
        const inList = entry => String(entry?.id || "") === sourceId || !sheet.isLinkedChildItem?.(entry);
        const orderUpdates = targetItem
          ? buildItemReorderUpdates(sheet, latestSourceItem, targetItem, {
            sortBefore,
            restrictToItemType: true,
            scopeFilter: inList
          })
          : targetId ? [] : buildMoveToEndUpdates(sheet, latestSourceItem, entry => inList(entry)
            && String(entry?.type || "").trim().toLowerCase() === sourceType);
        const detachUpdates = sheet.getLinkedChildDetachUpdates?.(latestSourceItem) || [];
        if (detachUpdates.length) {
          applied = Boolean(await sheet.applyItemLinkUpdates(mergeItemUpdates(detachUpdates, orderUpdates)));
          return applied ? sheet.buildCarryDropSuccessResult() : sheet.buildCarryDropErrorResult("deplacement impossible");
        }
        if (orderUpdates.length) applied = await applyActorItemOrderUpdates(sheet, orderUpdates);
        return sheet.buildCarryDropSuccessResult();
      } finally {
        if (movedInPlace && !applied) sheet.render?.(false);
        else if (applied && shouldManuallyRenderAfterUpdate(sheet)) sheet.render(false);
      }
    });
  }

  function canUpdateActorItemsDirectly(sheet) {
    return Boolean(sheet.actor?.isOwner || getGame()?.user?.isGM);
  }

  function onItemReorderDragStart(sheet, eventLike) {
    const startedAt = startPerfTimer();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const currentTarget = eventLike?.currentTarget || null;
    const li = nativeEvent?.target?.closest?.(DRAGGABLE_ROW_SELECTOR)
      || currentTarget?.closest?.(DRAGGABLE_ROW_SELECTOR);
    // An item inside another one: the event reaches its row, then the row of the other item. Only
    // the row that was grabbed starts the drag.
    if (li && currentTarget?.matches?.(DRAGGABLE_ROW_SELECTOR) && currentTarget !== li) return;
    const item = getItemFromDraggableRow(sheet, li);
    if (!li || !item || !nativeEvent?.dataTransfer) return;
    const payload = {
      actorId: String(sheet.actor?.id || ""),
      actorUuid: String(sheet.actor?.uuid || ""),
      itemId: String(item.id || ""),
      itemType: String(item.type || "").trim().toLowerCase()
    };
    if (!payload.actorId || !payload.itemId || !payload.itemType) return;

    if (sheet._itemReorderPayloadClearTimer) {
      clearTimeout(sheet._itemReorderPayloadClearTimer);
      sheet._itemReorderPayloadClearTimer = null;
    }
    sheet._activeItemReorderPayload = payload;
    globalThis.__bloodmanActiveItemDragPayload = { ...payload, startedAt: Date.now() };
    setDragTransferData(sheet, nativeEvent.dataTransfer, "application/x-bloodman-item-reorder", payload);
    const foundryPayload = buildFoundryItemDragPayload(sheet, item);
    setDragTransferData(sheet, nativeEvent.dataTransfer, "text/plain", foundryPayload);
    setDragTransferData(sheet, nativeEvent.dataTransfer, "application/json", foundryPayload);
    try {
      nativeEvent.dataTransfer.effectAllowed = "move";
    } catch (_error) {
      // Browser may reject drag metadata changes.
    }
    li.classList?.add?.("is-reorder-dragging");
    dragAutoscroll?.start?.(() => {
      const wrapper = getSheetElementWrapper(sheet);
      const root = wrapper?.[0] || wrapper;
      return root?.querySelector?.(".sheet-body") || null;
    });
    logSheetPerformance("actor-sheet.drag.start", {
      actorId: sheet.actor?.id || "",
      itemId: String(item.id || ""),
      itemType: String(item.type || ""),
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
  }

  function onItemReorderDragOver(sheet, eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const HTMLElementClass = getHTMLElementClass();
    if (sheet.getEquiperAvecDropContainerFromEvent(eventLike)) {
      clearItemReorderDropMarks(sheet);
      return sheet.onEquiperAvecDragOver(eventLike);
    }
    const payload = getItemReorderPayloadFromEvent(sheet, eventLike);
    if (!payload) return onExternalItemListDragOver(sheet, eventLike);
    if (!isItemReorderPayloadForCurrentActor(sheet, payload)) return onExternalItemListDragOver(sheet, eventLike, payload);

    const list = getItemListDropTargetFromEvent(sheet, eventLike);
    if (!isHTMLElementLike(list, HTMLElementClass)) return;
    const equiperAvecParent = sheet.rememberEquiperAvecDropTargetFromEvent(eventLike);
    if (equiperAvecParent && String(equiperAvecParent.id || "") !== String(payload.itemId || "")) {
      eventLike?.preventDefault?.();
      nativeEvent?.preventDefault?.();
      if (nativeEvent?.dataTransfer) nativeEvent.dataTransfer.dropEffect = "move";
      clearItemReorderDropMarks(sheet);
      sheet.highlightEquiperAvecDropTarget(equiperAvecParent);
      return;
    }

    const carryColumn = getItemListCarryColumnFromElement(sheet, list);
    const acceptedTypes = getItemListAcceptedTypesFromElement(sheet, list);
    const isCarryMixedScope = getItemListReorderScopeFromElement(sheet, list) === "carry-mixed";
    if (carryColumn) {
      if (!carriedItemTypes.has(payload.itemType)) {
        clearItemReorderDropMarks(sheet);
        return;
      }
      const sourceItem = sheet.actor?.items?.get?.(String(payload.itemId || "").trim()) || null;
      const state = sheet.getCarriedColumnState();
      const sourceColumn = sourceItem ? sheet.getItemCarryColumn(sourceItem, { fallbackById: state.byId }) : "";
      const capacity = getItemListColumnCapacityFromElement(sheet, list);
      if (sourceColumn !== carryColumn && Number.isFinite(capacity) && capacity > 0) {
        const currentCount = sumCarriedItemInventorySlots(
          (state.columns[carryColumn] || [])
            .filter(entry => String(entry?.id || "").trim() !== String(payload.itemId || "").trim())
        );
        const sourceSlots = sourceItem ? getCarriedItemInventorySlots(sourceItem) : 1;
        if ((currentCount + sourceSlots) > capacity) {
          clearItemReorderDropMarks(sheet);
          return;
        }
      }
    }
    if (acceptedTypes && !acceptedTypes.has(payload.itemType)) {
      clearItemReorderDropMarks(sheet);
      return;
    }
    eventLike?.preventDefault?.();
    nativeEvent?.preventDefault?.();
    if (nativeEvent?.dataTransfer) nativeEvent.dataTransfer.dropEffect = "move";

    clearItemReorderDropMarks(sheet);
    list.classList?.add?.("is-reorder-target");
    // The line shows where the row will land, also when the pointer is above or below the rows.
    const placement = resolveDropPlacement(sheet, nativeEvent, list, {
      sourceId: payload.itemId,
      accepts: entry => {
        const entryType = String(entry?.type || "").trim().toLowerCase();
        if (acceptedTypes && !acceptedTypes.has(entryType)) return false;
        if (carryColumn || isCarryMixedScope) return carriedItemTypes.has(entryType);
        return entryType === payload.itemType;
      }
    });
    if (!placement.targetLi || placement.self) return;
    placement.targetLi.classList?.add?.(placement.sortBefore ? "is-reorder-drop-before" : "is-reorder-drop-after");
  }

  function onExternalItemListDragOver(sheet, eventLike, payloadOverride = null) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const HTMLElementClass = getHTMLElementClass();
    const data = getDragEventData(nativeEvent);
    const override = payloadOverride && typeof payloadOverride === "object" ? payloadOverride : null;
    const list = getItemListDropTargetFromEvent(sheet, eventLike);
    if (!isHTMLElementLike(list, HTMLElementClass)) return;

    const dataType = String(data?.type || (override ? "Item" : "")).trim().toLowerCase();
    const itemType = String(override?.itemType || getExternalItemDragTypeFromData(sheet, data)).trim().toLowerCase();
    const carryColumn = getItemListCarryColumnFromElement(sheet, list);
    const acceptedTypes = getItemListAcceptedTypesFromElement(sheet, list);

    if (dataType && dataType !== "item") return;
    const equiperAvecParent = sheet.rememberEquiperAvecDropTargetFromEvent(eventLike);
    if (equiperAvecParent) {
      eventLike?.preventDefault?.();
      nativeEvent?.preventDefault?.();
      if (nativeEvent?.dataTransfer) {
        nativeEvent.dataTransfer.dropEffect = getExternalItemDropEffect(data, override);
      }
      clearItemReorderDropMarks(sheet);
      sheet.highlightEquiperAvecDropTarget(equiperAvecParent);
      return;
    }
    if (acceptedTypes && itemType && !acceptedTypes.has(itemType)) {
      clearItemReorderDropMarks(sheet);
      return;
    }
    if (carryColumn) {
      if (itemType && !carriedItemTypes.has(itemType)) {
        clearItemReorderDropMarks(sheet);
        return;
      }
    }

    eventLike?.preventDefault?.();
    nativeEvent?.preventDefault?.();
    if (nativeEvent?.dataTransfer) {
      nativeEvent.dataTransfer.dropEffect = getExternalItemDropEffect(data, override);
    }
    clearItemReorderDropMarks(sheet);
    list.classList?.add?.("is-reorder-target");
  }

  function onItemReorderDragEnd(sheet) {
    const endingPayload = normalizeItemReorderPayload(sheet, sheet._activeItemReorderPayload);
    if (sheet._itemReorderPayloadClearTimer) clearTimeout(sheet._itemReorderPayloadClearTimer);
    sheet._itemReorderPayloadClearTimer = setTimeout(() => {
      sheet._activeItemReorderPayload = null;
      sheet._itemReorderPayloadClearTimer = null;
    }, 200);
    setTimeout(() => {
      const active = globalThis.__bloodmanActiveItemDragPayload || null;
      if (
        active
        && String(active.actorId || "") === String(sheet.actor?.id || "")
        && String(active.itemId || "") === String(endingPayload?.itemId || "")
      ) {
        globalThis.__bloodmanActiveItemDragPayload = null;
      }
    }, 250);
    dragAutoscroll?.stop?.();
    sheet.clearRememberedEquiperAvecDropTarget();
    clearItemReorderVisualState(sheet);
  }

  function onItemReorderDragLeave(sheet, eventLike) {
    const HTMLElementClass = getHTMLElementClass();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const list = getItemListDropTargetFromEvent(sheet, eventLike);
    if (!isHTMLElementLike(list, HTMLElementClass)) return;
    const relatedTarget = nativeEvent?.relatedTarget;
    if (isHTMLElementLike(relatedTarget, HTMLElementClass) && list.contains?.(relatedTarget)) return;
    sheet.clearRememberedEquiperAvecDropTarget();
    list.classList?.remove?.("is-reorder-target");
    list.querySelectorAll?.(".is-reorder-drop-before").forEach(node => node.classList.remove("is-reorder-drop-before"));
    list.querySelectorAll?.(".is-reorder-drop-after").forEach(node => node.classList.remove("is-reorder-drop-after"));
  }

  function activateActorItemDndListeners(sheet, html) {
    html.find(DRAGGABLE_ROW_SELECTOR).attr("draggable", true);
    html.off("dragstart.bloodmanDnd", DRAGGABLE_ROW_SELECTOR);
    html.off("dragover.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']");
    html.off("dragleave.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']");
    html.off("dragend.bloodmanDnd", DRAGGABLE_ROW_SELECTOR);
    html.off("drop.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']");
    html.off("dragover.bloodmanDnd", "[data-equiper-avec-drop='true']");
    html.off("dragleave.bloodmanDnd", "[data-equiper-avec-drop='true']");
    html.off("drop.bloodmanDnd", "[data-equiper-avec-drop='true']");
    html.off("dragover.bloodmanDnd", ".sheet-body");
    html.off("drop.bloodmanDnd", ".sheet-body");

    html.on("dragstart.bloodmanDnd", DRAGGABLE_ROW_SELECTOR, ev => sheet.onItemReorderDragStart(ev));
    // Under the last block of a column: the end of its list (see getItemListBelowDropTarget).
    html.on("dragover.bloodmanDnd", ".sheet-body", ev => {
      if (isBelowItemListDragEvent(sheet, ev)) sheet.onItemReorderDragOver(ev);
    });
    html.on("drop.bloodmanDnd", ".sheet-body", async ev => {
      if (isBelowItemListDragEvent(sheet, ev)) await sheet.onItemReorderDrop(ev);
    });
    html.on("dragover.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']", ev => {
      if (sheet.shouldSkipItemListContainerDelegate(ev)) return;
      sheet.onItemReorderDragOver(ev);
    });
    html.on("dragleave.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']", ev => {
      if (sheet.shouldSkipItemListContainerDelegate(ev)) return;
      sheet.onItemReorderDragLeave(ev);
    });
    html.on("dragend.bloodmanDnd", DRAGGABLE_ROW_SELECTOR, () => sheet.onItemReorderDragEnd());
    html.on("drop.bloodmanDnd", "ol.item-list, [data-item-list-drop-target='true']", async ev => {
      if (sheet.shouldSkipItemListContainerDelegate(ev)) return;
      await sheet.onItemReorderDrop(ev);
    });
    html.on("dragover.bloodmanDnd", "[data-equiper-avec-drop='true']", ev => sheet.onEquiperAvecDragOver(ev));
    html.on("dragleave.bloodmanDnd", "[data-equiper-avec-drop='true']", ev => sheet.onEquiperAvecDragLeave(ev));
    html.on("drop.bloodmanDnd", "[data-equiper-avec-drop='true']", async ev => {
      await sheet.onEquiperAvecDrop(ev);
    });
  }

  return {
    getItemListColumnCountFromElement,
    getClosestItemListInContainer,
    getItemListDropTargetFromEvent,
    getItemListBelowDropTarget,
    isBelowItemListDragEvent,
    resolveDropPlacement,
    shouldSkipItemListContainerDelegate,
    getItemListReorderScopeFromElement,
    getItemListAcceptedTypesFromElement,
    normalizeCarryColumn,
    isCarryColumnAllowedForItemType,
    getItemListCarryColumnFromElement,
    getItemListColumnCapacityFromElement,
    getCarryColumnCapacity,
    normalizeItemReorderPayload,
    buildItemReorderPayloadFromDocumentDragData,
    isFoundryItemDocumentDragData,
    isItemReorderPayloadForCurrentActor,
    getActiveItemReorderPayloadFromDom,
    getGlobalItemReorderPayload,
    getItemReorderPayloadFromEvent,
    buildFoundryItemDragPayload,
    setDragTransferData,
    getExternalItemDragTypeFromData,
    getExternalItemDropEffect,
    getItemDropInFlightKeys,
    buildExternalItemDropKey,
    clearItemReorderVisualState,
    clearItemReorderDropMarks,
    getItemReorderSortBefore,
    buildItemReorderUpdates,
    applyActorItemOrderUpdates,
    shouldManuallyRenderAfterUpdate,
    handleCarryColumnDrop,
    handleTypedListDrop,
    onItemReorderDragStart,
    onItemReorderDragOver,
    onExternalItemListDragOver,
    onItemReorderDragEnd,
    onItemReorderDragLeave,
    activateActorItemDndListeners
  };
}

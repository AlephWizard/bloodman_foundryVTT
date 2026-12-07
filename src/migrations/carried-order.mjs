// Until 0.22.0, inside a column of carried items (equipment, bag), the sheet showed first the items
// with a column of their own (moved from another column or dropped on a list), then the others,
// each group by sort value. The sheet now follows the sort value alone. This gives the rows sort
// values that keep the order the players saw, so that no bag changes order with the update.

export const CARRIED_ORDER_ITEM_TYPES = Object.freeze(["arme", "objet", "protection", "ration", "soin"]);
const CARRIED_TYPES = new Set(CARRIED_ORDER_ITEM_TYPES);
const EQUIPMENT = "equipment";
const OBJECTS = "objects-1";
const LEGACY_OBJECTS = new Set(["objects-2", "objects-3"]);
const SORT_STEP = 100000;

function itemType(item) {
  return String(item?.type || "").trim().toLowerCase();
}

function itemId(item) {
  return String(item?.id || item?._id || "");
}

function itemSort(item) {
  const value = Number(item?.sort);
  return Number.isFinite(value) ? value : 0;
}

function compareForDisplay(left, right) {
  const delta = itemSort(left) - itemSort(right);
  if (delta) return delta;
  return itemId(left).localeCompare(itemId(right));
}

// The column stored on the item, as the sheet read it (old bag columns count as the bag).
function explicitColumn(item) {
  let raw = item?.flags?.bloodman?.carryColumn;
  if (raw === undefined && typeof item?.getFlag === "function") {
    try {
      raw = item.getFlag("bloodman", "carryColumn");
    } catch (_error) {
      raw = undefined;
    }
  }
  let column = String(raw || "").trim().toLowerCase();
  if (LEGACY_OBJECTS.has(column)) column = OBJECTS;
  if (column === EQUIPMENT) {
    const type = itemType(item);
    return type === "arme" || type === "protection" ? EQUIPMENT : "";
  }
  return column === OBJECTS ? OBJECTS : "";
}

function defaultColumn(item) {
  const type = itemType(item);
  return type === "arme" || type === "protection" ? EQUIPMENT : OBJECTS;
}

/**
 * The {_id, sort} updates that make the sort values follow the order shown before: for each
 * column, the items with a column of their own, then the others. Nothing for a column already in
 * that order. Items "equipped with" another one are shown inside it and are left alone.
 */
export function computeCarriedOrderSortUpdates(items, { isLinkedChild = () => false } = {}) {
  const carried = Array.from(items || [])
    .filter(item => item && CARRIED_TYPES.has(itemType(item)) && !isLinkedChild(item))
    .sort(compareForDisplay);
  const columns = new Map();
  for (const item of carried) {
    const own = explicitColumn(item);
    const column = own || defaultColumn(item);
    if (!columns.has(column)) columns.set(column, { own: [], others: [] });
    columns.get(column)[own ? "own" : "others"].push(item);
  }
  const updates = [];
  for (const { own, others } of columns.values()) {
    const shown = [...own, ...others];
    const bySort = [...shown].sort(compareForDisplay);
    if (shown.every((item, index) => item === bySort[index])) continue;
    shown.forEach((item, index) => {
      const sort = (index + 1) * SORT_STEP;
      if (itemSort(item) !== sort) updates.push({ _id: itemId(item), sort });
    });
  }
  return updates;
}

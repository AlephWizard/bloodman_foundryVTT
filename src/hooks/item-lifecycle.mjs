export function createItemLifecycleHooks({
  getCurrentUserId = () => "",
  notifyInvalidAudioSelection = () => {},
  normalizeItemAudioUpdate = () => ({ invalid: false }),
  normalizeItemLinkUpdate = () => {},
  normalizeItemPriceUpdate = () => {},
  normalizeWeaponMagazineCapacityUpdate = () => true,
  normalizeItemSingleUseUpdate = () => {},
  normalizeItemInventorySlotsUpdate = () => {},
  normalizeItemIgnoreArmorUpdate = () => {},
  normalizeCharacteristicBonusItemUpdate = () => {},
  normalizeItemRollFormulaFields = () => ({ invalid: false, invalidFields: [], invalidFieldErrors: {} }),
  notifyInvalidItemRollFormula = () => {},
  normalizeVoyageXpCostOnCreate = () => true,
  normalizeVoyageXpCostOnUpdate = () => {},
  applyVoyageXPCostOnCreate = async () => {},
  handleItemDerivedSyncHook = async () => {},
  cleanupItemLinksAfterDeletion = async () => false,
  renderOpenActorSheetsForActor = () => {},
  logWarn = () => {}
} = {}) {
  function getSourceUserId(options = {}, userId = "") {
    return String(userId || options?.userId || "");
  }

  function isMutationFromDifferentUser(options = {}, userId = "") {
    const sourceUserId = getSourceUserId(options, userId);
    return Boolean(sourceUserId && sourceUserId !== String(getCurrentUserId?.() || ""));
  }

  function normalizeCommonItemUpdate(item, updateData, { includeSourceWhenMissing = false } = {}) {
    const normalizedAudio = normalizeItemAudioUpdate(item, updateData);
    if (normalizedAudio?.invalid) notifyInvalidAudioSelection(item);

    normalizeItemLinkUpdate(item, updateData, { includeSourceWhenMissing });
    normalizeItemPriceUpdate(item, updateData);
    normalizeWeaponMagazineCapacityUpdate(item, updateData);
    normalizeItemSingleUseUpdate(item, updateData, { includeSourceWhenMissing });
    normalizeItemInventorySlotsUpdate(item, updateData, { includeSourceWhenMissing });
    normalizeItemIgnoreArmorUpdate(item, updateData, { includeSourceWhenMissing });
    normalizeCharacteristicBonusItemUpdate(item, updateData);

    const normalizedRollFormula = normalizeItemRollFormulaFields(item, updateData, { includeSourceWhenMissing });
    if (normalizedRollFormula?.invalid) {
      notifyInvalidItemRollFormula(
        item,
        normalizedRollFormula.invalidFields,
        normalizedRollFormula.invalidFieldErrors
      );
      return false;
    }
    return true;
  }

  async function onCreateItem(item, options = {}, userId = "") {
    if (!item?.actor) return;
    if (isMutationFromDifferentUser(options, userId)) return;

    try {
      await applyVoyageXPCostOnCreate(item.actor, item, options);
      await handleItemDerivedSyncHook(item, "createItem", { options, userId });
    } catch (error) {
      logWarn("item:create async hook failed", { itemId: item?.id || "", error });
    }
  }

  function onPreCreateItem(item, createData = {}, options = {}) {
    // A brand-new item (created empty, not copied from another one) uses no ammunition until its
    // MUN switch is turned on. Copies and imports keep their own setting.
    const isBlankNewItem = !createData?.system || !Object.keys(createData.system).length;
    if (isBlankNewItem) item?.updateSource?.({ "system.infiniteAmmo": true });

    const normalized = normalizeItemAudioUpdate(item, createData);
    if (normalized?.invalid) notifyInvalidAudioSelection(item);

    normalizeItemLinkUpdate(item, createData, { includeSourceWhenMissing: true });
    normalizeItemPriceUpdate(item, createData);
    const normalizedWeaponAmmo = normalizeWeaponMagazineCapacityUpdate(item, createData);
    if (!normalizedWeaponAmmo) normalizeWeaponMagazineCapacityUpdate(item);
    normalizeItemSingleUseUpdate(item, createData, { includeSourceWhenMissing: true });
    normalizeItemInventorySlotsUpdate(item, createData, { includeSourceWhenMissing: true });
    normalizeItemIgnoreArmorUpdate(item, null, { includeSourceWhenMissing: true });
    normalizeCharacteristicBonusItemUpdate(item, createData);

    const normalizedRollFormula = normalizeItemRollFormulaFields(item, createData, { includeSourceWhenMissing: true });
    if (normalizedRollFormula?.invalid) {
      notifyInvalidItemRollFormula(item, normalizedRollFormula.invalidFields, normalizedRollFormula.invalidFieldErrors);
      return false;
    }

    return normalizeVoyageXpCostOnCreate(item, createData, options);
  }

  function onPreUpdateItem(item, updateData = {}) {
    if (!normalizeCommonItemUpdate(item, updateData, { includeSourceWhenMissing: false })) return false;
    normalizeVoyageXpCostOnUpdate(item, updateData);
    return undefined;
  }

  // Only the place of the item in its list changed (drag and drop): nothing to compute again. A
  // reorder can move every row of a list, so this saved one computation of the bonuses per row.
  function isOrderOnlyChange(changes) {
    const keys = Object.keys(changes && typeof changes === "object" ? changes : {});
    return keys.includes("sort") && keys.every(key => key === "sort" || key === "_id" || key === "_stats");
  }

  function onUpdateItem(item, changes = {}, options = {}, userId = "") {
    if (isOrderOnlyChange(changes)) return Promise.resolve();
    return Promise.resolve(handleItemDerivedSyncHook(item, "updateItem", { options, userId }))
      .catch(error => {
        logWarn("item:update derived sync failed", { itemId: item?.id || "", error });
      });
  }

  function onDeleteItem(item, options = {}, userId = "") {
    const actor = item?.actor || item?.parent || item?._parent || null;
    if (isMutationFromDifferentUser(options, userId)) {
      renderOpenActorSheetsForActor(actor);
      return;
    }
    const cleanupTask = Promise.resolve(cleanupItemLinksAfterDeletion(item))
      .then(changed => {
        if (changed) renderOpenActorSheetsForActor(actor);
      })
      .catch(error => {
        logWarn("item:delete link cleanup failed", { itemId: item?.id || "", error });
      });
    const derivedSyncTask = Promise.resolve(handleItemDerivedSyncHook(item, "deleteItem", { options, userId }))
      .catch(error => {
        logWarn("item:delete derived sync failed", { itemId: item?.id || "", error });
      });
    return Promise.all([cleanupTask, derivedSyncTask]);
  }

  return {
    onCreateItem,
    onPreCreateItem,
    onPreUpdateItem,
    onUpdateItem,
    onDeleteItem
  };
}

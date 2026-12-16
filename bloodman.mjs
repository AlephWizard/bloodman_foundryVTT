import { applyChaosDelta } from "./src/rules/chaos-updates.mjs";
import { isSameActor } from "./src/rules/actor-identity.mjs";
import {
  applyDamageToActor,
  doCharacteristicRoll,
  doDamageRoll,
  doDirectDamageRoll,
  doGrowthRoll,
  doHealRoll,
  postDamageTakenChatMessage
} from "./src/dice/lazy-roll-helpers.mjs";
import { getWeaponCategory, normalizeWeaponType } from "./src/dice/weapon-category.mjs";
import { bmLog } from "./src/core/logger.mjs";
import {
  CHAT_ROLL_TYPES,
  buildChatRollFlags,
  normalizeChatRollType
} from "./src/core/chat-rolls.mjs";
import {
  ITEM_SHEET_TEMPLATE_PATH,
  NPC_ACTOR_SHEET_TEMPLATE_PATH,
  NPC_ACTOR_TYPE,
  PLAYER_ACTOR_SHEET_TEMPLATE_PATH,
  PLAYER_ACTOR_TYPE,
  SYSTEM_ID,
  SYSTEM_ITEM_TYPES,
  SYSTEM_ROOT_PATH,
  SYSTEM_SOCKET
} from "./src/core/constants.mjs";
import {
  normalizeNonNegativeInteger,
  toCheckboxBoolean,
  toFiniteNumber
} from "./src/core/value-normalization.mjs";
import {
  CHARACTERISTICS,
  CHARACTERISTIC_KEYS,
  PLAYER_ZERO_PV_STATE_PRESET_ID,
  STATE_MODIFIER_PATHS,
  STATE_PRESETS,
  STATE_PRESET_BY_ID,
  STATE_PRESET_ORDER
} from "./src/config/actors.mjs";
import { registerBloodmanCoreSettings, initializeBloodmanLoggerFromSettings } from "./src/core/settings.mjs";
import { registerSystemDocumentSheets } from "./src/sheets/register-sheets.mjs";
import { registerBloodmanHandlebarsHelpers } from "./src/sheets/register-handlebars-helpers.mjs";
import { registerBloodmanTemplatePartials } from "./src/sheets/register-template-partials.mjs";
import { createActorItemDndController } from "./src/sheets/actor-item-dnd.mjs";
import { createDragAutoscroll } from "./src/sheets/drag-autoscroll.mjs";
import { createDropDocumentResolutionController } from "./src/sheets/drop-document-resolution.mjs";
import { createOpenActorSheetController } from "./src/sheets/open-actor-sheets.mjs";
import {
  buildActorSheetBaseData,
  callPrototypeMethod,
  getHandlebarsActorSheetV2Base,
  getHandlebarsItemSheetV2Base,
  getHTMLElementFromHtmlLike,
  getSheetElementWrapper,
  getSheetHTMLElement
} from "./src/sheets/sheet-dom.mjs";
import { isItemCharacteristicBonusEnabled, isItemRawBonusEnabled, isProtectionStowedInBag } from "./src/rules/item-bonus-toggles.mjs";
import { createTokenFeedbackController } from "./src/ui/token-feedback.mjs";
import { createTokenStatusFxController } from "./src/ui/token-status-fx.mjs";
import { ROLLING_FIELDS, createSheetMotion } from "./src/ui/sheet-motion.mjs";
import { createWoundVignette } from "./src/ui/wound-vignette.mjs";
import { attachScrambleHover } from "./src/ui/scramble-hover.mjs";
import { createTextAutosave } from "./src/ui/text-autosave.mjs";
import { resolveCurrencyEntry } from "./src/rules/currency-entry.mjs";
import { applyActiveSheetTab } from "./src/ui/sheet-tabs.mjs";

// Ammunition chip of a weapon row. A weapon with a magazine shows "loaded / capacity". A weapon
// without a magazine takes each shot from the character's ammunition stock: "MUN 20" (the stock),
// instead of a confusing "20 / 20".
function buildAmmoChipDisplay({ usesDirectStock = false, loaded = 0, capacity = 0, stock = 0 } = {}) {
  if (usesDirectStock) {
    return {
      label: `${t("BLOODMAN.ItemSheet.Ammo")} ${stock}`,
      tooltip: t("BLOODMAN.Equipment.AmmoDirectStockTooltip")
    };
  }
  return {
    label: `${loaded} / ${capacity}`,
    tooltip: t("BLOODMAN.Equipment.AmmoMagazineTooltip")
  };
}

// A blank name would be refused by Foundry: it is only saved once something is typed in it.
const isBlankNameControl = control => control?.name === "name" && !String(control?.value || "").trim();
import { getNpcDeadStatusFamilyIds } from "./src/rules/status-effect-sync.mjs";
import {
  getDocumentUuidOrId,
  isFoundryDocumentLike,
  sanitizeRenderOptions
} from "./src/sheets/render-options.mjs";
import {
  getActivePrivilegedOperatorIds,
  isAssistantOrHigherRole,
  isCurrentUserPrimaryPrivilegedOperator,
  registerPrivilegedUsersCacheHooks
} from "./src/core/privileged-users.mjs";
import {
  compatFromUuid,
  compatFromUuidSync,
  compatGetDocumentClass,
  foundryVersion,
  getFoundryGeneration,
  getDragEventData,
  getAudioHelper,
  getDialogV2Class,
  getDocumentCollectionClass,
  getRollClass,
  createRoll,
  hasSocket,
  socketEmit,
  socketOn,
  socketOff
} from "./src/compat/index.mjs";
import { registerBloodmanMigrationSettings } from "./src/migrations/settings.mjs";
import { buildCanvasReadyHooks } from "./src/hooks/canvas-ready.mjs";
import { buildItemDerivedSyncHooks } from "./src/hooks/item-derived-sync.mjs";
import { createItemLifecycleHooks } from "./src/hooks/item-lifecycle.mjs";
import { buildActorUpdateHooks } from "./src/hooks/actor-update.mjs";
import { createActorLifecycleHooks } from "./src/hooks/actor-lifecycle.mjs";
import { buildActorPreUpdateHooks } from "./src/hooks/actor-pre-update.mjs";
import { buildActorUpdateSanitizer } from "./src/hooks/actor-update-sanitize.mjs";
import { buildActorSocketRequestHandlers } from "./src/hooks/actor-socket-requests.mjs";
import { buildActorSocketRequestClient } from "./src/hooks/actor-socket-request-client.mjs";
import { buildSystemSocketHooks } from "./src/hooks/system-socket.mjs";
import { buildDamageRerollHooks } from "./src/hooks/damage-reroll.mjs";
import { buildDamageRequestHooks } from "./src/hooks/damage-request.mjs";
import { buildDamageAppliedMessageHelpers } from "./src/hooks/damage-applied-message.mjs";
import { buildInitiativeGroupingHooks } from "./src/hooks/initiative-grouping.mjs";
import { buildDamageConfigPopupHooks } from "./src/hooks/damage-config-popup.mjs";
import { buildDamageSplitPopupHooks } from "./src/hooks/damage-split-popup.mjs";
import { buildPowerUsePopupHooks } from "./src/hooks/power-use-popup.mjs";
import { buildChatRelayHelpers } from "./src/hooks/chat-relay.mjs";
import { buildChatRollDecorationHooks } from "./src/hooks/chat-roll-decoration.mjs";
import { buildChatMessageRoutingHooks } from "./src/hooks/chat-message-routing.mjs";
import { buildTokenCombatHooks } from "./src/hooks/token-combat.mjs";
import { createTokenHudLifecycleHooks } from "./src/hooks/token-hud-lifecycle.mjs";
import { registerTokenCombatHooks } from "./src/hooks/register-token-combat-hooks.mjs";
import {
  buildStartupCombatantNameNormalization,
  buildStartupSceneTokenNormalization,
  buildStartupNormalizationHooks
} from "./src/hooks/startup-normalization.mjs";
import { buildDamageRollFlavorMarkup } from "./src/ui/damage-chat.mjs";
import { buildDropDecisionDialogContent } from "./src/ui/drop-decision-dialog.mjs";
import { createMultilineTextHtmlFormatter } from "./src/ui/multiline-text.mjs";
import {
  collectOpenApplications,
  getApplicationDocumentActor
} from "./src/ui/open-applications.mjs";
import {
  installCreateTypeIconObserver,
  refreshAllCreateTypeIcons,
  registerCreateTypeIconRenderHooks
} from "./src/ui/document-create-type-icons.mjs";
import { createChaosDicePanelController } from "./src/ui/chaos-dice-panel.mjs";
import {
  ACTOR_SHEET_NUMERIC_FOCUS_SELECTOR,
  createActorSheetNumericFocusController
} from "./src/ui/actor-sheet-numeric-focus.mjs";
import { createActorSheetPermissionController } from "./src/ui/actor-sheet-permissions.mjs";
import {
  createBloodmanDialog,
  renderBloodmanDialog,
  renderBloodmanDialogBrand
} from "./src/ui/dialog-rendering.mjs";
import { createTradeAuthority } from "./src/hooks/trade-authority.mjs";
import { buildTradeChatContent, isPowerOriginItem } from "./src/rules/item-trade.mjs";
import { createTradeClient } from "./src/ui/trade-window.mjs";
import { createSearchAuthority } from "./src/hooks/search-authority.mjs";
import { buildSearchChatContent, isSearchTakeableItem } from "./src/rules/item-search.mjs";
import { createSearchClient } from "./src/ui/search-window.mjs";
import { createGmWatchWindows } from "./src/ui/gm-watch-windows.mjs";
import { createChestAuthority } from "./src/hooks/chest-authority.mjs";
import { createChestClient } from "./src/ui/chest-window.mjs";
import {
  SHARED_CHEST_DEFAULT_CAPACITY,
  SHARED_CHEST_FLAG,
  buildChestChatContent
} from "./src/rules/shared-chest.mjs";
import { createTokenActionMenu } from "./src/ui/token-menu.mjs";
import { installTokenMenuClass } from "./src/ui/token-right-click.mjs";
import { getAuthenticatedRequestContext } from "./src/hooks/request-security.mjs";
import {
  getFilePickerClass,
  renderFilePickerSafely
} from "./src/ui/file-picker.mjs";
import {
  configureTokenHudEnhancements,
  decrementTokenHudCountersForActorTurn,
  ensureTokenHudLocalSvgIcons,
  installBloodmanTokenHudClass,
  installTokenHudDomObserver,
  installTokenHudRenderPatch,
  refreshTokenHudStatusEffectIconPaths,
  scheduleTokenHudDomEnhancement
} from "./src/ui/token-hud.mjs";
import {
  applyTransparentTokenEffectBackground,
  installTokenEffectBackgroundPatch
} from "./src/ui/token-effect-background.mjs";
import { createTokenActionMarkerController } from "./src/ui/token-action-markers.mjs";
import {
  normalizeCharacteristicKey as ruleNormalizeCharacteristicKey,
  normalizeArchetypeBonusValue as ruleNormalizeArchetypeBonusValue,
  computeArchetypeCharacteristicBonus as ruleComputeArchetypeCharacteristicBonus,
  computeDerivedPvMax,
  computeItemCharacteristicBonusTotals,
  computeItemCharacteristicBonusSources,
  computeNormalizedMoveGauge,
  computeItemResourceBonusTotals,
  computeItemResourceBonusUpdateData,
  computeResourceCharacteristicEffectiveScores,
  computeDerivedResourceSyncUpdateData
} from "./src/rules/derived-resources.mjs";
import { countPlayersFacingBoss, findBossTokens } from "./src/rules/boss-player-count.mjs";
import { buildMovementCombatRules } from "./src/rules/movement-combat.mjs";
import {
  hasActorUpdatePayload,
  normalizeVitalResourceValue as normalizeRuleVitalResourceValue
} from "./src/rules/actor-requests.mjs";
import { buildSocketActorResolutionHelpers } from "./src/rules/socket-actor-resolution.mjs";
import { createRequestRetentionTracker } from "./src/rules/request-dedupe.mjs";
import { buildDamageTargetResolution } from "./src/rules/damage-target-resolution.mjs";
import { buildDamageRerollUtils } from "./src/rules/damage-reroll-utils.mjs";
import { buildDamageCurrentHelpers } from "./src/rules/damage-current.mjs";
import { getDamagePayloadField, toBooleanFlag } from "./src/rules/damage-payload-fields.mjs";
import { normalizeRollDieFormula, validateRollFormula } from "./src/rules/roll-formula.mjs";
import { buildPowerCostRules } from "./src/rules/power-cost.mjs";
import { createItemPriceRules } from "./src/rules/item-price.mjs";
import {
  SELL_MODE_SETTING,
  buildItemSaleChatContent,
  buildSoldItemChildUpdates,
  canUserToggleSellMode,
  isActorSellModeActive,
  resolveItemSaleOffer,
  resolveWalletAfterSale
} from "./src/rules/item-sale.mjs";
import { createWeaponAmmoRules } from "./src/rules/weapon-ammo.mjs";
import { createWeaponReloadRules } from "./src/rules/weapon-reload.mjs";
import { createItemAudioRules } from "./src/rules/item-audio.mjs";
import { createItemModifierRules } from "./src/rules/item-modifiers.mjs";
import { createEquipmentCurrencyRules } from "./src/rules/equipment-currency.mjs";
import { createAmmoStateRules } from "./src/rules/ammo-state.mjs";
import { createDefaultDataBuilders } from "./src/rules/default-data.mjs";
import { createActorModifierRules } from "./src/rules/actor-modifiers.mjs";
import { createUpdatePathHelpers } from "./src/rules/update-paths.mjs";
import {
  createItemLinkDeletionRules,
  createItemLinkRules,
  getActorItemById,
  getLinkedParentItemId as resolveLinkedParentItemId,
  isActorItemLinkedChild as resolveActorItemLinkedChild,
  resolveItemLinkData,
  shouldDisplayEquiperAvec
} from "./src/rules/item-links.mjs";
import { createResourceGaugeRules } from "./src/rules/resource-gauge.mjs";
import { createStatePresetRules } from "./src/rules/state-presets.mjs";
import { createPlayerResourceActionRules } from "./src/rules/player-resource-actions.mjs";
import { createZeroPvStatusController } from "./src/rules/zero-pv-status.mjs";
import {
  ACTOR_TOKEN_IMAGE_UPDATE_PATHS,
  TOKEN_IMAGE_UPDATE_PATHS,
  TOKEN_TEXTURE_VALIDITY_CACHE,
  createTokenImageController
} from "./src/rules/token-images.mjs";
import { createTokenNameController } from "./src/rules/token-names.mjs";
import { createItemBucketRules } from "./src/rules/item-buckets.mjs";
import { createItemBonusRules } from "./src/rules/item-bonuses.mjs";
import { createItemAudioPlaybackRules } from "./src/rules/item-audio-playback.mjs";
import { createItemTypeFlagRules } from "./src/rules/item-type-flags.mjs";
import { validateNumericEquality as ruleValidateNumericEquality, createNumericValidationLogger } from "./src/rules/numeric-validation.mjs";
import { createDropDecisionRules } from "./src/rules/drop-decision.mjs";
import { createDropEvaluationRules } from "./src/rules/drop-evaluation.mjs";
import { createActorItemTransferRules } from "./src/rules/actor-item-transfer.mjs";
import { createDropFlowRules } from "./src/rules/drop-flow.mjs";
import { createCharacteristicRerollRules } from "./src/rules/characteristic-reroll.mjs";
import { createItemRerollFlowRules } from "./src/rules/item-reroll-flow.mjs";
import { createItemRerollExecutionRules } from "./src/rules/item-reroll-execution.mjs";
import { createItemActionRules } from "./src/rules/item-actions.mjs";
import {
  ITEM_SINGLE_USE_COUNT_PATH,
  createItemNormalizationRules
} from "./src/rules/item-normalization.mjs";
import {
  VOYAGE_XP_COST_ITEM_TYPES,
  VOYAGE_XP_SKIP_CREATE_OPTION,
  createItemVoyageXpRules
} from "./src/rules/item-voyage-xp.mjs";
import { createUiRefreshQueueRules } from "./src/rules/ui-refresh-queue.mjs";
import { installCombatantInitiativePatch } from "./src/rules/combatant-initiative-patch.mjs";
import { createStartupNormalizationRunner } from "./src/rules/startup-normalization.mjs";
import {
  CHARACTERISTIC_BASE_MAX,
  CHARACTERISTIC_BASE_MIN,
  canUserRoleDropMenuItems,
  canUserRoleEditCharacteristics,
  canUserRoleOpenItemSheets,
  clampCharacteristicBaseForRole,
  isCharacteristicBaseRangeRestrictedRole,
  isBasicPlayerRole
} from "./src/rules/user-roles.mjs";
import {
  getCarriedItemInventorySlots,
  normalizeCarriedItemInventorySlots,
  sumCarriedItemInventorySlots
} from "./src/rules/carried-item-slots.mjs";
import { createActorSheetLayoutRules } from "./src/ui/actor-sheet-layout.mjs";
import { createItemSheetControlsController } from "./src/ui/item-sheet-controls.mjs";
import { createItemSheetEquipWithController } from "./src/ui/item-sheet-equip-with.mjs";
import { createItemSheetLayoutController } from "./src/ui/item-sheet-layout.mjs";
import { createItemSheetPricePreviewRules } from "./src/ui/item-sheet-price-preview.mjs";
import { createItemDisplayDataBuilder } from "./src/ui/item-display-data.mjs";
import {
  buildBloodmanSupplementalStatusEffects,
  registerBloodmanSupplementalStatusEffects
} from "./src/rules/status-effects.mjs";
import {
  parseLooseNumericInput as ruleParseLooseNumericInput,
  parseSimpleArithmeticInput as ruleParseSimpleArithmeticInput,
  normalizeSignedModifierInput as ruleNormalizeSignedModifierInput,
  buildItemModifierErrorMessage as ruleBuildItemModifierErrorMessage
} from "./src/rules/numeric-input.mjs";
import {
  planActorUpdateRestrictionByRole,
} from "./src/rules/actor-updates.mjs";
import { t, tl } from "./src/core/localization.mjs";

const ActorsCollection = getDocumentCollectionClass("Actors");
const ItemsCollection = getDocumentCollectionClass("Items");

const SIMPLE_ATTACK_REROLL_ID = "__bloodman-simple-attack__";
// Default actor sheet window, sized for a 1080p screen with Foundry's interface around it.
function compareActorItemsBySort(left, right) {
  const leftSort = Number(left?.sort) || 0;
  const rightSort = Number(right?.sort) || 0;
  if (leftSort !== rightSort) return leftSort - rightSort;
  return String(left?.id || "").localeCompare(String(right?.id || ""));
}

const ACTOR_SHEET_DEFAULT_WIDTH = 1120;
const ACTOR_SHEET_DEFAULT_HEIGHT = 960;
// Order of the always-visible characteristics strip and of the states row above it, on player and
// NPC sheets, and of the characteristic bonuses of the item sheet. Mind (ESP) before body (PHY), as
// asked by the user.
const SHEET_CHARACTERISTIC_ORDER = Object.freeze(["MEL", "VIS", "ESP", "PHY", "MOU", "ADR", "PER", "SOC", "SAV"]);
let zeroPvStatusController = null;
let tokenImageController = null;
let tokenNameController = null;
let openActorSheetController = null;
let dropDocumentResolutionController = null;

function getZeroPvStatusController() {
  if (!zeroPvStatusController) {
    zeroPvStatusController = createZeroPvStatusController({
      logger: bmLog,
      getProperty: (source, path) => foundry.utils.getProperty(source, path),
      getGame: () => game,
      getTokenDocumentsForActor,
      setActorStatePresetActive,
      resolveStatePresetSelection,
      applyTransparentTokenEffectBackground,
      playerZeroPvStatePresetId: PLAYER_ZERO_PV_STATE_PRESET_ID,
      isPrimaryPrivilegedOperator: isCurrentUserPrimaryPrivilegedOperator
    });
  }
  return zeroPvStatusController;
}

function getTokenImageController() {
  if (!tokenImageController) {
    tokenImageController = createTokenImageController({
      getProperty: (source, path) => foundry.utils.getProperty(source, path),
      expandObject: source => foundry.utils.expandObject(source),
      getGame: () => game,
      getCanvas: () => canvas,
      getTokenActorType,
      isCharacterLikeActorType,
      getTokenDocumentsForActor,
      textureValidityCache: TOKEN_TEXTURE_VALIDITY_CACHE
    });
  }
  return tokenImageController;
}

function getTokenNameController() {
  if (!tokenNameController) {
    tokenNameController = createTokenNameController({
      getProperty: (source, path) => foundry.utils.getProperty(source, path),
      getGame: () => game,
      getTokenDocumentsForActor,
      isCharacterLikeActorType
    });
  }
  return tokenNameController;
}

function getOpenActorSheetController() {
  if (!openActorSheetController) {
    openActorSheetController = createOpenActorSheetController({
      getGame: () => game,
      getDocument: () => globalThis.document,
      getJQuery: () => globalThis.jQuery || globalThis.$,
      collectOpenApplications,
      getApplicationDocumentActor,
      getSheetElementWrapperForApp: getSheetElementWrapper,
      characterActorTypes: [PLAYER_ACTOR_TYPE, NPC_ACTOR_TYPE]
    });
  }
  return openActorSheetController;
}

function getDropDocumentResolutionController() {
  if (!dropDocumentResolutionController) {
    dropDocumentResolutionController = createDropDocumentResolutionController({
      getItemDocumentClass: () => Item?.implementation?.fromDropData ? Item.implementation : Item,
      getGame: () => game,
      fromUuid: compatFromUuid
    });
  }
  return dropDocumentResolutionController;
}

function getSimpleAttackRerollLabel() {
  return tl("BLOODMAN.Common.SimpleAttack", "Attaque simple");
}

function safeWarn(message) {
  try {
    ui.notifications?.warn(message);
  } catch (error) {
    bmLog.warn("notify.warn failed", { message, error });
  }
}

function getActorPlayerViewerIds(actor) {
  if (!actor) return [];
  const ownerLevel = Number(CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
  return Array.from(game?.users || [])
    .filter(user => {
      if (!user?.active || user?.isGM) return false;
      if (typeof actor?.testUserPermission !== "function") return false;
      return actor.testUserPermission(user, ownerLevel);
    })
    .map(user => String(user?.id || "").trim())
    .filter(Boolean);
}

const formatMultilineTextToHtml = createMultilineTextHtmlFormatter({
  escapeMarkup: escapeChatMarkup,
  cacheMax: 400
});

const ENABLE_CREATE_TYPE_ICON_OBSERVER = false;

function canCurrentUserEditCharacteristics() {
  return canUserRoleEditCharacteristics(game.user?.role);
}

function canCurrentUserDropMenuItems() {
  return canUserRoleDropMenuItems(game.user?.role);
}

function canCurrentUserOpenItemSheets() {
  return canUserRoleOpenItemSheets(game.user?.role);
}

// A note marked hidden (eye of the item sheet) is never shown on the character and NPC sheets,
// for anyone: it stays readable in the item sheet only.
function resolveVisibleItemNote(itemLike) {
  const system = itemLike?.system || {};
  const note = String(system.note ?? system.notes ?? "");
  if (!note) return "";
  if (toCheckboxBoolean(system.noteHidden, false)) return "";
  return note;
}

function normalizeCharacteristicBaseUpdatesForRole(updateData, role, actor = null) {
  if (!updateData || typeof updateData !== "object") return false;
  let changed = false;

  const normalizeForCharacteristic = (characteristicKey, rawValue) => {
    const fallback = toFiniteNumber(actor?.system?.characteristics?.[characteristicKey]?.base, CHARACTERISTIC_BASE_MIN);
    return clampCharacteristicBaseForRole(role, rawValue, fallback);
  };

  for (const path of Object.keys(updateData)) {
    const match = path.match(/^system\.characteristics\.([^\.]+)\.base$/);
    if (!match) continue;
    const characteristicKey = match[1];
    const normalized = normalizeForCharacteristic(characteristicKey, updateData[path]);
    if (!validateNumericEquality(Number(updateData[path]), normalized)) {
      updateData[path] = normalized;
      changed = true;
    }
  }

  const nestedCharacteristics = foundry.utils.getProperty(updateData, "system.characteristics");
  if (!nestedCharacteristics || typeof nestedCharacteristics !== "object") return changed;
  for (const characteristicKey of Object.keys(nestedCharacteristics)) {
    const characteristicUpdate = nestedCharacteristics[characteristicKey];
    if (!characteristicUpdate || typeof characteristicUpdate !== "object") continue;
    if (!Object.prototype.hasOwnProperty.call(characteristicUpdate, "base")) continue;
    const normalized = normalizeForCharacteristic(characteristicKey, characteristicUpdate.base);
    if (!validateNumericEquality(Number(characteristicUpdate.base), normalized)) {
      characteristicUpdate.base = normalized;
      changed = true;
    }
  }
  return changed;
}

function normalizeCharacteristicXpUpdates(updateData, actor = null) {
  if (!updateData || typeof updateData !== "object") return false;
  let changed = false;

  for (const characteristic of CHARACTERISTICS) {
    const key = String(characteristic?.key || "");
    if (!key) continue;
    const xpPath = `system.characteristics.${key}.xp`;
    const xpIndexPrefix = `${xpPath}.`;
    const actorCurrent = Array.isArray(actor?.system?.characteristics?.[key]?.xp)
      ? actor.system.characteristics[key].xp
      : [false, false, false];
    const nextXp = [
      toCheckboxBoolean(actorCurrent[0], false),
      toCheckboxBoolean(actorCurrent[1], false),
      toCheckboxBoolean(actorCurrent[2], false)
    ];
    let touched = false;

    let xpPayload;
    if (Object.prototype.hasOwnProperty.call(updateData, xpPath)) {
      xpPayload = updateData[xpPath];
      touched = true;
    } else {
      const nestedPayload = foundry.utils.getProperty(updateData, xpPath);
      if (nestedPayload !== undefined) {
        xpPayload = nestedPayload;
        touched = true;
      }
    }

    if (xpPayload !== undefined) {
      if (Array.isArray(xpPayload)) {
        for (let i = 0; i < 3; i += 1) {
          if (xpPayload[i] === undefined) continue;
          nextXp[i] = toCheckboxBoolean(xpPayload[i], nextXp[i]);
        }
      } else if (xpPayload && typeof xpPayload === "object") {
        for (const [rawIndex, rawValue] of Object.entries(xpPayload)) {
          const index = Number(rawIndex);
          if (!Number.isInteger(index) || index < 0 || index > 2) continue;
          nextXp[index] = toCheckboxBoolean(rawValue, nextXp[index]);
        }
      }
    }

    for (const path of Object.keys(updateData)) {
      if (!path.startsWith(xpIndexPrefix)) continue;
      const index = Number(path.slice(xpIndexPrefix.length));
      if (!Number.isInteger(index) || index < 0 || index > 2) continue;
      nextXp[index] = toCheckboxBoolean(updateData[path], nextXp[index]);
      delete updateData[path];
      touched = true;
      changed = true;
    }

    if (!touched) continue;
    foundry.utils.setProperty(updateData, xpPath, nextXp);
    changed = true;
  }

  return changed;
}

function stripUnauthorizedCharacteristicBaseUpdates(updateData) {
  if (!updateData || typeof updateData !== "object") return false;
  let blocked = false;

  for (const key of Object.keys(updateData)) {
    if (!key.startsWith("system.characteristics.") || !key.endsWith(".base")) continue;
    delete updateData[key];
    blocked = true;
  }

  const nestedCharacteristics = foundry.utils.getProperty(updateData, "system.characteristics");
  if (nestedCharacteristics && typeof nestedCharacteristics === "object") {
    for (const key of Object.keys(nestedCharacteristics)) {
      const characteristicUpdate = nestedCharacteristics[key];
      if (!characteristicUpdate || typeof characteristicUpdate !== "object") continue;
      if (Object.prototype.hasOwnProperty.call(characteristicUpdate, "base")) {
        delete characteristicUpdate.base;
        blocked = true;
      }
      if (!Object.keys(characteristicUpdate).length) delete nestedCharacteristics[key];
    }
    if (!Object.keys(nestedCharacteristics).length) {
      if (typeof foundry.utils.unsetProperty === "function") {
        foundry.utils.unsetProperty(updateData, "system.characteristics");
      } else if (updateData.system?.characteristics) {
        delete updateData.system.characteristics;
      }
    }
  }

  return blocked;
}

function unsetUpdatePath(updateData, path) {
  if (!updateData || !path) return false;
  let removed = false;
  if (Object.prototype.hasOwnProperty.call(updateData, path)) {
    delete updateData[path];
    removed = true;
  }
  const current = foundry.utils.getProperty(updateData, path);
  if (current !== undefined) {
    if (typeof foundry.utils.unsetProperty === "function") {
      foundry.utils.unsetProperty(updateData, path);
    } else {
      const segments = String(path).split(".");
      let node = updateData;
      for (let i = 0; i < segments.length - 1; i += 1) {
        if (!node || typeof node !== "object") break;
        node = node[segments[i]];
      }
      if (node && typeof node === "object") delete node[segments[segments.length - 1]];
    }
    removed = true;
  }
  return removed;
}

function stripUpdatePaths(updateData, paths = []) {
  let blocked = false;
  for (const path of paths) {
    if (unsetUpdatePath(updateData, path)) blocked = true;
  }
  return blocked;
}

function isGenericTokenName(name) {
  if (!name) return false;
  const raw = String(name).trim();
  if (/^(acteur|actor)\s*\(\d+\)$/i.test(raw)) return true;
  const normalized = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  const genericNames = new Set([
    "acteur",
    "actor",
    "joueur",
    "player",
    "non joueur",
    "non player",
    "nonplayer",
    "pnj",
    "npc",
    "personnage",
    "personnage non joueur"
  ]);
  if (genericNames.has(normalized)) return true;
  const localizedPlayerType = String(game?.i18n?.localize?.("TYPES.Actor.personnage") || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const localizedNpcType = String(game?.i18n?.localize?.("TYPES.Actor.personnage-non-joueur") || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return normalized === localizedPlayerType || normalized === localizedNpcType;
}

function resolveCombatTargetName(tokenName, actorName, fallback = "Cible") {
  const tokenLabel = String(tokenName || "").trim();
  const actorLabel = String(actorName || "").trim();
  if (tokenLabel && !isGenericTokenName(tokenLabel)) return tokenLabel;
  if (actorLabel && !isGenericTokenName(actorLabel)) return actorLabel;
  if (tokenLabel) return tokenLabel;
  if (actorLabel) return actorLabel;
  return fallback;
}

function getTokenActorType(tokenDoc) {
  return getZeroPvStatusController().getTokenActorType(tokenDoc);
}

function isPvBarAttribute(attribute) {
  return getZeroPvStatusController().isPvBarAttribute(attribute);
}

function getTokenBarPvValue(tokenDoc) {
  return getZeroPvStatusController().getTokenBarPvValue(tokenDoc);
}

function getTokenCurrentPv(tokenDoc) {
  return getZeroPvStatusController().getTokenCurrentPv(tokenDoc);
}

function getTokenPvFromUpdate(tokenDoc, changes) {
  return getZeroPvStatusController().getTokenPvFromUpdate(tokenDoc, changes);
}

async function syncZeroPvStatusForToken(tokenDoc, actorType, pvCurrent) {
  return getZeroPvStatusController().syncZeroPvStatusForToken(tokenDoc, actorType, pvCurrent);
}

async function syncNpcDeadStatusToZeroPvForToken(tokenDoc, actorType = "") {
  return getZeroPvStatusController().syncNpcDeadStatusToZeroPvForToken(tokenDoc, actorType);
}

async function syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc) {
  return getZeroPvStatusController().syncNpcDeadStatusToZeroPvFromActiveEffect(effectDoc);
}
if (!globalThis.__bmSyncZeroPvStatusForToken) {
  globalThis.__bmSyncZeroPvStatusForToken = syncZeroPvStatusForToken;
}

function getTokenDocumentsForActor(actor) {
  return getOpenActorSheetController().getTokenDocumentsForActor(actor);
}

function getActorDocumentInstanceKey(actorDoc) {
  return getOpenActorSheetController().getActorDocumentInstanceKey(actorDoc);
}

function getResolvedActorDocumentCaches() {
  return getOpenActorSheetController().getResolvedActorDocumentCaches();
}

function clearResolvedActorDocumentCaches() {
  return getOpenActorSheetController().clearResolvedActorDocumentCaches();
}

function getActorInstancesById(actorId) {
  return getOpenActorSheetController().getActorInstancesById(actorId);
}

function getOwnedCharacterActorInstances() {
  return getOpenActorSheetController().getOwnedCharacterActorInstances();
}

function getOpenSheetActorInstances() {
  return getOpenActorSheetController().getOpenSheetActorInstances();
}

function getActorSheetMatchKeys(actor) {
  return getOpenActorSheetController().getActorSheetMatchKeys(actor);
}

function getActorSheetDomMatchTokens(actor) {
  return getOpenActorSheetController().getActorSheetDomMatchTokens(actor);
}

function getOpenActorSheetApplicationsForActor(actor) {
  return getOpenActorSheetController().getOpenActorSheetApplicationsForActor(actor);
}

function renderOpenActorSheetsForActor(actor) {
  return getOpenActorSheetController().renderOpenActorSheetsForActor(actor);
}

function resolveAttackerActorInstancesForDamageApplied(data) {
  return getOpenActorSheetController().resolveAttackerActorInstancesForDamageApplied(data);
}

async function syncZeroPvStatusForActor(actor) {
  return getZeroPvStatusController().syncZeroPvStatusForActor(actor);
}

async function syncInjuredStateStatusForActor(actor, active, options = {}) {
  return getZeroPvStatusController().syncInjuredStateStatusForActor(actor, active, options);
}

function resolveInjuredStateActive(label) {
  return getZeroPvStatusController().resolveInjuredStateActive(label);
}

const statePresetRules = createStatePresetRules({
  statePresets: STATE_PRESETS,
  statePresetById: STATE_PRESET_BY_ID,
  statePresetOrder: STATE_PRESET_ORDER,
  characteristics: CHARACTERISTICS,
  toFiniteNumber,
  setProperty: foundry.utils.setProperty,
  translate: t,
  translateWithFallback: tl
});
const {
  buildStatePresetLabelFromIds,
  resolveStatePresetSelection,
  buildStateModifierUpdateFromLabel,
  applyStateModifierUpdateToData,
  buildStatePresetModifierLabel,
  buildStatePresetTooltip,
  buildStatePresetDisplayData
} = statePresetRules;

function stopHandledDropEvent(eventLike) {
  const nativeEvent = eventLike?.originalEvent || eventLike;
  if (typeof eventLike?.preventDefault === "function") eventLike.preventDefault();
  else nativeEvent?.preventDefault?.();
  if (typeof eventLike?.stopImmediatePropagation === "function") eventLike.stopImmediatePropagation();
  else nativeEvent?.stopImmediatePropagation?.();
  if (typeof eventLike?.stopPropagation === "function") eventLike.stopPropagation();
  else nativeEvent?.stopPropagation?.();
}

async function setActorStatePresetActive(actor, stateId, active, options = {}) {
  if (!actor) return false;
  const presetId = String(stateId || "").trim();
  if (!presetId || !STATE_PRESET_BY_ID.has(presetId)) return false;

  const currentLabel = String(actor.system?.modifiers?.label || "");
  const currentSelection = resolveStatePresetSelection(currentLabel);
  if (currentSelection.invalidTokens.length) {
    bmLog.warn("[bloodman] state:preset sync skipped (invalid label)", {
      actorId: actor.id,
      actorName: actor.name,
      invalidTokens: currentSelection.invalidTokens
    });
    return false;
  }

  const selected = new Set(currentSelection.ids);
  const shouldBeActive = Boolean(active);
  const isActive = selected.has(presetId);
  if (isActive === shouldBeActive) return true;

  if (shouldBeActive) selected.add(presetId);
  else selected.delete(presetId);

  const nextIds = STATE_PRESET_ORDER.filter(id => selected.has(id));
  const nextLabel = buildStatePresetLabelFromIds(nextIds);
  try {
    await actor.update({ "system.modifiers.label": nextLabel }, options);
    return true;
  } catch (error) {
    bmLog.warn("[bloodman] state:preset sync failed", {
      actorId: actor.id,
      actorName: actor.name,
      stateId: presetId,
      active: shouldBeActive,
      error
    });
    return false;
  }
}

async function syncZeroPvBodyStateForToken(tokenDoc, actorType, isZeroOrLess) {
  return getZeroPvStatusController().syncZeroPvBodyStateForToken(tokenDoc, actorType, isZeroOrLess);
}

async function syncZeroPvBodyStateForActor(actor, actorType, isZeroOrLess) {
  return getZeroPvStatusController().syncZeroPvBodyStateForActor(actor, actorType, isZeroOrLess);
}

const CARRIED_ITEMS_PER_MAIN_COLUMN = 5;
const CARRIED_MAIN_COLUMN_COUNT = 2;
const CARRIED_ITEM_LIMIT_DEFAULT = CARRIED_ITEMS_PER_MAIN_COLUMN * CARRIED_MAIN_COLUMN_COUNT;
const CARRIED_ITEM_LIMIT_ACTOR_TYPES = new Set([PLAYER_ACTOR_TYPE, NPC_ACTOR_TYPE]);
const CARRIED_ITEM_TYPE_LIST = Object.freeze(["arme", "objet", "protection", "ration", "soin"]);
const CARRIED_ITEM_TYPES = new Set(CARRIED_ITEM_TYPE_LIST);
const ITEM_LINK_SUPPORTED_TYPES = new Set(SYSTEM_ITEM_TYPES);
const ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPES = SYSTEM_ITEM_TYPES.join(",");
const ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPE_SET = new Set(ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPES.split(","));
const CARRY_COLUMN_FLAG_KEY = "carryColumn";
const CARRY_COLUMN_EQUIPMENT = "equipment";
const CARRY_COLUMN_OBJECTS_ONE = "objects-1";
const CARRY_COLUMN_OBJECTS_TWO = "objects-2";
const CARRY_COLUMN_OBJECTS_THREE = "objects-3";
const CARRY_COLUMN_SET = new Set([
  CARRY_COLUMN_EQUIPMENT,
  CARRY_COLUMN_OBJECTS_ONE,
  CARRY_COLUMN_OBJECTS_TWO,
  CARRY_COLUMN_OBJECTS_THREE
]);
// The bag is shown as a single list. Items still flagged with the legacy columns objects-2 and
// objects-3 are read as objects-1, so existing actors need no migration.
const CARRY_OBJECT_COLUMNS = [CARRY_COLUMN_OBJECTS_ONE];
const CARRY_LEGACY_OBJECT_COLUMNS = new Set([CARRY_COLUMN_OBJECTS_TWO, CARRY_COLUMN_OBJECTS_THREE]);
const CARRY_COLUMN_CAPACITY = Object.freeze({});
const CARRY_COLUMN_FULL_REASON = "colonne pleine";
// Every switch of the item sheet works on every item type: bonuses to characteristics, PV and PP,
// and armour points count whatever the type of the item.
const CHARACTERISTIC_BONUS_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const ITEM_RESOURCE_BONUS_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const PA_BONUS_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const PRICE_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const ITEM_BUCKET_TYPES = [...SYSTEM_ITEM_TYPES];
const CHARACTERISTIC_REROLL_PP_COST = 4;
const CHAOS_PER_PLAYER_REROLL = 1;
const CHAOS_COST_NPC_REROLL = 1;
const REROLL_VISIBILITY_MS = 5 * 60 * 1000;
// Any item with a damage die can have its damage rerolled.
const DAMAGE_REROLL_ALLOWED_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const AUDIO_ENABLED_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const AUDIO_FILE_EXTENSION_PATTERN = /\.(mp3|ogg|oga|wav|flac|m4a|aac|webm)$/i;
const ITEM_AUDIO_POST_ROLL_DELAY_MS = 450;
const CHAOS_DICE_PANEL_POSITION_SETTING = "chaosDicePanelPosition";
const CHAOS_DICE_VALUE_SETTING = "chaosDice";
const INTERNAL_CANVAS_PATCHES_SETTING = "enableInternalCanvasPatches";
const INTERNAL_COMBATANT_PATCHES_SETTING = "enableInternalCombatantPatches";
const STARTUP_NORMALIZATION_SETTING = "startupNormalizationVersion";
const SHEET_PERFORMANCE_DEBUG_SETTING = "debugSheetPerformance";
const STARTUP_NORMALIZATION_TARGET_VERSION = 3;
const CURRENCY_CURRENT_MAX = 1_000_000;
const CURRENCY_CURRENT_PATH = "system.equipment.monnaiesActuel";
const VITAL_RESOURCE_PATHS = new Set([
  "system.resources.pv.current",
  "system.resources.pv.max",
  "system.resources.pp.current",
  "system.resources.pp.max"
]);
const VITAL_RESOURCE_PATH_LIST = Array.from(VITAL_RESOURCE_PATHS);
const VITAL_RESOURCE_INPUT_SELECTOR = VITAL_RESOURCE_PATH_LIST
  .map(path => `input[name='${path}']`)
  .join(", ");
const VOYAGE_RESOURCE_PATHS = new Set([
  "system.resources.voyage.current",
  "system.resources.voyage.total"
]);
const VOYAGE_RESOURCE_PATH_LIST = Array.from(VOYAGE_RESOURCE_PATHS);
const VOYAGE_RESOURCE_INPUT_SELECTOR = VOYAGE_RESOURCE_PATH_LIST
  .map(path => `input[name='${path}']`)
  .join(", ");
const ARCHETYPE_BONUS_VALUE_PATH = "system.profile.archetypeBonusValue";
const ARCHETYPE_BONUS_CHARACTERISTIC_PATH = "system.profile.archetypeBonusCharacteristic";
const ARCHETYPE_BONUS_INPUT_SELECTOR = [
  `input[name='${ARCHETYPE_BONUS_VALUE_PATH}']`,
  `select[name='${ARCHETYPE_BONUS_CHARACTERISTIC_PATH}']`
].join(", ");
const CHARACTERISTIC_BASE_INPUT_SELECTOR = "input[name^='system.characteristics.'][name$='.base']";
const STATE_MODIFIER_INPUT_SELECTOR = "input[name^='system.modifiers.']";
const AMMO_UPDATE_PATHS = [
  "system.ammo",
  "system.ammo.type",
  "system.ammo.stock",
  "system.ammo.magazine",
  "system.ammo.value",
  "system.ammoPool",
  "system.ammoActiveIndex"
];

function eventTargetsSelector(event, selector) {
  const target = event?.target || event?.currentTarget || null;
  return Boolean(target?.matches?.(selector));
}

function normalizeSheetSubmitData(formData) {
  if (!formData) return {};
  const objectData = formData.object && typeof formData.object === "object"
    ? formData.object
    : null;
  if (objectData) return foundry.utils.deepClone(objectData);
  if (formData instanceof FormData) {
    return Object.fromEntries(formData.entries());
  }
  if (typeof formData === "object") return foundry.utils.deepClone(formData);
  return {};
}

function getActorSheetControlUpdateValue(control) {
  if (!control) return undefined;
  const type = String(control.type || "").trim().toLowerCase();
  const dtype = String(control.dataset?.dtype || "").trim().toLowerCase();
  if (type === "checkbox") return Boolean(control.checked);
  if (dtype === "boolean") return Boolean(control.checked);
  if (type === "number" || dtype === "number") {
    const numeric = Number(control.value);
    return Number.isFinite(numeric) ? numeric : 0;
  }
  return String(control.value ?? "");
}

// "= -20" in the money box preview: the amount formatting keeps no sign, the sign is put back.
function formatSignedCurrencyValue(value) {
  const numeric = Number(value) || 0;
  return numeric < 0 ? `-${formatCurrencyValue(-numeric)}` : formatCurrencyValue(numeric);
}

function isActorSheetDerivedUiPath(path = "") {
  const normalizedPath = String(path || "").trim();
  return normalizedPath === "system.equipment.monnaies"
    || normalizedPath === "system.equipment.monnaiesActuel"
    || normalizedPath === "system.ammoActiveIndex"
    || normalizedPath === "system.ammo"
    || normalizedPath.startsWith("system.ammo.")
    || normalizedPath === "system.ammoPool"
    || /^system\.ammoPool\.\d+\.(type|stock|value)$/.test(normalizedPath);
}

function shouldRenderActorSheetDocumentUpdate(path = "") {
  const normalizedPath = String(path || "").trim();
  return normalizedPath === "name" || normalizedPath.startsWith("system.profile.");
}

function getActorSheetPersistSignature(path, value) {
  let serializedValue = "";
  try {
    serializedValue = JSON.stringify(value);
  } catch (_error) {
    serializedValue = String(value);
  }
  return `${String(path || "")}:${serializedValue}`;
}

async function handleBloodmanActorSheetV2Submit(event, form, formData) {
  if (typeof this?._processSubmitData !== "function") return undefined;
  return this._processSubmitData(event, form, formData);
}

const itemTypeFlagRules = createItemTypeFlagRules({
  damageRerollAllowedItemTypes: DAMAGE_REROLL_ALLOWED_ITEM_TYPES,
  voyageXpCostItemTypes: VOYAGE_XP_COST_ITEM_TYPES,
  carriedItemLimitActorTypes: CARRIED_ITEM_LIMIT_ACTOR_TYPES,
  carriedItemLimitDefault: CARRIED_ITEM_LIMIT_DEFAULT
});
const {
  isDamageRerollItemType,
  isVoyageXPCostItemType,
  isCarriedItemLimitedActorType,
  getActorCarriedItemsLimit
} = itemTypeFlagRules;

const validateNumericEquality = ruleValidateNumericEquality;
const numericValidationLogger = createNumericValidationLogger({
  debug: (...args) => bmLog.debug(...args),
  warn: (...args) => bmLog.warn(...args)
});
const { logNumericValidation: logDamageRerollValidation } = numericValidationLogger;
const DAMAGE_REQUEST_RETENTION_MS = 2 * 60 * 1000;
const INITIATIVE_GROUP_BUFFER_MS = 180;
const XP_PROGRESS_ANIMATION_MS = 700;
const TOKEN_MOVE_LIMIT_EPSILON = 0.0001;
let LAST_COMBAT_MOVE_RESET_KEY = "";
let LAST_COMBAT_MOVE_HISTORY_RESET_KEY = "";
let LAST_TOKEN_HUD_COUNTER_TICK_KEY = "";
function resetCombatRuntimeKeys() {
  LAST_COMBAT_MOVE_RESET_KEY = "";
  LAST_COMBAT_MOVE_HISTORY_RESET_KEY = "";
  LAST_TOKEN_HUD_COUNTER_TICK_KEY = "";
}

function getXpProgressCount(xp = []) {
  return Array.isArray(xp) ? xp.filter(Boolean).length : 0;
}

function getXpProgressPercent(count = 0) {
  const normalized = Math.max(0, Math.min(3, Math.floor(Number(count) || 0)));
  if (normalized >= 3) return "100%";
  if (normalized <= 0) return "0%";
  return normalized === 1 ? "33.333%" : "66.667%";
}
const chaosDicePanelController = createChaosDicePanelController({
  systemId: SYSTEM_ID,
  systemSocket: SYSTEM_SOCKET,
  chaosDiceValueSetting: CHAOS_DICE_VALUE_SETTING,
  chaosDicePanelPositionSetting: CHAOS_DICE_PANEL_POSITION_SETTING,
  hasSocket,
  socketEmit,
  translate: tl,
  escapeMarkup: escapeChatMarkup,
  showVoyageXpGrantDialog: () => showSelectedVoyageXpGrantDialog(),
  showFullPvRestoreConfirmDialog: () => showSelectedFullPvRestoreConfirmDialog(),
  showFullPpRestoreConfirmDialog: () => showSelectedFullPpRestoreConfirmDialog(),
  isSellModeOn: () => isWorldSellModeOn(),
  toggleSellMode: () => toggleWorldSellMode()
});
const {
  getChaosValue,
  setChaosValue,
  requestChaosDelta,
  updateChaosDiceUI,
  showChaosDeltaBubble,
  updateSellModeUI,
  positionChaosDiceUI,
  ensureChaosDiceUI
} = chaosDicePanelController;

// "+1 Peter" on the GM panel when a player's reroll adds a chaos die: the character, or else the player.
function announceChaosDelta(data, context) {
  let actor = null;
  try {
    const uuid = String(data?.actorUuid || "");
    actor = (uuid && typeof globalThis.fromUuidSync === "function" ? globalThis.fromUuidSync(uuid) : null)
      || game.actors?.get(String(data?.actorId || ""))
      || null;
  } catch (_error) {
    actor = null;
  }
  const name = String(actor?.name || context?.requester?.name || "").trim();
  showChaosDeltaBubble(Number(data?.delta), name);
}

// Sell mode: one switch for the whole world, turned on and off by the GM from the Bloodman panel.
function isWorldSellModeOn() {
  try {
    return game?.settings?.get?.(SYSTEM_ID, SELL_MODE_SETTING) === true;
  } catch (_error) {
    return false;
  }
}

async function toggleWorldSellMode() {
  if (!canUserToggleSellMode(game?.user)) return false;
  const next = !isWorldSellModeOn();
  await game.settings.set(SYSTEM_ID, SELL_MODE_SETTING, next);
  return next;
}

// A characteristic roll lights up its tile on the open sheets of the actor, once the 3D dice (if any)
// have landed. A roll hidden from this user shows nothing.
const pendingSheetRollResults = new Map();
function playSheetRollResult(message) {
  const flags = message?.flags?.[SYSTEM_ID] || {};
  const key = String(flags.characteristicKey || "");
  const outcome = String(flags.rollOutcome || "");
  if (!key || !outcome || message?.isContentVisible === false) return;
  const actor = globalThis.ChatMessage?.getSpeakerActor?.(message.speaker) || null;
  if (!actor) return;
  const play = () => {
    for (const app of collectOpenApplications()) {
      const appActor = getApplicationDocumentActor(app);
      if (!appActor || (appActor !== actor && appActor.uuid !== actor.uuid)) continue;
      if (typeof app.getSheetMotion !== "function") continue;
      app.getSheetMotion().playResult(getSheetHTMLElement(app), key, outcome);
    }
  };
  const messageId = String(message?.id || "");
  if (!game?.dice3d || !messageId || !message?.rolls?.length) {
    play();
    return;
  }
  const timer = setTimeout(() => {
    pendingSheetRollResults.delete(messageId);
    play();
  }, 5000);
  pendingSheetRollResults.set(messageId, () => {
    clearTimeout(timer);
    play();
  });
}
Hooks.on("createChatMessage", message => playSheetRollResult(message));
Hooks.on("diceSoNiceRollComplete", messageId => {
  const play = pendingSheetRollResults.get(String(messageId || ""));
  if (!play) return;
  pendingSheetRollResults.delete(String(messageId || ""));
  play();
});

// Every client: the panel button follows, open player sheets show or hide their SELL buttons, and
// the players are told.
function onWorldSellModeChange(value) {
  const on = value === true;
  updateSellModeUI(on);
  for (const app of collectOpenApplications()) {
    if (app?.actor?.type === "personnage" && typeof app.render === "function") app.render(false);
  }
  if (!game?.user?.isGM) ui.notifications?.info(t(on ? "BLOODMAN.Sale.OpenedNotice" : "BLOODMAN.Sale.ClosedNotice"));
}

function areInternalCanvasPatchesEnabled() {
  try {
    return game.settings.get(SYSTEM_ID, INTERNAL_CANVAS_PATCHES_SETTING) !== false;
  } catch (_error) {
    return true;
  }
}

function areInternalCombatantPatchesEnabled() {
  try {
    return game.settings.get(SYSTEM_ID, INTERNAL_COMBATANT_PATCHES_SETTING) !== false;
  } catch (_error) {
    return true;
  }
}

function readStoredStartupNormalizationVersion() {
  try {
    const raw = Number(game.settings.get(SYSTEM_ID, STARTUP_NORMALIZATION_SETTING));
    if (!Number.isFinite(raw)) return 0;
    return Math.max(0, Math.floor(raw));
  } catch (_error) {
    return 0;
  }
}

async function writeStoredStartupNormalizationVersion(nextVersion) {
  const normalized = Math.max(0, Math.floor(Number(nextVersion) || 0));
  try {
    await game.settings.set(SYSTEM_ID, STARTUP_NORMALIZATION_SETTING, normalized);
    return true;
  } catch (_error) {
    return false;
  }
}

function isSheetPerformanceDebugEnabled() {
  try {
    return game.settings.get(SYSTEM_ID, SHEET_PERFORMANCE_DEBUG_SETTING) === true;
  } catch (_error) {
    return false;
  }
}

function startPerfTimer() {
  return Number(globalThis?.performance?.now?.() ?? Date.now());
}

function endPerfTimer(startedAt) {
  const started = Number(startedAt);
  const now = Number(globalThis?.performance?.now?.() ?? Date.now());
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, now - started);
}

function logSheetPerformance(label, details = {}) {
  if (!isSheetPerformanceDebugEnabled()) return;
  // Straight to the console: the system log only lets errors through by default.
  globalThis.console?.info?.(`[Bloodman] perf:${label}`, details);
}

function registerBloodmanRuntimeSettings() {
  if (!game?.settings || typeof game.settings.register !== "function") return;
  const registerSettingIfMissing = (settingKey, config) => {
    const settingPath = `${SYSTEM_ID}.${settingKey}`;
    if (game.settings.settings?.has?.(settingPath)) return false;
    game.settings.register(SYSTEM_ID, settingKey, config);
    return true;
  };

  registerSettingIfMissing(CHAOS_DICE_VALUE_SETTING, {
    name: t("BLOODMAN.Settings.ChaosDiceName"),
    scope: "world",
    config: false,
    type: Number,
    default: 0,
    onChange: value => {
      updateChaosDiceUI(typeof value === "number" ? value : Number(value));
      for (const app of collectOpenApplications()) {
        if (app instanceof BloodmanNpcSheet || app instanceof BloodmanNpcSheetV2) app.render(false);
      }
    }
  });

  registerSettingIfMissing(SELL_MODE_SETTING, {
    name: "Mode vente",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
    onChange: value => onWorldSellModeChange(value)
  });

  registerSettingIfMissing(CHAOS_DICE_PANEL_POSITION_SETTING, {
    name: "Position du panneau des du chaos",
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });

  registerSettingIfMissing(INTERNAL_CANVAS_PATCHES_SETTING, {
    name: "Bloodman internal canvas patches",
    scope: "world",
    config: false,
    type: Boolean,
    default: true
  });

  registerSettingIfMissing(INTERNAL_COMBATANT_PATCHES_SETTING, {
    name: "Bloodman internal combatant patches",
    scope: "world",
    config: false,
    type: Boolean,
    default: true
  });

  registerSettingIfMissing(STARTUP_NORMALIZATION_SETTING, {
    name: "Bloodman startup normalization version",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  registerSettingIfMissing(SHEET_PERFORMANCE_DEBUG_SETTING, {
    name: "Bloodman : mesurer les performances",
    hint: "Affiche dans la console (F12) le temps de préparation et d'affichage des fiches, du glisser-déposer et des messages du chat.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });
}

const playerResourceActionRules = createPlayerResourceActionRules({
  normalizeNonNegativeInteger,
  translate: tl,
  escapeMarkup: escapeChatMarkup,
  getGame: () => globalThis.game,
  getCanvas: () => globalThis.canvas,
  createChatMessage: data => globalThis.ChatMessage?.create?.(data),
  warn: (...args) => bmLog.warn(...args),
  playerActorType: PLAYER_ACTOR_TYPE,
  npcActorType: NPC_ACTOR_TYPE
});

const parseLooseNumericInput = ruleParseLooseNumericInput;
const parseSimpleArithmeticInput = ruleParseSimpleArithmeticInput;
const normalizeSignedModifierInput = (rawValue, fallback = 0) => (
  ruleNormalizeSignedModifierInput(rawValue, fallback, toFiniteNumber, parseLooseNumericInput)
);
const buildItemModifierErrorMessage = ruleBuildItemModifierErrorMessage;
const updatePathHelpers = createUpdatePathHelpers({
  getProperty: foundry.utils.getProperty
});
const { hasUpdatePath, getUpdatedPathValue } = updatePathHelpers;
const defaultDataBuilders = createDefaultDataBuilders({
  characteristics: CHARACTERISTICS
});
const {
  buildMissingCharacteristicUpdates,
  buildDefaultModifiers,
  buildDefaultResources,
  buildDefaultProfile,
  buildDefaultEquipment
} = defaultDataBuilders;
const actorModifierRules = createActorModifierRules({
  characteristics: CHARACTERISTICS,
  toFiniteNumber
});
const {
  getEffectiveModifierTotals,
  getManualValueFromDisplayed,
  buildManualModifierResetUpdateData,
  buildModifierSourceNormalizationUpdates
} = actorModifierRules;

const itemLinkRules = createItemLinkRules({
  hasUpdatePath,
  getUpdatedPathValue,
  setProperty: foundry.utils.setProperty,
  toCheckboxBoolean
});
const { normalizeItemLinkUpdate } = itemLinkRules;
const itemLinkDeletionRules = createItemLinkDeletionRules({
  resolveItemLinkState,
  getCurrentUser: () => globalThis.game?.user,
  translateWithFallback: tl,
  warn: safeWarn
});
const { cleanupItemLinksAfterDeletion } = itemLinkDeletionRules;

const equipmentCurrencyRules = createEquipmentCurrencyRules({
  parseSimpleArithmeticInput,
  toFiniteNumber,
  currencyCurrentMax: CURRENCY_CURRENT_MAX,
  hasUpdatePath,
  getUpdatedPathValue,
  buildDefaultEquipment,
  mergeObject: foundry.utils.mergeObject,
  setProperty: foundry.utils.setProperty,
  translate: t
});
const {
  roundCurrencyValue,
  normalizeCurrencyCurrentValue,
  formatCurrencyValue,
  buildInvalidCurrencyCurrentMessage,
  normalizeActorEquipmentCurrencyUpdateData
} = equipmentCurrencyRules;

const resourceGaugeRules = createResourceGaugeRules({
  toFiniteNumber
});
const { resolveResourceGaugeState, applyResourceGaugeState } = resourceGaugeRules;

const itemBucketRules = createItemBucketRules({
  itemBucketTypes: ITEM_BUCKET_TYPES,
  carriedItemTypes: CARRIED_ITEM_TYPES
});
const { buildTypedItemBuckets, getActorItemCounts } = itemBucketRules;
const itemBonusRules = createItemBonusRules({
  characteristics: CHARACTERISTICS,
  characteristicBonusItemTypes: CHARACTERISTIC_BONUS_ITEM_TYPES,
  resourceBonusItemTypes: ITEM_RESOURCE_BONUS_ITEM_TYPES,
  isActorItemLinkedChild,
  computeItemCharacteristicBonusTotals,
  computeItemCharacteristicBonusSources,
  computeItemResourceBonusTotals,
  toCheckboxBoolean
});
const {
  getVisibleActorItems,
  getItemBonusTotals,
  getItemBonusSources,
  getItemResourceBonusTotals
} = itemBonusRules;

function waitMs(ms) {
  const delay = Math.max(0, Math.floor(toFiniteNumber(ms, 0)));
  if (!delay) return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve, delay));
}

function queueUiMicrotask(callback) {
  if (typeof callback !== "function") return null;
  return setTimeout(() => {
    try {
      callback();
    } catch (error) {
      bmLog.warn("ui microtask failed", { error });
    }
  }, 0);
}

function clearUiMicrotask(taskId) {
  if (taskId == null) return;
  clearTimeout(taskId);
}

const itemAudioRules = createItemAudioRules({
  audioEnabledItemTypes: AUDIO_ENABLED_ITEM_TYPES,
  audioFileExtensionPattern: AUDIO_FILE_EXTENSION_PATTERN,
  getProperty: foundry.utils.getProperty,
  setProperty: foundry.utils.setProperty,
  translate: t
});
const {
  isAudioEnabledItemType,
  normalizeItemAudioFile,
  getItemAudioName,
  normalizeItemAudioUpdate
} = itemAudioRules;

const itemPriceRules = createItemPriceRules({
  priceItemTypes: PRICE_ITEM_TYPES,
  getProperty: foundry.utils.getProperty,
  setProperty: foundry.utils.setProperty,
  translate: t
});
const {
  isPriceManagedItemType,
  resolveItemPricePreviewState,
  resolveItemSalePriceState,
  isItemSalePriceManual,
  normalizeItemPriceUpdate
} = itemPriceRules;
const itemSheetPricePreviewRules = createItemSheetPricePreviewRules({
  resolveItemPricePreviewState,
  isItemSalePriceManual
});
const {
  resolveSaleManualFlag: resolveItemSaleManualFlag,
  resolveItemPricePreviewUiState
} = itemSheetPricePreviewRules;
const uiRefreshQueueRules = createUiRefreshQueueRules();
const {
  mergeDeferredForce,
  resolveDeferredRoot
} = uiRefreshQueueRules;
const actorSheetLayoutRules = createActorSheetLayoutRules({ toFiniteNumber });
const actorSheetNumericFocusController = createActorSheetNumericFocusController({
  getSheetHTMLElement,
  getSheetElementWrapper,
  queueUiMicrotask,
  clearUiMicrotask,
  getDocument: () => globalThis.document
});
const actorSheetPermissionController = createActorSheetPermissionController({
  isBasicPlayerRole,
  canCurrentUserEditCharacteristics,
  getUserRole: () => game.user?.role,
  getSheetElementWrapper,
  vitalResourceInputSelector: VITAL_RESOURCE_INPUT_SELECTOR,
  characteristicBaseInputSelector: CHARACTERISTIC_BASE_INPUT_SELECTOR
});
const {
  resolveAutoResizeKey: resolveActorSheetAutoResizeKey,
  resolveTextareaAutoGrowState,
  resolveSheetWindowTargetHeight,
  resolveSheetWindowPosition,
  resolveResponsiveLayoutMode: resolveActorSheetResponsiveLayoutMode
} = actorSheetLayoutRules;
const itemSheetLayoutController = createItemSheetLayoutController({
  resolveTextareaAutoGrowState,
  resolveDeferredRoot,
  queueUiMicrotask,
  clearUiMicrotask,
  getWindow: () => globalThis,
  getHTMLTextAreaElementClass: () => globalThis.HTMLTextAreaElement
});
const itemSheetControlsController = createItemSheetControlsController({
  getFilePickerClass,
  renderFilePickerSafely,
  warn: safeWarn,
  isPriceManagedItemType,
  resolveSaleManualFlag: resolveItemSaleManualFlag,
  resolveItemPricePreviewUiState,
  playItemAudio: (item, options) => playItemAudio(item, options),
  resolveDeferredRoot,
  queueUiMicrotask,
  clearUiMicrotask
});
const itemSheetEquipWithController = createItemSheetEquipWithController({
  normalizeItemLinkTemplateEntries,
  buildItemLinkTemplateEntryFromItemDocument,
  isItemLinkSupportedType,
  resolveDroppedItemFromDropData: resolveDroppedItemFromDropDataCached,
  getDragEventData,
  fromUuid: compatFromUuid,
  linkActorChildItem: async (sheet, droppedItem, acceptedTypes) => {
    const parentItem = sheet?.item || null;
    const actor = parentItem?.actor || parentItem?.parent || null;
    if (!actor || !parentItem || !droppedItem) return false;

    let childItem = droppedItem;
    const sourceActor = droppedItem?.actor || droppedItem?.parent || null;
    if (String(sourceActor?.uuid || sourceActor?.id || "") !== String(actor?.uuid || actor?.id || "")) {
      if (!actor.createEmbeddedDocuments) return false;
      const templateEntry = buildItemLinkTemplateEntryFromItemDocument(droppedItem, { keepSourceReference: false });
      const childData = buildActorChildCreateDataFromItemTemplate(templateEntry, parentItem.id);
      if (!childData) return false;
      const createdItems = await actor.createEmbeddedDocuments("Item", [childData]);
      childItem = createdItems?.[0] || null;
      if (!childItem) return false;
    }

    return linkActorChildItemToParent(actor, parentItem, childItem, {
      acceptedTypes,
      sourceOriginalType: String(droppedItem?.type || "").trim().toLowerCase()
    });
  },
  unlinkActorChildItem: async (sheet, childItemId) => {
    const parentItem = sheet?.item || null;
    const actor = parentItem?.actor || parentItem?.parent || null;
    const parentItemId = String(parentItem?.id || parentItem?._id || "").trim();
    const childId = String(childItemId || "").trim();
    if (!actor?.updateEmbeddedDocuments || !parentItemId || !childId) return false;
    const childItem = getActorItemById(actor, childId);
    if (!childItem) return false;
    const unlinked = await unlinkActorChildItemFromParent(actor, parentItem, childItem);
    if (unlinked) sheet?.render?.(false);
    return unlinked;
  },
  warn: safeWarn,
  translateWithFallback: tl,
  getHTMLElementClass: () => globalThis.HTMLElement
});

let actorItemDndController = null;

const weaponAmmoRules = createWeaponAmmoRules({
  normalizeNonNegativeInteger,
  normalizeWeaponType,
  toCheckboxBoolean,
  getWeaponCategory,
  getProperty: foundry.utils.getProperty,
  setProperty: foundry.utils.setProperty
});
const {
  normalizeWeaponLoadedAmmoValue,
  getWeaponLoadedAmmo,
  normalizeWeaponMagazineCapacityUpdate
} = weaponAmmoRules;

const itemModifierRules = createItemModifierRules({
  characteristicBonusItemTypes: CHARACTERISTIC_BONUS_ITEM_TYPES,
  paBonusItemTypes: PA_BONUS_ITEM_TYPES,
  characteristics: CHARACTERISTICS,
  toCheckboxBoolean,
  normalizeSignedModifierInput,
  buildItemModifierErrorMessage,
  deepClone: foundry.utils.deepClone,
  expandObject: foundry.utils.expandObject,
  mergeObject: foundry.utils.mergeObject,
  getProperty: foundry.utils.getProperty,
  setProperty: foundry.utils.setProperty
});
const { normalizeCharacteristicBonusItemUpdate } = itemModifierRules;

const itemAudioPlaybackRules = createItemAudioPlaybackRules({
  isAudioEnabledItemType,
  normalizeItemAudioFile,
  getItemAudioName,
  waitMs,
  translate: t,
  notifyError: message => ui.notifications?.error(message),
  getPlayAudio: () => {
    const audioHelper = getAudioHelper();
    return typeof audioHelper?.play === "function" ? (...args) => audioHelper.play(...args) : null;
  },
  logError: (...args) => bmLog.error(...args),
  defaultDelayMs: ITEM_AUDIO_POST_ROLL_DELAY_MS
});
const { playItemAudio } = itemAudioPlaybackRules;

function buildDropDataCacheKey(entry) {
  return getDropDocumentResolutionController().buildDropDataCacheKey(entry);
}

function pruneDropDataCache() {
  return getDropDocumentResolutionController().pruneDropDataCache();
}

async function resolveDroppedItemFromActorDropData(entry) {
  return getDropDocumentResolutionController().resolveDroppedItemFromActorDropData(entry);
}

function resolveDroppedItemFromDropDataCached(entry) {
  return getDropDocumentResolutionController().resolveDroppedItemFromDropDataCached(entry);
}

const dropDecisionRules = createDropDecisionRules({
  resolveItemNote: resolveVisibleItemNote,
  parseLooseNumericInput,
  roundCurrencyValue,
  formatCurrencyValue,
  toFiniteNumber,
  normalizeRollDieFormula,
  getWeaponCategory,
  normalizeNonNegativeInteger,
  getWeaponLoadedAmmo,
  fromDropData: resolveDroppedItemFromDropDataCached,
  translate: t,
  translateWithFallback: tl
});
const {
  getDropItemQuantity: resolveDropItemQuantity,
  getDropEntries: resolveDropEntries,
  getDroppedItemUnitPrice: resolveDroppedItemUnitPrice,
  buildDropDecisionPreview: buildDropDecisionPreviewData,
  resolveDropPreviewItems
} = dropDecisionRules;
const dropEvaluationRules = createDropEvaluationRules({
  fromDropData: resolveDroppedItemFromDropDataCached,
  roundCurrencyValue,
  getDropItemQuantity: resolveDropItemQuantity,
  getDroppedItemUnitPrice: resolveDroppedItemUnitPrice,
  carriedItemTypes: CARRIED_ITEM_TYPES,
  shouldCountCarriedItem: item => isCarriedItemCountedForCarry(item),
  getCarriedItemSlots: item => getCarriedItemInventorySlots(item)
});
const {
  resolveDroppedItemSourceActor: resolveDroppedItemSourceActorFromDrop,
  resolveActorTransferEntries: resolveActorTransferEntriesFromDrop,
  resolveDropPermissionState: resolveDropPermissionStateFromEntries,
  resolveDropPurchaseSummary: resolveDropPurchaseSummaryFromEntries,
  computeIncomingCarriedItemCount
} = dropEvaluationRules;
const dropFlowRules = createDropFlowRules({
  toFiniteNumber,
  roundCurrencyValue
});
const {
  resolveDropPermissionNotificationKey,
  isDropDecisionClosed,
  isDropDecisionBuy,
  resolveDropPurchaseState,
  shouldUseActorTransferPath,
  isCarriedItemsLimitExceeded
} = dropFlowRules;
const actorItemTransferRules = createActorItemTransferRules({
  translate: t,
  warn: message => ui.notifications?.warn(message),
  deepClone: foundry.utils.deepClone,
  logWarn: (...args) => bmLog.warn(...args)
});
const { applyActorToActorItemTransfer: applyActorToActorItemTransferRule } = actorItemTransferRules;
const characteristicRerollRules = createCharacteristicRerollRules({ toFiniteNumber });
const {
  resolveCharacteristicRerollPlan,
  resolveCharacteristicXpProgress
} = characteristicRerollRules;
// One rule for the buttons of every item, whatever its type (src/rules/item-actions.mjs).
const itemActionRules = createItemActionRules({
  toCheckboxBoolean,
  normalizeRollDieFormula,
  normalizeWeaponType
});
const {
  resolveItemActionState,
  resolveItemWeaponCategory,
  itemConsumesAmmo
} = itemActionRules;
function isCharacterLikeActorType(actorType) {
  const normalized = String(actorType || "").trim();
  return normalized === PLAYER_ACTOR_TYPE || normalized === NPC_ACTOR_TYPE;
}

const ammoStateRules = createAmmoStateRules({
  normalizeNonNegativeInteger,
  toCheckboxBoolean,
  getWeaponCategory,
  hasUpdatePath,
  getUpdatedPathValue,
  unsetUpdatePath,
  setProperty: foundry.utils.setProperty,
  mergeObject: foundry.utils.mergeObject
});
const {
  buildDefaultAmmo,
  buildDefaultAmmoLine,
  normalizeAmmoType,
  getActorAmmoCapacityLimit,
  normalizeAmmoPool,
  clampAmmoActiveIndex,
  normalizeAmmoState,
  buildActiveAmmoState,
  areAmmoStatesEqual,
  areAmmoPoolStatesEqual,
  hasAmmoUpdatePayload,
  normalizeActorAmmoUpdateData
} = ammoStateRules;
const weaponReloadRules = createWeaponReloadRules({
  normalizeNonNegativeInteger,
  toCheckboxBoolean,
  getWeaponCategory,
  normalizeAmmoState,
  buildDefaultAmmo,
  getWeaponLoadedAmmo
});
const { resolveWeaponReloadPlan } = weaponReloadRules;

function getActorAmmoPoolState(actor) {
  const capacity = getActorAmmoCapacityLimit(actor);
  const ammoPool = normalizeAmmoPool(actor?.system?.ammoPool, {
    fallbackAmmo: actor?.system?.ammo
  });
  const ammoActiveIndex = clampAmmoActiveIndex(actor?.system?.ammoActiveIndex, ammoPool, 0);
  const ammo = buildActiveAmmoState({
    ammoPool,
    activeIndex: ammoActiveIndex,
    currentAmmo: actor?.system?.ammo,
    capacity
  });
  return {
    ammoPool,
    ammoActiveIndex,
    ammo
  };
}

function isMissingTokenImage(src) {
  return getTokenImageController().isMissingTokenImage(src);
}

function normalizeCharacteristicKey(value) {
  return ruleNormalizeCharacteristicKey(value, CHARACTERISTIC_KEYS);
}

function normalizeArchetypeBonusValue(value, fallback = 0) {
  return ruleNormalizeArchetypeBonusValue(value, fallback);
}

function getArchetypeCharacteristicBonus(profile, characteristicKey) {
  return ruleComputeArchetypeCharacteristicBonus({
    profile,
    characteristicKey,
    characteristicKeys: CHARACTERISTIC_KEYS
  });
}

function getActorArchetypeBonus(actor, characteristicKey) {
  return getArchetypeCharacteristicBonus(actor?.system?.profile || {}, characteristicKey);
}

async function canLoadTextureSource(src) {
  return getTokenImageController().canLoadTextureSource(src);
}

async function needsTokenImageRepair(src) {
  return getTokenImageController().needsTokenImageRepair(src);
}

function getSafeTokenTextureFallback(tokenDoc) {
  return getTokenImageController().getSafeTokenTextureFallback(tokenDoc);
}

async function repairTokenTextureSource(tokenLike) {
  return getTokenImageController().repairTokenTextureSource(tokenLike);
}

async function syncPrototypeTokenImageFromActorImage(actor) {
  return getTokenImageController().syncPrototypeTokenImageFromActorImage(actor);
}

async function syncSceneTokenImagesFromActorImage(actor, options = {}) {
  return getTokenImageController().syncSceneTokenImagesFromActorImage(actor, options);
}

function resolveWorldActorFromTokenDocument(tokenDoc) {
  return getTokenImageController().resolveWorldActorFromTokenDocument(tokenDoc);
}

async function syncActorAndPrototypeImageFromTokenImage(tokenDoc) {
  return getTokenImageController().syncActorAndPrototypeImageFromTokenImage(tokenDoc);
}

async function getPrototypeTokenImageNormalizationUpdates(actor) {
  return getTokenImageController().getPrototypeTokenImageNormalizationUpdates(actor);
}

async function syncSceneTokenNamesFromActorName(actor, options = {}) {
  return getTokenNameController().syncSceneTokenNamesFromActorName(actor, options);
}

function getActiveNonGMCount() {
  return game.users?.filter(user => user.active && !user.isGM).length || 0;
}

// Player characters facing a lone boss: those on its level of the scene (see boss-player-count.mjs).
function getPlayerCountOnScene(bossActor = null) {
  const scene = globalThis.canvas?.scene || game.scenes?.active;
  if (!scene) {
    const activePlayers = getActiveNonGMCount();
    return Math.max(1, activePlayers);
  }
  const tokens = scene.tokens?.contents || Array.from(scene.tokens || []);
  const count = countPlayersFacingBoss({
    tokens,
    bossTokens: findBossTokens({ actor: bossActor, tokens }),
    getActorType: token => token?.actor?.type
      || (token?.actorId ? game.actors?.get(token.actorId)?.type : "")
  });
  if (count > 0) return count;
  const activePlayers = getActiveNonGMCount();
  return Math.max(1, activePlayers);
}

function getSelectedVoyageXpRecipientActors(controlledTokens = null) {
  return playerResourceActionRules.getSelectedPlayerActors(controlledTokens);
}

function getSelectedVitalResourceRecipientActors(controlledTokens = null) {
  return playerResourceActionRules.getSelectedVitalResourceActors(controlledTokens);
}

function formatVoyageXpGrantLine(actorName, amount) {
  return playerResourceActionRules.formatVoyageXpGrantLine(actorName, amount);
}

async function grantVoyageXpToSelectedPlayers(rawAmount, options = {}) {
  return playerResourceActionRules.grantVoyageXpToSelectedPlayers(rawAmount, options);
}

async function postVoyageXpGrantSummary(result) {
  return playerResourceActionRules.postVoyageXpGrantSummary(result);
}

function formatFullPpRestoreLine(actorName, restore = {}) {
  return playerResourceActionRules.formatFullPpRestoreLine(actorName, restore);
}

function formatFullPvRestoreLine(actorName, restore = {}) {
  return playerResourceActionRules.formatFullPvRestoreLine(actorName, restore);
}

async function restoreFullPpToSelectedPlayers(options = {}) {
  return playerResourceActionRules.restoreFullPpToSelectedPlayers(options);
}

async function restoreFullPvToSelectedPlayers(options = {}) {
  return playerResourceActionRules.restoreFullPvToSelectedPlayers(options);
}

async function postFullPpRestoreSummary(result) {
  return playerResourceActionRules.postFullPpRestoreSummary(result);
}

async function postFullPvRestoreSummary(result) {
  return playerResourceActionRules.postFullPvRestoreSummary(result);
}

function resolveItemLinkState(itemOrSystem = null) {
  return resolveItemLinkData(itemOrSystem, { toCheckboxBoolean });
}

function getLinkedParentItemId(item, actorLike = null) {
  return resolveLinkedParentItemId(item, actorLike, { resolveItemLinkState });
}

function isActorItemLinkedChild(item, actorLike = null) {
  return resolveActorItemLinkedChild(item, actorLike, { resolveItemLinkState });
}

function isItemLinkSupportedType(typeLike) {
  const type = String(typeLike || "").trim().toLowerCase();
  return ITEM_LINK_SUPPORTED_TYPES.has(type);
}

function isCarriedItemCountedForCarry(item, actorLike = null) {
  const itemType = String(item?.type || "").trim().toLowerCase();
  if (!CARRIED_ITEM_TYPES.has(itemType)) return false;
  if (isActorItemLinkedChild(item, actorLike)) return false;
  const link = resolveItemLinkState(item);
  return Boolean(link.containerCountsForCarry);
}

function resolveLinkedChildOriginalItemType(item) {
  if (!item) return "";
  const link = resolveItemLinkState(item);
  if (!link.parentItemId) return "";
  const rawOriginalType = String(
    item?.system?.link?.originalItemType
    || ""
  ).trim().toLowerCase();
  if (rawOriginalType === "pouvoir" || rawOriginalType === "aptitude") return rawOriginalType;
  return "";
}

function getItemRuntimeType(item) {
  const rawType = String(item?.type || "").trim().toLowerCase();
  if (rawType !== "objet") return rawType;
  const link = resolveItemLinkState(item);
  if (!link.parentItemId) return rawType;

  const originalType = resolveLinkedChildOriginalItemType(item);
  if (originalType) return originalType;

  // Legacy fallback: items remapped to "objet" from "pouvoir" can keep `usableEnabled`.
  const systemData = item?.system && typeof item.system === "object"
    ? item.system
    : {};
  if (
    Object.prototype.hasOwnProperty.call(systemData, "usableEnabled")
    && !Object.prototype.hasOwnProperty.call(systemData, "useEnabled")
  ) {
    return "pouvoir";
  }
  return rawType;
}

function sanitizeItemSourceReferences(entryData, options = {}) {
  const keepSourceReference = options.keepSourceReference === true;
  const source = entryData && typeof entryData === "object"
    ? entryData
    : {};

  if (!keepSourceReference) {
    delete source._templateSourceUuid;
    delete source._templateSourceId;
  }

  if (source.flags?.core && typeof source.flags.core === "object") {
    delete source.flags.core.sourceId;
    if (!Object.keys(source.flags.core).length) delete source.flags.core;
    if (source.flags && !Object.keys(source.flags).length) delete source.flags;
  }

  const linkData = source.system?.link;
  if (linkData && typeof linkData === "object" && Array.isArray(linkData.equiperAvecTemplates)) {
    linkData.equiperAvecTemplates = linkData.equiperAvecTemplates
      .map(templateEntry => {
        if (!templateEntry || typeof templateEntry !== "object") return null;
        const clonedTemplate = foundry.utils.deepClone(templateEntry);
        sanitizeItemSourceReferences(clonedTemplate, { keepSourceReference });
        return clonedTemplate;
      })
      .filter(Boolean);
  }

  return source;
}

function normalizeItemLinkTemplateEntries(value, options = {}) {
  const keepSourceReference = options.keepSourceReference !== false;
  const source = Array.isArray(value) ? value : [];
  const normalizedEntries = [];
  for (const entry of source) {
    if (!entry || typeof entry !== "object") continue;
    const cloned = foundry.utils.deepClone(entry);
    sanitizeItemSourceReferences(cloned, { keepSourceReference });
    const type = String(cloned?.type || "").trim().toLowerCase();
    if (!isItemLinkSupportedType(type)) continue;
    cloned.type = type;
    cloned.name = String(cloned?.name || "").trim() || t("BLOODMAN.Common.Name");
    cloned.img = String(cloned?.img || "").trim() || "icons/svg/item-bag.svg";
    cloned.system = cloned.system && typeof cloned.system === "object"
      ? cloned.system
      : {};
    normalizedEntries.push(cloned);
  }
  return normalizedEntries;
}

function buildItemLinkTemplateEntryFromItemDocument(itemDocument, options = {}) {
  const keepSourceReference = options.keepSourceReference !== false;
  if (!itemDocument) return null;
  const source = typeof itemDocument?.toObject === "function"
    ? itemDocument.toObject()
    : foundry.utils.deepClone(itemDocument);
  if (!source || typeof source !== "object") return null;
  const type = String(source?.type || itemDocument?.type || "").trim().toLowerCase();
  if (!isItemLinkSupportedType(type)) return null;
  const entry = foundry.utils.deepClone(source);
  sanitizeItemSourceReferences(entry, { keepSourceReference });
  entry.type = type;
  entry.name = String(itemDocument?.name || entry?.name || "").trim() || t("BLOODMAN.Common.Name");
  entry.img = String(itemDocument?.img || entry?.img || "").trim() || "icons/svg/item-bag.svg";
  entry.system = entry.system && typeof entry.system === "object"
    ? entry.system
    : {};
  if (keepSourceReference) {
    entry._templateSourceUuid = String(itemDocument?.uuid || entry?._templateSourceUuid || "").trim();
    entry._templateSourceId = String(itemDocument?.id || entry?._id || "").trim();
  } else {
    delete entry._templateSourceUuid;
    delete entry._templateSourceId;
  }
  return entry;
}

function buildItemLinkTemplateDisplayData(entry, index = 0) {
  const type = String(entry?.type || "").trim().toLowerCase();
  const note = String(
    entry?.system?.noteSmall
    || resolveVisibleItemNote(entry)
    || ""
  ).trim();
  return {
    index,
    type,
    typeLabel: tl(`TYPES.Item.${type}`, type || t("BLOODMAN.Common.Name")),
    name: String(entry?.name || "").trim() || t("BLOODMAN.Common.Name"),
    img: String(entry?.img || "").trim() || "icons/svg/item-bag.svg",
    shortNote: note,
    shortNoteHtml: formatMultilineTextToHtml(note),
    sourceUuid: String(entry?._templateSourceUuid || "").trim()
  };
}

function buildActorLinkedItemSheetDisplayData(childItem, index = 0) {
  const source = typeof childItem?.toObject === "function"
    ? childItem.toObject()
    : childItem;
  return {
    ...buildItemLinkTemplateDisplayData(source, index),
    linkedChildItemId: String(childItem?.id || childItem?._id || "").trim(),
    sourceUuid: String(childItem?.uuid || "").trim()
  };
}

function buildActorChildCreateDataFromItemTemplate(entry, parentItemId) {
  if (!entry || typeof entry !== "object") return null;
  const childData = foundry.utils.deepClone(entry);
  sanitizeItemSourceReferences(childData, { keepSourceReference: false });
  const type = String(childData?.type || "").trim().toLowerCase();
  if (!isItemLinkSupportedType(type)) return null;

  delete childData._id;
  delete childData.folder;
  delete childData.sort;
  delete childData._stats;
  delete childData._templateSourceUuid;
  delete childData._templateSourceId;

  childData.type = type;
  childData.name = String(childData?.name || "").trim() || t("BLOODMAN.Common.Name");
  childData.img = String(childData?.img || "").trim() || "icons/svg/item-bag.svg";
  childData.system = childData.system && typeof childData.system === "object"
    ? childData.system
    : {};
  childData.system.link = childData.system.link && typeof childData.system.link === "object"
    ? childData.system.link
    : {};
  childData.system.link.parentItemId = String(parentItemId || "").trim();
  childData.system.link.equiperAvecEnabled = false;
  childData.system.link.equiperAvec = [];
  childData.system.link.equiperAvecTemplates = [];
  return childData;
}

function buildRuntimeTypedItem(item, runtimeType) {
  if (!item) return item;
  const normalizedRuntimeType = String(runtimeType || "").trim().toLowerCase();
  const currentType = String(item?.type || "").trim().toLowerCase();
  if (!normalizedRuntimeType || normalizedRuntimeType === currentType) return item;
  return {
    id: item.id,
    name: item.name,
    type: normalizedRuntimeType,
    system: item.system || {},
    actor: item.actor || item.parent || null
  };
}

function resolveItemProtectionLabel(itemLike, options = {}) {
  const type = String(options?.type || itemLike?.type || "").trim().toLowerCase();
  if (!type || !PA_BONUS_ITEM_TYPES.has(type)) return "";
  const rawPa = toFiniteNumber(itemLike?.system?.pa, 0);
  const pa = Math.max(0, Math.floor(rawPa));
  const defaultProtectionEnabled = type === "protection" || rawPa !== 0;
  const protectionEnabled = toCheckboxBoolean(itemLike?.system?.protectionEnabled, defaultProtectionEnabled);
  if (!protectionEnabled || pa <= 0) return "";
  return `PA ${pa}`;
}

// Buttons and chips of an item row, the same in every list (weapons, protections, bag, abilities,
// powers and "equipped with"): one rule for every type, see src/rules/item-actions.mjs.
// options: runtimeType, powerUseState (items activated with USE), isPlayerActor,
// shouldShowItemReroll(itemId), ammo (the actor's ammunition), hidePa (the protection list shows its own).
function buildItemRowActionData(item, options = {}) {
  const runtimeType = String(options.runtimeType || getItemRuntimeType(item) || item?.type || "").trim().toLowerCase();
  const itemId = String(item?.id || item?._id || "").trim();
  const useState = options.powerUseState instanceof Set ? options.powerUseState : null;
  const shouldShowItemReroll = typeof options.shouldShowItemReroll === "function"
    ? options.shouldShowItemReroll
    : () => false;
  const state = resolveItemActionState({
    item,
    runtimeType,
    activated: Boolean(useState && itemId && useState.has(itemId)),
    isPlayerActor: options.isPlayerActor === true
  });
  // An item that is no longer usable forgets its activation.
  if (!state.usable && useState && itemId) useState.delete(itemId);

  const singleUse = resolveItemSingleUseDisplayData(item?.system || {});
  const action = {
    paLabel: options.hidePa ? "" : resolveItemProtectionLabel(item, { type: runtimeType }),
    showSingleUseCount: singleUse.show,
    singleUseCountLabel: singleUse.label,
    showAmmoState: false,
    ammoChipLabel: "",
    ammoChipTooltip: "",
    showReloadButton: false,
    reloadBlocked: false,
    showGmButton: state.showGmButton,
    showUse: state.showUse,
    useLabel: t(state.useKind === "eat" ? "BLOODMAN.Common.Eat" : "BLOODMAN.Common.Use"),
    useClass: state.useKind === "eat" ? "bm-btn-eat" : "bm-btn-use",
    damageLabel: state.showDamage ? state.damageFormula : "",
    healLabel: state.showHeal ? state.healFormula : "",
    showReroll: state.showDamage && shouldShowItemReroll(itemId)
  };

  if (itemConsumesAmmo(item, runtimeType)) {
    const ammo = options.ammo && typeof options.ammo === "object" ? options.ammo : null;
    const magazineCapacity = normalizeNonNegativeInteger(item?.system?.magazineCapacity, 0);
    const usesDirectStock = magazineCapacity <= 0;
    const ammoStock = ammo ? Math.max(0, Number(ammo.stock || 0)) : 0;
    const loadedAmmo = usesDirectStock
      ? ammoStock
      : getWeaponLoadedAmmo(item, { fallback: Number(ammo?.magazine || 0) });
    const chip = buildAmmoChipDisplay({ usesDirectStock, loaded: loadedAmmo, capacity: magazineCapacity, stock: ammoStock });
    action.showAmmoState = true;
    action.ammoChipLabel = chip.label;
    action.ammoChipTooltip = chip.tooltip;
    action.showReloadButton = !usesDirectStock && ammoStock > 0 && loadedAmmo < magazineCapacity;
    action.reloadBlocked = !usesDirectStock && ammoStock <= 0;
  }
  return action;
}

function buildLinkedChildDisplayData(childItem, options = {}) {
  const display = buildItemDisplayData(childItem);
  const rawType = String(childItem?.type || display?.type || "").trim().toLowerCase();
  const runtimeType = getItemRuntimeType(childItem) || rawType;
  display.type = runtimeType;
  display.typeLabel = tl(`TYPES.Item.${runtimeType}`, runtimeType || t("BLOODMAN.Common.Name"));
  display.shortNote = String(
    childItem?.system?.noteSmall
    || resolveVisibleItemNote(childItem)
    || ""
  ).trim();
  display.shortNoteHtml = formatMultilineTextToHtml(display.shortNote);
  display.act = buildItemRowActionData(childItem, { ...options, runtimeType, hidePa: false });
  return display;
}

function getEquiperAvecChildItemsForParent(actor, parentItem) {
  if (!actor || !parentItem) return [];
  const parentId = String(parentItem.id || parentItem._id || "").trim();
  if (!parentId) return [];
  const parentLink = resolveItemLinkState(parentItem);
  const orderedChildren = [];
  const seen = new Set();
  for (const childId of parentLink.equiperAvec || []) {
    const normalizedChildId = String(childId || "").trim();
    if (!normalizedChildId || seen.has(normalizedChildId)) continue;
    const child = getActorItemById(actor, normalizedChildId);
    if (!child) continue;
    if (getLinkedParentItemId(child, actor) !== parentId) continue;
    seen.add(normalizedChildId);
    orderedChildren.push(child);
  }
  return orderedChildren;
}

function buildEquiperAvecChildrenForParent(actor, parentItem, options = {}) {
  return getEquiperAvecChildItemsForParent(actor, parentItem)
    .map(child => buildLinkedChildDisplayData(child, options));
}

function buildEquiperAvecDisplayData(actor, parentItem, options = {}) {
  const link = resolveItemLinkState(parentItem);
  const children = buildEquiperAvecChildrenForParent(actor, parentItem, options);
  const hasChildren = children.length > 0;
  return {
    equiperAvecEnabled: Boolean(link.equiperAvecEnabled),
    equiperAvecVisible: shouldDisplayEquiperAvec(parentItem, children.length),
    equiperAvecChildren: children,
    hasEquiperAvecChildren: hasChildren
  };
}

function isActorItemLinkTypeCompatible(parentItem, childItem, acceptedTypes = null) {
  if (!parentItem || !childItem) return false;
  const parentType = String(parentItem.type || "").trim().toLowerCase();
  const childType = String(childItem.type || "").trim().toLowerCase();
  if (!isItemLinkSupportedType(parentType) || !isItemLinkSupportedType(childType)) return false;
  if (acceptedTypes && acceptedTypes.size && !acceptedTypes.has(childType)) return false;
  return true;
}

async function applyActorItemLinkUpdates(actor, updates = []) {
  if (!actor?.updateEmbeddedDocuments || !Array.isArray(updates) || !updates.length) return false;
  const sanitized = updates
    .map(update => {
      const itemId = String(update?._id || "").trim();
      return itemId ? { ...update, _id: itemId } : null;
    })
    .filter(Boolean);
  if (!sanitized.length) return false;
  try {
    await actor.updateEmbeddedDocuments("Item", sanitized);
    return true;
  } catch (_error) {
    safeWarn(tl("BLOODMAN.Notifications.ItemLinkUpdateFailed", "Mise a jour impossible des objets equipes."));
    return false;
  }
}

async function linkActorChildItemToParent(actor, parentItem, childItem, options = {}) {
  if (!actor || !parentItem || !childItem) return false;
  const parentId = String(parentItem.id || parentItem._id || "").trim();
  const childId = String(childItem.id || childItem._id || "").trim();
  if (!parentId || !childId) return false;
  if (parentId === childId) {
    if (options.notify !== false) {
      safeWarn(tl("BLOODMAN.Notifications.ItemLinkSelfForbidden", "Un objet ne peut pas s'equiper avec lui-meme."));
    }
    return false;
  }

  const parentLink = resolveItemLinkState(parentItem);
  if (!parentLink.equiperAvecEnabled) {
    if (options.notify !== false) {
      safeWarn(tl("BLOODMAN.Notifications.ItemLinkParentDisabled", "Activez d'abord Equiper avec sur l'objet parent."));
    }
    return false;
  }
  if (!isActorItemLinkTypeCompatible(parentItem, childItem, options.acceptedTypes || null)) {
    if (options.notify !== false) {
      safeWarn(tl("BLOODMAN.Notifications.ItemLinkTypeIncompatible", "Type incompatible avec Equiper avec."));
    }
    return false;
  }

  const childType = String(childItem?.type || "").trim().toLowerCase();
  const sourceOriginalType = String(options?.sourceOriginalType || "").trim().toLowerCase();
  const canPersistOriginalType = childType === "objet"
    && (sourceOriginalType === "pouvoir" || sourceOriginalType === "aptitude");
  const previousParentId = getLinkedParentItemId(childItem, actor);
  const updates = [];
  if (previousParentId && previousParentId !== parentId) {
    const previousParent = getActorItemById(actor, previousParentId);
    if (previousParent) {
      const previousParentLink = resolveItemLinkState(previousParent);
      updates.push({
        _id: previousParentId,
        "system.link.equiperAvec": (previousParentLink.equiperAvec || []).filter(itemId => itemId !== childId)
      });
    }
  }

  const nextParentChildren = (parentLink.equiperAvec || []).filter(itemId => itemId !== childId);
  nextParentChildren.push(childId);
  updates.push({
    _id: parentId,
    "system.link.equiperAvecEnabled": true,
    "system.link.equiperAvec": nextParentChildren
  });
  const childUpdate = {
    _id: childId,
    "system.link.parentItemId": parentId,
    "system.link.equiperAvecEnabled": false,
    "system.link.equiperAvec": []
  };
  if (canPersistOriginalType) childUpdate["system.link.originalItemType"] = sourceOriginalType;
  updates.push(childUpdate);
  return applyActorItemLinkUpdates(actor, updates);
}

// The updates that take an item out of the item it is "equipped with".
function buildActorChildUnlinkUpdates(parentItem, childItem) {
  if (!parentItem || !childItem) return [];
  const parentId = String(parentItem.id || parentItem._id || "").trim();
  const childId = String(childItem.id || childItem._id || "").trim();
  if (!parentId || !childId) return [];
  const parentLink = resolveItemLinkState(parentItem);
  const childLink = resolveItemLinkState(childItem);
  const updates = [{
    _id: parentId,
    "system.link.equiperAvecEnabled": true,
    "system.link.equiperAvec": (parentLink.equiperAvec || []).filter(itemId => itemId !== childId)
  }];
  if (String(childLink.parentItemId || "").trim() === parentId) {
    updates.push({ _id: childId, "system.link.parentItemId": "" });
  }
  return updates;
}

async function unlinkActorChildItemFromParent(actor, parentItem, childItem) {
  if (!actor) return false;
  const updates = buildActorChildUnlinkUpdates(parentItem, childItem);
  return updates.length ? applyActorItemLinkUpdates(actor, updates) : false;
}

function getProtectionPA(actor) {
  if (!actor?.items) return 0;
  let total = 0;
  for (const item of actor.items) {
    if (isActorItemLinkedChild(item, actor)) continue;
    // A protection stored in the bag is not worn: its armour does not count.
    if (isProtectionStowedInBag(item)) continue;
    const type = String(item?.type || "").trim().toLowerCase();
    if (!PA_BONUS_ITEM_TYPES.has(type)) continue;
    const rawPa = toFiniteNumber(item?.system?.pa, 0);
    const defaultProtectionEnabled = type === "protection" || rawPa !== 0;
    const protectionEnabled = toCheckboxBoolean(item?.system?.protectionEnabled, defaultProtectionEnabled);
    if (!protectionEnabled) continue;
    const pa = Math.floor(rawPa);
    if (Number.isFinite(pa) && pa > 0) total += pa;
  }
  return total;
}

function getDerivedPvMax(actor, phyEffective, roleOverride) {
  const npcRole = (roleOverride ?? actor?.system?.npcRole) || "";
  const isLoneBoss = actor?.type === "personnage-non-joueur" && npcRole === "boss-seul";
  return computeDerivedPvMax({
    actorType: actor?.type,
    npcRole,
    phyEffective,
    playerCount: isLoneBoss ? getPlayerCountOnScene(actor) : 1
  });
}

function getResourceCharacteristicTotal(actor, key, itemBonuses = null) {
  if (!actor || !key) return 0;
  const bonuses = itemBonuses || getItemBonusTotals(actor);
  return toFiniteNumber(actor.system?.characteristics?.[key]?.base, 0)
    + toFiniteNumber(bonuses?.[key], 0)
    + toFiniteNumber(getActorArchetypeBonus(actor, key), 0);
}

async function refreshBossSoloNpcPvMax() {
  if (!game.user?.isGM) return;
  for (const actor of game.actors || []) {
    if (actor?.type !== "personnage-non-joueur") continue;
    if (String(actor.system?.npcRole || "") !== "boss-seul") continue;

    const itemBonuses = getItemBonusTotals(actor);
    // State modifiers are characteristic-roll penalties and must not alter PV/PP maxima.
    const phyEffective = getResourceCharacteristicTotal(actor, "PHY", itemBonuses);
    const storedPvBonus = toFiniteNumber(actor.system.resources?.pv?.itemBonus, 0);
    const nextPvMax = Math.max(0, getDerivedPvMax(actor, phyEffective) + storedPvBonus);
    const currentPvMax = toFiniteNumber(actor.system.resources?.pv?.max, nextPvMax);
    const currentPv = toFiniteNumber(actor.system.resources?.pv?.current, 0);

    const updates = {};
    if (nextPvMax !== currentPvMax) updates["system.resources.pv.max"] = nextPvMax;
    if (currentPv > nextPvMax) updates["system.resources.pv.current"] = nextPvMax;
    if (Object.keys(updates).length) await actor.update(updates);
  }
}

const damageRequestTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });
const damageConfigPopupTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });
const damageSplitPopupTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });
const powerUsePopupTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });
const chaosRequestTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });
const rerollRequestTracker = createRequestRetentionTracker({ retentionMs: DAMAGE_REQUEST_RETENTION_MS });

const { rememberRequest: rememberDamageRequest, wasRequestProcessed: wasDamageRequestProcessed } = damageRequestTracker;
const { rememberRequest: rememberDamageConfigPopupRequest, wasRequestProcessed: wasDamageConfigPopupRequestProcessed } = damageConfigPopupTracker;
const { rememberRequest: rememberDamageSplitPopupRequest, wasRequestProcessed: wasDamageSplitPopupRequestProcessed } = damageSplitPopupTracker;
const { rememberRequest: rememberPowerUsePopupRequest, wasRequestProcessed: wasPowerUsePopupRequestProcessed } = powerUsePopupTracker;
const { rememberRequest: rememberChaosRequest, wasRequestProcessed: wasChaosRequestProcessed } = chaosRequestTracker;
const { rememberRequest: rememberRerollRequest, wasRequestProcessed: wasRerollRequestProcessed } = rerollRequestTracker;

const chatRelayHelpers = buildChatRelayHelpers({
  getCurrentUser: () => game.user,
  getMessagesCollection: () => game.messages,
  toFiniteNumber,
  scheduleTimeout: (callback, timeout) => setTimeout(callback, timeout),
  getProperty: foundry.utils.getProperty,
  isHtmlElement: value => {
    if (typeof HTMLElement === "function") return value instanceof HTMLElement;
    return Boolean(value?.style && value?.classList);
  }
});
const {
  scheduleTransientChatMessageDeletion,
  isTransportRelayChatMessage,
  hideTransientRelayChatMessage
} = chatRelayHelpers;

function escapeChatMarkup(value) {
  const raw = String(value ?? "");
  if (typeof foundry?.utils?.escapeHTML === "function") return foundry.utils.escapeHTML(raw);
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildCharacteristicSummaryFlavor({
  outcome = "",
  characteristicLabel = "",
  rollTotal = 0,
  success = false
} = {}) {
  const statusClass = success ? "success" : "failure";
  return `<div class="bm-char-roll-summary bm-char-roll-summary--${statusClass}">
    <span class="bm-char-roll-status bm-char-roll-status--${statusClass}">${escapeChatMarkup(outcome)}</span>
    <span class="bm-char-roll-summary-separator">-</span>
    <span class="bm-char-roll-summary-label">${escapeChatMarkup(characteristicLabel)}</span>
    <span class="bm-char-roll-summary-separator">-</span>
    <span class="bm-char-roll-summary-total">${escapeChatMarkup(rollTotal)}</span>
  </div>`;
}
const chatRollDecorationHooks = buildChatRollDecorationHooks({
  getGame: () => game,
  getCanvas: () => canvas,
  getProperty: foundry.utils.getProperty,
  normalizeChatRollType,
  chatRollTypes: CHAT_ROLL_TYPES,
  t,
  tl,
  escapeChatMarkup,
  isHtmlElement: value => {
    if (typeof HTMLElement === "function") return value instanceof HTMLElement;
    return Boolean(value?.querySelector && value?.classList);
  }
});
const { decorateBloodmanChatRollMessage } = chatRollDecorationHooks;

const initiativeGroupingHooks = buildInitiativeGroupingHooks({
  initiativeGroupBufferMs: INITIATIVE_GROUP_BUFFER_MS,
  getProperty: foundry.utils.getProperty,
  getCombatantDisplayName,
  escapeChatMarkup,
  getGame: () => game,
  createChatMessage: data => ChatMessage.create(data)
});
const { isInitiativeRollMessage, queueInitiativeRollMessage } = initiativeGroupingHooks;

function isPowerUsableEnabled(value) {
  if (value == null || value === "") return true;
  return toBooleanFlag(value);
}

const damageRerollUtils = buildDamageRerollUtils({
  getDamagePayloadField,
  toBooleanFlag,
  resolveCombatTargetName,
  getTokenCurrentPv,
  getCanvas: () => canvas,
  toFiniteNumber,
  normalizeRollDieFormula,
  evaluateRoll: formula => createRoll(formula).evaluate()
});
const {
  normalizeRerollTarget,
  normalizeRerollTargets,
  buildFallbackRerollTargets,
  getRerollTargetKey,
  isSameRerollTarget,
  isDamageRerollContextReady,
  buildRerollAllocations,
  estimateRerollHpBefore,
  buildLocalTokenRerollResult,
  computeExpectedHpAfter,
  buildItemDamageRerollPayload,
  getRollValuesFromRoll,
  evaluateRerollDamageFormula
} = damageRerollUtils;

const damageTargetResolution = buildDamageTargetResolution({
  getDamagePayloadField,
  compatFromUuid,
  getGame: () => game,
  getCanvas: () => canvas
});
const { resolveDamageTokenDocument, resolveDamageActors } = damageTargetResolution;
const itemRerollFlowRules = createItemRerollFlowRules({
  toFiniteNumber,
  normalizeRerollTargets,
  buildFallbackRerollTargets,
  isDamageRerollItemType
});
const {
  normalizeItemRerollContext,
  isItemRerollContextValid,
  shouldBlockByRerollWindow,
  resolveItemRerollTargets,
  resolveItemRerollSource: resolveItemRerollSourceState,
  resolveItemRerollResourcePlan
} = itemRerollFlowRules;
const itemRerollExecutionRules = createItemRerollExecutionRules({
  normalizeRerollTarget,
  normalizeRerollTargets,
  resolveDamageTokenDocument,
  toBooleanFlag,
  getActorById: actorId => game.actors?.get(actorId) || null,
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
  systemSocket: SYSTEM_SOCKET,
  logDebug: (...args) => bmLog.debug(...args),
  createRequestId: () => (foundry.utils?.randomID ? foundry.utils.randomID() : Math.random().toString(36).slice(2))
});
const {
  relayItemRerollToGMs,
  applyLocalItemRerollTargets
} = itemRerollExecutionRules;
const damageCurrentHelpers = buildDamageCurrentHelpers({
  getProperty: foundry.utils.getProperty
});
const { resolveDamageCurrent } = damageCurrentHelpers;

const damageAppliedMessageHelpers = buildDamageAppliedMessageHelpers({
  hasSocket,
  socketEmit,
  systemSocket: SYSTEM_SOCKET,
  toFiniteNumber,
  resolveCombatTargetName,
  bmLog
});
const { emitDamageAppliedMessage } = damageAppliedMessageHelpers;
const damageConfigPopupHooks = buildDamageConfigPopupHooks({
  toFiniteNumber,
  t,
  getCurrentUser: () => game.user,
  getUsersCollection: () => game.users,
  isAssistantOrHigherRole,
  escapeHtml: escapeChatMarkup,
  createDialog: createBloodmanDialog,
  wasDamageConfigPopupRequestProcessed,
  rememberDamageConfigPopupRequest,
  logWarn: (...args) => bmLog.warn(...args)
});
const { handleDamageConfigPopupMessage } = damageConfigPopupHooks;
const damageSplitPopupHooks = buildDamageSplitPopupHooks({
  toFiniteNumber,
  t,
  tl,
  getCurrentUser: () => game.user,
  getUsersCollection: () => game.users,
  isAssistantOrHigherRole,
  escapeHtml: escapeChatMarkup,
  createDialog: createBloodmanDialog,
  wasDamageSplitPopupRequestProcessed,
  rememberDamageSplitPopupRequest,
  logWarn: (...args) => bmLog.warn(...args)
});
const { handleDamageSplitPopupMessage } = damageSplitPopupHooks;
// A player who disconnects mid-roll never sends "close": drop the observer popups they opened.
Hooks.on("userConnected", (user, connected) => {
  if (connected) return;
  damageConfigPopupHooks.closeObserverPopupsForUser(user?.id);
  damageSplitPopupHooks.closeObserverPopupsForUser(user?.id);
});

const powerUsePopupHooks = buildPowerUsePopupHooks({
  hasSocket,
  socketEmit,
  systemSocket: SYSTEM_SOCKET,
  getCurrentUser: () => game.user,
  getActivePrivilegedOperatorIds,
  getActorPlayerViewerIds,
  normalizeRollDieFormula,
  toBooleanFlag,
  toFiniteNumber,
  isAssistantOrHigherRole,
  formatMultilineTextToHtml,
  escapeHtml: escapeChatMarkup,
  createDialog: createBloodmanDialog,
  wasPowerUsePopupRequestProcessed,
  rememberPowerUsePopupRequest,
  logWarn: (...args) => bmLog.warn(...args),
  logError: (...args) => bmLog.error(...args)
});
const { emitPowerUsePopup, handlePowerUsePopupMessage } = powerUsePopupHooks;

const damageRerollHooks = buildDamageRerollHooks({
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
});
const { handleDamageAppliedMessage, handleDamageRerollRequest } = damageRerollHooks;

const damageRequestHooks = buildDamageRequestHooks({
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
  getProtectionPA,
  safeWarn,
  t,
  bmLog
});
const { handleIncomingDamageRequest } = damageRequestHooks;

const socketActorResolutionHelpers = buildSocketActorResolutionHelpers({
  compatFromUuid,
  getActorById: actorId => game.actors?.get(actorId) || null
});
const { resolveActorForVitalResourceUpdate, resolveActorForSheetRequest } = socketActorResolutionHelpers;

const actorUpdateSanitizer = buildActorUpdateSanitizer({
  deepClone: foundry.utils.deepClone,
  planActorUpdateRestrictionByRole,
  isBasicPlayerRole,
  isAssistantOrHigherRole,
  stripUnauthorizedCharacteristicBaseUpdates,
  stripUpdatePaths,
  vitalResourcePathList: VITAL_RESOURCE_PATH_LIST,
  stateModifierPaths: STATE_MODIFIER_PATHS,
  actorTokenImageUpdatePaths: ACTOR_TOKEN_IMAGE_UPDATE_PATHS,
  ammoUpdatePaths: AMMO_UPDATE_PATHS,
  normalizeActorAmmoUpdateData,
  normalizeCharacteristicXpUpdates,
  normalizeCharacteristicBaseUpdatesForRole
});
const { applyActorUpdateRestrictionPlan, sanitizeActorUpdateForRole } = actorUpdateSanitizer;
const actorSocketRequestHandlers = buildActorSocketRequestHandlers({
  canUserRoleEditCharacteristics,
  vitalResourcePaths: VITAL_RESOURCE_PATHS,
  resolveActorForVitalResourceUpdate,
  resolveActorForSheetRequest,
  normalizeVitalResourceValue: normalizeRuleVitalResourceValue,
  sanitizeActorUpdateForRole,
  hasActorUpdatePayload,
  flattenObject: foundry.utils.flattenObject,
  toFiniteNumber,
  applyActorItemTransfer: applyActorItemTransferFromSocket,
  getActorById: actorId => game.actors?.get(actorId) || null,
  fromUuid: compatFromUuid
});
const {
  handleVitalResourceUpdateRequest,
  handleHealActorRequest,
  handleActorSheetUpdateRequest,
  handleDeleteItemRequest,
  handleReorderActorItemsRequest,
  handleActorItemTransferRequest
} = actorSocketRequestHandlers;
const actorSocketRequestClient = buildActorSocketRequestClient({
  systemSocket: SYSTEM_SOCKET,
  hasSocket,
  socketEmit,
  toFiniteNumber,
  vitalResourcePaths: VITAL_RESOURCE_PATHS,
  hasActorUpdatePayload,
  flattenObject: foundry.utils.flattenObject
});
const {
  getSocketActorBaseId,
  requestActorSheetUpdate,
  requestDeleteActorItem,
  requestReorderActorItems,
  requestActorItemTransfer
} = actorSocketRequestClient;

actorItemDndController = createActorItemDndController({
  getHTMLElementClass: () => globalThis.HTMLElement,
  getSheetElementWrapper,
  getGame: () => globalThis.game,
  getUi: () => globalThis.ui,
  getFoundryGeneration,
  getDragEventData,
  toFiniteNumber,
  startPerfTimer,
  endPerfTimer,
  logSheetPerformance,
  requestReorderActorItems,
  safeWarn,
  translateWithFallback: tl,
  getCarriedItemInventorySlots,
  sumCarriedItemInventorySlots,
  carriedItemTypes: CARRIED_ITEM_TYPES,
  carryColumnSet: CARRY_COLUMN_SET,
  carryColumnCapacity: CARRY_COLUMN_CAPACITY,
  carryColumnEquipment: CARRY_COLUMN_EQUIPMENT,
  carryColumnObjectsOne: CARRY_COLUMN_OBJECTS_ONE,
  carryColumnObjectsTwo: CARRY_COLUMN_OBJECTS_TWO,
  carryColumnObjectsThree: CARRY_COLUMN_OBJECTS_THREE,
  carryColumnFullReason: CARRY_COLUMN_FULL_REASON,
  dragAutoscroll: createDragAutoscroll()
});

async function applyActorItemTransferFromSocket(payload = {}) {
  const targetActor = payload?.targetActor || null;
  const transferEntries = Array.isArray(payload?.transferEntries) ? payload.transferEntries : [];
  if (!targetActor || !transferEntries.length) return null;
  if (isCarriedItemLimitedActorType(targetActor.type)) {
    const incomingSlots = transferEntries
      .map(entry => entry?.droppedItem)
      .filter(item => item && CARRIED_ITEM_TYPES.has(String(item.type || "").trim().toLowerCase()))
      .filter(item => isCarriedItemCountedForCarry(item, targetActor))
      .reduce((total, item) => total + getCarriedItemInventorySlots(item), 0);
    if (incomingSlots > 0) {
      const currentSlots = Array.from(targetActor.items || [])
        .filter(item => isCarriedItemCountedForCarry(item, targetActor))
        .reduce((total, item) => total + getCarriedItemInventorySlots(item), 0);
      const limit = getActorCarriedItemsLimit(targetActor);
      if (isCarriedItemsLimitExceeded({
        currentCarriedCount: currentSlots,
        incomingCarriedCount: incomingSlots,
        carriedItemsLimit: limit
      })) {
        return null;
      }
    }
  }
  return applyActorToActorItemTransferRule({
    ...payload,
    createItemOptions: { ...(payload?.createItemOptions || {}), [VOYAGE_XP_SKIP_CREATE_OPTION]: true },
    renderTarget: () => renderOpenActorSheetsForActor(targetActor)
  });
}

const tokenActionMarkerController = createTokenActionMarkerController({
  systemId: SYSTEM_ID,
  systemSocket: SYSTEM_SOCKET,
  getGame: () => game,
  getCanvas: () => canvas,
  getPixi: () => globalThis.PIXI,
  hasSocket,
  socketEmit,
  hasActivePrivilegedOperator: () => getActivePrivilegedOperatorIds().length > 0,
  isCurrentUserPrimaryPrivilegedOperator,
  safeWarn,
  translate: t,
  logger: bmLog
});
const {
  refreshTokenActionMarkers,
  refreshAllTokenActionMarkers,
  removeTokenActionMarkers,
  ensureActiveCombatantActionMarkers,
  initializeCombatantActionMarkers,
  refreshCombatantActionMarkers,
  clearAllTokenActionMarkers,
  handleConsumeCombatActionMarkerRequest
} = tokenActionMarkerController;

const systemSocketHooks = buildSystemSocketHooks({
  systemSocket: SYSTEM_SOCKET,
  hasSocket,
  socketOn,
  socketOff,
  isCurrentUserPrimaryPrivilegedOperator,
  handleDamageConfigPopupMessage,
  handleDamageSplitPopupMessage,
  handlePowerUsePopupMessage,
  handleDamageAppliedMessage,
  handleTokenHitSourceMessage: data => {
    tokenFeedback.noteHitSource(String(data?.targetTokenUuid || ""), { x: Number(data?.x), y: Number(data?.y) });
  },
  handleTokenDamageAbsorbedMessage: async data => {
    const actorUuid = String(data?.actorUuid || "");
    const actor = actorUuid && typeof globalThis.fromUuid === "function" ? await globalThis.fromUuid(actorUuid) : null;
    if (actor?.documentName === "Actor") tokenFeedback.onDamageAbsorbed(actor);
  },
  handleDamageRerollRequest,
  handleVitalResourceUpdateRequest,
  handleHealActorRequest,
  handleActorSheetUpdateRequest,
  handleDeleteItemRequest,
  handleReorderActorItemsRequest,
  handleActorItemTransferRequest,
  handleConsumeCombatActionMarkerRequest,
  wasChaosRequestProcessed,
  rememberChaosRequest,
  setChaosValue,
  getChaosValue,
  announceChaosDelta,
  handleIncomingDamageRequest,
  logError: (...args) => bmLog.error(...args)
});
const { registerDamageSocketHandlers } = systemSocketHooks;
if (globalThis.game?.ready) registerDamageSocketHandlers();

// ---------- Trade between two players (right click on the token of another player's character) ----------

function getActorCurrencyCurrent(actor) {
  return normalizeCurrencyCurrentValue(actor?.system?.equipment?.monnaiesActuel, 0).value;
}

function isTradeItemType(type) {
  return CARRIED_ITEM_TYPES.has(String(type || "").trim().toLowerCase());
}

// What may change hands (trade, search, shared chest): a carried item, not a power put in the
// equipment (an implant).
function isExchangeableItem(item) {
  return isTradeItemType(item?.type) && !isPowerOriginItem(item);
}

// The items stored in an item that leave with it: an implant stored in it stays on the character.
function getExchangeChildItems(actor, item) {
  return getEquiperAvecChildItemsForParent(actor, item).filter(child => !isPowerOriginItem(child));
}

async function resolveTradeActor(uuid) {
  const id = String(uuid || "").trim();
  if (!id || typeof fromUuid !== "function") return null;
  try {
    const document = await fromUuid(id);
    if (document?.documentName === "Actor") return document;
    return document?.actor || null;
  } catch (_error) {
    return null;
  }
}

// The player who answers for a character: the one it is given to, otherwise another player who owns it.
function pickTradeActorPlayer(actor) {
  const players = Array.from(game.users || [])
    .filter(user => user?.active && !user.isGM && actor?.testUserPermission?.(user, "OWNER"));
  return players.find(user => user.character?.id === actor?.id) || players[0] || null;
}

// What a character carries and the room left in its bag (trade and search).
function getExchangeCarryState(actor) {
  return {
    limited: isCarriedItemLimitedActorType(actor?.type),
    currentSlots: Array.from(actor?.items || [])
      .filter(item => isCarriedItemCountedForCarry(item, actor))
      .reduce((total, item) => total + getCarriedItemInventorySlots(item), 0),
    limit: getActorCarriedItemsLimit(actor)
  };
}

// What comes in a bag: the item arrives on its own (its "equipped with" items do not count).
function getExchangeIncomingSlots(item) {
  return isTradeItemType(item?.type) && resolveItemLinkState(item).containerCountsForCarry
    ? getCarriedItemInventorySlots(item)
    : 0;
}

// Items going from one character to another, on the GM's client, with what is stored in them and
// without XP voyage. The transfer rule says nothing when an item could not move (it puts things back
// and goes on): an item still on the giver stops the trade or the search here.
async function transferExchangeItems({ sourceActor, targetActor, items }) {
  await applyActorToActorItemTransferRule({
    targetActor,
    transferEntries: items.map(droppedItem => ({ droppedItem, sourceActor })),
    currentUser: game.user,
    ownerLevel: Number(CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3),
    isGM: true,
    createItemOptions: { [VOYAGE_XP_SKIP_CREATE_OPTION]: true },
    keepChild: isPowerOriginItem,
    renderTarget: () => renderOpenActorSheetsForActor(targetActor)
  });
  const left = items.filter(item => sourceActor.items?.get?.(item.id));
  if (left.length) throw new Error(`exchange: ${left.length} item(s) did not move`);
}

// The GM follows the trades and the searches of the players, each in a window of its own.
const gmWatchWindows = createGmWatchWindows({
  tradeTemplatePath: `${SYSTEM_ROOT_PATH}/templates/apps/trade-watch.html`,
  searchTemplatePath: `${SYSTEM_ROOT_PATH}/templates/apps/search-watch.html`,
  decorateWindow: app => renderBloodmanDialogBrand(app),
  translate: (key, data) => t(key, data),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

const tradeAuthority = createTradeAuthority({
  getCurrentUserId: () => String(game.user?.id || ""),
  isPrimaryAuthority: () => isCurrentUserPrimaryPrivilegedOperator(),
  getUser: userId => game.users?.get?.(userId) || null,
  resolveActor: resolveTradeActor,
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  isPlayerCharacter: actor => actor?.type === PLAYER_ACTOR_TYPE,
  userOwnsActor: (actor, user) => Boolean(actor?.testUserPermission?.(user, "OWNER")),
  pickActorPlayer: pickTradeActorPlayer,
  isTradeableItem: isExchangeableItem,
  getItemParentId: (item, actor) => getLinkedParentItemId(item, actor),
  getChildItems: getExchangeChildItems,
  getCarryState: getExchangeCarryState,
  // What leaves the bag: the items that count in it now (an item inside another one does not).
  getOutgoingSlots: (item, actor) => (isCarriedItemCountedForCarry(item, actor) ? getCarriedItemInventorySlots(item) : 0),
  getIncomingSlots: getExchangeIncomingSlots,
  getWallet: getActorCurrencyCurrent,
  setWallet: (actor, value) => actor.update({ "system.equipment.monnaiesActuel": value }),
  // An item that could not move stops the trade before the money and the chat message.
  transferItems: transferExchangeItems,
  createChatMessage: sides => ChatMessage.create({
    speaker: { alias: t("BLOODMAN.Trade.WindowTitle") },
    content: buildTradeChatContent({ sides, translate: (key, data) => t(key, data) })
  }),
  observe: event => {
    if (event.kind === "state") gmWatchWindows.showTrade(event.view);
    else gmWatchWindows.closeTrade(event.tradeId);
  },
  currencyMax: CURRENCY_CURRENT_MAX,
  randomId: () => foundry.utils.randomID(),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

const tradeClient = createTradeClient({
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  hasActiveAuthority: () => getActivePrivilegedOperatorIds().length > 0,
  isPlayerCharacter: actor => actor?.type === PLAYER_ACTOR_TYPE,
  isTradeableItemType: isTradeItemType,
  isTradeableItem: isExchangeableItem,
  getWallet: getActorCurrencyCurrent,
  getDragEventData: event => getDragEventData(event),
  resolveUuid: async uuid => {
    if (!uuid || typeof fromUuid !== "function") return null;
    try {
      return await fromUuid(uuid);
    } catch (_error) {
      return null;
    }
  },
  templatePath: `${SYSTEM_ROOT_PATH}/templates/apps/trade-window.html`,
  decorateWindow: app => renderBloodmanDialogBrand(app),
  translate: (key, data) => t(key, data),
  closeTokenMenu: () => tokenActionMenu.close(),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

// ---------- Search of a character (right click on a token, the GM says yes or no) ----------

function isSearchableActorType(actor) {
  return actor?.type === PLAYER_ACTOR_TYPE || actor?.type === NPC_ACTOR_TYPE;
}

// The character on a token: the token's own copy for a NPC (the NPC in the actors list keeps its
// items), the actor itself for a linked token.
async function resolveSearchTokenActor(uuid) {
  const id = String(uuid || "").trim();
  if (!id || typeof fromUuid !== "function") return null;
  try {
    const document = await fromUuid(id);
    if (document?.documentName === "Token") return document.actor || null;
    if (document?.documentName === "Actor") return document;
    return null;
  } catch (_error) {
    return null;
  }
}

// The GM sees the body asked for: a ping on it, when it is on the map they look at.
function pingSearchTarget(tokenUuid) {
  try {
    const token = typeof fromUuidSync === "function" ? fromUuidSync(tokenUuid)?.object : null;
    if (token && token.document?.parent === canvas?.scene) canvas.ping?.(token.center);
  } catch (_error) {
    // No ping: the question names the character all the same.
  }
}

const searchQuestions = new Map();

async function askGameMasterForSearch({ searchId, userName, searcherName, targetName, tokenUuid }) {
  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== "function") return false;
  pingSearchTarget(tokenUuid);
  const strong = value => `<strong>${escapeChatMarkup(value)}</strong>`;
  const result = await DialogV2.wait({
    classes: ["bloodman", "bm-dialog", "bm-search-ask"],
    window: { title: t("BLOODMAN.Search.AskTitle"), icon: "fa-solid fa-magnifying-glass" },
    content: `<p>${t("BLOODMAN.Search.AskText", { searcher: strong(searcherName), user: escapeChatMarkup(userName), target: strong(targetName) })}</p>`,
    buttons: [
      { action: "yes", label: t("BLOODMAN.Search.AskYes"), icon: "fa-solid fa-check" },
      { action: "no", label: t("BLOODMAN.Search.AskNo"), icon: "fa-solid fa-xmark" }
    ],
    render: (_event, dialog) => {
      searchQuestions.set(searchId, dialog);
      renderBloodmanDialogBrand(dialog);
    },
    rejectClose: false
  });
  searchQuestions.delete(searchId);
  return result === "yes";
}

function dismissSearchQuestion(searchId) {
  const dialog = searchQuestions.get(searchId);
  searchQuestions.delete(searchId);
  dialog?.close?.();
}

const searchAuthority = createSearchAuthority({
  getCurrentUserId: () => String(game.user?.id || ""),
  isPrimaryAuthority: () => isCurrentUserPrimaryPrivilegedOperator(),
  getUser: userId => game.users?.get?.(userId) || null,
  resolveActor: resolveTradeActor,
  resolveTokenActor: resolveSearchTokenActor,
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  isPlayerCharacter: actor => actor?.type === PLAYER_ACTOR_TYPE,
  isSearchableActor: isSearchableActorType,
  userOwnsActor: (actor, user) => Boolean(actor?.testUserPermission?.(user, "OWNER")),
  askGameMaster: askGameMasterForSearch,
  dismissQuestion: dismissSearchQuestion,
  isTakeableItem: item => isSearchTakeableItem(item, { isCarriedType: isTradeItemType }),
  getItemParentId: (item, actor) => getLinkedParentItemId(item, actor),
  getChildItems: getExchangeChildItems,
  getCarryState: getExchangeCarryState,
  getIncomingSlots: getExchangeIncomingSlots,
  getWallet: getActorCurrencyCurrent,
  setWallet: (actor, value) => actor.update({ "system.equipment.monnaiesActuel": value }),
  transferItems: transferExchangeItems,
  createChatMessage: ({ searcherName, targetName, items, money }) => ChatMessage.create({
    speaker: { alias: t("BLOODMAN.Search.WindowTitle") },
    content: buildSearchChatContent({ searcherName, targetName, items, money, translate: (key, data) => t(key, data) })
  }),
  observe: event => {
    if (event.kind === "state") gmWatchWindows.showSearch(event.view, event.taken);
    else gmWatchWindows.closeSearch(event.searchId);
  },
  currencyMax: CURRENCY_CURRENT_MAX,
  randomId: () => foundry.utils.randomID(),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

const searchClient = createSearchClient({
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  hasActiveAuthority: () => getActivePrivilegedOperatorIds().length > 0,
  getMyCharacter: () => tradeClient.getMyCharacter(),
  isSearchableActor: isSearchableActorType,
  templatePath: `${SYSTEM_ROOT_PATH}/templates/apps/search-window.html`,
  decorateWindow: app => renderBloodmanDialogBrand(app),
  translate: (key, data) => t(key, data),
  closeTokenMenu: () => tokenActionMenu.close(),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

// The menu of a right click on someone else's token: "Échanger" with another player, "Fouiller".
const tokenActionMenu = createTokenActionMenu({
  translate: key => t(key),
  actions: [
    {
      id: "trade",
      label: "BLOODMAN.Trade.MenuTrade",
      icon: "fa-solid fa-right-left",
      isAvailable: token => tradeClient.canTradeWithToken(token),
      run: token => tradeClient.requestTradeWithToken(token)
    },
    {
      id: "search",
      label: "BLOODMAN.Search.MenuSearch",
      icon: "fa-solid fa-magnifying-glass",
      isAvailable: token => searchClient.canSearchToken(token),
      run: token => searchClient.requestSearch(token)
    }
  ]
});

// ---------- Shared chest of the group (button beside the bag of a player's sheet) ----------

function isSharedChestActor(actor) {
  return Boolean(actor?.flags?.[SYSTEM_ID]?.[SHARED_CHEST_FLAG]);
}

function findSharedChestActor() {
  return (game.actors?.contents || Array.from(game.actors || [])).find(isSharedChestActor) || null;
}

// The chest is a NPC of its own, seen by the GM only, made the first time a chest is opened.
let sharedChestCreation = null;
async function getSharedChestActor() {
  const existing = findSharedChestActor();
  if (existing) return existing;
  if (!game.user?.isGM || typeof Actor?.create !== "function") return null;
  if (!sharedChestCreation) {
    sharedChestCreation = Promise.resolve(Actor.create({
      name: t("BLOODMAN.Chest.ActorName"),
      type: NPC_ACTOR_TYPE,
      img: "icons/svg/chest.svg",
      ownership: { default: Number(CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0) },
      system: { equipment: { carriedItemsMax: SHARED_CHEST_DEFAULT_CAPACITY, monnaiesActuel: 0 } },
      flags: { [SYSTEM_ID]: { [SHARED_CHEST_FLAG]: true } }
    })).finally(() => {
      sharedChestCreation = null;
    });
  }
  return sharedChestCreation;
}

const chestQuestions = new Map();

async function askGameMasterForChest({ sessionId, userName, actorName }) {
  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== "function") return false;
  const strong = value => `<strong>${escapeChatMarkup(value)}</strong>`;
  const result = await DialogV2.wait({
    classes: ["bloodman", "bm-dialog", "bm-search-ask", "bm-chest-ask"],
    window: { title: t("BLOODMAN.Chest.AskTitle"), icon: "fa-solid fa-box-archive" },
    content: `<p>${t("BLOODMAN.Chest.AskText", { actor: strong(actorName), user: escapeChatMarkup(userName) })}</p>`,
    buttons: [
      { action: "yes", label: t("BLOODMAN.Chest.AskYes"), icon: "fa-solid fa-check" },
      { action: "no", label: t("BLOODMAN.Chest.AskNo"), icon: "fa-solid fa-xmark" }
    ],
    render: (_event, dialog) => {
      chestQuestions.set(sessionId, dialog);
      renderBloodmanDialogBrand(dialog);
    },
    rejectClose: false
  });
  chestQuestions.delete(sessionId);
  return result === "yes";
}

function dismissChestQuestion(sessionId) {
  const dialog = chestQuestions.get(sessionId);
  chestQuestions.delete(sessionId);
  dialog?.close?.();
}

const chestAuthority = createChestAuthority({
  getCurrentUserId: () => String(game.user?.id || ""),
  isPrimaryAuthority: () => isCurrentUserPrimaryPrivilegedOperator(),
  resolveActor: resolveTradeActor,
  getChest: getSharedChestActor,
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  deliverLocal: message => chestClient.handleMessage(message, game.user),
  isPlayerCharacter: actor => actor?.type === PLAYER_ACTOR_TYPE && !isSharedChestActor(actor),
  userOwnsActor: (actor, user) => Boolean(actor?.testUserPermission?.(user, "OWNER")),
  askGameMaster: askGameMasterForChest,
  dismissQuestion: dismissChestQuestion,
  isStorableItem: isExchangeableItem,
  getItemParentId: (item, actor) => getLinkedParentItemId(item, actor),
  getChildItems: getExchangeChildItems,
  getCarryState: getExchangeCarryState,
  getChestSlots: chest => getExchangeCarryState(chest).currentSlots,
  getChestCapacity: chest => getActorCarriedItemsLimit(chest),
  setChestCapacity: (chest, capacity) => chest.update({ "system.equipment.carriedItemsMax": capacity }),
  getIncomingSlots: getExchangeIncomingSlots,
  getWallet: getActorCurrencyCurrent,
  setWallet: (actor, value) => actor.update({ "system.equipment.monnaiesActuel": value }),
  transferItems: transferExchangeItems,
  createChatMessage: entry => ChatMessage.create({
    speaker: { alias: t("BLOODMAN.Chest.ChatTitle") },
    content: buildChestChatContent({ ...entry, translate: (key, data) => t(key, data) })
  }),
  currencyMax: CURRENCY_CURRENT_MAX,
  randomId: () => foundry.utils.randomID(),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

const chestClient = createChestClient({
  emit: payload => socketEmit(SYSTEM_SOCKET, payload),
  isAuthoritySelf: () => isCurrentUserPrimaryPrivilegedOperator(),
  handleLocally: payload => chestAuthority.handleMessage(payload, game.user),
  hasActiveAuthority: () => getActivePrivilegedOperatorIds().length > 0,
  getDragEventData: event => getDragEventData(event),
  resolveUuid: async uuid => {
    if (!uuid || typeof fromUuid !== "function") return null;
    try {
      return await fromUuid(uuid);
    } catch (_error) {
      return null;
    }
  },
  templatePath: `${SYSTEM_ROOT_PATH}/templates/apps/chest-window.html`,
  decorateWindow: app => renderBloodmanDialogBrand(app),
  translate: (key, data) => t(key, data),
  logWarn: (message, data) => bmLog.warn(`[bloodman] ${message}`, data)
});

// ---------- Reload of a player's weapon: the GM is told who reloaded ----------

const RELOAD_NOTICE_MESSAGE_TYPE = "reloadNotice";

// Whispered to the GMs, written by the GM's client, so the players do not see it in their chat.
async function postReloadNoticeForGameMasters(data, sender) {
  const actor = await resolveTradeActor(data?.actorUuid);
  if (!actor || actor.type !== PLAYER_ACTOR_TYPE) return;
  if (!sender?.isGM && !actor.testUserPermission?.(sender, "OWNER")) return;
  const item = actor.items?.get?.(String(data?.itemId || ""));
  if (!item) return;
  const gmIds = (game.users?.contents || Array.from(game.users || [])).filter(user => user.isGM).map(user => user.id);
  if (!gmIds.length) return;
  // The numbers come with the message: the GM's copy of the sheet may not have them yet.
  const count = (value, fallback) => Math.max(0, Math.floor(Number(value ?? fallback) || 0));
  const loaded = count(data?.loaded, item.system?.loadedAmmo);
  const capacity = count(item.system?.magazineCapacity, 0);
  const stock = count(data?.stock, actor.system?.ammo?.stock);
  const strong = value => `<strong>${escapeChatMarkup(value)}</strong>`;
  const text = t("BLOODMAN.Reload.GmNotice", {
    actor: strong(actor.name),
    item: strong(item.name),
    loaded: capacity > 0 ? `${loaded} / ${capacity}` : String(loaded),
    stock
  });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: gmIds,
    content: `<div class="bm-trade-chat bm-reload-chat"><p><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> ${text}</p></div>`,
    flags: { bloodman: { reloadNotice: true } }
  });
}

// Only for the player characters: the reload of a NPC is the GM's own.
function notifyGameMastersOfReload(actor, item, { loaded, stock } = {}) {
  if (!actor || actor.type !== PLAYER_ACTOR_TYPE || !item) return;
  const payload = {
    type: RELOAD_NOTICE_MESSAGE_TYPE,
    actorUuid: String(actor.uuid || ""),
    itemId: String(item.id || ""),
    loaded: Number(loaded),
    stock: Number(stock)
  };
  if (isCurrentUserPrimaryPrivilegedOperator()) {
    Promise.resolve(postReloadNoticeForGameMasters(payload, game.user))
      .catch(error => bmLog.warn("[bloodman] reload notice failed", { error }));
    return;
  }
  if (hasSocket()) socketEmit(SYSTEM_SOCKET, payload);
}

// Trade and search messages travel on the system channel; the other handler ignores them.
function registerTradeSocketHandler() {
  if (!hasSocket()) return;
  const previous = globalThis.__bmTradeSocketHandler;
  if (previous) socketOff(SYSTEM_SOCKET, previous);
  const handler = (data, senderId) => {
    const type = String(data?.type || "");
    if (type === RELOAD_NOTICE_MESSAGE_TYPE) {
      const reloader = getAuthenticatedRequestContext(senderId)?.requester || null;
      if (reloader && isCurrentUserPrimaryPrivilegedOperator()) {
        Promise.resolve(postReloadNoticeForGameMasters(data, reloader))
          .catch(error => bmLog.warn("[bloodman] reload notice failed", { error }));
      }
      return;
    }
    if (type.startsWith("chest")) {
      const sender = getAuthenticatedRequestContext(senderId)?.requester || null;
      if (!sender) return;
      Promise.resolve(chestAuthority.handleMessage(data, sender))
        .catch(error => bmLog.warn("[bloodman] chest message failed", { type, error }));
      chestClient.handleMessage(data, sender);
      return;
    }
    const isTrade = type.startsWith("trade");
    if (!isTrade && !type.startsWith("search")) return;
    const sender = getAuthenticatedRequestContext(senderId)?.requester || null;
    if (!sender) return;
    const authority = isTrade ? tradeAuthority : searchAuthority;
    Promise.resolve(authority.handleMessage(data, sender))
      .catch(error => bmLog.warn("[bloodman] exchange message failed", { type, error }));
    if (isTrade) tradeClient.handleMessage(data, sender);
    else searchClient.handleMessage(data, sender);
  };
  if (socketOn(SYSTEM_SOCKET, handler)) globalThis.__bmTradeSocketHandler = handler;
}
if (globalThis.game?.ready) registerTradeSocketHandler();

Hooks.on("userConnected", (user, connected) => {
  if (connected) return;
  tradeAuthority.onUserDisconnected(user?.id);
  tradeClient.onUserDisconnected(user?.id);
  searchAuthority.onUserDisconnected(user?.id);
  searchClient.onUserDisconnected(user?.id);
  chestAuthority.onUserDisconnected(user?.id);
  chestClient.onUserDisconnected(user?.id);
});
// The menu of a token stays by the pointer: it closes when the map moves or changes.
Hooks.on("canvasPan", () => tokenActionMenu.close());
Hooks.on("canvasTearDown", () => tokenActionMenu.close());
// An item given away, sold or changed, or the wallet of a character: the trade and the search show it.
for (const hookName of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(hookName, item => {
    tradeAuthority.onActorChanged(item?.parent);
    searchAuthority.onActorChanged(item?.parent);
    chestAuthority.onActorChanged(item?.parent, { isChest: isSharedChestActor(item?.parent) });
  });
}
Hooks.on("updateActor", actor => {
  tradeAuthority.onActorChanged(actor);
  searchAuthority.onActorChanged(actor);
  chestAuthority.onActorChanged(actor, { isChest: isSharedChestActor(actor) });
});
// A NPC on the map keeps its items on its token: a change there, or the token removed.
Hooks.on("updateToken", tokenDocument => searchAuthority.onActorChanged(tokenDocument?.actor));
Hooks.on("deleteToken", tokenDocument => searchAuthority.onTokenDeleted(tokenDocument?.uuid));

function getCombatantActor(combatant) {
  return combatant?.token?.actor || combatant?.actor || null;
}

const movementCombatRules = buildMovementCombatRules({
  toFiniteNumber,
  getItemBonusTotals,
  getActorArchetypeBonus,
  getEffectiveModifierTotals,
  computeNormalizedMoveGauge,
  normalizeNonNegativeInteger,
  validateNumericEquality,
  requestActorSheetUpdate,
  safeWarn,
  translate: t,
  getProperty: foundry.utils.getProperty,
  getGame: () => game,
  getCanvas: () => canvas
});
const {
  getActorEffectiveMovementScore,
  normalizeActorMoveGauge,
  setActorMoveGauge,
  getTokenMoveDistanceInCells,
  getStartedActiveCombat,
  getCombatantForToken
} = movementCombatRules;

function getFixedInitiativeScore(actor) {
  if (!actor) return 0;
  const effective = getActorEffectiveMovementScore(actor);
  return Math.max(0, Math.round(effective));
}

function getActiveCombatant(combat) {
  if (!combat) return null;
  if (combat.combatant) return combat.combatant;
  const turn = Number(combat.turn ?? -1);
  if (!Number.isInteger(turn) || turn < 0) return null;
  if (Array.isArray(combat.turns) && combat.turns[turn]) return combat.turns[turn];
  if (Array.isArray(combat.combatants?.contents) && combat.combatants.contents[turn]) return combat.combatants.contents[turn];
  return null;
}

function getCombatMoveResetKey(combat) {
  if (!combat?.active) return "";
  const combatId = String(combat?.id || "");
  const activeCombatant = getActiveCombatant(combat);
  const combatantId = String(activeCombatant?.id || "");
  const round = Number(combat?.round ?? 0);
  const turn = Number(combat?.turn ?? -1);
  if (!combatId || !combatantId || round <= 0 || turn < 0) return "";
  return `${combatId}:${round}:${turn}:${combatantId}`;
}

function isActorInStartedActiveCombat(actor, combat = null) {
  if (!actor) return false;
  const startedCombat = combat || getStartedActiveCombat();
  if (!startedCombat) return false;
  const actorBaseId = getSocketActorBaseId(actor);
  if (!actorBaseId) return false;
  return Boolean(startedCombat.combatants?.some(combatant => {
    const combatantActor = getCombatantActor(combatant);
    return getSocketActorBaseId(combatantActor) === actorBaseId;
  }));
}

async function resetActiveCombatantMoveGauge(combat) {
  if (!isCurrentUserPrimaryPrivilegedOperator()) return;
  if (!combat?.active) return;
  const round = Number(combat?.round ?? 0);
  if (round <= 0) return;
  const resetKey = getCombatMoveResetKey(combat);
  if (!resetKey || resetKey === LAST_COMBAT_MOVE_RESET_KEY) return;
  const activeCombatant = getActiveCombatant(combat);
  if (!activeCombatant) return;

  const actor = getCombatantActor(activeCombatant);
  if (!actor) return;
  if (actor.type !== "personnage" && actor.type !== "personnage-non-joueur") return;

  const gauge = normalizeActorMoveGauge(actor, { initializeWhenMissing: true });
  await setActorMoveGauge(actor, gauge.max, gauge.max);
  LAST_COMBAT_MOVE_RESET_KEY = resetKey;
}

function getCombatMoveHistoryResetKey(combat) {
  if (!combat?.active) return "";
  const combatId = String(combat?.id || "");
  const round = Number(combat?.round ?? 0);
  const turn = Number(combat?.turn ?? -1);
  if (!combatId || round <= 0 || turn < 0) return "";
  return `${combatId}:${round}:${turn}`;
}

async function resetCombatMovementHistory(combat) {
  if (!isCurrentUserPrimaryPrivilegedOperator()) return;
  if (!combat?.active) return;
  const resetKey = getCombatMoveHistoryResetKey(combat);
  if (!resetKey || resetKey === LAST_COMBAT_MOVE_HISTORY_RESET_KEY) return;
  LAST_COMBAT_MOVE_HISTORY_RESET_KEY = resetKey;

  if (typeof combat.clearMovementHistories === "function") {
    try {
      await combat.clearMovementHistories();
      return;
    } catch (error) {
      bmLog.warn("[bloodman] combat move history reset failed (combat.clearMovementHistories)", error);
    }
  }

  for (const combatant of combat.combatants || []) {
    if (typeof combatant?.clearMovementHistory !== "function") continue;
    try {
      await combatant.clearMovementHistory();
    } catch (error) {
      bmLog.warn("[bloodman] combat move history reset failed (combatant.clearMovementHistory)", error);
    }
  }
}

async function decrementActiveCombatantTokenHudCounters(combat) {
  if (!isCurrentUserPrimaryPrivilegedOperator()) return;
  if (!combat?.active) return;
  const resetKey = getCombatMoveResetKey(combat);
  if (!resetKey || resetKey === LAST_TOKEN_HUD_COUNTER_TICK_KEY) return;
  LAST_TOKEN_HUD_COUNTER_TICK_KEY = resetKey;

  const activeCombatant = getActiveCombatant(combat);
  const actor = getCombatantActor(activeCombatant);
  if (!actor || (actor.type !== "personnage" && actor.type !== "personnage-non-joueur")) return;

  await decrementTokenHudCountersForActorTurn(actor);
}

function getInitiativeFormulaForActor(actor) {
  const score = getFixedInitiativeScore(actor);
  // Tie-breaker: lower 1d10 wins (adds a slightly higher fraction).
  return `(${score}) + (10 - 1d10) / 100`;
}

function getCombatantDisplayName(combatant) {
  if (!combatant) return "";
  const tokenName = combatant.token?.name;
  const actor = combatant.actor || combatant.token?.actor || null;
  const actorName = actor?.name || "";
  if (actor?.type === "personnage") {
    return actorName || combatant.name || "";
  }
  return resolveCombatTargetName(tokenName, actorName, combatant.name || "");
}

function focusActiveCombatantToken(combat) {
  if (!combat || !canvas?.tokens) return;
  if (combat.round == null || combat.round <= 0) return;
  if (combat.scene && canvas?.scene && combat.scene.id !== canvas.scene.id) return;
  const combatant = combat.combatant;
  const tokenDoc = combatant?.token;
  const tokenObj = tokenDoc?.object;
  if (!tokenDoc || !tokenObj) return;
  if (!tokenDoc.isOwner && !game.user.isGM) return;
  if (tokenObj.controlled) return;
  canvas.tokens.activate();
  tokenObj.control({ releaseOthers: true });
}

async function syncCombatantNameForToken(tokenDoc) {
  if (!tokenDoc) return;
  const actorType = tokenDoc.actor?.type || "";
  const displayName = actorType === "personnage"
    ? (tokenDoc.actor?.name || tokenDoc.name || "")
    : resolveCombatTargetName(tokenDoc.name, tokenDoc.actor?.name, tokenDoc.name || "");
  if (!displayName) return;
  for (const combat of game.combats || []) {
    for (const combatant of combat.combatants || []) {
      if (combatant.tokenId !== tokenDoc.id) continue;
      if (combatant.name === displayName) continue;
      await combatant.update({ name: displayName });
    }
  }
}

registerCreateTypeIconRenderHooks();

const canvasReadyHooks = buildCanvasReadyHooks({
  installTokenEffectBackgroundPatch,
  installTokenHudRenderPatch,
  installTokenHudDomObserver,
  scheduleTokenHudDomEnhancement,
  applyTransparentTokenEffectBackground,
  refreshBossSoloNpcPvMax,
  repairTokenTextureSource,
  shouldApplyTokenHudPatches: areInternalCanvasPatchesEnabled,
  isPrimaryPrivilegedOperator: isCurrentUserPrimaryPrivilegedOperator
});

const tokenHudLifecycleHooks = createTokenHudLifecycleHooks({
  shouldApplyTokenHudPatches: areInternalCanvasPatchesEnabled,
  configureTokenHudEnhancements,
  canvasReadyHooks,
  initializeLoggerFromSettings: initializeBloodmanLoggerFromSettings,
  logger: bmLog,
  installTokenEffectBackgroundPatch,
  ensureTokenHudLocalSvgIcons,
  refreshTokenHudStatusEffectIconPaths,
  installTokenHudRenderPatch,
  installTokenHudDomObserver,
  scheduleTokenHudDomEnhancement
});

Hooks.on("renderTokenHUD", tokenHudLifecycleHooks.onRenderTokenHud);
Hooks.on("canvasReady", tokenHudLifecycleHooks.onCanvasReady);

// Token animations on the map: PV lost or regained (with floating numbers), death, breathing,
// low PV, critical rolls, chat card hover. Wound veil on the player's screen.
const readClientToggle = key => {
  try {
    return game.settings.get(SYSTEM_ID, key) !== false;
  } catch (_error) {
    return true;
  }
};
const isTokenDead = token => {
  const statuses = token?.actor?.statuses;
  if (!statuses || typeof statuses.has !== "function") return false;
  const ids = getNpcDeadStatusFamilyIds().map(id => String(id || "").toLowerCase());
  return Array.from(statuses).some(status => ids.includes(String(status || "").toLowerCase()));
};
// Animated states on the tokens, with a switch for the whole world.
const tokenStatusFx = createTokenStatusFxController({
  isEnabled: () => readClientToggle("statusAnimations"),
  isDead: isTokenDead
});
const tokenFeedback = createTokenFeedbackController({
  isBreathingEnabled: () => readClientToggle("tokenBreathing"),
  isBloodEnabled: () => readClientToggle("tokenBlood"),
  getDeadStatusIds: () => getNpcDeadStatusFamilyIds(),
  statusFx: tokenStatusFx
});
const woundVignette = createWoundVignette({ isEnabled: () => readClientToggle("woundVignette") });
Hooks.once("init", () => {
  game.settings.register(SYSTEM_ID, "tokenBreathing", {
    name: "Bloodman : respiration des jetons",
    hint: "Les jetons encore en vie respirent doucement sur la carte.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => tokenFeedback.refreshBreathing()
  });
  game.settings.register(SYSTEM_ID, "tokenBlood", {
    name: "Bloodman : sang",
    hint: "Quand un jeton perd des PV, du sang gicle dans le sens du coup et reste au sol jusqu'à la fin du combat. Un jeton à moins d'un quart de ses PV laisse aussi des gouttes en marchant.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(SYSTEM_ID, "damageMenuAnimations", {
    name: "Bloodman : animations du menu de dégâts",
    hint: "Dans le réglage des dégâts, les valeurs roulent, des étincelles partent, le menu chauffe avec la puissance du coup et bout au plus fort, et LANCER verrouille les ronds puis les tranche. Décocher pour un menu fixe.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(SYSTEM_ID, "woundVignette", {
    name: "Bloodman : voile de blessure",
    hint: "Les bords de l'écran rougissent quand votre personnage est blessé.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => woundVignette.refresh({ animate: false })
  });
  game.settings.register(SYSTEM_ID, "statusAnimations", {
    name: "Bloodman : états animés sur les jetons",
    hint: "En plus de leur icône, chaque état s'anime sur le jeton : flammes, bulles de poison, givre, chaînes, ailes, halo doré, viseur, mur de briques… Décocher pour tout couper chez tous les joueurs.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => tokenFeedback.refreshStatusAnimations()
  });
});
Hooks.on("canvasReady", () => tokenFeedback.onCanvasReady());
// The "dead" status of a killing blow and the end of a combat (its blood fades from the ground).
Hooks.on("createActiveEffect", effect => {
  if (effect?.parent?.documentName === "Actor") tokenFeedback.onUpdateActor(effect.parent);
});
Hooks.on("deleteActiveEffect", effect => {
  if (effect?.parent?.documentName === "Actor") tokenFeedback.onUpdateActor(effect.parent);
});
Hooks.on("deleteCombat", () => tokenFeedback.onCombatEnd());
// Where a blow comes from: the attacker's token nearest to the target, told to every client just
// before the damage so the target is knocked back the same way everywhere.
Hooks.on("bloodmanHitIncoming", ({ target, sourceActor } = {}) => {
  const targetToken = target?.object || target;
  const targetUuid = String(targetToken?.document?.uuid || "");
  if (!targetUuid || !sourceActor) return;
  const center = targetToken.center || { x: targetToken.x, y: targetToken.y };
  const sources = (typeof sourceActor.getActiveTokens === "function" ? sourceActor.getActiveTokens() : [])
    .filter(token => token && token !== targetToken);
  if (!sources.length) return;
  const source = sources.reduce((best, token) => (
    Math.hypot(token.center.x - center.x, token.center.y - center.y) < Math.hypot(best.center.x - center.x, best.center.y - center.y) ? token : best
  ));
  const point = { x: source.center.x, y: source.center.y };
  tokenFeedback.noteHitSource(targetUuid, point);
  if (hasSocket()) {
    socketEmit(SYSTEM_SOCKET, { type: "tokenHitSource", targetTokenUuid: targetUuid, sourceActorUuid: String(sourceActor.uuid || ""), x: point.x, y: point.y });
  }
});
Hooks.on("drawToken", token => tokenFeedback.onDrawToken(token));
Hooks.on("refreshToken", (token, flags) => tokenFeedback.onRefreshToken(token, flags));
Hooks.on("updateActor", (actor, _changes, options = {}, userId = "") => {
  tokenFeedback.onUpdateActor(actor);
  woundVignette.onUpdateActor(actor);
  // A note saved without redrawing the sheet of its author: the sheets open elsewhere show it.
  if (options?.bloodmanRefreshOtherSheets && userId && userId !== game.user?.id) renderOpenActorSheetsForActor(actor);
});
Hooks.on("updateToken", tokenDocument => tokenFeedback.onUpdateToken(tokenDocument));
// Killing blow (damage taken at 0 PV): the dead status replaces the bleeding.
Hooks.on("bloodmanKillingBlow", actor => {
  if (!game.user?.isGM && !actor?.isOwner) return;
  void getZeroPvStatusController().markActorDead(actor).catch(error => {
    bmLog.warn("killing blow status failed", { actorId: actor?.id || "", error });
  });
});
// A reroll that replaces the killing blow by a hit with no damage: the character is down again.
Hooks.on("bloodmanKillingBlowUndone", actor => {
  if (!game.user?.isGM && !actor?.isOwner) return;
  void getZeroPvStatusController().clearKillingBlowDeath(actor).catch(error => {
    bmLog.warn("killing blow undo failed", { actorId: actor?.id || "", error });
  });
});
// Hit with no damage (all stopped by the armour): a "0" over the token, here and for the others.
Hooks.on("bloodmanDamageAbsorbed", actor => {
  tokenFeedback.onDamageAbsorbed(actor);
  const actorUuid = String(actor?.uuid || "");
  if (actorUuid && hasSocket()) socketEmit(SYSTEM_SOCKET, { type: "tokenDamageAbsorbed", actorUuid });
});
Hooks.on("updateUser", user => woundVignette.onUpdateUser(user));
Hooks.once("ready", () => woundVignette.onReady());
Hooks.on("createChatMessage", message => tokenFeedback.onCreateChatMessage(message));
Hooks.on("renderChatMessageHTML", (message, html) => {
  const element = html instanceof HTMLElement ? html : html?.[0];
  if (!(element instanceof HTMLElement) || !(message?.speaker?.token || message?.speaker?.actor)) return;
  element.addEventListener("mouseenter", () => tokenFeedback.onChatMessageHover(message, true, element));
  element.addEventListener("mouseleave", () => tokenFeedback.onChatMessageHover(message, false, element));
});
Hooks.on("controlToken", tokenHudLifecycleHooks.onControlToken);
Hooks.once("ready", tokenHudLifecycleHooks.onReadyTokenHudPatches);

Hooks.once("init", () => {
  // Public helpers for the bm-* modules: their dialogs get the Bloodman look and the current
  // window framework (DialogV2) from the same converter as the system's own dialogs.
  game.bloodman = Object.assign(game.bloodman || {}, { createDialog: createBloodmanDialog });
  registerCreateTypeIconRenderHooks();
  registerBloodmanCoreSettings();
  registerBloodmanMigrationSettings();
  registerBloodmanHandlebarsHelpers();
  void registerBloodmanTemplatePartials({ logger: bmLog });
  registerPrivilegedUsersCacheHooks();
  initializeBloodmanLoggerFromSettings();
  bmLog.info("compat:init", {
    foundryVersion: foundryVersion(),
    generation: getFoundryGeneration()
  });

  registerBloodmanSupplementalStatusEffects(
    CONFIG.statusEffects,
    buildBloodmanSupplementalStatusEffects({ systemRootPath: SYSTEM_ROOT_PATH })
  );
  // Token HUD status icons: Foundry's own HUD, with Bloodman's turn countdown on left click.
  if (!installBloodmanTokenHudClass({ isEnabled: areInternalCanvasPatchesEnabled })) {
    bmLog.warn("[bloodman] token HUD status action not installed");
  }
  // Right click on someone else's token: a small menu, "Échanger" and/or "Fouiller".
  if (!installTokenMenuClass({
    canOpenMenu: token => tokenActionMenu.canOpen(token),
    openMenu: (token, event) => tokenActionMenu.open(token, event),
    closeMenu: () => tokenActionMenu.close()
  })) {
    bmLog.warn("[bloodman] token right click menu not installed");
  }
  registerBloodmanRuntimeSettings();

  const actorSheetClass = BloodmanActorSheetV2;
  const npcSheetClass = BloodmanNpcSheetV2;
  registerSystemDocumentSheets({
    actorSheetClass,
    npcSheetClass,
    itemSheetClass: BloodmanItemSheet,
    actorsCollection: ActorsCollection,
    itemsCollection: ItemsCollection,
    logger: bmLog
  });

  if (!areInternalCombatantPatchesEnabled()) {
    bmLog.info("combatant prototype patch disabled by world setting");
  } else {
    const combatantDoc = compatGetDocumentClass("Combatant") || CONFIG?.Combatant?.documentClass;
    const initiativePatchResult = installCombatantInitiativePatch({
      combatantDocumentClass: combatantDoc,
      getCombatantActor,
      isCharacterLikeActorType,
      getInitiativeFormulaForActor,
      getRollClass
    });
    if (!initiativePatchResult.ok) {
      bmLog.warn("combatant initiative patch skipped", initiativePatchResult);
    } else if (initiativePatchResult.reason === "applied") {
      bmLog.info("combatant initiative patch applied");
    }
  }
});

async function applyStartupActorNormalization(actor) {
  if (!actor?.isOwner) return;
  const isCharacter = actor.type === PLAYER_ACTOR_TYPE;
  const isNpc = actor.type === NPC_ACTOR_TYPE;
  if (!isCharacter && !isNpc) return;

  const updates = {};
  const npcNameConsistency = getTokenNameController().getNpcActorNameConsistencyUpdates(actor);
  if (npcNameConsistency.kind === "repair") Object.assign(updates, npcNameConsistency.updates);

  Object.assign(updates, buildMissingCharacteristicUpdates(actor.system.characteristics));

  if (!actor.system.modifiers) {
    updates["system.modifiers"] = buildDefaultModifiers();
  } else {
    const stateModifierPlan = buildStateModifierUpdateFromLabel(actor.system.modifiers.label || "");
    Object.assign(
      updates,
      buildModifierSourceNormalizationUpdates(actor.system.modifiers, stateModifierPlan.totals)
    );
  }

  const currentEquipment = foundry.utils.mergeObject(buildDefaultEquipment(), actor.system.equipment || {}, {
    inplace: false
  });
  const normalizedCurrencyCurrent = normalizeCurrencyCurrentValue(currentEquipment.monnaiesActuel, 0);
  const safeCurrencyCurrent = normalizedCurrencyCurrent.ok ? normalizedCurrencyCurrent.value : 0;
  const normalizedCurrencyType = String(currentEquipment.monnaies ?? "").trim();
  if (!actor.system.equipment) {
    updates["system.equipment"] = {
      ...currentEquipment,
      monnaies: normalizedCurrencyType,
      monnaiesActuel: safeCurrencyCurrent
    };
  } else {
    const storedCurrencyType = String(actor.system.equipment?.monnaies ?? "").trim();
    const storedCurrencyCurrent = normalizeCurrencyCurrentValue(actor.system.equipment?.monnaiesActuel, 0).value;
    if (storedCurrencyType !== normalizedCurrencyType) {
      updates["system.equipment.monnaies"] = normalizedCurrencyType;
    }
    if (!validateNumericEquality(storedCurrencyCurrent, safeCurrencyCurrent)) {
      updates["system.equipment.monnaiesActuel"] = safeCurrencyCurrent;
    }
  }

  const actorResources = actor.system.resources || {};
  const requiresResourceInit = !actor.system.resources
    || actorResources.move == null
    || (isCharacter && actorResources.voyage == null);
  const moveGauge = normalizeActorMoveGauge(actor, { initializeWhenMissing: true });
  if (requiresResourceInit) {
    const mergedResources = foundry.utils.mergeObject(
      buildDefaultResources({ includeVoyage: isCharacter }),
      actorResources,
      { inplace: false }
    );
    if (isCharacter) {
      const rawVoyageCurrent = toFiniteNumber(mergedResources.voyage?.current, 0);
      const rawVoyageTotal = toFiniteNumber(mergedResources.voyage?.total ?? mergedResources.voyage?.max, 0);
      const normalizedVoyageTotal = normalizeNonNegativeInteger(rawVoyageTotal, 0);
      const normalizedVoyageCurrent = Math.min(
        normalizeNonNegativeInteger(rawVoyageCurrent, 0),
        normalizedVoyageTotal
      );
      mergedResources.voyage = {
        current: normalizedVoyageCurrent,
        total: normalizedVoyageTotal,
        max: normalizedVoyageTotal
      };
    } else if (mergedResources.voyage != null) {
      delete mergedResources.voyage;
    }
    mergedResources.move = mergedResources.move || {};
    mergedResources.move.value = moveGauge.value;
    mergedResources.move.max = moveGauge.max;
    updates["system.resources"] = mergedResources;
  } else {
    const storedMoveValue = Number(actorResources.move?.value);
    const storedMoveMax = Number(actorResources.move?.max);
    const hasStoredMoveMax = actorResources.move?.max != null;
    if (!hasStoredMoveMax || !validateNumericEquality(storedMoveValue, moveGauge.value) || !validateNumericEquality(storedMoveMax, moveGauge.max)) {
      updates["system.resources.move.value"] = moveGauge.value;
      updates["system.resources.move.max"] = moveGauge.max;
    }
  }
  if (isCharacter) {
    const rawVoyageCurrent = toFiniteNumber(actorResources.voyage?.current, 0);
    const rawVoyageTotal = toFiniteNumber(actorResources.voyage?.total ?? actorResources.voyage?.max, 0);
    const normalizedVoyageTotal = normalizeNonNegativeInteger(rawVoyageTotal, 0);
    const normalizedVoyageCurrent = Math.min(
      normalizeNonNegativeInteger(rawVoyageCurrent, 0),
      normalizedVoyageTotal
    );
    if (
      actorResources.voyage == null
      || actorResources.voyage.total == null
      || actorResources.voyage.max == null
      || rawVoyageCurrent !== normalizedVoyageCurrent
      || rawVoyageTotal !== normalizedVoyageTotal
    ) {
      updates["system.resources.voyage.current"] = normalizedVoyageCurrent;
      updates["system.resources.voyage.total"] = normalizedVoyageTotal;
      updates["system.resources.voyage.max"] = normalizedVoyageTotal;
    }
  }
  if (isNpc && actorResources.voyage != null) {
    updates["system.resources.voyage"] = null;
  }

  const mergedProfile = foundry.utils.mergeObject(
    buildDefaultProfile(),
    actor.system.profile || {},
    { inplace: false }
  );
  const normalizedArchetypeBonusValue = normalizeArchetypeBonusValue(mergedProfile.archetypeBonusValue, 0);
  const normalizedArchetypeBonusCharacteristic = normalizeCharacteristicKey(mergedProfile.archetypeBonusCharacteristic);
  mergedProfile.archetypeBonusValue = Number.isFinite(normalizedArchetypeBonusValue)
    ? normalizedArchetypeBonusValue
    : 0;
  mergedProfile.archetypeBonusCharacteristic = normalizedArchetypeBonusCharacteristic;
  if (
    !actor.system.profile
    || normalizeArchetypeBonusValue(actor.system.profile?.archetypeBonusValue, 0) !== mergedProfile.archetypeBonusValue
    || normalizeCharacteristicKey(actor.system.profile?.archetypeBonusCharacteristic) !== mergedProfile.archetypeBonusCharacteristic
  ) {
    updates["system.profile"] = mergedProfile;
  }

  const { ammoPool, ammoActiveIndex, ammo: normalizedAmmo } = getActorAmmoPoolState(actor);
  if (!Array.isArray(actor.system?.ammoPool) || !areAmmoPoolStatesEqual(actor.system?.ammoPool, ammoPool)) {
    updates["system.ammoPool"] = ammoPool;
  }
  if (toFiniteNumber(actor.system?.ammoActiveIndex, 0) !== ammoActiveIndex) {
    updates["system.ammoActiveIndex"] = ammoActiveIndex;
  }
  const hasAmmoShape = actor.system?.ammo
    && actor.system.ammo.stock != null
    && actor.system.ammo.magazine != null
    && actor.system.ammo.value != null;
  if (!hasAmmoShape || !areAmmoStatesEqual(actor.system?.ammo, normalizedAmmo)) {
    updates["system.ammo"] = normalizedAmmo;
  }
  Object.assign(updates, await getPrototypeTokenImageNormalizationUpdates(actor));

  if (Object.keys(updates).length) {
    await actor.update(updates, {
      bloodmanAllowCharacteristicBase: true,
      bloodmanAllowVitalResourceUpdate: true,
      bloodmanAllowAmmoUpdate: true
    });
  }
  if (isNpc) {
    await syncSceneTokenNamesFromActorName(actor, {
      previousActorName: npcNameConsistency.previousPrototypeName,
      nextActorName: actor.name,
      propagateInheritedName: true,
      forceMatch: true
    });
  }
  await applyItemResourceBonuses(actor);
  await syncActorDerivedCharacteristicsResources(actor);
}

async function applyStartupActorItemNormalization(actor) {
  for (const item of actor.items) {
    // Every item can cost voyage XP: a written cost that is not a whole number is fixed. A missing
    // cost already counts as 0 and is left as is (no write on every item at each start).
    if (isVoyageXPCostItemType(item.type)) {
      const rawCost = item.system?.xpVoyageCost;
      const numericCost = Number(rawCost);
      const normalizedCost = normalizeNonNegativeInteger(rawCost, 0);
      if (rawCost != null && (!Number.isFinite(numericCost) || numericCost !== normalizedCost)) {
        await item.update({ "system.xpVoyageCost": normalizedCost });
      }
    }
    if (item.type !== "arme") continue;
    const weaponUpdates = {};
    const normalizedWeaponType = normalizeWeaponType(item.system?.weaponType);
    if (normalizedWeaponType && normalizedWeaponType !== item.system?.weaponType) {
      weaponUpdates["system.weaponType"] = normalizedWeaponType;
    }
    if (!normalizedWeaponType && !item.system?.weaponType) {
      weaponUpdates["system.weaponType"] = "distance";
    }
    const effectiveWeaponType = normalizeWeaponType(
      weaponUpdates["system.weaponType"] ?? item.system?.weaponType
    ) || "distance";
    const rawMagazineCapacity = Number(item.system?.magazineCapacity);
    const magazineCapacity = normalizeNonNegativeInteger(item.system?.magazineCapacity, 0);
    if (!Number.isFinite(rawMagazineCapacity) || rawMagazineCapacity < 0 || rawMagazineCapacity !== Math.floor(rawMagazineCapacity)) {
      weaponUpdates["system.magazineCapacity"] = magazineCapacity;
    }
    const infiniteAmmo = toCheckboxBoolean(item.system?.infiniteAmmo, false);
    const consumesAmmo = getWeaponCategory(effectiveWeaponType) === "distance" && !infiniteAmmo;
    const usesMagazine = consumesAmmo && magazineCapacity > 0;
    const normalizedLoadedAmmo = normalizeWeaponLoadedAmmoValue(
      item.system?.loadedAmmo,
      actor.system?.ammo?.magazine ?? 0,
      usesMagazine ? magazineCapacity : 0
    );
    const hasStoredLoadedAmmo = foundry.utils.getProperty(item, "system.loadedAmmo") != null;
    const rawLoadedAmmo = Number(item.system?.loadedAmmo);
    if (!hasStoredLoadedAmmo || !Number.isFinite(rawLoadedAmmo) || rawLoadedAmmo !== normalizedLoadedAmmo) {
      weaponUpdates["system.loadedAmmo"] = normalizedLoadedAmmo;
    }
    if (Object.keys(weaponUpdates).length) {
      await item.update(weaponUpdates);
    }
  }
}

const applyStartupCombatantNameNormalization = buildStartupCombatantNameNormalization({
  getCombats: () => game.combats || [],
  getCombatantDisplayName
});

const applyStartupSceneTokenNormalization = buildStartupSceneTokenNormalization({
  getScenes: () => game.scenes,
  getTokenActorType,
  playerActorType: PLAYER_ACTOR_TYPE,
  npcActorType: NPC_ACTOR_TYPE,
  isCharacterLikeActorType,
  getActorById: actorId => game.actors?.get(actorId) || null,
  getProperty: foundry.utils.getProperty,
  needsTokenImageRepair,
  canLoadTextureSource,
  getTokenCurrentPv,
  syncZeroPvStatusForToken
});

const startupNormalizationHooks = buildStartupNormalizationHooks({
  getActors: () => game.actors,
  applyStartupActorNormalization,
  applyStartupActorItemNormalization,
  applyStartupCombatantNameNormalization,
  applyStartupSceneTokenNormalization,
  refreshBossSoloNpcPvMax
});

const startupNormalizationRunner = createStartupNormalizationRunner({
  targetVersion: STARTUP_NORMALIZATION_TARGET_VERSION,
  readStoredVersion: readStoredStartupNormalizationVersion,
  writeStoredVersion: writeStoredStartupNormalizationVersion,
  runNormalizationPass: startupNormalizationHooks.runStartupNormalizationPass,
  logger: {
    warn: (message, context) => bmLog.warn(message, context)
  }
});

Hooks.once("ready", async () => {
  try {
    refreshAllCreateTypeIcons();
    installCreateTypeIconObserver({ enabled: ENABLE_CREATE_TYPE_ICON_OBSERVER });
  } catch (error) {
    bmLog.warn("create type icon ready hook skipped", { error });
  }

  try {
    registerDamageSocketHandlers();
    registerTradeSocketHandler();
  } catch (error) {
    bmLog.error("socket handler registration failed", { error });
  }
  if (!game.user?.isGM) return;
  // World data is migrated once, by the primary privileged client; every GM still gets the chaos UI.
  if (isCurrentUserPrimaryPrivilegedOperator()) {
    try {
      const { runBloodmanMigrations } = await import("./src/migrations/index.mjs");
      await runBloodmanMigrations();
    } catch (error) {
      bmLog.error("migration runner failed", { error });
    }
    const startupNormalizationState = await startupNormalizationRunner.runIfNeeded();
    if (!startupNormalizationState.ran) {
      bmLog.info("startup normalization skipped", {
        storedVersion: startupNormalizationState.storedVersion,
        targetVersion: startupNormalizationState.targetVersion
      });
    }
    if (startupNormalizationState.ran) {
      bmLog.info("startup normalization completed", {
        storedVersion: startupNormalizationState.storedVersion,
        targetVersion: startupNormalizationState.targetVersion,
        completed: startupNormalizationState.completed
      });
    }
  }
  ensureChaosDiceUI();
});

function showSelectedVoyageXpGrantDialog() {
  if (!game.user?.isGM) return;
  if (typeof getDialogV2Class() !== "function") return;
  const escapeHtml = escapeChatMarkup;
  const titleText = tl("BLOODMAN.Dialogs.VoyageXPGrant.Title", "Attribution XP voyage");
  const promptText = tl("BLOODMAN.Dialogs.VoyageXPGrant.Prompt", "Saisissez le montant d'XP voyage a attribuer aux tokens joueurs selectionnes.");
  const labelText = tl("BLOODMAN.Dialogs.VoyageXPGrant.ValueLabel", "XP voyage");
  const validateLabel = tl("BLOODMAN.Common.Validate", "Valider");
  const cancelLabel = tl("BLOODMAN.Common.Cancel", "Annuler");
  const content = `<div class="bm-voyage-xp-dialog">
    <p>${escapeHtml(promptText)}</p>
    <div class="bm-damage-config bm-damage-config-inline">
      <label for="bm-voyage-xp-amount">${escapeHtml(labelText)}</label>
      <input id="bm-voyage-xp-amount" type="number" name="voyageXpAmount" min="0" step="1" value="0" />
    </div>
  </div>`;
  const dialog = createBloodmanDialog(
    {
      title: titleText,
      content,
      buttons: {
        validate: {
          label: validateLabel,
          callback: async html => {
            const input = html?.find?.('input[name="voyageXpAmount"]');
            const rawValue = input?.length ? input.val() : 0;
            const result = await grantVoyageXpToSelectedPlayers(rawValue);
            await postVoyageXpGrantSummary(result);
          }
        },
        cancel: {
          label: cancelLabel
        }
      },
      default: "validate"
    },
    {
      classes: ["bloodman-damage-dialog", "bloodman-voyage-xp-dialog"],
      width: 420
    }
  );
  if (dialog?.render) dialog.render(true);
}

function showSelectedFullPpRestoreConfirmDialog() {
  if (!game.user?.isGM) return;
  if (typeof getDialogV2Class() !== "function") return;

  const selectedTokens = [...(globalThis.canvas?.tokens?.controlled || [])];
  const selectedCount = Array.isArray(selectedTokens) ? selectedTokens.length : 0;
  const recipients = getSelectedVitalResourceRecipientActors(selectedTokens);
  if (!selectedCount || !recipients.length) {
    void restoreFullPpToSelectedPlayers({ selectedTokens }).then(postFullPpRestoreSummary);
    return;
  }

  const escapeHtml = escapeChatMarkup;
  const titleText = tl("BLOODMAN.Dialogs.FullPPRestore.Title", "Restauration PP");
  const promptText = tl(
    "BLOODMAN.Dialogs.FullPPRestore.Prompt",
    "Restaurer integralement les points de puissance (PP) des tokens selectionnes ?"
  );
  const selectionHint = tl(
    "BLOODMAN.Dialogs.FullPPRestore.SelectionHint",
    "{selected} token(s) selectionne(s), {eligible} personnage(s) concerne(s).",
    { selected: selectedCount, eligible: recipients.length }
  );
  const confirmLabel = tl("BLOODMAN.Dialogs.FullPPRestore.Confirm", "Restaurer");
  const cancelLabel = tl("BLOODMAN.Common.Cancel", "Annuler");
  const content = `<div class="bm-full-pp-dialog">
    <p>${escapeHtml(promptText)}</p>
    <p><small>${escapeHtml(selectionHint)}</small></p>
  </div>`;

  const dialog = createBloodmanDialog(
    {
      title: titleText,
      content,
      buttons: {
        confirm: {
          label: confirmLabel,
          callback: async () => {
            const result = await restoreFullPpToSelectedPlayers({ selectedTokens });
            await postFullPpRestoreSummary(result);
          }
        },
        cancel: {
          label: cancelLabel
        }
      },
      default: "cancel"
    },
    {
      classes: ["bloodman-damage-dialog", "bloodman-full-pp-dialog"],
      width: 460
    }
  );
  if (dialog?.render) dialog.render(true);
}

function showSelectedFullPvRestoreConfirmDialog() {
  if (!game.user?.isGM) return;
  if (typeof getDialogV2Class() !== "function") return;

  const selectedTokens = [...(globalThis.canvas?.tokens?.controlled || [])];
  const selectedCount = Array.isArray(selectedTokens) ? selectedTokens.length : 0;
  const recipients = getSelectedVitalResourceRecipientActors(selectedTokens);
  if (!selectedCount || !recipients.length) {
    void restoreFullPvToSelectedPlayers({ selectedTokens }).then(postFullPvRestoreSummary);
    return;
  }

  const escapeHtml = escapeChatMarkup;
  const titleText = tl("BLOODMAN.Dialogs.FullPVRestore.Title", "Restauration PV");
  const promptText = tl(
    "BLOODMAN.Dialogs.FullPVRestore.Prompt",
    "Restaurer integralement les points de vie (PV) des tokens selectionnes ?"
  );
  const selectionHint = tl(
    "BLOODMAN.Dialogs.FullPVRestore.SelectionHint",
    "{selected} token(s) selectionne(s), {eligible} personnage(s) concerne(s).",
    { selected: selectedCount, eligible: recipients.length }
  );
  const confirmLabel = tl("BLOODMAN.Dialogs.FullPVRestore.Confirm", "Restaurer");
  const cancelLabel = tl("BLOODMAN.Common.Cancel", "Annuler");
  const content = `<div class="bm-full-pv-dialog">
    <p>${escapeHtml(promptText)}</p>
    <p><small>${escapeHtml(selectionHint)}</small></p>
  </div>`;

  const dialog = createBloodmanDialog(
    {
      title: titleText,
      content,
      buttons: {
        confirm: {
          label: confirmLabel,
          callback: async () => {
            const result = await restoreFullPvToSelectedPlayers({ selectedTokens });
            await postFullPvRestoreSummary(result);
          }
        },
        cancel: {
          label: cancelLabel
        }
      },
      default: "cancel"
    },
    {
      classes: ["bloodman-damage-dialog", "bloodman-full-pv-dialog"],
      width: 460
    }
  );
  if (dialog?.render) dialog.render(true);
}

function confirmGmMoveLimitOverride() {
  if (!game.user?.isGM) return Promise.resolve(false);
  if (typeof getDialogV2Class() !== "function") return Promise.resolve(false);

  const escapeHtml = escapeChatMarkup;
  const titleText = tl("BLOODMAN.Dialogs.MoveLimitOverride.Title", "Depassement de mouvement");
  const promptText = tl(
    "BLOODMAN.Dialogs.MoveLimitOverride.Prompt",
    "Vous vous appretez a deplacer ce personnage au-dela de sa valeur de deplacement disponible. Voulez-vous continuer ?"
  );
  const yesLabel = tl("BLOODMAN.Common.Yes", "Oui");
  const noLabel = tl("BLOODMAN.Common.No", "Non");
  const content = `<div class="bm-move-limit-override-dialog">
    <p>${escapeHtml(promptText)}</p>
  </div>`;

  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      resolve(Boolean(value));
    };

    const dialog = createBloodmanDialog(
      {
        title: titleText,
        content,
        buttons: {
          yes: {
            label: yesLabel,
            callback: () => finish(true)
          },
          no: {
            label: noLabel,
            callback: () => finish(false)
          }
        },
        default: "no",
        close: () => finish(false)
      },
      {
        classes: ["bloodman-damage-dialog", "bloodman-move-limit-override-dialog"],
        width: 460
      }
    );
    if (dialog?.render) dialog.render(true);
    else finish(false);
  });
}

const itemNormalizationRules = createItemNormalizationRules({
  normalizeNonNegativeInteger,
  toCheckboxBoolean,
  toBooleanFlag,
  normalizeCarriedItemInventorySlots,
  hasUpdatePath,
  getUpdatedPathValue,
  setProperty: foundry.utils.setProperty,
  validateRollFormula,
  normalizeRollDieFormula,
  translate: t,
  translateWithFallback: tl,
  notifyError: message => ui.notifications?.error(message)
});
const {
  normalizeItemInventorySlotsUpdate,
  normalizeItemIgnoreArmorUpdate,
  normalizeItemRollFormulaFields,
  normalizeItemSingleUseUpdate,
  normalizeSingleUseCountValue,
  notifyInvalidItemRollFormula,
  resolveItemSingleUseDisplayData
} = itemNormalizationRules;

const itemVoyageXpRules = createItemVoyageXpRules({
  normalizeNonNegativeInteger,
  isVoyageXPCostItemType,
  getProperty: foundry.utils.getProperty,
  setProperty: foundry.utils.setProperty,
  translate: t,
  warn: (...args) => bmLog.warn(...args),
  notifyError: message => ui.notifications?.error(message)
});
const {
  applyVoyageXPCostOnCreate,
  normalizeVoyageXpCostOnCreate,
  normalizeVoyageXpCostOnUpdate
} = itemVoyageXpRules;

const itemDerivedSyncHooks = buildItemDerivedSyncHooks({
  applyItemResourceBonuses,
  syncActorDerivedCharacteristicsResources,
  characteristicBonusItemTypes: CHARACTERISTIC_BONUS_ITEM_TYPES,
  resourceBonusItemTypes: ITEM_RESOURCE_BONUS_ITEM_TYPES,
  bmLog,
  shouldProcessItemMutation: (_item, context = {}) => {
    const sourceUserId = String(context?.userId || context?.options?.userId || "");
    return !sourceUserId || sourceUserId === String(game.user?.id || "");
  }
});

const itemLifecycleHooks = createItemLifecycleHooks({
  getCurrentUserId: () => game.user?.id,
  notifyInvalidAudioSelection: item => {
    ui.notifications?.error(t("BLOODMAN.Notifications.ItemAudioInvalidSelection", { item: getItemAudioName(item) }));
  },
  normalizeItemAudioUpdate,
  normalizeItemLinkUpdate,
  normalizeItemPriceUpdate,
  normalizeWeaponMagazineCapacityUpdate,
  normalizeItemSingleUseUpdate,
  normalizeItemInventorySlotsUpdate,
  normalizeItemIgnoreArmorUpdate,
  normalizeCharacteristicBonusItemUpdate,
  normalizeItemRollFormulaFields,
  notifyInvalidItemRollFormula,
  normalizeVoyageXpCostOnCreate,
  normalizeVoyageXpCostOnUpdate,
  applyVoyageXPCostOnCreate,
  handleItemDerivedSyncHook: (...args) => itemDerivedSyncHooks.handleItemDerivedSyncHook(...args),
  cleanupItemLinksAfterDeletion,
  renderOpenActorSheetsForActor,
  logWarn: (...args) => bmLog.warn(...args)
});

Hooks.on("createItem", itemLifecycleHooks.onCreateItem);
Hooks.on("preCreateItem", itemLifecycleHooks.onPreCreateItem);
Hooks.on("preUpdateItem", itemLifecycleHooks.onPreUpdateItem);

// Critical rolls animate once, when they arrive: a reloaded chat log stays still. A message counts
// as new for a few seconds after its creation hook, whichever comes first, the hook or its display.
const FRESH_CHAT_MESSAGE_MS = 10000;
const FRESH_CHAT_ROLL_SELECTOR = ".bm-chat-roll--crit-success, .bm-chat-roll--crit-failure";
const freshChatMessageIds = new Set();

function markFreshChatRollElement(element) {
  if (element instanceof HTMLElement && element.matches(FRESH_CHAT_ROLL_SELECTOR)) {
    element.classList.add("bm-chat-roll--fresh");
  }
}

function rememberFreshChatMessage(message) {
  const id = String(message?.id || "");
  if (!id) return;
  freshChatMessageIds.add(id);
  setTimeout(() => freshChatMessageIds.delete(id), FRESH_CHAT_MESSAGE_MS);
  for (const element of document.querySelectorAll(`.chat-message[data-message-id="${id}"]`)) {
    markFreshChatRollElement(element);
  }
}

const chatMessageRoutingHooks = buildChatMessageRoutingHooks({
  getProperty: foundry.utils.getProperty,
  handleDamageConfigPopupMessage,
  handleDamageSplitPopupMessage,
  handlePowerUsePopupMessage,
  isCurrentUserPrimaryPrivilegedOperator,
  isInitiativeRollMessage,
  queueInitiativeRollMessage,
  wasChaosRequestProcessed,
  rememberChaosRequest,
  setChaosValue,
  getChaosValue,
  announceChaosDelta,
  handleIncomingDamageRequest,
  handleDamageRerollRequest,
  scheduleTransientChatMessageDeletion,
  isTransportRelayChatMessage,
  hideTransientRelayChatMessage,
  decorateBloodmanChatRollMessage: (message, html) => {
    const startedAt = startPerfTimer();
    const result = decorateBloodmanChatRollMessage(message, html);
    if (freshChatMessageIds.has(String(message?.id || ""))) markFreshChatRollElement(html?.[0] || html);
    logSheetPerformance("chat.decorate", {
      messageId: message?.id || "",
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
    return result;
  },
  logWarn: (...args) => bmLog.warn(...args)
});

Hooks.on("createChatMessage", async (message, options, userId) => {
  rememberFreshChatMessage(message);
  await chatMessageRoutingHooks.onCreateChatMessage(message, options, userId);
});

const chatRenderHookName = getFoundryGeneration() >= 14 || globalThis.foundry?.applications?.api?.ApplicationV2
  ? "renderChatMessageHTML"
  : "renderChatMessage";
Hooks.on(chatRenderHookName, chatRenderHookName === "renderChatMessageHTML"
  ? chatMessageRoutingHooks.onRenderChatMessageHTML
  : chatMessageRoutingHooks.onRenderChatMessage);

Hooks.on("renderHotbar", () => {
  positionChaosDiceUI();
});

// An item dropped on the macro bar makes a macro that opens its sheet: not for players, who may
// not open item sheets. Often a drop that missed the bottom of the list: nothing happens, silently.
Hooks.on("hotbarDrop", (_hotbar, data) => {
  if (String(data?.type || "") === "Item" && !canCurrentUserOpenItemSheets()) return false;
  return undefined;
});

Hooks.on("updateItem", itemLifecycleHooks.onUpdateItem);
Hooks.on("deleteItem", itemLifecycleHooks.onDeleteItem);

async function applyItemResourceBonuses(actor) {
  const isCharacter = actor?.type === "personnage";
  const isNpc = actor?.type === "personnage-non-joueur";
  if (!actor || (!isCharacter && !isNpc) || !actor.isOwner) return;
  const totals = getItemResourceBonusTotals(actor);
  const currentPv = Number(actor.system.resources?.pv?.current || 0);
  const currentPp = Number(actor.system.resources?.pp?.current || 0);
  const currentPvMax = Number(actor.system.resources?.pv?.max || 0);
  const currentPpMax = Number(actor.system.resources?.pp?.max || 0);
  const storedPv = Number(actor.system.resources?.pv?.itemBonus || 0);
  const storedPp = Number(actor.system.resources?.pp?.itemBonus || 0);
  const updates = computeItemResourceBonusUpdateData({
    totals,
    currentPv,
    currentPp,
    currentPvMax,
    currentPpMax,
    storedPv,
    storedPp
  });

  if (Object.keys(updates).length) await actor.update(updates, { bloodmanAllowVitalResourceUpdate: true });
}

async function syncActorDerivedCharacteristicsResources(actor) {
  const isCharacter = actor?.type === "personnage";
  const isNpc = actor?.type === "personnage-non-joueur";
  if (!actor || (!isCharacter && !isNpc) || !actor.isOwner) return;

  const itemBonuses = getItemBonusTotals(actor);
  const profile = actor.system?.profile || {};
  const archetypeBonusValue = normalizeArchetypeBonusValue(profile.archetypeBonusValue, 0);
  const archetypeBonusCharacteristic = normalizeCharacteristicKey(profile.archetypeBonusCharacteristic);
  // State modifiers apply to characteristic checks only, not vital resource maxima.
  const { phyEffective, espEffective } = computeResourceCharacteristicEffectiveScores({
    phyBase: actor.system.characteristics?.PHY?.base,
    espBase: actor.system.characteristics?.ESP?.base,
    phyItemBonus: itemBonuses?.PHY,
    espItemBonus: itemBonuses?.ESP,
    archetypeBonusCharacteristic,
    archetypeBonusValue
  });
  const derivedPvMax = getDerivedPvMax(actor, phyEffective);
  const storedPvBonus = toFiniteNumber(actor.system.resources?.pv?.itemBonus, 0);
  const storedPpBonus = toFiniteNumber(actor.system.resources?.pp?.itemBonus, 0);
  const { updates } = computeDerivedResourceSyncUpdateData({
    derivedPvMax,
    espEffective,
    storedPvBonus,
    storedPpBonus,
    currentPvMax: actor.system.resources?.pv?.max,
    currentPpMax: actor.system.resources?.pp?.max,
    currentPv: actor.system.resources?.pv?.current,
    currentPp: actor.system.resources?.pp?.current,
    clampMaxToZero: true,
    initializeCurrentWhenMaxWasZero: true
  });
  if (Object.keys(updates).length) {
    await actor.update(updates, { bloodmanAllowVitalResourceUpdate: true });
  }

  const gauge = normalizeActorMoveGauge(actor, { itemBonuses, initializeWhenMissing: true });
  await setActorMoveGauge(actor, gauge.value, gauge.max);
}

const powerCostRules = buildPowerCostRules({
  requestActorSheetUpdate,
  notifyInsufficientPowerPoints: message => ui.notifications?.error(message),
  canDirectlyUpdateActor: actor => Boolean(actor?.isOwner || game.user?.isGM),
  deepClone: foundry.utils.deepClone,
  setProperty: foundry.utils.setProperty
});
const { applyPowerCost, canApplyPowerCost } = powerCostRules;

const buildItemDisplayData = createItemDisplayDataBuilder({
  isPowerUsableEnabled,
  formatMultilineTextToHtml,
  resolveItemSingleUseDisplayData,
  normalizeRollDieFormula,
  toCheckboxBoolean,
  resolveItemNote: resolveVisibleItemNote
});

function getTransportNpcRefs(actor) {
  const refs = actor?.system?.equipment?.transportNpcs;
  if (!Array.isArray(refs)) return [];
  return refs
    .map(ref => (typeof ref === "string" ? ref.trim() : ""))
    .filter(ref => ref.length > 0);
}

function isTransportActorType(actorType) {
  return actorType === PLAYER_ACTOR_TYPE || actorType === NPC_ACTOR_TYPE;
}

function getTransportActorTypeLabel(actorType) {
  if (actorType === PLAYER_ACTOR_TYPE) return "PJ";
  if (actorType === NPC_ACTOR_TYPE) return "PNJ";
  return "Fiche";
}

function resolveTransportNpcSync(ref) {
  const normalizedRef = String(ref || "").trim();
  if (!normalizedRef) return null;

  const uuidCandidates = normalizedRef.startsWith("Actor.") || normalizedRef.startsWith("Compendium.")
    ? [normalizedRef]
    : [`Actor.${normalizedRef}`];
  const syncCandidates = [...uuidCandidates, normalizedRef];

  for (const candidate of syncCandidates) {
    if (!candidate.includes(".")) continue;
    const resolved = compatFromUuidSync(candidate);
    if (isTransportActorType(resolved?.type)) return resolved;
  }

  const worldActor = game.actors?.get(normalizedRef) || null;
  if (isTransportActorType(worldActor?.type)) return worldActor;

  return null;
}

async function resolveTransportNpc(ref) {
  const normalizedRef = String(ref || "").trim();
  if (!normalizedRef) return null;

  const syncResolved = resolveTransportNpcSync(normalizedRef);
  const isDocument = syncResolved?.documentName === "Actor"
    || typeof syncResolved?.toObject === "function"
    || typeof syncResolved?.sheet === "object";
  if (isDocument) return syncResolved;

  const uuidCandidates = normalizedRef.startsWith("Actor.") || normalizedRef.startsWith("Compendium.")
    ? [normalizedRef]
    : [`Actor.${normalizedRef}`];
  for (const candidate of uuidCandidates) {
    const resolved = await compatFromUuid(candidate).catch(() => null);
    if (isTransportActorType(resolved?.type)) return resolved;
  }

  return syncResolved;
}

function buildTransportNpcDisplayData(actor) {
  const transportNpcs = [];
  const seen = new Set();
  for (const ref of getTransportNpcRefs(actor)) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    const npc = resolveTransportNpcSync(ref);
    if (!npc) {
      const fallbackName = String(ref || "").trim().split(".").slice(-1)[0] || "PNJ";
      transportNpcs.push({
        ref,
        id: ref,
        name: fallbackName,
        img: "icons/svg/mystery-man.svg",
        typeLabel: "Fiche",
        missing: true
      });
      continue;
    }
    const id = String(npc.id || npc._id || "").trim() || ref;
    const name = String(npc.name || "").trim() || id;
    const img = String(npc.img || "").trim() || "icons/svg/mystery-man.svg";
    transportNpcs.push({
      ref,
      id,
      name,
      img,
      typeLabel: getTransportActorTypeLabel(npc.type)
    });
  }
  return transportNpcs;
}

const tokenCombatHooks = buildTokenCombatHooks({
  bmLog,
  getTokenActorType,
  isMissingTokenImage,
  getSafeTokenTextureFallback,
  repairTokenTextureSource,
  applyTransparentTokenEffectBackground,
  refreshBossSoloNpcPvMax,
  getCombatantDisplayName,
  focusActiveCombatantToken,
  resetActiveCombatantMoveGauge,
  resetCombatMovementHistory,
  decrementActiveCombatantTokenHudCounters,
  resetCombatRuntimeKeys,
  isAssistantOrHigherRole,
  stripUpdatePaths,
  tokenImageUpdatePaths: TOKEN_IMAGE_UPDATE_PATHS,
  getStartedActiveCombat,
  getCombatantForToken,
  getActiveCombatant,
  normalizeActorMoveGauge,
  getTokenMoveDistanceInCells,
  tokenMoveLimitEpsilon: TOKEN_MOVE_LIMIT_EPSILON,
  safeWarn,
  t,
  confirmGmMoveLimitOverride,
  setActorMoveGauge,
  syncActorAndPrototypeImageFromTokenImage,
  syncCombatantNameForToken,
  getTokenPvFromUpdate,
  getTokenCurrentPv,
  syncZeroPvStatusForToken,
  syncNpcDeadStatusToZeroPvForToken,
  refreshTokenActionMarkers,
  refreshAllTokenActionMarkers,
  removeTokenActionMarkers,
  ensureActiveCombatantActionMarkers,
  initializeCombatantActionMarkers,
  refreshCombatantActionMarkers,
  clearAllTokenActionMarkers,
  isPrimaryPrivilegedOperator: isCurrentUserPrimaryPrivilegedOperator
});

registerTokenCombatHooks({
  tokenCombatHooks,
  clearResolvedActorDocumentCaches,
  syncNpcDeadStatusToZeroPvFromActiveEffect,
  logWarn: (...args) => bmLog.warn(...args)
});

const actorPreUpdateHooks = buildActorPreUpdateHooks({
  toFiniteNumber,
  isAssistantOrHigherRole,
  isBasicPlayerRole,
  planActorUpdateRestrictionByRole,
  applyActorUpdateRestrictionPlan,
  stripUpdatePaths,
  normalizeCharacteristicXpUpdates,
  normalizeActorAmmoUpdateData,
  normalizeActorEquipmentCurrencyUpdateData,
  buildInvalidCurrencyCurrentMessage,
  normalizeCharacteristicBaseUpdatesForRole,
  buildStateModifierUpdateFromLabel,
  applyStateModifierUpdateToData,
  getItemBonusTotals,
  normalizeArchetypeBonusValue,
  normalizeCharacteristicKey,
  getDerivedPvMax,
  t
});

Hooks.on("preUpdateActor", actorPreUpdateHooks.onPreUpdateActor);

const actorUpdateHooks = buildActorUpdateHooks({
  characteristics: CHARACTERISTICS,
  normalizeArchetypeBonusValue,
  normalizeCharacteristicKey,
  getItemBonusTotals,
  normalizeActorMoveGauge,
  setActorMoveGauge,
  getDerivedPvMax,
  syncZeroPvBodyStateForActor,
  syncZeroPvStatusForToken,
  syncZeroPvStatusForActor,
  syncInjuredStateStatusForActor,
  resolveInjuredStateActive,
  tokenTextureValidityCache: TOKEN_TEXTURE_VALIDITY_CACHE,
  resolveWorldActorFromTokenDocument,
  syncSceneTokenImagesFromActorImage,
  syncPrototypeTokenImageFromActorImage,
  syncSceneTokenNamesFromActorName,
  renderOpenActorSheetsForActor,
  isPrimaryPrivilegedOperator: isCurrentUserPrimaryPrivilegedOperator,
  bmLog
});

const actorLifecycleHooks = createActorLifecycleHooks({
  clearResolvedActorDocumentCaches,
  onUpdateActorCore: (...args) => actorUpdateHooks.onUpdateActor(...args),
  logWarn: (...args) => bmLog.warn(...args)
});

Hooks.on("updateActor", actorLifecycleHooks.onUpdateActor);
Hooks.on("preCreateActor", (actor, _data, options = {}) => {
  const npcNameConsistency = getTokenNameController().getNpcActorNameConsistencyUpdates(actor);
  const updates = npcNameConsistency.kind === "repair"
    ? npcNameConsistency.updates
    : getTokenNameController().getDuplicatedActorPrototypeNameUpdates(actor, options);
  if (Object.keys(updates).length) actor.updateSource(updates);
});
Hooks.on("createActor", async (actor, _options, userId) => {
  actorLifecycleHooks.onActorDocumentCacheInvalidated();
  // createActor runs on every client: only the creating user normalizes the new actor.
  if (userId && userId !== game.user?.id) return;
  try {
    await applyStartupActorNormalization(actor);
  } catch (error) {
    bmLog.warn("createActor normalization skipped", {
      actorId: actor?.id || "",
      actorType: actor?.type || "",
      error
    });
  }
});
Hooks.on("deleteActor", actorLifecycleHooks.onActorDocumentCacheInvalidated);
Hooks.on("createScene", actorLifecycleHooks.onActorDocumentCacheInvalidated);
Hooks.on("updateScene", actorLifecycleHooks.onActorDocumentCacheInvalidated);
Hooks.on("deleteScene", actorLifecycleHooks.onActorDocumentCacheInvalidated);

// "No more ammunition" warning of the active ammo line: shown for a few minutes after a shot or a
// reload refused for lack of ammunition, or right after the active stock reached 0. Not all the time:
// a character may well fight in melee with an empty stock. Kept per actor in this browser.
const AMMO_EMPTY_ALERT_MS = 3 * 60 * 1000;
const ammoEmptyAlerts = new Map();
const ammoActiveStocks = new Map();

function getAmmoAlertKey(actor) {
  return String(actor?.uuid || actor?.id || "");
}

function markAmmoEmptyAlert(actor, { render = true } = {}) {
  const key = getAmmoAlertKey(actor);
  if (!key) return;
  ammoEmptyAlerts.set(key, Date.now() + AMMO_EMPTY_ALERT_MS);
  if (render && actor?.sheet?.rendered) actor.sheet.render(false);
  setTimeout(() => {
    if ((ammoEmptyAlerts.get(key) || 0) > Date.now()) return;
    ammoEmptyAlerts.delete(key);
    if (actor?.sheet?.rendered) actor.sheet.render(false);
  }, AMMO_EMPTY_ALERT_MS + 50);
}

function isAmmoEmptyAlertActive(actor) {
  return (ammoEmptyAlerts.get(getAmmoAlertKey(actor)) || 0) > Date.now();
}

Hooks.on("bloodmanAmmoEmpty", actor => markAmmoEmptyAlert(actor));

// Durations of the gauge flash and of the characteristic pulse (they match styles/actors/actor-sheet.css).
const GAUGE_FLASH_MS = 720;
const CHARACTERISTIC_PULSE_MS = 600;

// Behaviour of the character sheet. This class is no longer a Foundry window: its methods are
// copied onto the ApplicationV2 sheets (BloodmanActorSheetV2) by copyActorSheetBehaviorToV2.
class BloodmanActorSheet {
  captureTokenDocumentReference(candidate) {
    if (isFoundryDocumentLike(candidate)) this._bloodmanTokenDocument = candidate;
  }

  sanitizeStoredSheetOptions() {
    if (!this.options || typeof this.options !== "object") return;
    for (const [key, value] of Object.entries(this.options)) {
      if (!isFoundryDocumentLike(value)) continue;
      if (key === "token") this.captureTokenDocumentReference(value);
      const ref = getDocumentUuidOrId(value);
      if (ref) this.options[`${key}Uuid`] = ref;
      delete this.options[key];
    }
  }

  clearRerollDisplayState() {
    this.clearCharacteristicRerollState();
    this.clearItemRerollState();
  }

  getPowerUseState() {
    if (!(this._usedPowerItemIds instanceof Set)) this._usedPowerItemIds = new Set();
    return this._usedPowerItemIds;
  }

  clearPowerUseState() {
    this.getPowerUseState().clear();
  }

  async resetMovementGaugeToMax() {
    if (!game.user?.isGM) return false;
    if (!this.actor) return false;
    if (this.actor.type !== "personnage" && this.actor.type !== "personnage-non-joueur") return false;

    const gauge = normalizeActorMoveGauge(this.actor, { initializeWhenMissing: true });
    await setActorMoveGauge(this.actor, gauge.max, gauge.max);
    this.render(false);
    return true;
  }

  isPowerActivated(itemId) {
    const key = String(itemId || "").trim();
    if (!key) return false;
    return this.getPowerUseState().has(key);
  }

  markPowerActivated(itemId, active = true) {
    const key = String(itemId || "").trim();
    if (!key) return;
    const state = this.getPowerUseState();
    if (active) state.add(key);
    else state.delete(key);
  }

  clearDeferredSheetUiTasks() {
    clearUiMicrotask(this._forceEnableSheetTaskId);
    clearUiMicrotask(this._autoResizeTaskId);
    clearUiMicrotask(this._autoGrowRefreshTaskId);
    clearUiMicrotask(this._resourceGaugeRefreshTaskId);
    clearUiMicrotask(this._deferredSheetRenderTaskId);
    this._forceEnableSheetTaskId = null;
    this._autoResizeTaskId = null;
    this._autoGrowRefreshTaskId = null;
    this._resourceGaugeRefreshTaskId = null;
    this._deferredSheetRenderTaskId = null;
    this._queuedAutoResizeForce = false;
    this._queuedAutoGrowRoot = null;
    this._queuedResourceGaugeRoot = null;
    this._queuedDeferredSheetRenderForce = false;
    clearUiMicrotask(this._numericFocusRestoreTaskId);
    this._numericFocusRestoreTaskId = null;
  }

  isActorSheetNumericFocusInput(element) {
    return actorSheetNumericFocusController.isNumericFocusInput(this, element);
  }

  captureActorSheetNumericFocus(eventOrElement = null) {
    return actorSheetNumericFocusController.captureNumericFocus(this, eventOrElement);
  }

  restoreActorSheetNumericFocus(htmlLike = null) {
    return actorSheetNumericFocusController.restoreNumericFocus(this, htmlLike);
  }

  queueActorSheetNumericFocusRestore(htmlLike = null) {
    actorSheetNumericFocusController.queueNumericFocusRestore(this, htmlLike);
  }

  getResponsiveActorSheetRoot(rootLike = null) {
    const root = rootLike?.find ? rootLike[0] : rootLike;
    const elementRoot = typeof HTMLElement !== "undefined" && root instanceof HTMLElement
      ? root
      : getSheetHTMLElement(this);
    if (!elementRoot) return null;
    const sheetRoot = elementRoot.matches?.(".bloodman-sheet")
      ? elementRoot
      : elementRoot.querySelector?.(".bloodman-sheet");
    return typeof HTMLElement !== "undefined" && sheetRoot instanceof HTMLElement ? sheetRoot : null;
  }

  getResponsiveActorSheetObserverTarget(rootLike = null) {
    const sheetRoot = this.getResponsiveActorSheetRoot(rootLike);
    if (!sheetRoot) return null;
    return sheetRoot.closest?.(".app.window-app") || sheetRoot;
  }

  resolveResponsiveActorSheetLayoutMode({
    width = 0,
    height = 0,
    activeTab = ""
  } = {}) {
    return resolveActorSheetResponsiveLayoutMode({ width, height, activeTab });
  }

  applyResponsiveActorSheetLayoutState(rootLike = null) {
    const sheetRoot = this.getResponsiveActorSheetRoot(rootLike);
    const observerTarget = this.getResponsiveActorSheetObserverTarget(rootLike);
    if (!sheetRoot || !observerTarget) return null;
    const width = Math.max(
      Number(observerTarget.clientWidth) || 0,
      Math.round(Number(observerTarget.getBoundingClientRect?.().width) || 0),
      Number(this.position?.width) || 0,
      0
    );
    const height = Math.max(
      Number(observerTarget.clientHeight) || 0,
      Math.round(Number(observerTarget.getBoundingClientRect?.().height) || 0),
      Number(this.position?.height) || 0,
      0
    );
    const activeTab = this.getActivePrimaryTabId();
    const layoutMode = this.resolveResponsiveActorSheetLayoutMode({ width, height, activeTab });
    const measureElementHeight = element => Math.round(
      Math.max(
        Number(element?.getBoundingClientRect?.().height) || 0,
        Number(element?.scrollHeight) || 0,
        Number(element?.offsetHeight) || 0
      )
    );
    const parseCssMetric = value => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const measureStackedChildrenHeight = container => {
      if (!(container instanceof HTMLElement)) return 0;
      const computed = globalThis.getComputedStyle?.(container) || null;
      let total = 0;
      total += parseCssMetric(computed?.paddingTop);
      total += parseCssMetric(computed?.paddingBottom);
      total += parseCssMetric(computed?.borderTopWidth);
      total += parseCssMetric(computed?.borderBottomWidth);
      const children = Array.from(container.children || []);
      for (const child of children) {
        if (!(child instanceof HTMLElement)) continue;
        const childComputed = globalThis.getComputedStyle?.(child) || null;
        total += Math.max(
          Number(child.scrollHeight) || 0,
          Number(child.offsetHeight) || 0,
          Math.round(Number(child.getBoundingClientRect?.().height) || 0)
        );
        total += parseCssMetric(childComputed?.marginTop);
        total += parseCssMetric(childComputed?.marginBottom);
      }
      return Math.round(total);
    };
    const activeCharacterTab = activeTab === "carac"
      ? sheetRoot.querySelector?.('.tab[data-tab="carac"].active')
      : null;
    const characteristicsCard = activeCharacterTab?.querySelector?.(".characteristics-card");
    const characterSidebar = activeCharacterTab?.querySelector?.(".sidebar");
    const characterPortraitFrame = activeCharacterTab?.querySelector?.(".portrait-frame");
    const characterResourceBadges = activeCharacterTab?.querySelector?.(".resource-badges");
    const characteristicsCardNaturalHeight = characteristicsCard instanceof HTMLElement
      ? Math.max(
        measureElementHeight(characteristicsCard),
        measureStackedChildrenHeight(characteristicsCard),
        measureElementHeight(characteristicsCard.querySelector?.(".characteristics-table")),
        measureElementHeight(characteristicsCard.querySelector?.(".card-header"))
      )
      : 0;
    const characteristicsCardHeight = characteristicsCardNaturalHeight;
    sheetRoot.dataset.bmSheetLayout = layoutMode;
    sheetRoot.dataset.bmActiveTab = activeTab;
    sheetRoot.style.setProperty("--bm-sheet-window-width", `${Math.round(width)}px`);
    sheetRoot.style.setProperty("--bm-sheet-window-height", `${Math.round(height)}px`);
    if (characteristicsCardHeight > 0) {
      sheetRoot.style.setProperty("--bm-carac-card-height", `${characteristicsCardHeight}px`);
    } else {
      sheetRoot.style.removeProperty("--bm-carac-card-height");
    }
    const syncedCharacterPanelHeightTargets = [
      characterSidebar,
      characterPortraitFrame,
      characterResourceBadges,
    ];
    if (characteristicsCardHeight > 0 && activeTab === "carac") {
      const heightValue = `${characteristicsCardHeight}px`;
      for (const target of syncedCharacterPanelHeightTargets) {
        if (!(target instanceof HTMLElement)) continue;
        target.style.setProperty("height", heightValue);
        target.style.setProperty("min-height", heightValue);
        target.style.setProperty("max-height", heightValue);
      }
    } else {
      for (const target of syncedCharacterPanelHeightTargets) {
        if (!(target instanceof HTMLElement)) continue;
        target.style.removeProperty("height");
        target.style.removeProperty("min-height");
        target.style.removeProperty("max-height");
      }
    }
    const state = { layoutMode, width, height, activeTab };
    this._responsiveActorSheetLayoutState = state;
    return state;
  }

  connectResponsiveActorSheetLayoutObserver(html) {
    this.disconnectResponsiveActorSheetLayoutObserver();
    const observerTarget = this.getResponsiveActorSheetObserverTarget(html);
    if (!observerTarget) return;
    this.applyResponsiveActorSheetLayoutState(html);
    const windowResizeHandler = () => {
      this.applyResponsiveActorSheetLayoutState(observerTarget);
    };
    this._responsiveActorSheetWindowResize = windowResizeHandler;
    globalThis?.addEventListener?.("resize", windowResizeHandler);
    if (typeof ResizeObserver !== "function") return;
    this._responsiveActorSheetLayoutObserver = new ResizeObserver(() => {
      this.applyResponsiveActorSheetLayoutState(observerTarget);
    });
    this._responsiveActorSheetLayoutObserver.observe(observerTarget);
  }

  disconnectResponsiveActorSheetLayoutObserver() {
    this._responsiveActorSheetLayoutObserver?.disconnect?.();
    this._responsiveActorSheetLayoutObserver = null;
    if (this._responsiveActorSheetWindowResize) {
      globalThis?.removeEventListener?.("resize", this._responsiveActorSheetWindowResize);
      this._responsiveActorSheetWindowResize = null;
    }
  }

  queueAutoResizeToContent(force = false) {
    this._queuedAutoResizeForce = mergeDeferredForce(this._queuedAutoResizeForce, force);
    if (this._autoResizeTaskId != null) return;
    this._autoResizeTaskId = queueUiMicrotask(() => {
      this._autoResizeTaskId = null;
      const shouldForce = Boolean(this._queuedAutoResizeForce);
      this._queuedAutoResizeForce = false;
      this.autoResizeToContent(shouldForce);
    });
  }

  queueAutoGrowTextareaRefresh(rootLike = null) {
    this._queuedAutoGrowRoot = resolveDeferredRoot(this._queuedAutoGrowRoot, rootLike);
    if (this._autoGrowRefreshTaskId != null) return;
    this._autoGrowRefreshTaskId = queueUiMicrotask(() => {
      this._autoGrowRefreshTaskId = null;
      const root = this._queuedAutoGrowRoot?.find ? this._queuedAutoGrowRoot : getSheetElementWrapper(this);
      this._queuedAutoGrowRoot = null;
      this.refreshAutoGrowTextareas(root);
    });
  }

  queueResourceGaugeRefresh(rootLike = null) {
    this._queuedResourceGaugeRoot = resolveDeferredRoot(this._queuedResourceGaugeRoot, rootLike);
    if (this._resourceGaugeRefreshTaskId != null) return;
    this._resourceGaugeRefreshTaskId = queueUiMicrotask(() => {
      this._resourceGaugeRefreshTaskId = null;
      const root = this._queuedResourceGaugeRoot?.find ? this._queuedResourceGaugeRoot : getSheetElementWrapper(this);
      this._queuedResourceGaugeRoot = null;
      this.refreshResourceVisuals(root);
    });
  }

  queueSheetRender(force = false) {
    this._queuedDeferredSheetRenderForce = mergeDeferredForce(this._queuedDeferredSheetRenderForce, force);
    if (this._deferredSheetRenderTaskId != null) return;
    this._deferredSheetRenderTaskId = queueUiMicrotask(() => {
      this._deferredSheetRenderTaskId = null;
      const shouldForce = Boolean(this._queuedDeferredSheetRenderForce);
      this._queuedDeferredSheetRenderForce = false;
      if (!this.rendered) return;
      this.render(shouldForce);
    });
  }

  async applyActorUpdate(updateData, options = {}) {
    if (!hasActorUpdatePayload(updateData, foundry.utils.flattenObject)) return false;
    // The owner of the character (or the GM) writes it. Anyone else may only look at the sheet:
    // the GM would refuse the change, so nothing is sent and nothing pretends to change.
    if (!this.canActFromSheet()) return false;
    return this.actor.update(updateData, options);
  }

  // Rolls, uses, sales and changes are made from one's own sheet only. A sheet opened only to look
  // at it (someone else's character) does nothing when clicked.
  canActFromSheet() {
    return Boolean(this.actor) && this.isEditable !== false;
  }

  applyActorSheetInteractivePermissions(htmlLike = null) {
    actorSheetPermissionController.applyInteractivePermissions(this, htmlLike);
  }

  clearActorSheetNativeEditHandlers() {
    this._actorSheetNativeEditAbortController?.abort?.();
    this._actorSheetNativeEditAbortController = null;
  }

  connectActorSheetNativeEditHandlers(htmlLike = null) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    if (!root) return;
    this.clearActorSheetNativeEditHandlers();
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    this._actorSheetNativeEditAbortController = controller;
    const listenerOptions = controller ? { capture: true, signal: controller.signal } : true;

    root.addEventListener("change", event => {
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (!input?.matches?.(CHARACTERISTIC_BASE_INPUT_SELECTOR)) return;
      if (!root.contains(input)) return;
      if (!this.canApplyCharacteristicBaseInputChange()) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      void this.updateTrustedCharacteristicBaseInput(input);
    }, listenerOptions);

    root.addEventListener("change", event => {
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (!input?.matches?.(STATE_MODIFIER_INPUT_SELECTOR)) return;
      if (!root.contains(input)) return;
      if (!canCurrentUserEditCharacteristics()) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      void this.updateStateModifierInput(input);
    }, listenerOptions);

    root.addEventListener("change", event => {
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (!input?.matches?.(VOYAGE_RESOURCE_INPUT_SELECTOR)) return;
      if (!root.contains(input)) return;
      if (!canCurrentUserEditCharacteristics()) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      void this.updateVoyageResourceInput(input, root);
    }, listenerOptions);

    root.addEventListener("change", event => {
      const control = event.target instanceof HTMLElement ? event.target : null;
      if (!control?.matches?.(ARCHETYPE_BONUS_INPUT_SELECTOR)) return;
      if (!root.contains(control)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      void this.updateArchetypeBonusInputs(control, root);
    }, listenerOptions);

    const persistGenericControl = event => {
      const control = event.target instanceof HTMLElement ? event.target : null;
      if (!control?.matches?.("input[name], textarea[name], select[name]")) return;
      if (!root.contains(control)) return;
      if (!this.shouldPersistGenericActorSheetControl(control)) return;
      void this.persistGenericActorSheetControl(control);
    };
    root.addEventListener("change", persistGenericControl, listenerOptions);
    root.addEventListener("focusout", persistGenericControl, listenerOptions);

    // Money box: the result of the calculation shows while typing; Escape puts back the amount
    // the character has and leaves the box (Foundry ignores Escape while a field has the cursor).
    const isCurrencyBox = control => control instanceof HTMLInputElement
      && control.name === CURRENCY_CURRENT_PATH
      && root.contains(control);
    root.addEventListener("input", event => {
      if (!isCurrencyBox(event.target)) return;
      this._refusedCurrencyText = null;
      this.refreshCurrencyPreview(event.target);
    }, listenerOptions);
    root.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !isCurrencyBox(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      event.target.value = formatCurrencyValue(this.getActorCurrencyCurrentValue());
      this.hideCurrencyPreview(event.target);
      event.target.blur();
    }, listenerOptions);
  }

  canApplyCharacteristicBaseInputChange() {
    if (!canCurrentUserEditCharacteristics()) return false;
    if (this.actor?.type !== PLAYER_ACTOR_TYPE && this.actor?.type !== NPC_ACTOR_TYPE) return true;
    return Boolean(this._characteristicsEditEnabled);
  }

  async updateTrustedCharacteristicBaseInput(input) {
    const path = String(input?.name || "");
    const match = path.match(/^system\.characteristics\.([^\.]+)\.base$/);
    if (!match) return false;
    const characteristicKey = match[1];
    const fallback = toFiniteNumber(this.actor?.system?.characteristics?.[characteristicKey]?.base, CHARACTERISTIC_BASE_MIN);
    // A field left empty (erased to be typed again) keeps its value instead of becoming 0, and a
    // characteristic is a whole number.
    const typed = String(input?.value ?? "").trim();
    if (!typed || !Number.isFinite(Number(typed))) {
      input.value = String(fallback);
      return false;
    }
    const wholeValue = Math.round(Number(typed));
    const nextValue = this.actor?.type === PLAYER_ACTOR_TYPE
      ? clampCharacteristicBaseForRole(game.user?.role, wholeValue, fallback)
      : wholeValue;
    input.value = String(nextValue);
    const updated = await this.applyActorUpdate({ [path]: nextValue }, {
      bloodmanAllowCharacteristicBase: true
    });
    if (updated) foundry.utils.setProperty(this.actor, path, nextValue);
    return updated;
  }

  async updateStateModifierInput(input) {
    const path = String(input?.name || "");
    if (!path.startsWith("system.modifiers.")) return false;
    const isLabel = path === "system.modifiers.label";
    const displayedValue = isLabel
      ? String(input?.value || "").trim()
      : Math.trunc(toFiniteNumber(input?.value, 0));
    const modifierKey = isLabel ? "" : path.slice("system.modifiers.".length);
    const storedValue = isLabel
      ? displayedValue
      : getManualValueFromDisplayed(this.actor?.system?.modifiers || {}, modifierKey, displayedValue);
    input.value = String(displayedValue);
    const updated = await this.applyActorUpdate({ [path]: storedValue });
    if (updated) {
      foundry.utils.setProperty(this.actor, path, storedValue);
      this.render(false);
    }
    return updated;
  }

  async resetManualCharacteristicModifiers() {
    if (!canCurrentUserEditCharacteristics()) return false;
    const updateData = buildManualModifierResetUpdateData();
    const updated = await this.applyActorUpdate(updateData);
    if (updated) {
      for (const [path, value] of Object.entries(updateData)) {
        foundry.utils.setProperty(this.actor, path, value);
      }
      this.render(false);
    }
    return updated;
  }

  async updateVoyageResourceInput(input, rootLike = null) {
    if (this.actor?.type !== PLAYER_ACTOR_TYPE) return false;
    const path = String(input?.name || "");
    if (!VOYAGE_RESOURCE_PATHS.has(path)) return false;
    const root = getHTMLElementFromHtmlLike(rootLike) || input?.closest?.("form") || getSheetHTMLElement(this);
    const currentInput = root?.querySelector?.("input[name='system.resources.voyage.current']") || null;
    const totalInput = root?.querySelector?.("input[name='system.resources.voyage.total']") || null;
    const storedVoyage = this.actor?.system?.resources?.voyage || {};
    let current = normalizeNonNegativeInteger(currentInput?.value ?? storedVoyage.current, storedVoyage.current || 0);
    let total = normalizeNonNegativeInteger(totalInput?.value ?? storedVoyage.total ?? storedVoyage.max, storedVoyage.total ?? storedVoyage.max ?? 0);

    if (path === "system.resources.voyage.current" && current > total) total = current;
    if (path === "system.resources.voyage.total" && current > total) current = total;

    if (currentInput) currentInput.value = String(current);
    if (totalInput) totalInput.value = String(total);
    const updated = await this.applyActorUpdate({
      "system.resources.voyage.current": current,
      "system.resources.voyage.total": total,
      "system.resources.voyage.max": total
    });
    if (updated) {
      foundry.utils.setProperty(this.actor, "system.resources.voyage.current", current);
      foundry.utils.setProperty(this.actor, "system.resources.voyage.total", total);
      foundry.utils.setProperty(this.actor, "system.resources.voyage.max", total);
    }
    return updated;
  }

  shouldPersistGenericActorSheetControl(control) {
    const path = String(control?.name || "").trim();
    if (!path) return false;
    if (control.disabled) return false;
    if (path === "img" || path === "prototypeToken.texture.src") return false;
    if (VITAL_RESOURCE_PATHS.has(path)) return false;
    if (VOYAGE_RESOURCE_PATHS.has(path)) return false;
    if (path === ARCHETYPE_BONUS_VALUE_PATH || path === ARCHETYPE_BONUS_CHARACTERISTIC_PATH) return false;
    if (path.startsWith("system.modifiers.")) return false;
    if (/^system\.characteristics\.[^\.]+\.base$/.test(path)) return false;
    if (!path.startsWith("system.") && path !== "name") return false;
    return true;
  }

  shouldSkipGenericActorSheetPersist(signature) {
    const normalizedSignature = String(signature || "");
    if (!normalizedSignature) return true;
    if (!(this._genericActorSheetPersistInFlight instanceof Set)) {
      this._genericActorSheetPersistInFlight = new Set();
    }
    if (this._genericActorSheetPersistInFlight.has(normalizedSignature)) return true;
    const lastPersist = this._lastGenericActorSheetPersist || null;
    const elapsed = Date.now() - Number(lastPersist?.at || 0);
    return lastPersist?.signature === normalizedSignature && elapsed >= 0 && elapsed < 500;
  }

  async persistGenericActorSheetControl(control) {
    const path = String(control?.name || "").trim();
    if (!this.shouldPersistGenericActorSheetControl(control)) return false;
    let value = getActorSheetControlUpdateValue(control);
    if (path === CURRENCY_CURRENT_PATH) {
      value = this.resolveCurrencyControlEntry(control);
      if (value === null) return false;
    }
    const signature = getActorSheetPersistSignature(path, value);
    if (this.shouldSkipGenericActorSheetPersist(signature)) return false;
    this._genericActorSheetPersistInFlight.add(signature);
    const updateData = { [path]: value };
    const shouldRenderDerivedUi = isActorSheetDerivedUiPath(path);
    const shouldRenderDocumentUpdate = shouldRenderActorSheetDocumentUpdate(path);
    try {
      const updated = await this.applyActorUpdate(updateData, {
        render: shouldRenderDocumentUpdate,
        // The sheet of the one typing is not redrawn, but the other players see the new text.
        bloodmanRefreshOtherSheets: !shouldRenderDocumentUpdate,
        bloodmanAllowAmmoUpdate: hasAmmoUpdatePayload(updateData)
      });
      if (updated) {
        this._lastGenericActorSheetPersist = { signature, at: Date.now() };
        try {
          const localValue = shouldRenderDerivedUi
            ? foundry.utils.getProperty(this.actor, path) ?? value
            : value;
          foundry.utils.setProperty(this.actor, path, localValue);
        } catch (_error) {
          // The document update is authoritative; this only keeps the open sheet responsive.
        }
        if (shouldRenderDerivedUi && this.rendered) this.queueSheetRender(false);
      }
      return updated;
    } finally {
      this._genericActorSheetPersistInFlight.delete(signature);
    }
  }

  // The money box, left or validated with Enter: the calculation typed ("100-50", "+50", "-20"...)
  // becomes the new amount, shown at once in the box. Returns the amount to save, or null when
  // there is nothing to save (same amount, empty box, or a calculation refused with a message,
  // whose text stays in the box to be corrected). Change and focusout both arrive here: once the
  // box holds the result, the second one finds nothing new, so "+50" is never added twice.
  resolveCurrencyControlEntry(control) {
    const current = this.getActorCurrencyCurrentValue();
    const entry = resolveCurrencyEntry(control?.value, current, { max: CURRENCY_CURRENT_MAX });
    this.hideCurrencyPreview(control);
    if (entry.empty) {
      control.value = formatCurrencyValue(current);
      return null;
    }
    if (!entry.ok) {
      // Enter, then leaving the box, report the same refused text: one message is enough.
      if (this._refusedCurrencyText === control.value) return null;
      this._refusedCurrencyText = control.value;
      const data = {
        current: formatCurrencyValue(current),
        value: formatSignedCurrencyValue(entry.value),
        max: formatCurrencyValue(CURRENCY_CURRENT_MAX)
      };
      const key = entry.reason === "negative"
        ? "BLOODMAN.Notifications.CurrencyEntryNegative"
        : (entry.reason === "too-big" ? "BLOODMAN.Notifications.CurrencyEntryTooBig" : "BLOODMAN.Notifications.CurrencyEntryUnreadable");
      ui.notifications?.warn(t(key, data));
      return null;
    }
    control.value = formatCurrencyValue(entry.value);
    return validateNumericEquality(entry.value, current) ? null : entry.value;
  }

  // While a calculation is typed in the money box, its result shows under it ("= 50"), in red when
  // it cannot be kept (not enough money). Nothing for a plain amount or a calculation half typed.
  refreshCurrencyPreview(control) {
    const preview = control?.parentElement?.querySelector?.("[data-currency-preview]");
    if (!preview) return;
    const focused = control.ownerDocument?.activeElement === control;
    const entry = focused
      ? resolveCurrencyEntry(control.value, this.getActorCurrencyCurrentValue(), { max: CURRENCY_CURRENT_MAX })
      : null;
    const visible = Boolean(entry?.calculation) && (entry.ok || entry.reason === "negative" || entry.reason === "too-big");
    preview.hidden = !visible;
    preview.classList.toggle("is-invalid", visible && !entry.ok);
    preview.textContent = visible ? `= ${formatSignedCurrencyValue(entry.value)}` : "";
  }

  hideCurrencyPreview(control) {
    const preview = control?.parentElement?.querySelector?.("[data-currency-preview]");
    if (!preview) return;
    preview.hidden = true;
    preview.textContent = "";
  }

  async updateArchetypeBonusInputs(changedControl, rootLike = null) {
    const changedPath = String(changedControl?.name || "");
    if (changedPath !== ARCHETYPE_BONUS_VALUE_PATH && changedPath !== ARCHETYPE_BONUS_CHARACTERISTIC_PATH) {
      return false;
    }
    const root = getHTMLElementFromHtmlLike(rootLike) || changedControl?.closest?.("form") || getSheetHTMLElement(this);
    const valueControl = root?.querySelector?.(`input[name='${ARCHETYPE_BONUS_VALUE_PATH}']`) || null;
    const keyControl = root?.querySelector?.(`select[name='${ARCHETYPE_BONUS_CHARACTERISTIC_PATH}']`) || null;
    const currentProfile = this.actor?.system?.profile || {};
    const rawValue = valueControl ? valueControl.value : currentProfile.archetypeBonusValue;
    const rawCharacteristic = keyControl ? keyControl.value : currentProfile.archetypeBonusCharacteristic;
    const normalizedValue = normalizeArchetypeBonusValue(rawValue, currentProfile.archetypeBonusValue ?? 0);
    const normalizedCharacteristic = normalizeCharacteristicKey(rawCharacteristic);
    const rawCharacteristicText = String(rawCharacteristic || "").trim();

    if (!Number.isFinite(normalizedValue)) {
      ui.notifications?.error(t("BLOODMAN.Notifications.InvalidArchetypeBonusNumber"));
      return false;
    }
    if (rawCharacteristicText && !normalizedCharacteristic) {
      ui.notifications?.error(t("BLOODMAN.Notifications.InvalidArchetypeBonusCharacteristic"));
      return false;
    }
    if (normalizedValue !== 0 && !normalizedCharacteristic) {
      ui.notifications?.error(t("BLOODMAN.Notifications.ArchetypeBonusCharacteristicRequired"));
      return false;
    }

    if (valueControl) valueControl.value = String(normalizedValue);
    if (keyControl) keyControl.value = normalizedCharacteristic;
    const updateData = {
      [ARCHETYPE_BONUS_VALUE_PATH]: normalizedValue,
      [ARCHETYPE_BONUS_CHARACTERISTIC_PATH]: normalizedCharacteristic
    };
    const updated = await this.applyActorUpdate(updateData);
    if (updated) {
      foundry.utils.setProperty(this.actor, ARCHETYPE_BONUS_VALUE_PATH, normalizedValue);
      foundry.utils.setProperty(this.actor, ARCHETYPE_BONUS_CHARACTERISTIC_PATH, normalizedCharacteristic);
      this.render(false);
    }
    return updated;
  }

  openActorImageFilePicker(fieldPath = "img") {
    if (!this.actor || !isAssistantOrHigherRole(game.user?.role)) return false;
    const field = String(fieldPath || "img").trim() || "img";
    const FilePickerClass = getFilePickerClass();
    if (typeof FilePickerClass !== "function") {
      safeWarn(t("BLOODMAN.Notifications.FilePickerUnavailable"));
      return false;
    }

    const current = String(foundry.utils.getProperty(this.actor, field) || "").trim();
    const picker = new FilePickerClass({
      type: "image",
      current,
      callback: async path => {
        const nextPath = String(path || "").trim();
        if (!nextPath || nextPath === current) return;
        await this.applyActorUpdate({ [field]: nextPath });
      }
    });
    return renderFilePickerSafely(picker, "actor-image-file-picker");
  }

  async deleteActorItem(item) {
    if (!this.canActFromSheet()) return false;
    if (!item) return false;
    const itemId = String(item.id || "").trim();
    const actorCandidates = [];
    const seenActorKeys = new Set();
    const addActorCandidate = actorDoc => {
      if (!actorDoc) return;
      const actorId = String(actorDoc.id || "").trim();
      const actorUuid = String(actorDoc.uuid || "").trim();
      const key = `${actorId}|${actorUuid}`;
      if (seenActorKeys.has(key)) return;
      seenActorKeys.add(key);
      actorCandidates.push(actorDoc);
    };
    addActorCandidate(this.actor);
    addActorCandidate(item.parent);
    addActorCandidate(item.actor);
    addActorCandidate(this.actor?.baseActor);
    const worldActorId = String(this.actor?.token?.actorId || this.actor?.id || "").trim();
    if (worldActorId) addActorCandidate(game.actors?.get(worldActorId) || null);

    const tryDeleteFromActor = async actorDoc => {
      if (!actorDoc || !itemId) return false;
      const actorItems = actorDoc.items;
      if (!actorItems?.has?.(itemId)) return false;

      if (typeof actorDoc.deleteEmbeddedDocuments === "function") {
        try {
          await actorDoc.deleteEmbeddedDocuments("Item", [itemId], { render: false });
        } catch (_error) {
          // Fallback below.
        }
      }
      if (!actorItems?.has?.(itemId)) return true;

      const embeddedItem = actorItems?.get?.(itemId);
      if (embeddedItem && typeof embeddedItem.delete === "function") {
        try {
          await embeddedItem.delete();
        } catch (_error) {
          // Socket relay fallback below.
        }
      }
      return !actorItems?.has?.(itemId);
    };

    if (this.actor?.isOwner || item.isOwner || game.user?.isGM) {
      for (const actorDoc of actorCandidates) {
        if (await tryDeleteFromActor(actorDoc)) return true;
      }

      if (typeof item.delete === "function") {
        try {
          await item.delete();
        } catch (_error) {
          // Fallback to GM relay when direct deletion fails on synthetic contexts.
        }
      }
      if (itemId && !this.actor?.items?.has(itemId)) return true;
    }
    const sent = requestDeleteActorItem(this.actor, item);
    if (!sent) safeWarn(t("BLOODMAN.Notifications.ItemDeleteRequiresGM"));
    return sent;
  }

  getItemSaleOffer(item) {
    return resolveItemSaleOffer(item, {
      resolveSalePrice: (price, salePrice) => resolveItemSalePriceState(price, salePrice).salePrice
    });
  }

  // Sells an item: its "equipped with" items stay on the character, the item leaves, its sale price
  // goes to the current wallet and the chat tells everyone. Sales of one sheet run one after the
  // other, so two quick sales both count in the wallet.
  async sellActorItem(item) {
    if (!this.canActFromSheet()) return false;
    if (!item || !this.actor) return false;
    const itemId = String(item.id || "").trim();
    if (!itemId) return false;
    if (!this._bmSellingItemIds) this._bmSellingItemIds = new Set();
    if (this._bmSellingItemIds.has(itemId)) return false;
    this._bmSellingItemIds.add(itemId);

    const sell = async () => {
      const actor = this.actor;
      if (!isActorSellModeActive(actor, isWorldSellModeOn())) {
        safeWarn(t("BLOODMAN.Sale.ModeClosed"));
        return false;
      }
      const soldItem = actor.items?.get(itemId) || null;
      if (!soldItem) return false;
      const offer = this.getItemSaleOffer(soldItem);
      if (!offer.sellable) return false;
      if (!offer.available) {
        safeWarn(t("BLOODMAN.Sale.NoPrice", { item: soldItem.name }));
        return false;
      }
      const itemName = String(soldItem.name || "").trim() || t("BLOODMAN.Common.Name");
      const itemImg = String(soldItem.img || "").trim();

      const childUpdates = buildSoldItemChildUpdates(soldItem, actor.items, resolveItemLinkState);
      if (childUpdates.length) await applyActorItemLinkUpdates(actor, childUpdates);
      this.getSheetMotion().noteSold(itemId);
      const deleted = await this.deleteActorItem(soldItem);
      if (!deleted) return false;

      const wallet = resolveWalletAfterSale(this.getActorCurrencyCurrentValue(), offer.amount, CURRENCY_CURRENT_MAX);
      await this.applyActorUpdate({ "system.equipment.monnaiesActuel": wallet.value });
      if (wallet.capped) safeWarn(t("BLOODMAN.Sale.WalletFull"));

      try {
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor }),
          content: buildItemSaleChatContent({
            actorName: String(actor.name || "").trim() || t("BLOODMAN.Common.Name"),
            itemName,
            itemImg,
            amountLabel: offer.label,
            walletLabel: formatCurrencyValue(wallet.value),
            translate: (key, data) => t(key, data)
          })
        });
      } catch (error) {
        bmLog.warn("[bloodman] sale: chat message failed", { actorId: actor.id, itemId, error });
      }
      return true;
    };

    const task = (this._bmSaleQueue || Promise.resolve()).catch(() => false).then(sell);
    this._bmSaleQueue = task;
    try {
      return await task;
    } catch (error) {
      bmLog.warn("[bloodman] sale failed", { actorId: this.actor?.id, itemId, error });
      return false;
    } finally {
      this._bmSellingItemIds.delete(itemId);
      this.render(false);
    }
  }

  getSingleUseItemState(item) {
    const enabled = toBooleanFlag(item?.system?.singleUseEnabled, false);
    const remaining = normalizeSingleUseCountValue(item?.system?.singleUseCount, {
      enabled,
      fallbackEnabled: 1
    });
    return { enabled, remaining };
  }

  rememberXpProgressAnimation(characteristicKey, previousCount, nextCount) {
    const key = String(characteristicKey || "").trim();
    const fromCount = Math.max(0, Math.min(3, Math.floor(Number(previousCount) || 0)));
    const toCount = Math.max(0, Math.min(3, Math.floor(Number(nextCount) || 0)));
    if (!key || toCount <= fromCount) return;
    const now = Date.now();
    this._xpProgressAnimationState = {
      key,
      fromCount,
      toCount,
      expiresAt: now + XP_PROGRESS_ANIMATION_MS + 180
    };
  }

  getXpProgressAnimationState(characteristicKey, currentCount) {
    const key = String(characteristicKey || "").trim();
    const animation = this._xpProgressAnimationState || null;
    const normalizedCount = Math.max(0, Math.min(3, Math.floor(Number(currentCount) || 0)));
    if (!animation || animation.key !== key || animation.toCount !== normalizedCount || Date.now() > animation.expiresAt) {
      if (animation?.key === key) this._xpProgressAnimationState = null;
      return { animate: false, startPercent: getXpProgressPercent(normalizedCount) };
    }
    this._xpProgressAnimationState = null;
    return {
      animate: true,
      startPercent: getXpProgressPercent(animation.fromCount)
    };
  }

  animateXpProgressRow(row, previousCount, nextCount) {
    if (typeof HTMLElement === "undefined" || !(row instanceof HTMLElement)) return;
    const fromCount = Math.max(0, Math.min(3, Math.floor(Number(previousCount) || 0)));
    const toCount = Math.max(0, Math.min(3, Math.floor(Number(nextCount) || 0)));
    for (let count = 0; count <= 3; count += 1) row.classList.remove(`xp-count-${count}`);
    row.classList.remove("xp-progress-animate");
    row.style.setProperty("--bm-xp-progress-start", getXpProgressPercent(fromCount));
    void row.offsetWidth;
    row.classList.add(`xp-count-${toCount}`);
    if (toCount <= fromCount) return;
    row.classList.add("xp-progress-animate");
    setTimeout(() => row.classList.remove("xp-progress-animate"), XP_PROGRESS_ANIMATION_MS + 120);
  }

  async updateSingleUseItemCount(item, nextCount) {
    if (!item) return false;
    const normalizedNext = normalizeSingleUseCountValue(nextCount, {
      enabled: true,
      fallbackEnabled: 1
    });
    const updateData = { [ITEM_SINGLE_USE_COUNT_PATH]: normalizedNext };
    const parentActor = item.parent || item.actor || this.actor || null;

    try {
      if (item?.isOwner || parentActor?.isOwner || game.user?.isGM) {
        await item.update(updateData);
        return true;
      }
    } catch (_error) {
      // Fallbacks below.
    }

    if (item?.id && parentActor?.isOwner && typeof parentActor.updateEmbeddedDocuments === "function") {
      try {
        await parentActor.updateEmbeddedDocuments("Item", [{ _id: item.id, ...updateData }]);
        return true;
      } catch (_error) {
        // Warning below.
      }
    }

    safeWarn(tl(
      "BLOODMAN.Notifications.ItemSingleUseCounterUpdateFailed",
      "Mise a jour impossible du compteur d'usage unique."
    ));
    return false;
  }

  async consumeSingleUseItem(item) {
    const state = this.getSingleUseItemState(item);
    if (!state.enabled) return { enabled: false, consumed: false, exhausted: false, remaining: state.remaining };

    const nextRemaining = Math.max(0, state.remaining - 1);
    if (nextRemaining <= 0) {
      const deleted = await this.deleteActorItem(item);
      return {
        enabled: true,
        consumed: deleted,
        exhausted: deleted,
        remaining: 0
      };
    }

    const updated = await this.updateSingleUseItemCount(item, nextRemaining);
    return {
      enabled: true,
      consumed: updated,
      exhausted: false,
      remaining: updated ? nextRemaining : state.remaining
    };
  }

  getItemFromListElement(li) {
    if (!li || !this.actor?.items) return null;
    const rawId = String(li.dataset?.itemId || li.getAttribute?.("data-item-id") || "").trim();
    if (rawId) {
      const byId = this.actor.items.get(rawId);
      if (byId) return byId;
    }
    const rawType = String(li.dataset?.itemType || li.getAttribute?.("data-item-type") || "").trim().toLowerCase();
    const nameText = String(li.querySelector?.(".item-name")?.textContent || "").trim();
    if (!nameText) return null;
    let firstCandidate = null;
    for (const item of this.actor.items) {
      if (!item) continue;
      if (rawType && String(item.type || "").trim().toLowerCase() !== rawType) continue;
      if (String(item.name || "").trim() !== nameText) continue;
      if (!firstCandidate) firstCandidate = item;
      if (rawId && String(item.id || "") === rawId) return item;
    }
    return firstCandidate;
  }

  getItemListColumnCountFromElement(element) {
    return actorItemDndController.getItemListColumnCountFromElement(this, element);
  }

  getItemListDropTargetFromEvent(eventLike) {
    return actorItemDndController.getItemListDropTargetFromEvent(this, eventLike);
  }

  shouldSkipItemListContainerDelegate(eventLike) {
    return actorItemDndController.shouldSkipItemListContainerDelegate(this, eventLike);
  }

  getItemListReorderScopeFromElement(element) {
    return actorItemDndController.getItemListReorderScopeFromElement(this, element);
  }

  getItemListAcceptedTypesFromElement(element) {
    return actorItemDndController.getItemListAcceptedTypesFromElement(this, element);
  }

  normalizeCarryColumn(value) {
    return actorItemDndController.normalizeCarryColumn(value);
  }

  isCarryColumnAllowedForItemType(column, itemType, options = {}) {
    return actorItemDndController.isCarryColumnAllowedForItemType(this, column, itemType, options);
  }

  getItemListCarryColumnFromElement(element) {
    return actorItemDndController.getItemListCarryColumnFromElement(this, element);
  }

  getItemListColumnCapacityFromElement(element) {
    return actorItemDndController.getItemListColumnCapacityFromElement(this, element);
  }

  getCarryColumnCapacity(column, options = {}) {
    return actorItemDndController.getCarryColumnCapacity(this, column, options);
  }

  getExplicitItemCarryColumn(item) {
    if (!item) return "";
    const flaggedValue = item?.getFlag?.(SYSTEM_ID, CARRY_COLUMN_FLAG_KEY);
    const column = this.normalizeCarryColumn(flaggedValue);
    return CARRY_LEGACY_OBJECT_COLUMNS.has(column) ? CARRY_COLUMN_OBJECTS_ONE : column;
  }

  getItemCarryColumn(item, options = {}) {
    if (!item) return "";
    const explicitColumn = this.getExplicitItemCarryColumn(item);
    if (
      explicitColumn
      && this.isCarryColumnAllowedForItemType(explicitColumn, item?.type)
    ) {
      return explicitColumn;
    }

    const fallbackById = options?.fallbackById && typeof options.fallbackById === "object"
      ? options.fallbackById
      : null;
    const itemId = String(item.id || "").trim();
    if (fallbackById && itemId && typeof fallbackById[itemId] === "string") {
      const fallbackColumn = this.normalizeCarryColumn(fallbackById[itemId]);
      if (fallbackColumn) return fallbackColumn;
    }

    const itemType = String(item?.type || "").trim().toLowerCase();
    if (itemType === "arme" || itemType === "protection") return CARRY_COLUMN_EQUIPMENT;
    if (itemType === "objet" || itemType === "ration" || itemType === "soin") return CARRY_COLUMN_OBJECTS_ONE;
    return CARRY_COLUMN_EQUIPMENT;
  }

  isCarryColumnSupportedItemType(itemType) {
    const normalizedType = String(itemType || "").trim().toLowerCase();
    return CARRIED_ITEM_TYPES.has(normalizedType);
  }

  async setItemCarryColumn(item, column, options = {}) {
    if (!item || !this.isCarryColumnSupportedItemType(item.type)) return false;
    const nextColumn = this.normalizeCarryColumn(column);
    if (!nextColumn) return false;
    if (!this.isCarryColumnAllowedForItemType(nextColumn, item.type)) return false;

    const itemId = String(item.id || "").trim();
    if (!itemId) return false;
    const currentColumn = this.getItemCarryColumn(item);
    if (currentColumn === nextColumn) return true;
    const targetCapacity = this.getCarryColumnCapacity(nextColumn);
    if (Number.isFinite(targetCapacity) && targetCapacity > 0) {
      const state = this.getCarriedColumnState();
      const currentTargetItems = (state.columns[nextColumn] || [])
        .filter(entry => String(entry?.id || "").trim() !== itemId);
      const targetSlots = sumCarriedItemInventorySlots(currentTargetItems) + getCarriedItemInventorySlots(item);
      if (targetSlots > targetCapacity) return false;
    }

    const carryFlagPath = `flags.${SYSTEM_ID}.${CARRY_COLUMN_FLAG_KEY}`;
    const payload = {
      _id: itemId,
      [carryFlagPath]: nextColumn
    };

    if (item.isOwner || this.actor?.isOwner || game.user?.isGM) {
      try {
        await item.update({ [carryFlagPath]: nextColumn });
        return true;
      } catch (_error) {
        // Falls through to embedded update fallback.
      }
    }

    if (this.actor?.isOwner || game.user?.isGM) {
      try {
        await this.actor.updateEmbeddedDocuments("Item", [payload]);
        return true;
      } catch (_error) {
        // Falls through to warning below when fallback update is not permitted.
      }
    }

    safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
    return false;
  }

  getCarriedColumnState(options = {}) {
    const sourceItems = Array.isArray(options?.items)
      ? options.items
      : (this.actor?.items || []).filter(item => CARRIED_ITEM_TYPES.has(String(item?.type || "").trim().toLowerCase()));

    const compareCarriedItemsForDisplay = (left, right) => {
      const leftSort = toFiniteNumber(left?.sort, 0);
      const rightSort = toFiniteNumber(right?.sort, 0);
      if (leftSort !== rightSort) return leftSort - rightSort;
      return String(left?.id || "").localeCompare(String(right?.id || ""));
    };
    const carriedItems = sourceItems
      .filter(item => {
        if (!item || !CARRIED_ITEM_TYPES.has(String(item.type || "").trim().toLowerCase())) return false;
        return !isActorItemLinkedChild(item, this.actor);
      })
      .sort(compareCarriedItemsForDisplay);

    const columns = {
      [CARRY_COLUMN_EQUIPMENT]: [],
      [CARRY_COLUMN_OBJECTS_ONE]: [],
      [CARRY_COLUMN_OBJECTS_TWO]: [],
      [CARRY_COLUMN_OBJECTS_THREE]: []
    };
    const columnUsage = {
      [CARRY_COLUMN_EQUIPMENT]: 0,
      [CARRY_COLUMN_OBJECTS_ONE]: 0,
      [CARRY_COLUMN_OBJECTS_TWO]: 0,
      [CARRY_COLUMN_OBJECTS_THREE]: 0
    };
    const byId = {};
    const deferredItems = [];
    const placeInColumn = (item, requestedColumn) => {
      const itemId = String(item?.id || "").trim();
      if (!itemId) return false;
      const column = this.normalizeCarryColumn(requestedColumn) || CARRY_COLUMN_EQUIPMENT;
      const itemType = String(item?.type || "").trim().toLowerCase();
      if (!this.isCarryColumnAllowedForItemType(column, itemType)) return false;
      const capacity = this.getCarryColumnCapacity(column);
      const itemSlots = getCarriedItemInventorySlots(item);
      if (Number.isFinite(capacity) && (columnUsage[column] + itemSlots) > capacity) return false;
      columns[column].push(item);
      columnUsage[column] += itemSlots;
      byId[itemId] = column;
      return true;
    };

    for (const item of carriedItems) {
      const explicitColumn = this.getExplicitItemCarryColumn(item);
      if (!explicitColumn) {
        deferredItems.push(item);
        continue;
      }
      if (!this.isCarryColumnAllowedForItemType(explicitColumn, item?.type)) {
        deferredItems.push(item);
        continue;
      }
      if (!placeInColumn(item, explicitColumn)) deferredItems.push(item);
    }

    for (const item of deferredItems) {
      const itemType = String(item?.type || "").trim().toLowerCase();

      if (itemType === "arme" || itemType === "protection") {
        placeInColumn(item, CARRY_COLUMN_EQUIPMENT);
        continue;
      }

      const orderedObjectColumns = [...CARRY_OBJECT_COLUMNS].sort((left, right) => columnUsage[left] - columnUsage[right]);
      let placed = false;
      for (const column of orderedObjectColumns) {
        if (placeInColumn(item, column)) {
          placed = true;
          break;
        }
      }
      if (placed) continue;
      placeInColumn(item, CARRY_COLUMN_EQUIPMENT);
    }

    // The items with a column of their own are placed first, the others after: inside a column the
    // rows must still follow the order chosen by the player. Without this, a row already moved from
    // another column always stayed above the others, whatever the drag and drop.
    for (const column of Object.values(columns)) column.sort(compareCarriedItemsForDisplay);

    return {
      columns,
      byId
    };
  }

  getDropResultItemIds(dropResult) {
    const asArray = Array.isArray(dropResult)
      ? dropResult
      : (dropResult ? [dropResult] : []);
    return asArray
      .map(entry => String(entry?.id || entry?._id || "").trim())
      .filter(Boolean);
  }

  buildEquipmentStateItemPayload(item) {
    if (!item) return null;
    const itemData = item?.toObject?.() || {};
    const itemType = String(item.type || itemData.type || "").trim().toLowerCase();
    const itemSystem = itemData?.system && typeof itemData.system === "object"
      ? itemData.system
      : {};
    return {
      id: String(item.id || itemData._id || "").trim(),
      type: itemType || "objet",
      nom: String(item.name || itemData.name || "").trim(),
      description: String(itemSystem.note || itemSystem.notes || "").trim(),
      "caractéristiques": itemSystem,
      PP: Math.max(0, Math.floor(toFiniteNumber(itemSystem.pp, 0)))
    };
  }

  buildEquipmentStatePayload(options = {}) {
    const state = this.getCarriedColumnState(options);
    const equipementItems = (state.columns[CARRY_COLUMN_EQUIPMENT] || [])
      .map(item => this.buildEquipmentStateItemPayload(item))
      .filter(Boolean);
    const objectsColumnOne = (state.columns[CARRY_COLUMN_OBJECTS_ONE] || [])
      .map(item => this.buildEquipmentStateItemPayload(item))
      .filter(Boolean);
    const objectsColumnTwo = (state.columns[CARRY_COLUMN_OBJECTS_TWO] || [])
      .map(item => this.buildEquipmentStateItemPayload(item))
      .filter(Boolean);
    const objectsColumnThree = (state.columns[CARRY_COLUMN_OBJECTS_THREE] || [])
      .map(item => this.buildEquipmentStateItemPayload(item))
      .filter(Boolean);

    const ammoState = normalizeAmmoState(
      foundry.utils.mergeObject(buildDefaultAmmo(), this.actor?.system?.ammo || {}, { inplace: false }),
      {
        fallback: buildDefaultAmmo(),
        capacity: getActorAmmoCapacityLimit(this.actor)
      }
    );
    equipementItems.unshift({
      id: "ammo",
      type: "munition",
      nom: String(ammoState.type || "Munitions"),
      description: "",
      "caractéristiques": {
        type: String(ammoState.type || ""),
        stock: Math.max(0, Math.floor(toFiniteNumber(ammoState.stock, 0)))
      },
      PP: 0
    });

    return {
      colonnes: {
        equipement: equipementItems,
        objets: [
          objectsColumnOne,
          objectsColumnTwo,
          objectsColumnThree
        ]
      }
    };
  }

  buildCarryDropErrorResult(reason) {
    return {
      status: "error",
      reason: String(reason || "").trim() || CARRY_COLUMN_FULL_REASON
    };
  }

  buildCarryDropSuccessResult(options = {}) {
    return {
      status: "success",
      updated_state: this.buildEquipmentStatePayload(options)
    };
  }

  normalizeItemReorderPayload(payloadLike) {
    return actorItemDndController.normalizeItemReorderPayload(this, payloadLike);
  }

  buildItemReorderPayloadFromDocumentDragData(dataLike) {
    return actorItemDndController.buildItemReorderPayloadFromDocumentDragData(this, dataLike);
  }

  isItemReorderPayloadForCurrentActor(payloadLike) {
    return actorItemDndController.isItemReorderPayloadForCurrentActor(this, payloadLike);
  }

  getActiveItemReorderPayloadFromDom() {
    return actorItemDndController.getActiveItemReorderPayloadFromDom(this);
  }

  getGlobalItemReorderPayload() {
    return actorItemDndController.getGlobalItemReorderPayload(this);
  }

  getItemReorderPayloadFromEvent(eventLike) {
    return actorItemDndController.getItemReorderPayloadFromEvent(this, eventLike);
  }

  buildFoundryItemDragPayload(item) {
    return actorItemDndController.buildFoundryItemDragPayload(this, item);
  }

  setDragTransferData(dataTransfer, mimeType, payload) {
    return actorItemDndController.setDragTransferData(this, dataTransfer, mimeType, payload);
  }

  getExternalItemDragTypeFromData(data) {
    return actorItemDndController.getExternalItemDragTypeFromData(this, data);
  }

  getItemDropInFlightKeys() {
    return actorItemDndController.getItemDropInFlightKeys(this);
  }

  buildExternalItemDropKey(data, list = null) {
    return actorItemDndController.buildExternalItemDropKey(this, data, list);
  }

  clearItemReorderVisualState(rootLike = null) {
    return actorItemDndController.clearItemReorderVisualState(this, rootLike);
  }

  getItemReorderSortBefore(eventLike, targetLi, columns = 1) {
    return actorItemDndController.getItemReorderSortBefore(this, eventLike, targetLi, columns);
  }

  buildItemReorderUpdates(sourceItem, targetItem, options = {}) {
    return actorItemDndController.buildItemReorderUpdates(this, sourceItem, targetItem, options);
  }

  async applyActorItemOrderUpdates(updates = []) {
    return actorItemDndController.applyActorItemOrderUpdates(this, updates);
  }

  shouldManuallyRenderAfterUpdate() {
    return actorItemDndController.shouldManuallyRenderAfterUpdate(this);
  }

  async handleCarryColumnDrop({
    eventLike,
    nativeEvent,
    sourceItem,
    list,
    targetColumn
  } = {}) {
    return actorItemDndController.handleCarryColumnDrop(this, {
      eventLike,
      nativeEvent,
      sourceItem,
      list,
      targetColumn
    });
  }

  onItemReorderDragStart(eventLike) {
    return actorItemDndController.onItemReorderDragStart(this, eventLike);
  }

  onItemReorderDragOver(eventLike) {
    return actorItemDndController.onItemReorderDragOver(this, eventLike);
  }

  onExternalItemListDragOver(eventLike, payloadOverride = null) {
    return actorItemDndController.onExternalItemListDragOver(this, eventLike, payloadOverride);
  }

  onItemReorderDragEnd() {
    return actorItemDndController.onItemReorderDragEnd(this);
  }

  onItemReorderDragLeave(eventLike) {
    return actorItemDndController.onItemReorderDragLeave(this, eventLike);
  }

  async onExternalItemListDrop(eventLike) {
    const startedAt = startPerfTimer();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    let data = getDragEventData(nativeEvent);
    const payload = this.getItemReorderPayloadFromEvent(eventLike);
    if ((!data || String(data?.type || "").trim().toLowerCase() !== "item") && payload) {
      data = {
        type: "Item",
        uuid: payload.actorUuid && payload.itemId ? `${payload.actorUuid}.Item.${payload.itemId}` : "",
        id: payload.itemId,
        itemId: payload.itemId,
        itemType: payload.itemType,
        actorId: payload.actorId,
        actorUuid: payload.actorUuid
      };
    }
    const dataType = String(data?.type || "").trim().toLowerCase();
    if (dataType !== "item") return null;
    stopHandledDropEvent(eventLike);

    const list = this.getItemListDropTargetFromEvent(eventLike);
    if (!(list instanceof HTMLElement)) return null;
    const dropKey = this.buildExternalItemDropKey(data, list);
    const inFlightKeys = this.getItemDropInFlightKeys();
    if (inFlightKeys.has(dropKey)) return null;
    inFlightKeys.add(dropKey);

    try {
      const carryColumn = this.getItemListCarryColumnFromElement(list);
      const acceptedTypes = this.getItemListAcceptedTypesFromElement(list);
      const droppedItem = await this.resolveDroppedItemDocument(data);
      const droppedType = String(droppedItem?.type || "").trim().toLowerCase();
      const equiperAvecParent = this.getEquiperAvecParentItemFromDropEvent(eventLike);
      if (equiperAvecParent) {
        const parentLink = resolveItemLinkState(equiperAvecParent);
        if (parentLink.equiperAvecEnabled) {
          return this.onEquiperAvecDrop(eventLike);
        }
      }
      if (acceptedTypes && droppedType && !acceptedTypes.has(droppedType)) {
        this.clearItemReorderVisualState();
        return this.buildCarryDropErrorResult("type non autorise");
      }
      const beforeIds = new Set((this.actor?.items || [])
        .map(item => String(item?.id || "").trim())
        .filter(Boolean));
      const dropped = await this._onDropItem(eventLike, data);
      if (!dropped) {
        this.clearItemReorderVisualState();
        return null;
      }

      const createdIds = this.getDropResultItemIds(dropped);
      const candidateIds = createdIds.length
        ? createdIds
        : (this.actor?.items || [])
          .map(item => String(item?.id || "").trim())
          .filter(itemId => itemId && !beforeIds.has(itemId));
      let movedAny = false;
      for (const itemId of candidateIds) {
        const item = this.actor?.items?.get(itemId) || null;
        if (!item) continue;
        const type = String(item.type || "").trim().toLowerCase();
        if (acceptedTypes && !acceptedTypes.has(type)) continue;
        if (carryColumn && CARRIED_ITEM_TYPES.has(type)) {
          const moved = await this.setItemCarryColumn(item, carryColumn);
          movedAny = movedAny || moved;
        }
      }
      this.clearItemReorderVisualState();
      if (movedAny && this.shouldManuallyRenderAfterUpdate()) this.render(false);
      logSheetPerformance("actor-sheet.drop.external", {
        actorId: this.actor?.id || "",
        dropKey,
        movedAny,
        itemCount: candidateIds.length,
        durationMs: Number(endPerfTimer(startedAt).toFixed(2))
      });
      return dropped;
    } finally {
      this.clearRememberedEquiperAvecDropTarget();
      inFlightKeys.delete(dropKey);
    }
  }

  async onItemReorderDrop(eventLike) {
    const startedAt = startPerfTimer();
    const nativeEvent = eventLike?.originalEvent || eventLike;
    if (this.getEquiperAvecDropContainerFromEvent(eventLike)) {
      return this.onEquiperAvecDrop(eventLike);
    }
    const payload = this.getItemReorderPayloadFromEvent(eventLike);
    if (!payload) return this.onExternalItemListDrop(eventLike);
    if (!this.isItemReorderPayloadForCurrentActor(payload)) return this.onExternalItemListDrop(eventLike);
    stopHandledDropEvent(eventLike);
    if (this._itemReorderPayloadClearTimer) {
      clearTimeout(this._itemReorderPayloadClearTimer);
      this._itemReorderPayloadClearTimer = null;
    }

    try {
      const sourceItem = this.actor?.items?.get(payload.itemId) || null;
      if (!sourceItem) return this.onExternalItemListDrop(eventLike);

      const list = this.getItemListDropTargetFromEvent(eventLike);
      if (!(list instanceof HTMLElement)) return this.buildCarryDropErrorResult("operation invalide");
      const carryColumn = this.getItemListCarryColumnFromElement(list);
      if (carryColumn) {
        return this.handleCarryColumnDrop({
          eventLike,
          nativeEvent,
          sourceItem,
          list,
          targetColumn: carryColumn
        });
      }
      return actorItemDndController.handleTypedListDrop(this, {
        eventLike,
        nativeEvent,
        sourceItem,
        list
      });
    } finally {
      logSheetPerformance("actor-sheet.drop.reorder", {
        actorId: this.actor?.id || "",
        durationMs: Number(endPerfTimer(startedAt).toFixed(2))
      });
      this._activeItemReorderPayload = null;
    }
  }

  getEquiperAvecDropContainerFromEvent(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const currentTarget = eventLike?.currentTarget instanceof HTMLElement
      ? eventLike.currentTarget
      : null;
    if (currentTarget?.matches?.("[data-equiper-avec-drop='true']")) return currentTarget;
    const candidates = this.getDropEventElementCandidates(eventLike);
    for (const candidate of candidates) {
      const container = candidate?.closest?.("[data-equiper-avec-drop='true']");
      if (container instanceof HTMLElement) return container;
    }
    return null;
  }

  getEquiperAvecParentItemFromContainer(container) {
    if (!(container instanceof HTMLElement)) return null;
    const parentItemId = String(container.dataset?.parentItemId || "").trim();
    if (!parentItemId) return null;
    return this.actor?.items?.get(parentItemId) || null;
  }

  getDropEventElementCandidates(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const candidates = [];
    const addCandidate = candidate => {
      if (candidate instanceof HTMLElement && !candidates.includes(candidate)) candidates.push(candidate);
    };
    addCandidate(eventLike?.currentTarget);
    addCandidate(nativeEvent?.target);
    if (typeof nativeEvent?.composedPath === "function") {
      for (const entry of nativeEvent.composedPath()) addCandidate(entry);
    }
    const clientX = Number(nativeEvent?.clientX);
    const clientY = Number(nativeEvent?.clientY);
    if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
      addCandidate(globalThis.document?.elementFromPoint?.(clientX, clientY));
    }
    return candidates;
  }

  getEquiperAvecParentItemFromDropEvent(eventLike, { allowItemRow = false } = {}) {
    const container = this.getEquiperAvecDropContainerFromEvent(eventLike);
    const containerParent = this.getEquiperAvecParentItemFromContainer(container);
    if (containerParent) return containerParent;
    if (!allowItemRow) return null;

    for (const candidate of this.getDropEventElementCandidates(eventLike)) {
      const row = candidate?.closest?.("li.item[data-item-id]");
      const parentItem = this.getItemFromListElement(row);
      if (!parentItem) continue;
      const parentLink = resolveItemLinkState(parentItem);
      if (parentLink.equiperAvecEnabled) return parentItem;
    }
    const rowFromPoint = this.getEquiperAvecParentItemFromDropCoordinates(eventLike);
    if (rowFromPoint) return rowFromPoint;
    return null;
  }

  getEquiperAvecParentItemFromDropCoordinates(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const clientX = Number(nativeEvent?.clientX);
    const clientY = Number(nativeEvent?.clientY);
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;

    const list = this.getItemListDropTargetFromEvent(eventLike);
    if (!(list instanceof HTMLElement)) return null;
    const listRect = list.getBoundingClientRect?.();
    if (!listRect || clientX < listRect.left || clientX > listRect.right) return null;

    let nearest = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const row of list.querySelectorAll?.("li.item[data-item-id]") || []) {
      if (!(row instanceof HTMLElement)) continue;
      const rect = row.getBoundingClientRect?.();
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) continue;
      const parentItem = this.getItemFromListElement(row);
      if (!parentItem) continue;
      const parentLink = resolveItemLinkState(parentItem);
      if (!parentLink.equiperAvecEnabled) continue;

      const insideRow = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      if (insideRow) return parentItem;

      const rowCenterY = rect.top + (rect.height / 2);
      const verticalDistance = Math.abs(clientY - rowCenterY);
      if (verticalDistance < nearestDistance) {
        nearest = parentItem;
        nearestDistance = verticalDistance;
      }
    }
    return nearestDistance <= 18 ? nearest : null;
  }

  rememberEquiperAvecDropTargetFromEvent(eventLike) {
    const parentItem = this.getEquiperAvecParentItemFromDropEvent(eventLike);
    if (!parentItem) return null;
    return this.rememberEquiperAvecDropTarget(parentItem);
  }

  rememberEquiperAvecDropTarget(parentItem) {
    if (!parentItem) return null;
    this._equiperAvecDropTarget = {
      actorId: String(this.actor?.id || ""),
      itemId: String(parentItem.id || ""),
      at: Date.now()
    };
    return parentItem;
  }

  getRememberedEquiperAvecDropTarget() {
    const remembered = this._equiperAvecDropTarget || null;
    if (!remembered) return null;
    if (Date.now() - Number(remembered.at || 0) > 3000) {
      this.clearRememberedEquiperAvecDropTarget();
      return null;
    }
    if (String(remembered.actorId || "") !== String(this.actor?.id || "")) return null;
    const parentItem = this.actor?.items?.get(String(remembered.itemId || "")) || null;
    if (!parentItem) return null;
    const parentLink = resolveItemLinkState(parentItem);
    return parentLink.equiperAvecEnabled ? parentItem : null;
  }

  clearRememberedEquiperAvecDropTarget() {
    this._equiperAvecDropTarget = null;
  }

  highlightEquiperAvecDropTarget(parentItem) {
    const parentId = String(parentItem?.id || "").trim();
    if (!parentId) return;
    const root = getSheetHTMLElement(this);
    const escapedParentId = typeof globalThis.CSS?.escape === "function"
      ? globalThis.CSS.escape(parentId)
      : parentId.replace(/["\\]/g, "\\$&");
    const selector = `[data-equiper-avec-drop='true'][data-parent-item-id='${escapedParentId}']`;
    root?.querySelector?.(selector)?.classList?.add?.("is-drop-target");
  }

  getEquiperAvecParentFromListForDroppedItem(list, droppedItem, eventLike = null) {
    if (!(list instanceof HTMLElement) || !droppedItem) return null;
    const candidates = [];
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const clientY = Number(nativeEvent?.clientY);
    for (const row of list.querySelectorAll?.("li.item[data-item-id]") || []) {
      if (!(row instanceof HTMLElement)) continue;
      const parentItem = this.getItemFromListElement(row);
      if (!parentItem) continue;
      const parentLink = resolveItemLinkState(parentItem);
      if (!parentLink.equiperAvecEnabled) continue;
      if (!this.isEquiperAvecTypeCompatible(parentItem, droppedItem, this.getDefaultEquiperAvecAcceptedTypes())) continue;
      const rect = row.getBoundingClientRect?.();
      const centerY = rect && Number.isFinite(rect.top) && Number.isFinite(rect.height)
        ? rect.top + (rect.height / 2)
        : 0;
      const distance = Number.isFinite(clientY) ? Math.abs(clientY - centerY) : candidates.length;
      candidates.push({ parentItem, distance });
    }
    candidates.sort((left, right) => left.distance - right.distance);
    return candidates[0]?.parentItem || null;
  }

  async resolveEquiperAvecParentForDrop(eventLike, data = null) {
    if (this._equiperAvecDropInProgress) return null;
    const droppedItem = await this.resolveDroppedItemDocument(data);
    if (!droppedItem) return null;

    return this.getEquiperAvecParentItemFromDropEvent(eventLike);
  }

  getEquiperAvecAcceptedTypes(container) {
    if (!(container instanceof HTMLElement)) return null;
    const raw = String(container.dataset?.acceptedTypes || "").trim().toLowerCase();
    if (!raw) return null;
    return new Set(raw.split(",").map(entry => entry.trim()).filter(Boolean));
  }

  getDefaultEquiperAvecAcceptedTypes() {
    return ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPE_SET;
  }

  getLinkedChildItemFromEvent(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const trigger = eventLike?.currentTarget || nativeEvent?.target || null;
    const row = trigger?.closest?.("[data-linked-child-item-id]") || null;
    const itemId = String(row?.dataset?.linkedChildItemId || "").trim();
    if (!itemId) return null;
    return this.actor?.items?.get(itemId) || null;
  }

  getRerollItemIdFromEvent(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const trigger = eventLike?.currentTarget || nativeEvent?.target || null;
    const explicitItemId = String(trigger?.dataset?.itemId || "").trim();
    if (explicitItemId) return explicitItemId;
    const li = trigger?.closest?.(".item") || null;
    return String(li?.dataset?.itemId || "").trim();
  }

  resolveRerollSourceForItemId(itemId) {
    return resolveItemRerollSourceState({
      itemId,
      actorItems: this.actor?.items,
      simpleAttackItemId: SIMPLE_ATTACK_REROLL_ID,
      simpleAttackName: getSimpleAttackRerollLabel(),
      resolveItemType: item => getItemRuntimeType(item) || String(item?.type || "").trim().toLowerCase()
    });
  }

  async resolveDroppedItemDocument(data) {
    return resolveDroppedItemFromDropDataCached(data);
  }

  isEquiperAvecTypeCompatible(parentItem, childItem, acceptedTypes = null) {
    return isActorItemLinkTypeCompatible(parentItem, childItem, acceptedTypes);
  }

  async applyItemLinkUpdates(updates = []) {
    return applyActorItemLinkUpdates(this.actor, updates);
  }

  async linkChildItemToParent(parentItem, childItem, options = {}) {
    return linkActorChildItemToParent(this.actor, parentItem, childItem, options);
  }

  async unlinkChildItemFromParent(parentItem, childItem) {
    return unlinkActorChildItemFromParent(this.actor, parentItem, childItem);
  }

  isLinkedChildItem(item) {
    return isActorItemLinkedChild(item, this.actor);
  }

  // An item "equipped with" another, dragged to a list: the updates that take it out (none when it
  // is in no other item). Given a column, it goes into that column too.
  getLinkedChildDetachUpdates(item, { carryColumn = "" } = {}) {
    if (!this.actor || !item) return [];
    const parentItem = getActorItemById(this.actor, getLinkedParentItemId(item, this.actor));
    if (!parentItem) return [];
    const updates = buildActorChildUnlinkUpdates(parentItem, item);
    const column = this.normalizeCarryColumn(carryColumn);
    const childId = String(item.id || "").trim();
    if (column && childId) {
      let childUpdate = updates.find(update => update._id === childId);
      if (!childUpdate) updates.push(childUpdate = { _id: childId });
      childUpdate[`flags.${SYSTEM_ID}.${CARRY_COLUMN_FLAG_KEY}`] = column;
    }
    return updates;
  }

  onEquiperAvecDragOver(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const container = this.getEquiperAvecDropContainerFromEvent(eventLike);
    if (!container) return;
    const parentItem = this.getEquiperAvecParentItemFromContainer(container);
    if (!parentItem) return;
    const parentLink = resolveItemLinkState(parentItem);
    if (!parentLink.equiperAvecEnabled) return;

    if (typeof eventLike?.preventDefault === "function") eventLike.preventDefault();
    else nativeEvent?.preventDefault?.();
    if (nativeEvent?.dataTransfer) nativeEvent.dataTransfer.dropEffect = "move";
    container.classList.add("is-drop-target");
  }

  onEquiperAvecDragLeave(eventLike) {
    const nativeEvent = eventLike?.originalEvent || eventLike;
    const container = this.getEquiperAvecDropContainerFromEvent(eventLike);
    if (!container) return;
    const relatedTarget = nativeEvent?.relatedTarget;
    if (relatedTarget instanceof HTMLElement && container.contains(relatedTarget)) return;
    container.classList.remove("is-drop-target");
  }

  async onEquiperAvecDrop(eventLike) {
    const container = this.getEquiperAvecDropContainerFromEvent(eventLike);
    const parentItem = this.getEquiperAvecParentItemFromDropEvent(eventLike);
    if (!container || !parentItem) {
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }

    const nativeEvent = eventLike?.originalEvent || eventLike;
    stopHandledDropEvent(eventLike);
    container?.classList?.remove("is-drop-target");

    if (!parentItem) {
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }
    const parentLink = resolveItemLinkState(parentItem);
    if (!parentLink.equiperAvecEnabled) {
      safeWarn(tl("BLOODMAN.Notifications.ItemLinkParentDisabled", "Activez d'abord Equiper avec sur l'objet parent."));
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }
    const acceptedTypes = this.getEquiperAvecAcceptedTypes(container) || this.getDefaultEquiperAvecAcceptedTypes();

    const reorderPayload = this.getItemReorderPayloadFromEvent(eventLike);
    if (reorderPayload && this.isItemReorderPayloadForCurrentActor(reorderPayload)) {
      const sourceItem = this.actor?.items?.get(String(reorderPayload.itemId || "").trim()) || null;
      if (!sourceItem) {
        this.clearRememberedEquiperAvecDropTarget();
        return false;
      }
      // Already inside this item (dropped back where it was): it stays in its place.
      if (getLinkedParentItemId(sourceItem, this.actor) === String(parentItem.id || "")) {
        this.clearRememberedEquiperAvecDropTarget();
        actorItemDndController.clearItemReorderVisualState(this);
        return true;
      }
      const linked = await this.linkChildItemToParent(parentItem, sourceItem, { acceptedTypes });
      if (linked) this.queueSheetRender(false);
      this.clearRememberedEquiperAvecDropTarget();
      return linked;
    }

    const data = getDragEventData(nativeEvent);
    if (!data) {
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }
    const dataType = String(data?.type || "").trim().toLowerCase();
    if (dataType !== "item") {
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }
    const droppedItem = await this.resolveDroppedItemDocument(data);
    const sourceOriginalType = String(droppedItem?.type || "").trim().toLowerCase();
    const sourceActor = resolveDroppedItemSourceActorFromDrop(droppedItem);
    if (isSameActor(sourceActor, this.actor)) {
      const linked = await this.linkChildItemToParent(parentItem, droppedItem, {
        acceptedTypes,
        sourceOriginalType
      });
      if (linked) this.queueSheetRender(false);
      this.clearRememberedEquiperAvecDropTarget();
      return linked;
    }
    if (!this.isEquiperAvecTypeCompatible(parentItem, droppedItem, acceptedTypes)) {
      safeWarn(tl("BLOODMAN.Notifications.ItemLinkTypeIncompatible", "Type incompatible avec Equiper avec."));
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }

    const permissionState = await this.resolveDropPermissionState(data);
    if (!permissionState.allowed) {
      const notificationKey = resolveDropPermissionNotificationKey(permissionState);
      ui.notifications?.warn(t(notificationKey));
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }

    const shouldPromptPurchase = !sourceActor;
    let previousCurrency = null;
    let deductedBeforeDrop = false;
    let createItemOptions = {
      bloodmanPreserveOriginalType: true,
      [VOYAGE_XP_SKIP_CREATE_OPTION]: true
    };
    if (shouldPromptPurchase) {
      const purchase = await this.resolveDropPurchaseSummary(data);
      const preview = await this.buildDropDecisionPreview(data, purchase);
      if (!preview) {
        this.clearRememberedEquiperAvecDropTarget();
        return false;
      }
      const selectedAction = await this.promptDropDecision(preview);
      if (isDropDecisionClosed(selectedAction)) {
        this.clearRememberedEquiperAvecDropTarget();
        return false;
      }

      const shouldBuy = isDropDecisionBuy(selectedAction);
      if (shouldBuy) {
        previousCurrency = this.getActorCurrencyCurrentValue();
        const purchaseState = resolveDropPurchaseState({
          purchase,
          currentCurrency: previousCurrency
        });
        if (purchaseState.reason === "invalid-price") {
          ui.notifications?.warn(t("BLOODMAN.Notifications.InvalidPurchasePrice"));
          this.clearRememberedEquiperAvecDropTarget();
          return false;
        }
        if (purchaseState.reason === "insufficient-funds") {
          ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughCurrency", {
            cost: formatCurrencyValue(purchaseState.totalCost),
            current: formatCurrencyValue(purchaseState.currentCurrency)
          }));
          this.clearRememberedEquiperAvecDropTarget();
          return false;
        }
        if (purchaseState.shouldDeduct) {
          await this.applyActorUpdate({ "system.equipment.monnaiesActuel": purchaseState.nextCurrency });
          deductedBeforeDrop = true;
        }
        createItemOptions = {
          bloodmanPreserveOriginalType: true
        };
      }
    }

    const beforeIds = new Set((this.actor?.items || []).map(item => String(item?.id || "").trim()).filter(Boolean));
    this._equiperAvecDropInProgress = true;
    let dropped = null;
    try {
      dropped = await this.withDropItemCreateOptions(
        createItemOptions,
        () => this.callBaseOnDropItem(eventLike, data)
      );
      if (!dropped && deductedBeforeDrop && previousCurrency != null) {
        await this.applyActorUpdate({ "system.equipment.monnaiesActuel": previousCurrency });
      }
    } catch (error) {
      if (deductedBeforeDrop && previousCurrency != null) {
        await this.applyActorUpdate({ "system.equipment.monnaiesActuel": previousCurrency });
      }
      throw error;
    } finally {
      this._equiperAvecDropInProgress = false;
    }
    if (!dropped) {
      this.clearRememberedEquiperAvecDropTarget();
      return false;
    }

    const createdIds = this.getDropResultItemIds(dropped);
    const candidateIds = createdIds.length
      ? createdIds
      : (this.actor?.items || [])
        .map(item => String(item?.id || "").trim())
        .filter(itemId => itemId && !beforeIds.has(itemId));
    let linkedAny = false;
    for (const candidateId of candidateIds) {
      const createdItem = this.actor?.items?.get(candidateId) || null;
      if (!createdItem) continue;
      const linked = await this.linkChildItemToParent(parentItem, createdItem, {
        acceptedTypes,
        sourceOriginalType,
        notify: !linkedAny
      });
      linkedAny = linkedAny || linked;
    }
    if (linkedAny) this.queueSheetRender(false);
    this.clearRememberedEquiperAvecDropTarget();
    return linkedAny;
  }

  async _updateObject(_event, formData) {
    this.captureActorSheetNumericFocus(_event);
    const allowCharacteristicBase = canCurrentUserEditCharacteristics() && Boolean(this._characteristicsEditEnabled);
    const allowVitalResourceUpdate = eventTargetsSelector(_event, VITAL_RESOURCE_INPUT_SELECTOR)
      && VITAL_RESOURCE_PATH_LIST.some(path => hasUpdatePath(formData, path));
    const allowVoyageResourceUpdate = eventTargetsSelector(_event, VOYAGE_RESOURCE_INPUT_SELECTOR)
      && VOYAGE_RESOURCE_PATH_LIST.some(path => hasUpdatePath(formData, path));
    const allowAmmoUpdate = hasAmmoUpdatePayload(formData);
    if (!allowVitalResourceUpdate) stripUpdatePaths(formData, VITAL_RESOURCE_PATH_LIST);
    if (!allowVoyageResourceUpdate) stripUpdatePaths(formData, VOYAGE_RESOURCE_PATH_LIST);
    if (this.actor?.isOwner || game.user?.isGM) {
      return this.actor.update(formData, {
        bloodmanAllowCharacteristicBase: allowCharacteristicBase,
        bloodmanAllowVitalResourceUpdate: allowVitalResourceUpdate,
        bloodmanAllowAmmoUpdate: allowAmmoUpdate
      });
    }

    const sanitized = sanitizeActorUpdateForRole(formData, game.user?.role, {
      actor: this.actor,
      allowCharacteristicBase,
      allowVitalResourceUpdate,
      allowAmmoUpdate,
      enforceCharacteristicBaseRange: this.actor?.type === "personnage"
    });
    if (!hasActorUpdatePayload(sanitized, foundry.utils.flattenObject)) return;
    await this.applyActorUpdate(sanitized, {
      bloodmanAllowCharacteristicBase: allowCharacteristicBase,
      bloodmanAllowVitalResourceUpdate: allowVitalResourceUpdate,
      bloodmanAllowAmmoUpdate: allowAmmoUpdate
    });
  }

  prepareBloodmanActorSheetData(data, _options = {}) {
    const canToggleCharacteristicsEdit = canCurrentUserEditCharacteristics();
    const canEditTokenImage = isAssistantOrHigherRole(game.user?.role);
    const canManageAmmoLines = Boolean(this.actor?.isOwner || isAssistantOrHigherRole(game.user?.role));
    const canEditAmmoType = canManageAmmoLines;
    const canEditAmmoStock = canManageAmmoLines;
    const ammoStockDecreaseOnly = canEditAmmoStock && !isAssistantOrHigherRole(game.user?.role);
    const characteristicBaseHasBounds = data.actor.type === "personnage"
      && isCharacteristicBaseRangeRestrictedRole(game.user?.role);
    const canEditRestrictedFields = canToggleCharacteristicsEdit;
    const canEditXpChecks = canToggleCharacteristicsEdit;
    const canOpenItemSheets = canCurrentUserOpenItemSheets();
    const canResetMoveGauge = Boolean(game.user?.isGM);
    const moveResetLabel = tl("BLOODMAN.Resources.MoveResetAction", "Recharger PM");
    if (!canToggleCharacteristicsEdit) this._characteristicsEditEnabled = false;
    const characteristicsEditEnabled = canToggleCharacteristicsEdit && Boolean(this._characteristicsEditEnabled);
    const storedModifiers = foundry.utils.mergeObject(buildDefaultModifiers(), data.actor.system.modifiers || {}, {
      inplace: false
    });
    const modifiers = getEffectiveModifierTotals(storedModifiers);
    const statePresetData = buildStatePresetDisplayData(modifiers.label);
    const isPlayerActor = data.actor.type === "personnage";
    const isNpcActor = data.actor.type === "personnage-non-joueur";
    const profileBonusValue = normalizeArchetypeBonusValue(data.actor.system?.profile?.archetypeBonusValue, 0);
    const profileBonusCharacteristic = normalizeCharacteristicKey(data.actor.system?.profile?.archetypeBonusCharacteristic);
    const rerollKey = this._lastCharacteristicRollKey || "";
    const characteristicRerollActive = isPlayerActor
      ? Boolean(rerollKey)
      : this.isRerollWindowActive(this._lastCharacteristicRollAt);
    const itemRerollState = this.getItemRerollState();
    const itemRerollWindowActive = isPlayerActor
      ? Boolean(itemRerollState?.itemId)
      : this.isRerollWindowActive(itemRerollState?.at);
    const itemRerollContext = itemRerollState?.damage || null;
    const itemRerollKind = String(itemRerollContext?.kind || "item-damage");
    const itemRerollType = String(itemRerollContext?.itemType || "").toLowerCase();
    const itemRerollAllowed = itemRerollKind === "item-damage" && isDamageRerollItemType(itemRerollType);
    const itemRerollActive = Boolean(itemRerollState?.itemId) && itemRerollWindowActive && itemRerollAllowed;
    const activeRerollKey = characteristicRerollActive ? rerollKey : "";
    const lastItemRerollId = itemRerollActive ? (itemRerollState?.itemId || "") : "";
    const chaosValue = getChaosValue();
    const hasChaosForReroll = isNpcActor && game.user.isGM && chaosValue > 0;
    const canUseCharacteristicReroll = (isPlayerActor || hasChaosForReroll) && characteristicRerollActive;
    const canUseItemReroll = (isPlayerActor || hasChaosForReroll) && itemRerollActive;
    const shouldShowItemReroll = itemId => {
      if (!canUseItemReroll) return false;
      return itemId === lastItemRerollId;
    };
    const showSimpleAttackReroll = shouldShowItemReroll(SIMPLE_ATTACK_REROLL_ID);
    const hasPortraitImage = !isMissingTokenImage(String(data.actor?.img || "").trim());

    const visibleActorItems = getVisibleActorItems(this.actor);
    const itemBonuses = getItemBonusTotals(this.actor, { items: visibleActorItems });
    const itemBonusSources = getItemBonusSources(this.actor, { items: visibleActorItems });
    const characteristics = CHARACTERISTICS.map(c => {
      const label = t(c.labelKey) || c.key;
      const base = Number(data.actor.system.characteristics?.[c.key]?.base || 0);
      const xp = Array.isArray(data.actor.system.characteristics?.[c.key]?.xp)
        ? data.actor.system.characteristics[c.key].xp
        : [false, false, false];
      const xpCount = getXpProgressCount(xp);
      const xpProgressAnimation = this.getXpProgressAnimationState(c.key, xpCount);
      const flat = Number(modifiers.all || 0) + Number(modifiers[c.key] || 0);
      const itemBonus = Number(itemBonuses[c.key] || 0);
      const profileBonus = profileBonusCharacteristic === c.key && Number.isFinite(profileBonusValue)
        ? profileBonusValue
        : 0;
      const totalBonus = itemBonus + profileBonus;
      const modifierTotal = flat + totalBonus;
      const effective = base + flat + totalBonus;
      const xpReady = xp.every(Boolean);
      // Tooltip of the value: where it comes from (base, states, items, archetype).
      const signed = value => (value > 0 ? `+${value}` : `−${Math.abs(value)}`);
      const breakdownParts = [`${t("BLOODMAN.Sheet.Breakdown.Base")} ${base}`];
      if (flat) breakdownParts.push(`${t("BLOODMAN.Sheet.Breakdown.States")} ${signed(flat)}`);
      // Each item is named with its own bonus ("Titanium skeleton −2"); an item without a name
      // keeps the word "items".
      const bonusSources = itemBonusSources[c.key] || [];
      for (const source of bonusSources) {
        breakdownParts.push(`${source.name || t("BLOODMAN.Sheet.Breakdown.Items")} ${signed(source.value)}`);
      }
      if (itemBonus && !bonusSources.length) breakdownParts.push(`${t("BLOODMAN.Sheet.Breakdown.Items")} ${signed(itemBonus)}`);
      if (profileBonus) breakdownParts.push(`${t("BLOODMAN.Sheet.Breakdown.Archetype")} ${signed(profileBonus)}`);
      const breakdown = `${label} — ${breakdownParts.join(" · ")}${breakdownParts.length > 1 ? ` = ${effective}` : ""}`;
      const showReroll = canUseCharacteristicReroll && activeRerollKey === c.key;
      const showRerollClear = isPlayerActor && showReroll;
      return {
        key: c.key,
        label,
        icon: c.icon,
        base,
        effective,
        itemBonus: totalBonus,
        modifierTotal,
        breakdown,
        xp,
        xpCount,
        xpProgressAnimate: xpProgressAnimation.animate,
        xpProgressStart: xpProgressAnimation.startPercent,
        xpReady,
        showReroll,
        showRerollClear
      };
    });
    const totalPoints = characteristics.reduce((sum, c) => sum + Number(c.base || 0), 0);
    const sheetCharacteristics = [
      ...SHEET_CHARACTERISTIC_ORDER.map(key => characteristics.find(c => c.key === key)).filter(Boolean),
      ...characteristics.filter(c => !SHEET_CHARACTERISTIC_ORDER.includes(c.key))
    ];

    const getResourceCharacteristic = key => {
      const base = Number(data.actor.system.characteristics?.[key]?.base || 0);
      const itemBonus = Number(itemBonuses[key] || 0);
      const profileBonus = profileBonusCharacteristic === key && Number.isFinite(profileBonusValue)
        ? profileBonusValue
        : 0;
      return base + itemBonus + profileBonus;
    };
    const phy = getResourceCharacteristic("PHY");
    const esp = getResourceCharacteristic("ESP");
    const startedCombat = getStartedActiveCombat();
    const moveGaugeActive = isActorInStartedActiveCombat(this.actor, startedCombat);
    const moveGauge = normalizeActorMoveGauge(this.actor, { itemBonuses, initializeWhenMissing: true });
    const moveValue = moveGaugeActive ? moveGauge.value : moveGauge.max;
    const moveMax = moveGauge.max;
    const pvBase = getDerivedPvMax(this.actor, phy);

    const resources = foundry.utils.mergeObject(
      buildDefaultResources({ includeVoyage: isPlayerActor }),
      data.actor.system.resources || {},
      {
        inplace: false
      }
    );
    resources.pv.max = Math.max(0, toFiniteNumber(resources.pv.max, pvBase));
    resources.pp.max = Math.max(0, toFiniteNumber(resources.pp.max, Math.round(esp / 5)));
    resources.pv.current = Math.max(0, Math.min(toFiniteNumber(resources.pv.current, 0), resources.pv.max));
    resources.pp.current = Math.max(0, Math.min(toFiniteNumber(resources.pp.current, 0), resources.pp.max));
    resources.move.max = moveMax;
    resources.move.value = moveValue;
    if (isPlayerActor) {
      const voyageTotal = normalizeNonNegativeInteger(resources.voyage?.total ?? resources.voyage?.max, 0);
      const voyageCurrent = Math.min(
        normalizeNonNegativeInteger(resources.voyage?.current, 0),
        voyageTotal
      );
      resources.voyage = {
        current: voyageCurrent,
        total: voyageTotal,
        max: voyageTotal
      };
    } else if (resources.voyage != null) {
      delete resources.voyage;
    }
    applyResourceGaugeState(resources.pv);
    applyResourceGaugeState(resources.pp);

    const moveChar = characteristics.find(c => c.key === "MOU");
    if (moveChar) {
      moveChar.moveValue = moveValue;
      moveChar.moveMax = moveMax;
      moveChar.showMoveValue = true;
    }

    const profile = foundry.utils.mergeObject(buildDefaultProfile(), data.actor.system.profile || {}, {
      inplace: false
    });
    profile.archetypeBonusValue = Number.isFinite(profileBonusValue) ? profileBonusValue : 0;
    profile.archetypeBonusCharacteristic = profileBonusCharacteristic;
    const archetypeCharacteristicOptions = CHARACTERISTICS.map(characteristic => ({
      key: characteristic.key,
      label: t(characteristic.labelKey) || characteristic.key,
      selected: profileBonusCharacteristic === characteristic.key
    }));
    const equipment = foundry.utils.mergeObject(buildDefaultEquipment(), data.actor.system.equipment || {}, {
      inplace: false
    });
    equipment.monnaies = String(equipment.monnaies ?? "").trim();
    equipment.monnaiesActuel = normalizeCurrencyCurrentValue(equipment.monnaiesActuel, 0).value;
    equipment.carriedItemsMax = Math.max(0, Math.floor(toFiniteNumber(equipment.carriedItemsMax, CARRIED_ITEM_LIMIT_DEFAULT)));
    const carriedItemsLimit = getActorCarriedItemsLimit({ system: { equipment } });
    const {
      ammoPool,
      ammoActiveIndex,
      ammo
    } = getActorAmmoPoolState(this.actor);
    // The active stock just reached 0: the warning shows for a few minutes.
    const ammoStockKey = `${getAmmoAlertKey(this.actor)}:${ammoActiveIndex}`;
    const activeStock = Math.max(0, Math.floor(toFiniteNumber(ammoPool[ammoActiveIndex]?.stock, 0)));
    const previousActiveStock = ammoActiveStocks.get(ammoStockKey);
    ammoActiveStocks.set(ammoStockKey, activeStock);
    if (Number.isFinite(previousActiveStock) && previousActiveStock > 0 && activeStock <= 0) {
      markAmmoEmptyAlert(this.actor, { render: false });
    }
    const ammoAlertActive = isAmmoEmptyAlertActive(this.actor);
    const ammoLines = ammoPool.map((line, index) => {
      const stock = Math.max(0, Math.floor(toFiniteNumber(line?.stock, 0)));
      const isActive = index === ammoActiveIndex;
      return {
        index,
        type: String(line?.type || ""),
        stock,
        isActive,
        showEmptyState: isActive && stock <= 0 && ammoAlertActive,
        stockInputMax: ammoStockDecreaseOnly ? stock : null
      };
    });
    const canRemoveAmmoLine = canManageAmmoLines && ammoLines.length > 1;
    const transportNpcs = buildTransportNpcDisplayData(this.actor);

    // Lists follow the order saved by drag and drop (item sort), not the creation order.
    const itemBuckets = buildTypedItemBuckets([...visibleActorItems].sort(compareActorItemsBySort));

    const powerUseState = this.getPowerUseState();
    const childDisplayOptions = {
      powerUseState,
      isPlayerActor,
      shouldShowItemReroll,
      ammo
    };
    // Every row gets its buttons from the same rule, whatever the type of the item.
    const buildListRow = (item, rowOptions = {}) => {
      const dataItem = buildItemDisplayData(item);
      dataItem.act = buildItemRowActionData(item, { ...childDisplayOptions, ...rowOptions });
      Object.assign(dataItem, buildEquiperAvecDisplayData(this.actor, item, childDisplayOptions));
      return dataItem;
    };
    const aptitudes = itemBuckets.aptitude.map(item => buildListRow(item));
    const pouvoirs = itemBuckets.pouvoir.map(item => buildListRow(item));
    // Every item of the actor keeps its activation (USE), also one "equipped with" another item.
    // Only the activations of items that left the actor are forgotten.
    const actorItemIds = new Set(
      [...(this.actor?.items || [])]
        .map(item => String(item.id || item._id || "").trim())
        .filter(Boolean)
    );
    for (const key of [...powerUseState]) {
      if (!actorItemIds.has(key)) powerUseState.delete(key);
    }

    const npcRole = data.actor.system.npcRole || "";

    const sortItemsBySortKey = (left, right) => {
      const leftSort = toFiniteNumber(left?.sort, 0);
      const rightSort = toFiniteNumber(right?.sort, 0);
      if (leftSort !== rightSort) return leftSort - rightSort;
      return String(left?.id || "").localeCompare(String(right?.id || ""));
    };
    const carriedItems = visibleActorItems
      .filter(item => CARRIED_ITEM_TYPES.has(String(item?.type || "").trim().toLowerCase()))
      .sort(sortItemsBySortKey);
    const carriedColumnState = this.getCarriedColumnState({ items: carriedItems });
    const buildCarryDisplayItem = item => {
      const displayItem = item.toObject();
      displayItem._id = displayItem._id ?? item.id;
      displayItem.type = String(item.type || displayItem.type || "").trim().toLowerCase();
      displayItem.displayNoteHtml = formatMultilineTextToHtml(
        resolveVisibleItemNote(displayItem)
      );
      const markValue = String(displayItem.system?.mark || "").trim();
      const noteSmallValue = String(displayItem.system?.noteSmall || "").trim();
      const markIsPa = /^PA\b/i.test(markValue);
      const noteSmallIsPa = /^PA\b/i.test(noteSmallValue);
      displayItem.carryMarkClass = `item-chip item-mark${markIsPa ? " bm-btn-pa" : ""}`;
      displayItem.carryNoteSmallClass = `item-chip item-meta${noteSmallIsPa ? " bm-btn-pa" : ""}`;
      displayItem.act = buildItemRowActionData(item, childDisplayOptions);

      Object.assign(displayItem, buildEquiperAvecDisplayData(this.actor, item, childDisplayOptions));
      return displayItem;
    };
    const equipmentItems = carriedColumnState.columns[CARRY_COLUMN_EQUIPMENT] || [];
    const weaponTypeDistance = t("BLOODMAN.Equipment.WeaponType.Distance");
    const weaponTypeMelee = t("BLOODMAN.Equipment.WeaponType.Melee");
    const weapons = equipmentItems
      .filter(item => String(item?.type || "").trim().toLowerCase() === "arme")
      .map(item => {
        const weapon = item.toObject();
        weapon._id = weapon._id ?? item.id;
        weapon.displayNoteHtml = formatMultilineTextToHtml(
          resolveVisibleItemNote(weapon)
        );
        weapon.act = buildItemRowActionData(item, childDisplayOptions);
        Object.assign(weapon, buildEquiperAvecDisplayData(this.actor, item, childDisplayOptions));
        return weapon;
      });
    const protections = equipmentItems
      .filter(item => String(item?.type || "").trim().toLowerCase() === "protection")
      .map(item => {
        const protection = item.toObject();
        protection._id = protection._id ?? item.id;
        protection.displayNoteHtml = formatMultilineTextToHtml(
          resolveVisibleItemNote(protection)
        );
        protection.act = buildItemRowActionData(item, { ...childDisplayOptions, hidePa: true });
        Object.assign(protection, buildEquiperAvecDisplayData(this.actor, item, childDisplayOptions));
        return protection;
      });
    const objectItems = (carriedColumnState.columns[CARRY_COLUMN_OBJECTS_ONE] || []).map(buildCarryDisplayItem);
    // Sell mode (player sheets, opened by the GM from the Bloodman panel): a SELL button with the
    // sale price on every sellable item of the equipment tab, items "equipped with" another one included.
    const sellModeActive = isActorSellModeActive(this.actor, isWorldSellModeOn());
    if (sellModeActive) {
      const attachSaleOffer = row => {
        const rowId = String(row?._id || row?.id || "").trim();
        const itemDoc = this.actor?.items?.get(rowId) || row;
        const offer = this.getItemSaleOffer(itemDoc);
        row.saleOffer = { ...offer, show: offer.sellable };
        for (const child of row.equiperAvecChildren || []) attachSaleOffer(child);
      };
      for (const row of [...weapons, ...protections, ...objectItems]) attachSaleOffer(row);
    }
    const carriedItemsCount = sumCarriedItemInventorySlots(
      carriedItems.filter(item => isCarriedItemCountedForCarry(item, this.actor))
    );

    return {
      ...data,
      canToggleCharacteristicsEdit,
      characteristicBaseHasBounds,
      characteristicBaseMin: CHARACTERISTIC_BASE_MIN,
      characteristicBaseMax: CHARACTERISTIC_BASE_MAX,
      canEditRestrictedFields,
      canEditXpChecks,
      canEditTokenImage,
      canManageAmmoLines,
      canEditAmmoType,
      canEditAmmoStock,
      ammoStockDecreaseOnly,
      canRemoveAmmoLine,
      canOpenItemSheets,
      canResetMoveGauge,
      moveResetLabel,
      simpleAttackRerollId: SIMPLE_ATTACK_REROLL_ID,
      showSimpleAttackReroll,
      characteristicsEditEnabled,
      characteristics,
      sheetCharacteristics,
      isPlayerSheet: isPlayerActor,
      isNpcSheet: isNpcActor,
      totalPoints,
      modifiers,
      canEditStatePresets: canEditRestrictedFields,
      statePresetPsychic: statePresetData.psychic,
      statePresetBody: statePresetData.body,
      hasPortraitImage,
      resources,
      profile,
      archetypeCharacteristicOptions,
      npcRole,
      npcRoleSbire: npcRole === "sbire",
      npcRoleSbireFort: npcRole === "sbire-fort",
      npcRoleBossSeul: npcRole === "boss-seul",
      equipment,
      canEditCarriedItemsLimit: Boolean(game.user?.isGM && isCarriedItemLimitedActorType(this.actor?.type)),
      showSharedChestButton: Boolean(isPlayerActor && this.isEditable !== false),
      carriedItemsCount,
      carriedItemsLimit,
      weapons,
      protections,
      objectItems,
      sellModeActive,
      aptitudes,
      pouvoirs,
      itemLinkAcceptedTypes: ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPES,
      ammo,
      ammoLines,
      ammoActiveIndex,
      transportNpcs
    };
  }

  getAutoResizeKey() {
    const root = getSheetElementWrapper(this);
    const activeTab = String(
      root?.find?.(".sheet-body .tab.active")?.first?.()?.data?.("tab")
      || root?.find?.(".sheet-tabs .item.active")?.first?.()?.data?.("tab")
      || ""
    ).trim();
    const actorItems = this.actor?.items;
    const itemCounts = getActorItemCounts(actorItems);
    const transportCount = Number(getTransportNpcRefs(this.actor).length || 0);
    return resolveActorSheetAutoResizeKey({
      activeTab,
      itemCounts,
      transportCount
    });
  }

  resizeAutoGrowTextarea(textarea) {
    if (!textarea || String(textarea.tagName || "").toUpperCase() !== "TEXTAREA") return;
    textarea.style.height = "auto";
    const computedStyle = window.getComputedStyle ? window.getComputedStyle(textarea) : null;
    const layout = resolveTextareaAutoGrowState({
      style: computedStyle,
      rows: textarea.getAttribute("rows"),
      minRows: textarea.dataset?.autogrowMinRows,
      maxRows: textarea.dataset?.autogrowMaxRows,
      scrollHeight: textarea.scrollHeight
    });
    textarea.style.height = `${layout.nextHeight}px`;
    textarea.style.overflowY = layout.overflowY;
  }

  // Sizes every auto-growing text area in three passes (free them all, measure them all, then
  // write them all) so the browser lays the sheet out once instead of once per text area.
  // Text areas of hidden tabs are left alone: they are sized when their tab opens.
  // Long item notes keep the normal row height; a small arrow unfolds them. Only visible notes are
  // measured (hidden tab, folded sheet): this runs again when a tab opens or the sheet unfolds.
  // The unfolded notes stay unfolded across renders while the sheet is open.
  refreshItemNoteToggles(htmlLike = null) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    if (!root) return;
    const expanded = this._bmExpandedNotes || (this._bmExpandedNotes = new Set());
    for (const note of root.querySelectorAll(".bm-item-row .bm-item-description")) {
      if (!note.getClientRects().length) continue;
      const host = note.parentElement;
      if (!host) continue;
      const key = String(
        note.closest("[data-linked-child-item-id]")?.dataset.linkedChildItemId
        || note.closest("li[data-item-id]")?.dataset.itemId
        || ""
      );
      const isExpanded = Boolean(key) && expanded.has(key);
      note.classList.toggle("is-expanded", isExpanded);
      const overflows = isExpanded || note.scrollHeight > note.clientHeight + 1;
      note.classList.toggle("is-collapsible", overflows);
      let toggle = host.querySelector(":scope > .bm-note-toggle");
      if (!overflows) {
        toggle?.remove();
        continue;
      }
      if (!toggle) {
        toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "bm-note-toggle";
        toggle.innerHTML = '<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
        toggle.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          if (!key) return;
          if (expanded.has(key)) expanded.delete(key);
          else expanded.add(key);
          this.refreshItemNoteToggles(root);
        });
        host.append(toggle);
      }
      const label = t(isExpanded ? "BLOODMAN.Sheet.NoteCollapse" : "BLOODMAN.Sheet.NoteExpand");
      toggle.classList.toggle("is-expanded", isExpanded);
      toggle.setAttribute("aria-expanded", String(isExpanded));
      toggle.setAttribute("aria-label", label);
      toggle.dataset.tooltip = label;
    }
  }

  refreshAutoGrowTextareas(htmlLike = null) {
    const root = htmlLike?.find ? htmlLike : getSheetElementWrapper(this);
    if (!root?.length) return;
    this.refreshItemNoteToggles(root);
    const fields = root.find("textarea[data-autogrow='true']").toArray()
      .filter(textarea => textarea?.getClientRects?.().length > 0);
    if (!fields.length) return;
    for (const textarea of fields) textarea.style.height = "auto";
    const layouts = fields.map(textarea => resolveTextareaAutoGrowState({
      style: window.getComputedStyle ? window.getComputedStyle(textarea) : null,
      rows: textarea.getAttribute("rows"),
      minRows: textarea.dataset?.autogrowMinRows,
      maxRows: textarea.dataset?.autogrowMaxRows,
      scrollHeight: textarea.scrollHeight
    }));
    fields.forEach((textarea, index) => {
      textarea.style.height = `${layouts[index].nextHeight}px`;
      textarea.style.overflowY = layouts[index].overflowY;
    });
  }

  autoResizeToContent(force = false) {
    if (this._minimized) return;
    const root = getSheetElementWrapper(this);
    if (!root?.length) return;
    const app = root.closest(".window-app");
    if (!app?.length) return;
    const responsiveState = this.applyResponsiveActorSheetLayoutState(root);
    const resizeKey = this.getAutoResizeKey();
    if (!force && resizeKey && resizeKey === this._lastAutoResizeKey) return;
    if (responsiveState?.layoutMode && responsiveState.layoutMode !== "wide") {
      if (resizeKey) this._lastAutoResizeKey = resizeKey;
      return;
    }
    const formEl = root.get(0);
    if (!formEl) return;
    const headerEl = app.find(".window-header").get(0);
    const previousInlineHeight = formEl.style.height;
    formEl.style.height = "auto";
    const formNaturalHeight = Math.ceil(
      Math.max(
        Number(formEl.scrollHeight) || 0,
        Number(formEl.offsetHeight) || 0,
        Number(formEl.getBoundingClientRect?.().height) || 0
      )
    );
    formEl.style.height = previousInlineHeight;
    if (formNaturalHeight <= 0) return;
    const headerHeight = Math.ceil(
      Number(headerEl?.getBoundingClientRect?.().height)
      || Number(app.find(".window-header").outerHeight(true))
      || 0
    );
    const targetHeight = resolveSheetWindowTargetHeight({
      configuredMinHeight: this.options?.height ?? this.options?.position?.height,
      formNaturalHeight,
      headerHeight
    });
    const currentHeight = Math.ceil(Number(this.position?.height) || Number(app.outerHeight()) || 0);
    if (Math.abs(targetHeight - currentHeight) < 2) {
      if (resizeKey) this._lastAutoResizeKey = resizeKey;
      return;
    }
    this.setPosition({ height: targetHeight });
    if (resizeKey) this._lastAutoResizeKey = resizeKey;
  }

  activateBloodmanActorListeners(html) {
    html.find(".bm-sheet-fold").off("click.bmFold").on("click.bmFold", ev => {
      ev.preventDefault();
      this.toggleSheetFold();
    });
    html.find(".bm-tabs .item").off("click.bmFold").on("click.bmFold", () => {
      if (this.isSheetFolded()) this.toggleSheetFold();
    });
    const basicPlayer = isBasicPlayerRole(game.user?.role);
    const activatePrimaryTab = (tabId, { animate = false } = {}) => {
      const tab = String(tabId || this._bloodmanActivePrimaryTab || "equipement").trim() || "equipement";
      const changed = tab !== this._bloodmanActivePrimaryTab;
      this._bloodmanActivePrimaryTab = tab;
      html.find(".sheet-tabs .item").removeClass("active");
      html.find(`.sheet-tabs .item[data-tab='${tab}']`).addClass("active");
      html.find(".sheet-body .tab").removeClass("active");
      html.find(`.sheet-body .tab[data-tab='${tab}']`).addClass("active");
      if (animate && changed) this.playSheetTabEntry(html, tab);
    };
    const currentActiveTab = String(
      html.find(".sheet-tabs .item.active").first().data("tab")
      || html.find(".sheet-body .tab.active").first().data("tab")
      || this._bloodmanActivePrimaryTab
      || "equipement"
    ).trim();
    activatePrimaryTab(currentActiveTab);
    const forceEnableSheetUi = () => {
      this.applyActorSheetInteractivePermissions(html);
    };
    forceEnableSheetUi();
    this.connectActorSheetNativeEditHandlers(html);
    clearUiMicrotask(this._forceEnableSheetTaskId);
    this._forceEnableSheetTaskId = queueUiMicrotask(forceEnableSheetUi);
    // The sheet frame stays the same from one redraw to the next: listeners hung on it must be
    // removed before being added again, or each redraw adds one more copy of them.
    html.off(".bloodmanSheet");
    html.on("focusin.bloodmanSheet keydown.bloodmanSheet input.bloodmanSheet change.bloodmanSheet", ACTOR_SHEET_NUMERIC_FOCUS_SELECTOR, ev => {
      this.captureActorSheetNumericFocus(ev);
    });
    this.queueActorSheetNumericFocusRestore(html);
    this.refreshResourceVisuals(html, { fromRender: true });
    this.animateCharacteristicModifierChanges(html);
    this.animateProgressionChanges(html);
    // A value typed by the player does not roll; the others roll to their new value.
    const sheetMotion = this.getSheetMotion();
    const rollingSelector = ROLLING_FIELDS.map(name => `input[name="${name}"]`).join(", ");
    html.on("input.bloodmanSheet", rollingSelector, ev => sheetMotion.noteEdit(ev.currentTarget?.name));
    sheetMotion.afterRender(getHTMLElementFromHtmlLike(html) || getSheetHTMLElement(this));
    this.setupCollapsibleBlocks(html);
    this.queueResourceGaugeRefresh(html);
    this.refreshAutoGrowTextareas(html);
    this.queueAutoGrowTextareaRefresh(html);
    this.connectResponsiveActorSheetLayoutObserver(html);
    this.queueAutoResizeToContent(true);

    html.find(".sheet-tabs .item").on("click", ev => {
      const tabId = String(ev?.currentTarget?.dataset?.tab || "").trim();
      if (tabId) activatePrimaryTab(tabId, { animate: true });
      queueUiMicrotask(() => this.applyResponsiveActorSheetLayoutState(html));
      this.queueAutoGrowTextareaRefresh(html);
      this.queueAutoResizeToContent(true);
    });

    html.on("input.bloodmanSheet change.bloodmanSheet", "textarea[data-autogrow='true']", ev => {
      this.resizeAutoGrowTextarea(ev.currentTarget);
      this.queueAutoResizeToContent(true);
    });

    html.on("dragover.bloodmanSheet", "[data-transport-drop]", ev => {
      const nativeEvent = ev?.originalEvent || ev;
      const data = getDragEventData(nativeEvent);
      if (String(data?.type || "").trim().toLowerCase() !== "actor") return;
      ev.preventDefault();
      ev.stopPropagation();
      if (nativeEvent?.dataTransfer) nativeEvent.dataTransfer.dropEffect = "link";
    });

    html.on("drop.bloodmanSheet", "[data-transport-drop]", async ev => {
      const nativeEvent = ev?.originalEvent || ev;
      const data = getDragEventData(nativeEvent);
      if (String(data?.type || "").trim().toLowerCase() !== "actor") return;
      ev.preventDefault();
      ev.stopPropagation();
      await this._onDropTransportNpc(ev, data);
    });

    html.on("click.bloodmanSheet", ".state-preset-item", async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!canCurrentUserEditCharacteristics()) return;
      const stateId = String(ev.currentTarget?.dataset?.stateId || "").trim();
      if (!stateId) return;
      await this.toggleStatePreset(stateId);
    });

    html.on("click.bloodmanSheet", ".state-modifiers-reset", async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!canCurrentUserEditCharacteristics()) return;
      const button = ev.currentTarget;
      if (button?.disabled) return;
      button.disabled = true;
      try {
        await this.resetManualCharacteristicModifiers();
      } finally {
        if (button?.isConnected) button.disabled = false;
      }
    });

    html.on("click.bloodmanSheet", "img.portrait[data-edit='img']", ev => {
      ev.preventDefault();
      ev.stopPropagation();
      this.openActorImageFilePicker(ev.currentTarget?.dataset?.edit || "img");
    });

    html.on("change.bloodmanSheet", VITAL_RESOURCE_INPUT_SELECTOR, async ev => {
      if (!canCurrentUserEditCharacteristics()) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      const input = ev.currentTarget;
      const path = String(input?.name || "");
      if (!VITAL_RESOURCE_PATHS.has(path)) return;
      const nextValue = Math.max(0, Math.floor(toFiniteNumber(input?.value, 0)));
      input.value = String(nextValue);
      const updated = await this.applyActorUpdate({ [path]: nextValue }, {
        bloodmanAllowVitalResourceUpdate: true
      });
      if (updated) foundry.utils.setProperty(this.actor, path, nextValue);
    });

    html.on("change.bloodmanSheet", CHARACTERISTIC_BASE_INPUT_SELECTOR, async ev => {
      if (!this.canApplyCharacteristicBaseInputChange()) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      await this.updateTrustedCharacteristicBaseInput(ev.currentTarget);
    });

    html.on("change.bloodmanSheet", VOYAGE_RESOURCE_INPUT_SELECTOR, async ev => {
      if (!canCurrentUserEditCharacteristics()) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      await this.updateVoyageResourceInput(ev.currentTarget, html);
    });

    html.on("change.bloodmanSheet", ARCHETYPE_BONUS_INPUT_SELECTOR, async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      await this.updateArchetypeBonusInputs(ev.currentTarget, html);
    });

    html.on("input.bloodmanSheet change.bloodmanSheet", VITAL_RESOURCE_INPUT_SELECTOR, () => {
      this.queueResourceGaugeRefresh(html);
    });

    html.find(".luck-roll").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      this.rollLuck();
    });

    html.find(".char-icon").click(ev => {
      const row = ev.currentTarget.closest(".char-row");
      const key = row?.dataset?.key;
      this.handleCharacteristicRoll(key);
    });

    html.find(".char-roll").click(ev => {
      const key = ev.currentTarget.dataset.key;
      this.handleCharacteristicRoll(key);
    });

    html.find(".char-reroll").click(ev => {
      const key = ev.currentTarget.dataset.key;
      this.rerollCharacteristic(key);
    });

    html.find(".char-reroll-clear").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const key = ev.currentTarget.dataset.key;
      this.clearCharacteristicReroll(key);
    });

    html.find(".move-reset-btn").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.resetMovementGaugeToMax();
    });

    // Item buttons (USE / EAT, damage die, heal die, show to the GM) are the same in every list.
    // Under another item ("equipped with") the button acts on that child, not on the parent row.
    const getActionItem = ev => {
      const childRow = ev.currentTarget.closest("[data-linked-child-item-id]");
      if (childRow) return this.actor?.items?.get(String(childRow.dataset.linkedChildItemId || "").trim()) || null;
      return this.getItemFromListElement(ev.currentTarget.closest(".item"));
    };
    const bindItemAction = (selector, run) => html.find(selector).click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const item = getActionItem(ev);
      if (item) await run(item);
    });
    bindItemAction(".bm-act-use", item => this.useItem(item));
    bindItemAction(".bm-act-damage", item => this.rollItemDamage(item));
    bindItemAction(".bm-act-heal", item => this.rollItemHeal(item));
    bindItemAction(".bm-act-show-gm", item => this.showItemToGm(item));

    html.find(".weapon-simple-attack").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.rollSimpleAttack();
    });
    // Shared chest of the group, beside the bag (player characters only).
    html.find(".bm-shared-chest-button").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.canActFromSheet() || this.actor?.type !== PLAYER_ACTOR_TYPE) return;
      chestClient.openFor(this.actor);
    });
    // ATTACK button: its letters decrypt themselves on hover. Damage chips: their dice roll.
    html.find(".weapon-simple-attack").each((_index, button) => attachScrambleHover(button));
    html.find(".bm-item-row .bm-btn-damage").each((_index, chip) => attachScrambleHover(chip, {
      digitsOnly: true,
      activeClass: "is-rolling",
      duration: 380
    }));

    html.find(".ammo-line-add").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.addAmmoLine();
    });

    html.find(".ammo-line-remove").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.removeActiveAmmoLine();
    });

    html.find(".ammo-line-select").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const index = Number(ev.currentTarget?.dataset?.index);
      await this.selectAmmoLine(index);
    });

    html.find(".weapon-reload").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const li = ev.currentTarget.closest(".item");
      const item = this.getItemFromListElement(li);
      await this.reloadWeapon(item);
    });

    actorItemDndController.activateActorItemDndListeners(this, html);

    html.find(".item-delete").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const li = ev.currentTarget.closest(".item");
      const item = this.getItemFromListElement(li);
      if (!item) return;
      await this.deleteActorItem(item);
      this.render(false);
    });

    // Sell mode: a SELL button sells an item (or an item "equipped with" another one) at its sale price.
    html.find(".item-sell").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const childRow = ev.currentTarget.closest("[data-linked-child-item-id]");
      const item = childRow
        ? this.actor?.items?.get(String(childRow.dataset.linkedChildItemId || "").trim()) || null
        : this.getItemFromListElement(ev.currentTarget.closest(".item"));
      if (!item) return;
      await this.sellActorItem(item);
    });

    html.find(".item-edit").click(ev => {
      if (!canCurrentUserOpenItemSheets()) return;
      const li = ev.currentTarget.closest(".item");
      const item = this.getItemFromListElement(li);
      item?.sheet?.render(true);
    });

    html.find(".equiper-avec-item-open").click(ev => {
      if (!canCurrentUserOpenItemSheets()) return;
      ev.preventDefault();
      ev.stopPropagation();
      const itemId = String(ev.currentTarget?.dataset?.itemId || "").trim();
      if (!itemId) return;
      const item = this.actor?.items?.get(itemId) || null;
      item?.sheet?.render(true);
    });

    html.find(".equiper-avec-remove").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const childRow = ev.currentTarget?.closest?.("[data-linked-child-item-id]");
      const container = ev.currentTarget?.closest?.("[data-equiper-avec-drop='true']");
      const childId = String(childRow?.dataset?.linkedChildItemId || "").trim();
      const parentId = String(container?.dataset?.parentItemId || "").trim();
      if (!childId || !parentId) return;
      const parentItem = this.actor?.items?.get(parentId) || null;
      const childItem = this.actor?.items?.get(childId) || null;
      if (!parentItem || !childItem) return;
      const unlinked = await this.unlinkChildItemFromParent(parentItem, childItem);
      if (!unlinked) return;
      childRow?.remove?.();
      this.queueSheetRender(false);
    });

    html.find(".equiper-avec-item-reroll").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const item = this.getLinkedChildItemFromEvent(ev);
      const itemId = String(item?.id || "").trim();
      if (!itemId) return;
      this.rerollItemRoll(itemId);
    });

    html.find(".equiper-avec-item-reroll-clear").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      this.clearItemRerollState();
      this.render(false);
    });

    html.find(".equiper-avec-weapon-reload").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const item = this.getLinkedChildItemFromEvent(ev);
      await this.reloadWeapon(item);
    });

    html.find(".item-reroll").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const itemId = this.getRerollItemIdFromEvent(ev);
      this.rerollItemRoll(itemId);
    });

    html.find(".item-reroll-clear").click(ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const itemId = this.getRerollItemIdFromEvent(ev);
      this.clearItemReroll(itemId);
    });

    html.find(".transport-npc-open").click(async ev => {
      const li = ev.currentTarget.closest(".item");
      const ref = li?.dataset?.transportNpcRef;
      const npc = await resolveTransportNpc(ref);
      if (npc?.sheet?.render) {
        npc.sheet.render(true);
        return;
      }
      const byUuid = ref ? await compatFromUuid(ref).catch(() => null) : null;
      if (byUuid?.sheet?.render) byUuid.sheet.render(true);
    });

    html.find(".transport-npc-delete").click(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const li = ev.currentTarget.closest(".item");
      const ref = li?.dataset?.transportNpcRef;
      if (!ref) return;
      const refs = getTransportNpcRefs(this.actor);
      const nextRefs = refs.filter(entry => entry !== ref);
      await this.applyActorUpdate({ "system.equipment.transportNpcs": nextRefs });
    });

    html.find(".xp-check input").change(async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const input = ev.currentTarget;
      if (!canCurrentUserEditCharacteristics()) {
        input.checked = !Boolean(input.checked);
        return;
      }
      const row = input.closest(".char-row");
      const key = row?.dataset?.key;
      const index = Number(input.dataset.index);
      if (!key || !Number.isFinite(index)) return;
      const xp = Array.isArray(this.actor.system.characteristics?.[key]?.xp)
        ? [...this.actor.system.characteristics[key].xp]
        : [false, false, false];
      const previousXpCount = getXpProgressCount(xp);
      xp[index] = Boolean(input.checked);
      const nextXpCount = getXpProgressCount(xp);
      this.rememberXpProgressAnimation(key, previousXpCount, nextXpCount);
      await this.applyActorUpdate({ [`system.characteristics.${key}.xp`]: xp });
      foundry.utils.setProperty(this.actor, `system.characteristics.${key}.xp`, xp);
      const ready = xp.length === 3 && xp.every(Boolean);
      if (ready) setTimeout(() => this.promptGrowthRoll(key), 0);
    });

    html.find(".xp-roll").click(ev => {
      const key = ev.currentTarget.dataset.key;
      this.rollGrowth(key);
    });

    html.find(".item-icon").on("load", () => {
      this.queueAutoResizeToContent();
    });
  }

  async toggleStatePreset(stateId) {
    if (!this.canActFromSheet()) return;
    const preset = STATE_PRESET_BY_ID.get(String(stateId || "").trim());
    if (!preset) return;
    const currentLabel = String(this.actor?.system?.modifiers?.label || "");
    const currentSelection = resolveStatePresetSelection(currentLabel);
    const selected = new Set(currentSelection.ids);
    if (selected.has(preset.id)) selected.delete(preset.id);
    else selected.add(preset.id);
    const nextIds = STATE_PRESET_ORDER.filter(id => selected.has(id));
    const nextLabel = buildStatePresetLabelFromIds(nextIds);
    await this.applyActorUpdate({ "system.modifiers.label": nextLabel });
    this.render(false);
  }

  getResourceBubbleRuntimeMap() {
    if (!(this._resourceBubbleRuntimeMap instanceof WeakMap)) {
      this._resourceBubbleRuntimeMap = new WeakMap();
    }
    return this._resourceBubbleRuntimeMap;
  }

  buildResourceBubbleConfig(kind = "pv") {
    if (kind === "pp") {
      return {
        count: 14,
        minSize: 1.8,
        maxSize: 4.6,
        minDuration: 2.9,
        maxDuration: 8.9,
        minOpacity: 0.38,
        maxOpacity: 0.86,
        maxDrift: 2.6
      };
    }
    return {
      count: 14,
      minSize: 1.8,
      maxSize: 4.8,
      minDuration: 2.7,
      maxDuration: 8.4,
      minOpacity: 0.4,
      maxOpacity: 0.9,
      maxDrift: 2.8
    };
  }

  randomizeResourceBubbleNode(node, config = {}, circleHeight = 160) {
    if (!(node instanceof HTMLElement)) return;
    const randomBetween = (min, max) => {
      const lo = Number.isFinite(min) ? min : 0;
      const hi = Number.isFinite(max) ? max : lo;
      if (hi <= lo) return lo;
      return lo + (Math.random() * (hi - lo));
    };
    const signedBetween = (min, max) => {
      const value = randomBetween(min, max);
      return Math.random() < 0.5 ? -value : value;
    };

    const minSize = Number.isFinite(config.minSize) ? config.minSize : 1.2;
    const maxSize = Number.isFinite(config.maxSize) ? config.maxSize : 4.2;
    const minDuration = Number.isFinite(config.minDuration) ? config.minDuration : 2.8;
    const maxDuration = Number.isFinite(config.maxDuration) ? config.maxDuration : 8.5;
    const minOpacity = Number.isFinite(config.minOpacity) ? config.minOpacity : 0.14;
    const maxOpacity = Number.isFinite(config.maxOpacity) ? config.maxOpacity : 0.4;
    const maxDrift = Number.isFinite(config.maxDrift) ? config.maxDrift : 13;

    const size = randomBetween(minSize, maxSize);
    const duration = randomBetween(minDuration, maxDuration);
    const extraDelaySpread = randomBetween(0.2, 2.2);
    const delay = -randomBetween(0, duration + extraDelaySpread);
    const opacity = randomBetween(minOpacity, maxOpacity);
    const blur = randomBetween(0, 0.28);
    const x = randomBetween(3, 95);
    const driftA = signedBetween(1.3, maxDrift * 0.42);
    const driftB = signedBetween(2.1, maxDrift * 0.75);
    const driftC = signedBetween(2.6, maxDrift);
    const driftD = signedBetween(1.6, maxDrift * 0.88);
    const scaleStart = randomBetween(0.62, 0.95);
    const scaleMid = randomBetween(0.9, 1.18);
    const scaleEnd = randomBetween(0.68, 0.93);
    const riseBase = (circleHeight * 1.2) + randomBetween(16, 34);
    const rise = -Math.max(58, Math.floor(riseBase));

    node.style.setProperty("--bubble-size", `${size.toFixed(2)}px`);
    node.style.setProperty("--bubble-duration", `${duration.toFixed(2)}s`);
    node.style.setProperty("--bubble-delay", `${delay.toFixed(2)}s`);
    node.style.setProperty("--bubble-opacity", opacity.toFixed(3));
    node.style.setProperty("--bubble-blur", `${blur.toFixed(2)}px`);
    node.style.setProperty("--bubble-x", `${x.toFixed(2)}%`);
    node.style.setProperty("--bubble-drift-a", `${driftA.toFixed(2)}px`);
    node.style.setProperty("--bubble-drift-b", `${driftB.toFixed(2)}px`);
    node.style.setProperty("--bubble-drift-c", `${driftC.toFixed(2)}px`);
    node.style.setProperty("--bubble-drift-d", `${driftD.toFixed(2)}px`);
    node.style.setProperty("--bubble-scale-start", scaleStart.toFixed(3));
    node.style.setProperty("--bubble-scale-mid", scaleMid.toFixed(3));
    node.style.setProperty("--bubble-scale-end", scaleEnd.toFixed(3));
    node.style.setProperty("--bubble-rise", `${rise}px`);
    node.dataset.seeded = "1";
  }

  ensureResourceBubbleLayer(circle, kind, ratio = 0) {
    const circleElement = circle?.get?.(0) ?? circle?.[0] ?? null;
    if (!(circleElement instanceof HTMLElement)) return;
    // The bubbles rise inside the gauge bar itself when the sheet has one.
    const layerHost = circleElement.querySelector(".bm-gauge-track") || circleElement;
    let layer = circleElement.querySelector(".resource-bubble-layer");
    if (!(layer instanceof HTMLElement)) {
      layer = document.createElement("div");
      layer.className = "resource-bubble-layer";
      layer.setAttribute("aria-hidden", "true");
      layerHost.prepend(layer);
    }

    const config = this.buildResourceBubbleConfig(kind);
    const desiredCount = Math.max(8, Math.floor(toFiniteNumber(config.count, 24)));
    while (layer.children.length < desiredCount) {
      const bubble = document.createElement("span");
      bubble.className = "resource-bubble";
      layer.appendChild(bubble);
    }
    while (layer.children.length > desiredCount) {
      layer.lastElementChild?.remove();
    }

    const runtimeMap = this.getResourceBubbleRuntimeMap();
    const runtime = runtimeMap.get(circleElement) || { tick: 0 };
    runtime.tick = Math.max(0, Math.floor(toFiniteNumber(runtime.tick, 0))) + 1;
    runtimeMap.set(circleElement, runtime);

    const safeRatio = Math.max(0, Math.min(1, toFiniteNumber(ratio, 0)));
    const circleHeight = Math.max(96, Math.round(toFiniteNumber(layerHost.clientHeight, 160)));
    const liquidHeight = Math.max(34, Math.round(circleHeight * Math.max(0.2, safeRatio)));
    const layerRise = -(liquidHeight + 26);
    layer.style.removeProperty("height");
    layer.style.removeProperty("opacity");
    layer.style.setProperty("--bubble-rise", `${layerRise}px`);

    const bubbles = Array.from(layer.children);
    for (let index = 0; index < bubbles.length; index += 1) {
      const bubble = bubbles[index];
      if (!(bubble instanceof HTMLElement)) continue;
      const neverSeeded = bubble.dataset.seeded !== "1";
      const periodicReseed = !neverSeeded && ((runtime.tick + index) % 11 === 0);
      const randomReseed = !neverSeeded && Math.random() < 0.07;
      if (neverSeeded || periodicReseed || randomReseed) {
        this.randomizeResourceBubbleNode(bubble, config, liquidHeight);
      }
    }
  }

  // A characteristic whose modifier changes (state, item, archetype) pulses once: green when it
  // goes up, red when it goes down. The first display of the sheet stays still.
  // The list blocks of the sheet (weapons, ammunition, protections...) fold with the arrow of their
  // title. The choice is kept per character in this browser.
  setupCollapsibleBlocks(htmlLike = null) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    if (!root) return;
    const storageKey = `bloodman.collapsedBlocks.${this.actor?.uuid || this.actor?.id || ""}`;
    let collapsed;
    try {
      collapsed = new Set(JSON.parse(globalThis.localStorage?.getItem(storageKey) || "[]"));
    } catch (_error) {
      collapsed = new Set();
    }
    const save = () => {
      try {
        globalThis.localStorage?.setItem(storageKey, JSON.stringify([...collapsed]));
      } catch (_error) {
        // Private browsing or full storage: the block still folds, it is just not remembered.
      }
    };
    for (const section of root.querySelectorAll(".bm-list-section[data-bm-block]")) {
      const block = String(section.dataset.bmBlock || "");
      const title = section.querySelector(":scope > .bm-panel-title");
      if (!block || !title) continue;
      const isCollapsed = collapsed.has(block);
      section.classList.toggle("is-collapsed", isCollapsed);
      let toggle = title.querySelector(":scope > .bm-block-toggle");
      if (!toggle) {
        toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "bm-block-toggle";
        toggle.innerHTML = '<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
        toggle.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          const next = !section.classList.contains("is-collapsed");
          section.classList.toggle("is-collapsed", next);
          if (next) collapsed.add(block);
          else collapsed.delete(block);
          save();
          const label = t(next ? "BLOODMAN.Sheet.BlockExpand" : "BLOODMAN.Sheet.BlockCollapse");
          toggle.setAttribute("aria-expanded", String(!next));
          toggle.setAttribute("aria-label", label);
          toggle.dataset.tooltip = label;
        });
        title.prepend(toggle);
      }
      const label = t(isCollapsed ? "BLOODMAN.Sheet.BlockExpand" : "BLOODMAN.Sheet.BlockCollapse");
      toggle.setAttribute("aria-expanded", String(!isCollapsed));
      toggle.setAttribute("aria-label", label);
      toggle.dataset.tooltip = label;
    }
  }

  // Movement of the sheet (rolling numbers, gliding rows, roll results), remembered from one
  // drawing to the next.
  getSheetMotion() {
    this._bmSheetMotion ||= createSheetMotion();
    return this._bmSheetMotion;
  }

  // Short animation that survives the renders following a change: started once (start = true), then
  // resumed where it left off on each new display until it is over.
  replayTrackedAnimation(key, element, className, durationMs, start = false) {
    const store = this._bmTrackedAnimations || (this._bmTrackedAnimations = {});
    const now = Date.now();
    if (start) store[key] = { className, startedAt: now };
    const entry = store[key];
    if (!entry || !(element instanceof HTMLElement)) return;
    const elapsed = now - entry.startedAt;
    if (elapsed >= durationMs) return;
    element.classList.remove(entry.className);
    element.style.setProperty("--bm-anim-offset", `${-elapsed}ms`);
    void element.offsetWidth;
    element.classList.add(entry.className);
    setTimeout(() => element.classList.remove(entry.className), durationMs - elapsed + 50);
  }

  // Progression feedback: a characteristic whose base goes up (experience roll) bumps, and the
  // travel XP glows in gold when points are added. The first display of the sheet stays still.
  animateProgressionChanges(htmlLike = null) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    if (!root) return;
    const previous = this._bmProgressionValues || null;
    const next = {};
    for (const valueElement of root.querySelectorAll(".bm-char-value[data-key]")) {
      const key = String(valueElement.dataset.key || "");
      const baseInput = root.querySelector(`input[name="system.characteristics.${key}.base"]`);
      if (!baseInput) continue;
      const base = Number(baseInput.value);
      next[`base:${key}`] = base;
      const increased = Boolean(previous) && Number.isFinite(previous[`base:${key}`]) && base > previous[`base:${key}`];
      this.replayTrackedAnimation(`base:${key}`, valueElement, "bm-char-bump", 700, increased);
    }
    // Portrait: a short shake under a red veil when PV are lost, a soft green veil when they come
    // back. It follows the PV value, not the bar (changing the maximum does not shake it).
    const pvInput = root.querySelector('input[name="system.resources.pv.current"]');
    const portrait = root.querySelector(".bm-portrait");
    if (pvInput && portrait) {
      const pv = Number(pvInput.value);
      next.pv = pv;
      const lost = Boolean(previous) && Number.isFinite(previous.pv) && pv < previous.pv;
      const healed = Boolean(previous) && Number.isFinite(previous.pv) && pv > previous.pv;
      if (lost) this.replayTrackedAnimation("portrait", portrait, "bm-portrait-hit", 900, true);
      else if (healed) this.replayTrackedAnimation("portrait", portrait, "bm-portrait-heal", 1100, true);
      else {
        const running = this._bmTrackedAnimations?.portrait;
        if (running) this.replayTrackedAnimation("portrait", portrait, running.className, running.className === "bm-portrait-hit" ? 900 : 1100);
      }
    }
    // A new item slides into its list with a short flash.
    const itemIds = Array.from(root.querySelectorAll("li[data-item-id], li[data-linked-child-item-id]"))
      .map(row => String(row.dataset.itemId || row.dataset.linkedChildItemId || ""))
      .filter(Boolean);
    const knownItems = previous?.items instanceof Set ? previous.items : null;
    for (const row of root.querySelectorAll("li[data-item-id], li[data-linked-child-item-id]")) {
      const id = String(row.dataset.itemId || row.dataset.linkedChildItemId || "");
      if (!id) continue;
      this.replayTrackedAnimation(`item:${id}`, row, "bm-row-new", 900, Boolean(knownItems) && !knownItems.has(id));
    }
    next.items = new Set(itemIds);
    const voyageInput = root.querySelector('input[name="system.resources.voyage.current"]');
    const voyage = voyageInput?.closest?.(".bm-voyage");
    if (voyageInput && voyage) {
      const current = Number(voyageInput.value);
      next.voyage = current;
      const gained = Boolean(previous) && Number.isFinite(previous.voyage) && current > previous.voyage;
      this.replayTrackedAnimation("voyage", voyage, "bm-voyage-gain", 1200, gained);
    }
    this._bmProgressionValues = next;
  }

  animateCharacteristicModifierChanges(htmlLike = null) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    if (!root) return;
    const now = Date.now();
    const previous = this._bmCharacteristicModifiers || null;
    // A change often brings several renders in a row (effect, then actor update): the pulse is
    // remembered for its whole duration and resumed on each new display, where it left off.
    const pulses = this._bmCharacteristicPulses || (this._bmCharacteristicPulses = {});
    const next = {};
    for (const valueElement of root.querySelectorAll(".bm-char-value[data-modifier]")) {
      const key = String(valueElement.dataset.key || "");
      const modifier = Number(valueElement.dataset.modifier) || 0;
      next[key] = modifier;
      if (previous && (key in previous) && previous[key] !== modifier) {
        pulses[key] = { className: modifier > previous[key] ? "bm-char-pulse-up" : "bm-char-pulse-down", startedAt: now };
      }
      const pulse = pulses[key];
      const elapsed = pulse ? now - pulse.startedAt : Infinity;
      if (!(elapsed < CHARACTERISTIC_PULSE_MS)) continue;
      valueElement.classList.remove("bm-char-pulse-up", "bm-char-pulse-down");
      valueElement.style.setProperty("--bm-anim-offset", `${-elapsed}ms`);
      valueElement.classList.add(pulse.className);
      setTimeout(() => valueElement.classList.remove(pulse.className), CHARACTERISTIC_PULSE_MS - elapsed + 50);
    }
    this._bmCharacteristicModifiers = next;
  }


  // The newly chosen tab fades in. Called for a click only, never for a render.
  playSheetTabEntry(htmlLike, tabId) {
    const root = getHTMLElementFromHtmlLike(htmlLike) || getSheetHTMLElement(this);
    const safeTab = globalThis.CSS?.escape ? CSS.escape(String(tabId)) : String(tabId);
    const panel = root?.querySelector?.(`.sheet-body > .tab[data-tab="${safeTab}"]`);
    if (!(panel instanceof HTMLElement)) return;
    panel.classList.remove("bm-tab-enter");
    void panel.offsetWidth;
    panel.classList.add("bm-tab-enter");
    clearTimeout(this._bmTabEnterTimer);
    this._bmTabEnterTimer = setTimeout(() => panel.classList.remove("bm-tab-enter"), 320);
    this.getSheetMotion().playTabCascade(panel);
  }

  refreshResourceVisuals(html, { fromRender = false } = {}) {
    const root = html?.find ? html : getSheetElementWrapper(this);
    if (!root?.length) return;
    const updateGauge = (kind, currentPath, maxPath) => {
      const currentInput = root.find(`input[name='${currentPath}']`).first();
      const maxInput = root.find(`input[name='${maxPath}']`).first();
      const circle = root.find(`.resource-circle.${kind}`).first();
      if (!currentInput.length || !maxInput.length || !circle.length) return;

      const normalizedMax = Math.max(0, Math.floor(toFiniteNumber(maxInput.val(), 0)));
      const normalizedCurrentRaw = Math.max(0, Math.floor(toFiniteNumber(currentInput.val(), 0)));
      const normalizedCurrent = Math.min(normalizedCurrentRaw, normalizedMax);

      if (String(maxInput.val()) !== String(normalizedMax)) maxInput.val(String(normalizedMax));
      if (String(currentInput.val()) !== String(normalizedCurrent)) currentInput.val(String(normalizedCurrent));

      const gauge = resolveResourceGaugeState(normalizedCurrent, normalizedMax, { useUnitMaxWhenZero: true });
      const ratioKey = `data-${kind}-ratio`;
      // The last displayed level is kept on the sheet and only renders update it: typing in the
      // field must not use up the change before the render that follows the save. The first
      // display of the sheet does not animate. A flash survives the renders in a row.
      const ratio = gauge.ratio;
      const circleElement = circle.get(0);
      let flash = null;
      let glideFrom = null;
      if (fromRender) {
        const lastRatios = this._bmGaugeRatios || (this._bmGaugeRatios = {});
        const flashes = this._bmGaugeFlashes || (this._bmGaugeFlashes = {});
        const previousRatio = Number(lastRatios[kind]);
        lastRatios[kind] = ratio;
        if (Number.isFinite(previousRatio) && Math.abs(previousRatio - ratio) >= 0.001) {
          flashes[kind] = {
            from: previousRatio,
            to: ratio,
            className: ratio > previousRatio ? "is-rising" : "is-falling",
            startedAt: Date.now()
          };
        }
        const pending = flashes[kind];
        const elapsed = pending ? Date.now() - pending.startedAt : Infinity;
        if (elapsed < GAUGE_FLASH_MS && Math.abs(pending.to - ratio) < 0.001) {
          flash = { ...pending, elapsed };
          // The bar glides only on the first displays; later it would jump back visibly.
          if (elapsed < 200) glideFrom = pending.from;
        }
      }
      const changed = Boolean(flash);

      circle.css(`--${kind}-fill`, gauge.fill);
      circle.css(`--${kind}-steps`, String(gauge.steps));
      circle.attr(ratioKey, ratio.toFixed(4));
      if (glideFrom !== null && circleElement instanceof HTMLElement) {
        // The bar starts from the old level, then glides to the new one.
        circleElement.style.setProperty(`--${kind}-ratio`, glideFrom.toFixed(4));
        void circleElement.offsetHeight;
      }
      circle.css(`--${kind}-ratio`, ratio.toFixed(4));

      circle.removeClass("is-empty is-critical is-warning is-healthy");
      circle.addClass(gauge.stateClass);
      // Heartbeat of low PV: faster as the gauge empties (1.4 s at a quarter, about 0.7 s near 0).
      circle.css("--bm-heartbeat-duration", `${(0.6 + ratio * 3.2).toFixed(2)}s`);
      this.ensureResourceBubbleLayer(circle, kind, ratio);

      if (changed) {
        // Red flash when points are lost, green when they come back.
        const timerKey = kind === "pv" ? "_pvGaugePulseTimer" : "_ppGaugePulseTimer";
        circle.removeClass("is-rising is-falling");
        circleElement?.style?.setProperty?.("--bm-anim-offset", `${-flash.elapsed}ms`);
        void circleElement?.offsetWidth;
        circle.addClass(flash.className);
        if (this[timerKey]) clearTimeout(this[timerKey]);
        this[timerKey] = setTimeout(() => {
          circle.removeClass("is-rising is-falling");
        }, GAUGE_FLASH_MS - flash.elapsed + 50);
      }
    };

    updateGauge("pv", "system.resources.pv.current", "system.resources.pv.max");
    updateGauge("pp", "system.resources.pp.current", "system.resources.pp.max");
  }

  async _onDrop(event) {
    const nativeEvent = event?.originalEvent || event;
    const data = getDragEventData(nativeEvent);
    if (String(data?.type || "").trim().toLowerCase() === "item") {
      const itemList = nativeEvent?.target?.closest?.("ol.item-list");
      if (itemList instanceof HTMLElement) return this.onItemReorderDrop(event);
    }
    if (String(data?.type || "").trim().toLowerCase() === "actor") {
      const handled = await this._onDropTransportNpc(nativeEvent, data);
      if (handled) return;
    }
    return this.callBaseOnDrop(event);
  }

  getActorCurrencyCurrentValue() {
    return normalizeCurrencyCurrentValue(this.actor?.system?.equipment?.monnaiesActuel, 0).value;
  }

  getDropItemQuantity(dropData, droppedItem = null) {
    return resolveDropItemQuantity(dropData, droppedItem);
  }

  getDropEntries(dropData) {
    return resolveDropEntries(dropData);
  }

  async resolveActorTransferEntries(dropData) {
    const entries = this.getDropEntries(dropData);
    return resolveActorTransferEntriesFromDrop({
      entries,
      targetActorId: String(this.actor?.id || ""),
      targetActorUuid: String(this.actor?.uuid || "")
    });
  }

  async applyActorToActorItemTransfer(transferEntries = [], options = {}) {
    const ownerLevel = Number(CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
    return applyActorToActorItemTransferRule({
      targetActor: this.actor,
      transferEntries,
      currentUser: game.user,
      ownerLevel,
      isGM: Boolean(game.user?.isGM),
      renderTarget: () => this.render(false),
      createItemOptions: options?.createItemOptions
    });
  }

  async resolveDropPermissionState(dropData) {
    const entries = this.getDropEntries(dropData);
    return resolveDropPermissionStateFromEntries({
      entries,
      targetActorId: String(this.actor?.id || ""),
      targetActorUuid: String(this.actor?.uuid || ""),
      currentUser: game.user,
      isGM: Boolean(game.user?.isGM),
      canDropMenuItems: canCurrentUserDropMenuItems(),
      limitedLevel: Number(CONST?.DOCUMENT_OWNERSHIP_LEVELS?.LIMITED ?? 1)
    });
  }

  getDroppedItemUnitPrice(item) {
    return resolveDroppedItemUnitPrice(item);
  }

  async resolveDropPurchaseSummary(dropData) {
    const entries = this.getDropEntries(dropData);
    return resolveDropPurchaseSummaryFromEntries({
      entries,
      targetActorId: String(this.actor?.id || ""),
      targetActorUuid: String(this.actor?.uuid || "")
    });
  }

  sanitizeDropDialogText(value, maxLength = 160) {
    return dropDecisionRules.sanitizeDropDialogText(value, maxLength);
  }

  buildDroppedItemSpecificities(item, options = {}) {
    return dropDecisionRules.buildDroppedItemSpecificities(item, options);
  }

  async buildDropDecisionPreview(dropData, purchase = null) {
    const entries = this.getDropEntries(dropData);
    const resolvedItems = await resolveDropPreviewItems({
      entries,
      targetActorId: String(this.actor?.id || ""),
      targetActorUuid: String(this.actor?.uuid || "")
    });
    const targetName = String(this.actor?.name || "").trim() || t("BLOODMAN.Common.Name");
    return buildDropDecisionPreviewData({
      resolvedItems,
      purchase,
      targetName,
    });
  }

  async promptDropDecision(preview) {
    if (!preview || typeof getDialogV2Class() !== "function") return "fermer";
    const eyebrow = tl(
      "BLOODMAN.Dialogs.DropDecision.Eyebrow",
      "Deplacement d'objet"
    );
    const title = tl("BLOODMAN.Dialogs.DropDecision.Title", "Transfert d'objet");
    const itemLabel = tl("BLOODMAN.Dialogs.DropDecision.ItemLabel", "Objet");
    const destinationLabel = tl("BLOODMAN.Dialogs.DropDecision.TargetLabel", "Destination");
    const warningLabel = tl("BLOODMAN.Dialogs.DropDecision.WarningLabel", "Attention");
    const warningText = tl(
      "BLOODMAN.Dialogs.DropDecision.InvalidPriceWarning",
      "Un ou plusieurs objets ont un prix invalide. L'achat sera bloque."
    );
    const content = buildDropDecisionDialogContent({
      preview,
      labels: {
        eyebrow,
        title,
        itemLabel,
        destinationLabel,
        warningLabel,
        warningText
      },
      formatCurrencyValue
    });

    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        resolve(String(value || "fermer"));
      };

      const dialog = createBloodmanDialog(
        {
          title,
          content,
          buttons: {
            buy: {
              label: tl("BLOODMAN.Dialogs.DropDecision.ActionBuy", "Achat"),
              callback: () => finish("achat")
            },
            free: {
              label: tl("BLOODMAN.Dialogs.DropDecision.ActionFree", "Deplacer gratuitement"),
              callback: () => finish("deplacer_gratuitement")
            },
            close: {
              label: tl("BLOODMAN.Dialogs.DropDecision.ActionClose", "Fermer"),
              callback: () => finish("fermer")
            }
          },
          default: "close",
          close: () => finish("fermer")
        },
        {
          classes: ["bloodman-insufficient-funds-dialog", "bloodman-drop-decision-dialog"],
          width: 720
        }
      );
      if (dialog?.render) dialog.render(true);
      else finish("fermer");
    });
  }

  async _onDropItem(event, data) {
    const startedAt = startPerfTimer();
    const equiperAvecParent = await this.resolveEquiperAvecParentForDrop(event, data);
    if (equiperAvecParent) {
      this.rememberEquiperAvecDropTarget(equiperAvecParent);
      return this.onEquiperAvecDrop(event);
    }

    const permissionState = await this.resolveDropPermissionState(data);
    if (!permissionState.allowed) {
      const notificationKey = resolveDropPermissionNotificationKey(permissionState);
      ui.notifications?.warn(t(notificationKey));
      return null;
    }

    const dropEntries = this.getDropEntries(data);
    const actorTransferEntries = await this.resolveActorTransferEntries(data);
    const hasOnlyActorTransfers = shouldUseActorTransferPath(dropEntries, actorTransferEntries);
    if (hasOnlyActorTransfers) {
      if (!game.user?.isGM) {
        const sent = requestActorItemTransfer(this.actor, actorTransferEntries);
        if (!sent) safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
        return sent ? [] : null;
      }
      const reachedLimit = await this._reachedCarriedItemsLimit(data);
      if (reachedLimit) return null;
      const dropped = await this.applyActorToActorItemTransfer(actorTransferEntries, {
        createItemOptions: { [VOYAGE_XP_SKIP_CREATE_OPTION]: true }
      });
      return dropped;
    }

    const reachedLimit = await this._reachedCarriedItemsLimit(data);
    if (reachedLimit) return null;

    const purchase = await this.resolveDropPurchaseSummary(data);
    const preview = await this.buildDropDecisionPreview(data, purchase);
    if (!preview) {
      return this.callBaseOnDropItem(event, data);
    }
    const selectedAction = await this.promptDropDecision(preview);
    if (isDropDecisionClosed(selectedAction)) return null;

    let previousCurrency = null;
    let deductedBeforeDrop = false;
    const shouldBuy = isDropDecisionBuy(selectedAction);
    if (shouldBuy) {
      previousCurrency = this.getActorCurrencyCurrentValue();
      const purchaseState = resolveDropPurchaseState({
        purchase,
        currentCurrency: previousCurrency
      });
      if (purchaseState.reason === "invalid-price") {
        ui.notifications?.warn(t("BLOODMAN.Notifications.InvalidPurchasePrice"));
        return null;
      }
      if (purchaseState.reason === "insufficient-funds") {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughCurrency", {
          cost: formatCurrencyValue(purchaseState.totalCost),
          current: formatCurrencyValue(purchaseState.currentCurrency)
        }));
        return null;
      }
      if (purchaseState.shouldDeduct) {
        await this.applyActorUpdate({ "system.equipment.monnaiesActuel": purchaseState.nextCurrency });
        deductedBeforeDrop = true;
      }
    }

    const createItemOptions = shouldBuy
      ? undefined
      : { [VOYAGE_XP_SKIP_CREATE_OPTION]: true };

    try {
      const dropped = await this.withDropItemCreateOptions(createItemOptions, () => this.callBaseOnDropItem(event, data));
      if (!dropped && deductedBeforeDrop && previousCurrency != null) {
        await this.applyActorUpdate({ "system.equipment.monnaiesActuel": previousCurrency });
      }
      logSheetPerformance("actor-sheet.drop.item", {
        actorId: this.actor?.id || "",
        action: shouldBuy ? "buy" : "free",
        durationMs: Number(endPerfTimer(startedAt).toFixed(2))
      });
      return dropped;
    } catch (error) {
      if (deductedBeforeDrop && previousCurrency != null) {
        await this.applyActorUpdate({ "system.equipment.monnaiesActuel": previousCurrency });
      }
      logSheetPerformance("actor-sheet.drop.item-error", {
        actorId: this.actor?.id || "",
        durationMs: Number(endPerfTimer(startedAt).toFixed(2)),
        error: String(error?.message || error || "")
      });
      throw error;
    }
  }

  async withDropItemCreateOptions(createItemOptions, callback) {
    if (typeof callback !== "function") return null;
    const incomingOptions = createItemOptions && typeof createItemOptions === "object"
      ? createItemOptions
      : null;
    const previousOptions = this._dropItemCreateOptions && typeof this._dropItemCreateOptions === "object"
      ? this._dropItemCreateOptions
      : null;
    const nextOptions = previousOptions && incomingOptions
      ? { ...previousOptions, ...incomingOptions }
      : (incomingOptions || previousOptions || null);
    this._dropItemCreateOptions = nextOptions;
    try {
      return await callback();
    } finally {
      this._dropItemCreateOptions = previousOptions;
    }
  }

  getActivePrimaryTabId() {
    const root = getSheetElementWrapper(this);
    const activeTab = String(
      root?.find?.(".sheet-body .tab.active")?.first?.()?.data?.("tab")
      || root?.find?.(".sheet-tabs .item.active")?.first?.()?.data?.("tab")
      || ""
    ).trim().toLowerCase();
    return activeTab;
  }

  normalizeDropItemCreatePayload(itemData, options = {}) {
    const preserveOriginalType = options?.preserveOriginalType === true;
    const activeTab = this.getActivePrimaryTabId();
    const shouldRemapToObject = !preserveOriginalType && activeTab === "equipement";
    const source = Array.isArray(itemData) ? itemData : [itemData];
    const mapped = source.map(entry => {
      const clone = foundry.utils.deepClone(entry || {});
      const type = String(clone?.type || "").trim().toLowerCase();
      if (!shouldRemapToObject) return clone;
      if (type !== "pouvoir" && type !== "aptitude") return clone;
      clone.system = clone.system && typeof clone.system === "object" ? clone.system : {};
      clone.system.link = clone.system.link && typeof clone.system.link === "object"
        ? clone.system.link
        : {};
      clone.system.link.originalItemType = type;
      clone.type = "objet";
      return clone;
    });
    return Array.isArray(itemData) ? mapped : mapped[0];
  }

  extractTemplateChildrenFromDropItemData(itemData) {
    const parent = foundry.utils.deepClone(itemData || {});
    sanitizeItemSourceReferences(parent, { keepSourceReference: false });
    const parentType = String(parent?.type || "").trim().toLowerCase();
    if (!isItemLinkSupportedType(parentType)) {
      return {
        parentData: parent,
        templateEntries: []
      };
    }

    parent.system = parent.system && typeof parent.system === "object"
      ? parent.system
      : {};
    parent.system.link = parent.system.link && typeof parent.system.link === "object"
      ? parent.system.link
      : {};
    const templatesEnabled = toCheckboxBoolean(parent.system?.link?.equiperAvecEnabled, false);
    const templateEntries = templatesEnabled
      ? normalizeItemLinkTemplateEntries(parent.system?.link?.equiperAvecTemplates, { keepSourceReference: false })
      : [];
    parent.system.link.equiperAvecTemplates = [];
    parent.system.link.equiperAvec = [];
    parent.system.link.parentItemId = "";
    parent.system.link.equiperAvecEnabled = templateEntries.length > 0
      ? true
      : toCheckboxBoolean(parent.system.link.equiperAvecEnabled, false);
    return {
      parentData: parent,
      templateEntries
    };
  }

  async createDroppedItemsWithTemplateChildren(itemDataList, createItemOptions = null) {
    if (!this.actor?.createEmbeddedDocuments) return [];
    const source = Array.isArray(itemDataList) ? itemDataList : [itemDataList];
    const createdDocuments = [];
    for (const entry of source) {
      const { parentData, templateEntries } = this.extractTemplateChildrenFromDropItemData(entry);
      const createdParent = await this.actor.createEmbeddedDocuments("Item", [parentData], createItemOptions || undefined);
      const parentItem = Array.isArray(createdParent) ? createdParent[0] : null;
      if (!parentItem) continue;
      createdDocuments.push(parentItem);

      if (!templateEntries.length) continue;

      const childPayload = templateEntries
        .map(templateEntry => buildActorChildCreateDataFromItemTemplate(templateEntry, parentItem.id))
        .filter(Boolean);
      if (!childPayload.length) continue;

      const createdChildren = await this.actor.createEmbeddedDocuments("Item", childPayload, createItemOptions || undefined);
      const childIds = (createdChildren || [])
        .map(child => String(child?.id || "").trim())
        .filter(Boolean);
      createdDocuments.push(...(createdChildren || []));
      if (!childIds.length) continue;

      await parentItem.update({
        "system.link.equiperAvecEnabled": true,
        "system.link.equiperAvec": childIds
      });
    }
    return createdDocuments;
  }

  async _onDropItemCreate(itemData) {
    const createItemOptions = this._dropItemCreateOptions && typeof this._dropItemCreateOptions === "object"
      ? this._dropItemCreateOptions
      : null;
    const preserveOriginalType = Boolean(this._equiperAvecDropInProgress || createItemOptions?.bloodmanPreserveOriginalType);
    const normalizedItemData = this.normalizeDropItemCreatePayload(itemData, { preserveOriginalType });
    const source = (Array.isArray(normalizedItemData) ? normalizedItemData : [normalizedItemData])
      .map(entry => {
        const cloned = foundry.utils.deepClone(entry || {});
        sanitizeItemSourceReferences(cloned, { keepSourceReference: false });
        return cloned;
      });
    const hasTemplateChildren = source.some(entry => {
      const candidate = entry && typeof entry === "object" ? entry : {};
      const link = candidate.system?.link;
      if (!link || typeof link !== "object") return false;
      if (!toCheckboxBoolean(link.equiperAvecEnabled, false)) return false;
      return normalizeItemLinkTemplateEntries(link.equiperAvecTemplates).length > 0;
    });
    if (hasTemplateChildren) {
      return this.createDroppedItemsWithTemplateChildren(source, createItemOptions);
    }
    if (!createItemOptions) {
      return this.callBaseOnDropItemCreate(Array.isArray(normalizedItemData) ? source : source[0]);
    }
    const payload = Array.isArray(normalizedItemData)
      ? source
      : [source[0]];
    return this.actor?.createEmbeddedDocuments?.("Item", payload, createItemOptions);
  }

  async _reachedCarriedItemsLimit(data) {
    if (!isCarriedItemLimitedActorType(this.actor?.type)) return false;
    const entries = this.getDropEntries(data);
    const incomingCarriedItemCount = await computeIncomingCarriedItemCount({
      entries,
      targetActorId: String(this.actor?.id || ""),
      targetActorUuid: String(this.actor?.uuid || "")
    });
    if (incomingCarriedItemCount <= 0) return false;

    const carriedCount = this.actor.items
      .filter(item => isCarriedItemCountedForCarry(item, this.actor))
      .reduce((total, item) => total + getCarriedItemInventorySlots(item), 0);
    const carriedItemsLimit = getActorCarriedItemsLimit(this.actor);
    if (!isCarriedItemsLimitExceeded({
      currentCarriedCount: carriedCount,
      incomingCarriedCount: incomingCarriedItemCount,
      carriedItemsLimit
    })) return false;

    ui.notifications?.warn(t("BLOODMAN.Notifications.MaxCarriedItems", { max: carriedItemsLimit }));
    return true;
  }

  async _onDropTransportNpc(event, data) {
    const nativeEvent = event?.originalEvent || event;
    const transportZone = nativeEvent?.target?.closest?.("[data-transport-drop]")
      || event?.currentTarget?.closest?.("[data-transport-drop]")
      || null;
    if (!transportZone) return false;
    const actorDocumentClass = Actor?.implementation?.fromDropData ? Actor.implementation : Actor;
    let droppedActor = await actorDocumentClass?.fromDropData?.(data).catch(() => null);
    if (!droppedActor && data?.uuid) {
      droppedActor = await resolveTransportNpc(data.uuid);
    }
    if (!droppedActor && data?.id) {
      droppedActor = await resolveTransportNpc(data.id);
    }
    if (!droppedActor || !isTransportActorType(droppedActor.type)) {
      ui.notifications?.warn(tl(
        "BLOODMAN.Notifications.InvalidTransportActorDrop",
        "Deposez une fiche de personnage ou de personnage non-joueur dans Transport."
      ));
      return true;
    }

    const ref = String(data?.uuid || droppedActor.uuid || droppedActor.id || "").trim();
    if (!ref) return true;

    const refs = getTransportNpcRefs(this.actor);
    if (refs.includes(ref)) return true;
    const nextRefs = [...refs, ref];
    const updated = await this.applyActorUpdate({ "system.equipment.transportNpcs": nextRefs });
    if (updated) {
      foundry.utils.setProperty(this.actor, "system.equipment.transportNpcs", nextRefs);
      this.queueSheetRender(false);
    }
    return true;
  }

  async rollLuck() {
    if (!this.canActFromSheet()) return;
    if (this.actor.type !== "personnage") return;

    const roll = await createRoll("2d100").evaluate();
    const results = getRollValuesFromRoll(roll);
    const chanceValue = Number(results[0] || 0);
    const luckValue = Number(results[1] || 0);
    const success = luckValue <= chanceValue;
    const outcome = t(success ? "BLOODMAN.Rolls.Success" : "BLOODMAN.Rolls.Failure");
    const luckLabel = t("BLOODMAN.Common.LuckRoll");
    const actorName = String(this.actor.name || "").trim() || t("BLOODMAN.Common.Name");
    const safeActorName = escapeChatMarkup(actorName);
    const safeLuckLabel = escapeChatMarkup(luckLabel);
    const summary = buildCharacteristicSummaryFlavor({
      outcome,
      characteristicLabel: luckLabel,
      rollTotal: luckValue,
      success
    });
    const content = `<div class="bm-char-roll-result bm-luck-roll-result">${summary}<p><strong>${safeActorName}</strong> - ${safeLuckLabel}</p><p><small>D1: <strong>${chanceValue}</strong> | D2: <strong>${luckValue}</strong></small></p></div>`;
    let usedDice3d = false;
    try {
      if (game?.dice3d && typeof game.dice3d.showForRoll === "function") {
        await game.dice3d.showForRoll(roll, game.user, true);
        usedDice3d = true;
      }
    } catch (error) {
      bmLog.warn("[bloodman] luck:dice3d feedback failed", error);
    }
    const diceSound = String(CONFIG?.sounds?.dice || "").trim();

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content,
      flags: buildChatRollFlags(CHAT_ROLL_TYPES.LUCK, {
        luckRoll: {
          chance: chanceValue,
          roll: luckValue,
          outcome
        }
      }),
      ...(usedDice3d || !diceSound ? {} : { sound: diceSound })
    });
  }

  async handleCharacteristicRoll(key) {
    if (!this.canActFromSheet()) return;
    if (!key) return;
    this.markCharacteristicReroll(key);
    await doCharacteristicRoll(this.actor, key);
    if (this.actor.type === "personnage") {
      await this.markXpProgress(key);
    }
    this.render(false);
  }

  async rerollCharacteristic(key) {
    if (!this.canActFromSheet()) return;
    const plan = resolveCharacteristicRerollPlan({
      actorType: this.actor?.type,
      requestedKey: key,
      lastRollKey: this._lastCharacteristicRollKey,
      isRerollWindowActive: this.isRerollWindowActive(this._lastCharacteristicRollAt),
      isGM: Boolean(game.user?.isGM),
      currentPP: toFiniteNumber(this.actor?.system?.resources?.pp?.current, 0),
      currentChaos: this.actor?.type === "personnage-non-joueur" ? getChaosValue() : 0,
      ppCost: CHARACTERISTIC_REROLL_PP_COST,
      npcChaosCost: CHAOS_COST_NPC_REROLL
    });
    if (!plan.mode) return;

    if (!plan.allowed) {
      if (plan.reason === "not-enough-pp") {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughPPReroll", { cost: CHARACTERISTIC_REROLL_PP_COST }));
      } else if (plan.reason === "not-enough-chaos") {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughChaosReroll"));
        this.render(false);
      }
      return;
    }

    if (plan.mode === "player") {
      const resourceUpdated = await this.applyActorUpdate({ "system.resources.pp.current": plan.nextPP }, {
        bloodmanAllowVitalResourceUpdate: true
      });
      if (!resourceUpdated) return;
      await doCharacteristicRoll(this.actor, key, { reroll: true });
      await requestChaosDelta(CHAOS_PER_PLAYER_REROLL, { actor: this.actor });
      this.markCharacteristicReroll(key);
      this.render(false);
      return;
    }

    await applyChaosDelta({ getValue: getChaosValue, setValue: setChaosValue }, -CHAOS_COST_NPC_REROLL);
    await doCharacteristicRoll(this.actor, key, { reroll: true });
    this.markCharacteristicReroll(key);
    this.render(false);
  }

  clearCharacteristicReroll(key) {
    if (!key || this._lastCharacteristicRollKey !== key) return;
    this.clearCharacteristicRerollState();
    this.render(false);
  }

  async markXpProgress(key) {
    if (this.actor.type !== "personnage") return;
    const progress = resolveCharacteristicXpProgress({
      xpValue: this.actor?.system?.characteristics?.[key]?.xp,
      defaultSlots: 3
    });
    if (!progress.updated) return;
    await this.applyActorUpdate({ [`system.characteristics.${key}.xp`]: progress.xp });
    foundry.utils.setProperty(this.actor, `system.characteristics.${key}.xp`, progress.xp);
    if (progress.shouldPromptGrowth) this.promptGrowthRoll(key);
  }

  // State of the buttons of an item, as its row shows them (src/rules/item-actions.mjs).
  getItemActionState(item) {
    const runtimeType = getItemRuntimeType(item);
    return {
      runtimeType,
      ...resolveItemActionState({
        item,
        runtimeType,
        activated: this.isPowerActivated(item?.id),
        isPlayerActor: this.actor?.type === "personnage"
      })
    };
  }

  // Damage die of any item: its ammunition when it fires at distance, its PP cost when it is not
  // usable (a usable item paid on USE), one use spent, then the reroll offer.
  async rollItemDamage(item) {
    if (!this.canActFromSheet()) return;
    if (!item) return;
    const state = this.getItemActionState(item);
    if (!state.showDamage) return;
    const payOnRoll = !state.usable;
    const result = await doDamageRoll(this.actor, item, {
      formula: state.damageFormula,
      weaponCategory: resolveItemWeaponCategory(item, state.runtimeType),
      itemType: state.runtimeType,
      canRoll: () => !payOnRoll || canApplyPowerCost(this.actor, item),
      spendResources: () => !payOnRoll || applyPowerCost(this.actor, item)
    });
    if (!result) return;
    await playItemAudio(item);
    const consumption = await this.consumeSingleUseItem(item);
    if (consumption.exhausted) {
      this.clearItemReroll(item.id);
      this.render(false);
      return;
    }
    if (result?.context) {
      result.context.kind = "item-damage";
      result.context.itemType = String(state.runtimeType || item.type || "");
      this.markItemReroll(item.id, result.context);
    }
    this.render(false);
  }

  // Heal die of any item, on the selected token (one at most) or on the character itself.
  async rollItemHeal(item) {
    if (!this.canActFromSheet()) return;
    if (!item) return;
    const state = this.getItemActionState(item);
    if (!state.showHeal) return;
    const targetActor = this.resolveHealTargetActor(this.actor);
    if (!targetActor) return;
    if (!state.usable) {
      const paid = await applyPowerCost(this.actor, item);
      if (!paid) return;
    }
    const result = await doHealRoll(this.actor, item, {
      formula: state.healFormula,
      targetActor,
      consumeItem: false
    });
    if (!result) return;
    await playItemAudio(item);
    const consumption = await this.consumeSingleUseItem(item);
    if (consumption.exhausted) this.clearItemReroll(item.id);
    // A heal ends the use, as for the powers.
    if (state.usable) this.markPowerActivated(item.id, false);
    this.render(false);
  }

  getAmmoPoolState() {
    return getActorAmmoPoolState(this.actor);
  }

  async addAmmoLine() {
    if (!this.actor || !Boolean(this.actor?.isOwner || isAssistantOrHigherRole(game.user?.role))) return;
    const { ammoPool, ammoActiveIndex } = this.getAmmoPoolState();
    const nextAmmoPool = [...ammoPool, buildDefaultAmmoLine()];
    await this.applyActorUpdate(
      {
        "system.ammoPool": nextAmmoPool,
        "system.ammoActiveIndex": ammoActiveIndex
      },
      { bloodmanAllowAmmoUpdate: true }
    );
    this.render(false);
  }

  async removeActiveAmmoLine() {
    if (!this.actor || !Boolean(this.actor?.isOwner || isAssistantOrHigherRole(game.user?.role))) return;
    const { ammoPool, ammoActiveIndex } = this.getAmmoPoolState();
    if (ammoPool.length <= 1) return;
    const nextAmmoPool = ammoPool.filter((_, index) => index !== ammoActiveIndex);
    const nextAmmoActiveIndex = Math.max(0, Math.min(ammoActiveIndex, nextAmmoPool.length - 1));
    await this.applyActorUpdate(
      {
        "system.ammoPool": nextAmmoPool,
        "system.ammoActiveIndex": nextAmmoActiveIndex
      },
      { bloodmanAllowAmmoUpdate: true }
    );
    this.render(false);
  }

  async selectAmmoLine(index) {
    if (!this.actor || !Number.isInteger(index) || index < 0) return;
    const { ammoPool, ammoActiveIndex } = this.getAmmoPoolState();
    const nextAmmoActiveIndex = clampAmmoActiveIndex(index, ammoPool, ammoActiveIndex);
    if (nextAmmoActiveIndex === ammoActiveIndex) return;
    await this.applyActorUpdate(
      { "system.ammoActiveIndex": nextAmmoActiveIndex },
      { bloodmanAllowAmmoUpdate: true }
    );
    this.render(false);
  }

  async reloadWeapon(item) {
    if (!this.canActFromSheet()) return;
    const ammoState = this.getAmmoPoolState();
    const reloadPlan = resolveWeaponReloadPlan({
      item,
      actorAmmoData: ammoState?.ammo || this.actor?.system?.ammo
    });
    if (!reloadPlan.ok) {
      if (reloadPlan.reason === "no-ammo") {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NoAmmo"));
        markAmmoEmptyAlert(this.actor);
      }
      return;
    }

    try {
      await this.applyActorUpdate(
        {
          "system.ammo.stock": reloadPlan.nextStock,
          "system.ammo.value": reloadPlan.nextStock
        },
        { bloodmanAllowAmmoUpdate: true }
      );
      await item.update({ "system.loadedAmmo": reloadPlan.nextMagazine });
      // The reload sound of the weapon (item sheet, under damage and ammunition), heard by everyone.
      void playItemAudio(item, { field: "reloadAudioFile", delayMs: 0 });
      notifyGameMastersOfReload(this.actor, item, { loaded: reloadPlan.nextMagazine, stock: reloadPlan.nextStock });
    } catch (error) {
      bmLog.warn("[bloodman] weapon reload: loaded ammo update failed", {
        actorId: this.actor?.id,
        itemId: item?.id,
        nextStock: reloadPlan.nextStock,
        nextMagazine: reloadPlan.nextMagazine,
        error
      });
      safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
    }
    this.render(false);
  }

  async rollSimpleAttack() {
    if (!this.canActFromSheet()) return;
    if (!this.actor) return;
    const sourceName = getSimpleAttackRerollLabel();
    const damageDialog = {
      variant: "simple-attack",
      rememberConfig: false
    };
    const result = await doDirectDamageRoll(this.actor, "1d4", sourceName, {
      itemId: SIMPLE_ATTACK_REROLL_ID,
      itemType: "arme",
      itemName: sourceName,
      damageDialog
    });
    if (!result) return;
    if (result?.context) {
      result.context.kind = "item-damage";
      result.context.itemId = String(result.context.itemId || SIMPLE_ATTACK_REROLL_ID);
      result.context.itemType = "arme";
      result.context.itemName = String(result.context.itemName || sourceName);
      this.markItemReroll(SIMPLE_ATTACK_REROLL_ID, result.context);
    }
    this.render(false);
  }

  // SHOW TO THE GM of an ability that is not usable: the GM gets its window, nothing is spent.
  async showItemToGm(item) {
    if (!this.canActFromSheet()) return;
    if (!item) return;
    const state = this.getItemActionState(item);
    emitPowerUsePopup(this.actor, buildRuntimeTypedItem(item, state.runtimeType), {
      fromUseButton: true,
      includeRequesterUser: true,
      damageFormula: state.damageFormula,
      healFormula: state.healFormula
    });
  }

  resolveHealTargetActor(defaultActor = this.actor) {
    const fallbackActor = defaultActor || this.actor || null;
    const targets = Array.from(game.user?.targets || []);
    if (!targets.length) return fallbackActor;
    if (targets.length > 1) {
      ui.notifications?.warn(tl("BLOODMAN.Notifications.HealSingleTargetOnly", "Selectionnez une seule cible pour le soin."));
      return null;
    }
    const token = targets[0];
    const targetActor = token?.actor || token?.document?.actor || token?.object?.actor || null;
    if (!targetActor) {
      ui.notifications?.warn(tl("BLOODMAN.Notifications.HealTargetResolveFailed", "Impossible de resoudre la cible de soin."));
      return null;
    }
    return targetActor;
  }

  // USE (EAT for a ration) of any usable item: it pays the PP cost and tells the GM. An item with a
  // die then shows its die; without a die, USE is the whole action (sound and one use spent).
  async useItem(item) {
    if (!this.canActFromSheet()) return;
    if (!item) return;
    const state = this.getItemActionState(item);
    if (!state.usable) return;
    const paid = await applyPowerCost(this.actor, item);
    if (!paid) return;
    emitPowerUsePopup(this.actor, buildRuntimeTypedItem(item, state.runtimeType), {
      fromUseButton: true,
      includeRequesterUser: true,
      damageFormula: state.damageFormula,
      healFormula: state.healFormula
    });
    if (state.hasDice) {
      this.markPowerActivated(item.id, true);
    } else {
      await playItemAudio(item, { delayMs: 0 });
      const consumption = await this.consumeSingleUseItem(item);
      if (consumption.exhausted) this.clearItemReroll(item.id);
    }
    this.render(false);
  }

  async rerollItemRoll(itemId) {
    if (!this.canActFromSheet()) return;
    // The actor may have several open sheets. Share the guard between them.
    if (this.actor?._bloodmanItemRerollInFlight) return;
    if (this.actor) this.actor._bloodmanItemRerollInFlight = true;
    try {
      return await this._performItemDamageReroll(itemId);
    } catch (error) {
      bmLog.error("reroll:failed", { error });
      ui.notifications?.warn(t("BLOODMAN.Notifications.RerollNotConfirmed"));
    } finally {
      if (this.actor) delete this.actor._bloodmanItemRerollInFlight;
    }
  }

  canApplyRerollLocally(targets = []) {
    return targets.every(target => {
      const tokenDoc = target?.tokenUuid ? compatFromUuidSync(target.tokenUuid) : null;
      const actor = tokenDoc?.actor || game.actors?.get(String(target?.actorId || "")) || null;
      return Boolean(actor?.isOwner);
    });
  }

  async _performItemDamageReroll(itemId) {
    const rerollSource = this.resolveRerollSourceForItemId(itemId);
    if (!rerollSource) return;
    const { itemId: rerollItemId, itemName, itemType: runtimeType } = rerollSource;
    if (!isDamageRerollItemType(runtimeType)) return;
    const state = this.getItemRerollState();
    const context = normalizeItemRerollContext(state?.damage, runtimeType);
    if (!context || state?.itemId !== rerollItemId) return;
    if (!isItemRerollContextValid(context)) return;
    if (shouldBlockByRerollWindow(this.actor?.type, this.isRerollWindowActive(state?.at))) return;
    // A roll made without a target is rerolled the same way: a new die in the chat, nothing applied,
    // whatever token is targeted now.
    const withoutTarget = !Array.isArray(context.targets) || context.targets.length === 0;
    if (!withoutTarget) {
      const targetResolution = resolveItemRerollTargets({
        contextTargets: context.targets,
        selectedTargets: Array.from(game.user.targets || []),
        requestedTotalDamage: Number(context.totalDamage || 0)
      });
      const targets = targetResolution.targets;
      if (targetResolution.fallbackUsed) context.targets = targets;
      if (!targets.length) {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NoTargetSelected"));
        return;
      }
      if (!this.isDamageRerollReady({ ...context, targets })) {
        ui.notifications?.warn(t("BLOODMAN.Notifications.RerollNotReady"));
        this.render(false);
        return;
      }
      // Without a GM (or an assistant) connected, a player can only change the targets they own.
      // The reroll is refused before any PP is spent when one target belongs to someone else.
      if (!game.user?.isGM && !game.users?.activeGM && !this.canApplyRerollLocally(targets)) {
        ui.notifications?.warn(tl("BLOODMAN.Notifications.RerollRequiresGM", "Aucun MJ connecte pour appliquer la relance. Aucun PP n'a ete depense."));
        return;
      }
    }

    const validationMeta = {
      rollId: context.rollId,
      attackerId: context.attackerId || this.actor.id,
      itemId: rerollItemId,
      itemType: context.itemType
    };

    const resourcePlan = resolveItemRerollResourcePlan({
      actorType: this.actor?.type,
      isGM: Boolean(game.user?.isGM),
      currentPP: toFiniteNumber(this.actor?.system?.resources?.pp?.current, 0),
      currentChaos: this.actor?.type === "personnage-non-joueur" ? getChaosValue() : 0,
      ppCost: CHARACTERISTIC_REROLL_PP_COST,
      npcChaosCost: CHAOS_COST_NPC_REROLL
    });
    if (!resourcePlan.mode) return;

    if (resourcePlan.mode === "player") {
      if (!resourcePlan.allowed) {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughPPReroll", { cost: CHARACTERISTIC_REROLL_PP_COST }));
        return;
      }
      const resourceUpdated = await this.applyActorUpdate({ "system.resources.pp.current": resourcePlan.nextPP }, {
        bloodmanAllowVitalResourceUpdate: true
      });
      if (!resourceUpdated) return;
      const nextPP = toFiniteNumber(this.actor.system.resources?.pp?.current, 0);
      const expectedPP = resourcePlan.nextPP;
      logDamageRerollValidation("resource-player-pp", {
        ...validationMeta,
        before: resourcePlan.currentPP,
        after: nextPP,
        expected: expectedPP,
        cost: CHARACTERISTIC_REROLL_PP_COST,
        okResource: validateNumericEquality(nextPP, expectedPP)
      });
      await requestChaosDelta(CHAOS_PER_PLAYER_REROLL, { actor: this.actor });
    } else {
      if (!resourcePlan.allowed) {
        ui.notifications?.warn(t("BLOODMAN.Notifications.NotEnoughChaosReroll"));
        this.render(false);
        return;
      }
      await applyChaosDelta({ getValue: getChaosValue, setValue: setChaosValue }, -CHAOS_COST_NPC_REROLL);
      const nextChaos = getChaosValue();
      const expectedChaos = resourcePlan.nextChaos;
      logDamageRerollValidation("resource-gm-chaos", {
        ...validationMeta,
        before: resourcePlan.currentChaos,
        after: nextChaos,
        expected: expectedChaos,
        cost: CHAOS_COST_NPC_REROLL,
        okResource: validateNumericEquality(nextChaos, expectedChaos)
      });
    }

    const rollEval = await evaluateRerollDamageFormula(context.formula || "1d4", context.rollKeepHighest === true);
    const roll = rollEval.roll;
    const rollResults = Array.isArray(rollEval.rollResults) ? rollEval.rollResults : [];
    const totalDamage = Math.max(0, Number(rollEval.rawTotal || 0) + Math.max(0, Number(context.bonusBrut || 0)));
    const modeTag = String(rollEval.modeTag || "");
    const allocations = buildRerollAllocations(context, totalDamage);
    context.totalDamage = totalDamage;
    context.rollResults = rollResults;
    context.targets = allocations;
    const penetrationValue = Math.max(0, Number(context.penetration || 0));
    const hasActiveGM = game.users?.some(user => user.active && user.isGM) || false;
    const rerollTargetNames = allocations
      .map(entry => String(entry?.targetName || "").trim())
      .filter(Boolean);

    const flavorTag = [modeTag, t("BLOODMAN.Common.Reroll")].filter(Boolean).join(" | ");
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: buildDamageRollFlavorMarkup({
        attackerName: this.actor?.name || tl("BLOODMAN.Common.Name", "Attaquant"),
        targetNames: rerollTargetNames,
        formula: String(context?.formula || "").trim() || "1d4",
        rollResults,
        bonusBrut: context?.bonusBrut,
        penetration: context?.penetration,
        totalDamage,
        sourceName: itemName || String(context?.itemName || ""),
        modeTag: flavorTag
      }),
      flags: buildChatRollFlags(CHAT_ROLL_TYPES.DAMAGE, { chatRollReroll: true })
    });

    if (!allocations.length) {
      this.markItemReroll(rerollItemId, context);
      this.render(false);
      return;
    }

    if (!isCurrentUserPrimaryPrivilegedOperator() && hasActiveGM) {
      for (const target of allocations) target.pending = true;
      const delivery = await relayItemRerollToGMs({
        context,
        itemId: rerollItemId,
        itemType: runtimeType,
        itemName: itemName || String(context.itemName || ""),
        actorId: this.actor.id,
        attackerUserId: game.user?.id || "",
        totalDamage,
        rollResults,
        allocations
      });
      if (!delivery.sent) throw new Error("Le message de relance n'a pas pu etre transmis au MJ.");
      this.markItemReroll(rerollItemId, context);
      this.render(false);
      return;
    }

    await applyLocalItemRerollTargets({
      allocations,
      penetrationValue,
      damageContext: {
        attackerId: context.attackerId || this.actor.id,
        attackerName: this.actor?.name || "",
        sourceName: itemName || String(context?.itemName || ""),
        formula: String(context?.formula || "").trim() || "1d4",
        rollResults,
        bonusBrut: context?.bonusBrut,
        totalDamage
      },
      validationMeta,
      defaultTargetName: "Cible"
    });
    this.markItemReroll(rerollItemId, context);
    this.render(false);
  }

  getItemRerollState() {
    return this.actor?._lastItemReroll || this._lastItemReroll || null;
  }

  setItemRerollState(state) {
    this._lastItemReroll = state;
    if (this.actor) this.actor._lastItemReroll = state;
  }

  clearItemRerollState() {
    this._lastItemReroll = null;
    if (this.actor) {
      this.actor._lastItemReroll = null;
      this.actor._lastDamageReroll = null;
    }
    if (this._itemRerollTimer) {
      clearTimeout(this._itemRerollTimer);
      this._itemRerollTimer = null;
    }
  }

  clearItemReroll(itemId) {
    const state = this.getItemRerollState();
    const currentItemId = state?.itemId || "";
    if (!currentItemId) return;
    if (itemId && currentItemId !== itemId) return;
    this.clearItemRerollState();
    this.render(false);
  }

  isDamageRerollReady(context) {
    return isDamageRerollContextReady(context);
  }

  isRerollWindowActive(timestamp) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return false;
    return Date.now() - value < REROLL_VISIBILITY_MS;
  }

  scheduleRerollExpiry(kind) {
    if (this.actor?.type === "personnage") return;
    const timerKey = kind === "item" ? "_itemRerollTimer" : "_charRerollTimer";
    if (this[timerKey]) {
      clearTimeout(this[timerKey]);
      this[timerKey] = null;
    }

    const timestamp = kind === "item" ? this.getItemRerollState()?.at : this._lastCharacteristicRollAt;
    if (!this.isRerollWindowActive(timestamp)) return;
    const remaining = Math.max(0, REROLL_VISIBILITY_MS - (Date.now() - Number(timestamp)));
    this[timerKey] = setTimeout(() => {
      if (kind === "item") this.clearItemRerollState();
      else this.clearCharacteristicRerollState();
      this.render(false);
    }, remaining);
  }

  markCharacteristicReroll(key) {
    if (!key) return;
    this._lastCharacteristicRollKey = key;
    this._lastCharacteristicRollAt = Date.now();
    this.scheduleRerollExpiry("characteristic");
  }

  clearCharacteristicRerollState() {
    this._lastCharacteristicRollKey = "";
    this._lastCharacteristicRollAt = 0;
    if (this._charRerollTimer) {
      clearTimeout(this._charRerollTimer);
      this._charRerollTimer = null;
    }
  }

  markItemReroll(itemId, damageContext = null) {
    const normalizedItemId = String(itemId || "").trim();
    if (!normalizedItemId) return;
    const rerollSource = this.resolveRerollSourceForItemId(normalizedItemId);
    const damage = damageContext || this.actor?._lastDamageReroll || null;
    if (damage) {
      if (!damage.itemId) damage.itemId = normalizedItemId;
      damage.kind = String(damage.kind || "item-damage");
      damage.itemType = String(damage.itemType || rerollSource?.itemType || "").toLowerCase();
      if (!damage.itemName && rerollSource?.itemName) damage.itemName = rerollSource.itemName;
      if (damage.kind !== "item-damage" || !isDamageRerollItemType(damage.itemType)) return;
    }
    if (this.actor && damage) this.actor._lastDamageReroll = damage;
    this.setItemRerollState({ itemId: normalizedItemId, at: Date.now(), damage });
    this.scheduleRerollExpiry("item");
  }

  async rollGrowth(key) {
    if (!this.canActFromSheet()) return;
    if (!key) return;
    if (this.actor.type !== "personnage") return;
    // One test for three ticked boxes. The window and the arrow of the sheet can both ask for it:
    // the first one empties the boxes, the second one then finds nothing to test.
    const xp = this.actor.system.characteristics?.[key]?.xp;
    if (!Array.isArray(xp) || xp.length !== 3 || !xp.every(value => toCheckboxBoolean(value, false))) return;
    if (this.actor._bloodmanGrowthRollInFlight) return;
    this.actor._bloodmanGrowthRollInFlight = true;
    try {
      await doGrowthRoll(this.actor, key);
    } finally {
      this.actor._bloodmanGrowthRollInFlight = false;
    }
    this.render(false);
  }

  promptGrowthRoll(key) {
    if (this.actor.type !== "personnage") return;
    const labelKey = CHARACTERISTICS.find(c => c.key === key)?.labelKey || "";
    const label = labelKey ? t(labelKey) : key;
    const escapeHtml = escapeChatMarkup;
    const fallbackPrompt = `Lancer un jet d'experience pour ${label} ?`;
    const localizedPrompt = tl("BLOODMAN.Dialogs.Growth.Prompt", fallbackPrompt, { label });
    const promptText = String(localizedPrompt || fallbackPrompt)
      .replace(/<\/?strong>/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    const content = `<div class="bm-growth-dialog">
      <div class="bm-growth-shell">
        <div class="bm-growth-head">
          <div class="bm-growth-icon-wrap" aria-hidden="true">
            <div class="bm-growth-icon-ring"><i class="fa-solid fa-arrow-trend-up"></i></div>
          </div>
          <div class="bm-growth-head-copy">
            <p class="bm-growth-eyebrow">${escapeHtml(tl("BLOODMAN.Chat.RollTypes.Experience", "Experience"))}</p>
            <p class="bm-growth-prompt">${escapeHtml(promptText)}</p>
          </div>
        </div>
      </div>
    </div>`;
    renderBloodmanDialog(
      {
        title: t("BLOODMAN.Dialogs.Growth.Title"),
        content,
        buttons: {
          roll: {
            label: t("BLOODMAN.Common.Roll"),
            callback: async () => this.rollGrowth(key)
          },
          cancel: {
            label: t("BLOODMAN.Common.Cancel")
          }
        },
        default: "roll"
      },
      {
        classes: ["bloodman-growth-dialog"],
        width: 430
      }
    );
  }
}

// NPC behaviour, copied onto BloodmanNpcSheetV2 the same way.
class BloodmanNpcSheet extends BloodmanActorSheet {
  activateBloodmanNpcListeners(html) {
    html.find(".npc-role-toggle").change(ev => {
      const input = ev.currentTarget;
      const role = input.dataset.role || "";
      const nextRole = input.checked ? role : "";
      if (input.checked) {
        html.find(".npc-role-toggle").not(input).prop("checked", false);
      }
      this.applyActorUpdate({ "system.npcRole": nextRole });
    });

  }
}

const ResolvedBloodmanActorSheetV2Base = getHandlebarsActorSheetV2Base();
const BloodmanActorSheetV2Base = ResolvedBloodmanActorSheetV2Base || class {};

class BloodmanActorSheetV2 extends BloodmanActorSheetV2Base {
  constructor(options = {}, ...args) {
    const firstArgIsActor = options?.documentName === "Actor" || options?.constructor?.documentName === "Actor";
    const optionData = firstArgIsActor ? (args[0] || {}) : options;
    const document = firstArgIsActor ? options : (optionData?.document || optionData?.object || optionData?.actor || null);
    const normalizedOptions = document
      ? { ...optionData, document }
      : optionData;
    super(normalizedOptions, ...(firstArgIsActor ? args.slice(1) : args));
    this.captureTokenDocumentReference(optionData?.token || document?.token || null);
    this.sanitizeStoredSheetOptions();
  }

  static DEFAULT_OPTIONS = foundry.utils.mergeObject(BloodmanActorSheetV2Base.DEFAULT_OPTIONS || {}, {
    id: "bloodman-actor-{id}",
    classes: ["bloodman", "sheet", "actor", "bm-actor-window"],
    tag: "div",
    position: {
      width: ACTOR_SHEET_DEFAULT_WIDTH,
      height: ACTOR_SHEET_DEFAULT_HEIGHT
    },
    window: {
      resizable: true,
      minimizable: true
    },
    form: {
      submitOnChange: false,
      closeOnSubmit: false,
      handler: handleBloodmanActorSheetV2Submit
    }
  }, { inplace: false });

  static PARTS = {
    sheet: {
      template: PLAYER_ACTOR_SHEET_TEMPLATE_PATH,
      root: true
    }
  };

  get actor() {
    return this.document;
  }

  get token() {
    return this._bloodmanTokenDocument || this.document?.token || null;
  }

  sanitizeStoredSheetOptions() {
    if (Object.isFrozen(this.options)) return;
    return BloodmanActorSheet.prototype.sanitizeStoredSheetOptions.call(this);
  }

  async _prepareContext(options = {}) {
    const startedAt = startPerfTimer();
    registerBloodmanHandlebarsHelpers();
    const context = typeof super._prepareContext === "function"
      ? await super._prepareContext(options)
      : {};
    const data = {
      ...buildActorSheetBaseData(this, options),
      ...context,
      actor: this.actor,
      data: this.actor,
      document: this.actor,
      system: this.actor?.system || {}
    };
    const preparedData = this.prepareBloodmanActorSheetData(data, options);
    logSheetPerformance("actor-sheet-v2.prepareContext", {
      actorId: this.actor?.id || "",
      actorType: this.actor?.type || "",
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
    return preparedData;
  }

  async _onRender(context, options) {
    const startedAt = startPerfTimer();
    const documentSheetV2 = globalThis.foundry?.applications?.api?.DocumentSheetV2;
    if (documentSheetV2?.prototype?._onRender) {
      await documentSheetV2.prototype._onRender.call(this, context, options);
    } else if (typeof super._onRender === "function") {
      await super._onRender(context, options);
    }
    const jq = globalThis.jQuery || globalThis.$;
    const sheetRoot = this.ensureBloodmanSheetRootClasses(this.resolveBloodmanSheetRenderRoot());
    this._bloodmanElementWrapper = typeof jq === "function" ? jq(sheetRoot) : sheetRoot;
    this.ensureUsableActorSheetPosition();
    this.activateBloodmanActorListeners(this._bloodmanElementWrapper);
    this.getTextAutosave().attach(this.element);
    this.applySheetFoldState(this._bloodmanElementWrapper);
    this.watchSheetResizeHandle();
    this.renderBloodmanWindowBrand();
    this._debugActorSheetRenderCount = Number(this._debugActorSheetRenderCount || 0) + 1;
    logSheetPerformance("actor-sheet-v2.render", {
      actorId: this.actor?.id || "",
      renderCount: this._debugActorSheetRenderCount,
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
  }

  // Notes and other text fields: saved while typing, when the sheet closes, and kept as they are
  // (text, cursor) when the sheet redraws itself before they are saved.
  getTextAutosave() {
    this._bmTextAutosave ||= createTextAutosave({
      isEligible: control => this.shouldPersistGenericActorSheetControl(control),
      // A calculation half typed in the money box ("100-") means nothing: saved when left only.
      saveWhileTyping: control => control?.name !== CURRENCY_CURRENT_PATH,
      save: control => (isBlankNameControl(control) ? null : this.persistGenericActorSheetControl(control)),
      onError: (error, name) => bmLog.warn("actor-sheet:text autosave failed", { actorId: this.actor?.id || "", name, error })
    });
    return this._bmTextAutosave;
  }

  _replaceHTML(result, content, options) {
    const autosave = this.getTextAutosave();
    const drafts = autosave.captureDrafts(content);
    // Where the item rows are before the new drawing: they glide from there to their new place.
    this.getSheetMotion().captureBeforeRender(this.element);
    // Where the player had scrolled. Foundry cannot keep it: the new HTML has every tab closed,
    // so the body is too short to hold that position until the open tab comes back below.
    const bodyScroll = content?.querySelector?.(".sheet-body")?.scrollTop || 0;
    if (typeof super._replaceHTML === "function") {
      autosave.runReplacement(this.element, () => super._replaceHTML(result, content, options));
    }
    // The new HTML has every tab closed: the open tab comes back first, so that the field being
    // typed in is visible and can take its focus back.
    applyActiveSheetTab(content, this._bloodmanActivePrimaryTab || "equipement");
    const body = bodyScroll > 0 ? content.querySelector(".sheet-body") : null;
    if (body) body.scrollTop = bodyScroll;
    autosave.restoreDrafts(content, drafts);
    // A calculation being typed in the money box: its result comes back under the box.
    this.refreshCurrencyPreview(content?.querySelector?.(`input[name="${CURRENCY_CURRENT_PATH}"]`));
  }

  // The window header keeps Foundry's native controls; the brand and the characteristics
  // lock live next to them. The lock sits outside the sheet form, so it gets its own listener.
  // Player and NPC sheets share the characteristic values, locked by default: both need the lock.
  renderBloodmanWindowBrand() {
    const header = this.window?.header;
    if (!(header instanceof HTMLElement)) return;
    header.querySelector(":scope > .bm-window-brand")?.remove();
    const brand = document.createElement("div");
    brand.className = "bm-window-brand";
    if (this.actor?.type === PLAYER_ACTOR_TYPE || this.actor?.type === NPC_ACTOR_TYPE) {
      const lock = document.createElement("button");
      lock.type = "button";
      lock.className = "header-control bm-sheet-lock";
      lock.innerHTML = `<span class="bm-sheet-lock-knob"><i class="fa-solid fa-lock" aria-hidden="true"></i></span>`;
      lock.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        this.toggleCharacteristicsEditLock();
      });
      this.applyBloodmanWindowLockState(lock);
      brand.append(lock);
    }
    const logo = document.createElement("span");
    logo.className = "bm-window-logo";
    logo.textContent = "BLOODMAN";
    brand.append(logo);
    header.prepend(brand);
  }

  // The lock button is updated in place, so its knob slides instead of jumping.
  applyBloodmanWindowLockState(lock = this.window?.header?.querySelector?.(".bm-sheet-lock")) {
    if (!(lock instanceof HTMLElement)) return;
    const canToggle = canCurrentUserEditCharacteristics();
    const unlocked = canToggle && Boolean(this._characteristicsEditEnabled);
    const label = canToggle
      ? t(unlocked ? "BLOODMAN.Sheet.LockCharacteristics" : "BLOODMAN.Sheet.UnlockCharacteristics")
      : t("BLOODMAN.Sheet.CharacteristicsLocked");
    lock.classList.toggle("is-unlocked", unlocked);
    lock.classList.toggle("is-locked", !unlocked);
    lock.disabled = !canToggle;
    lock.dataset.tooltip = label;
    lock.setAttribute("aria-label", label);
    lock.setAttribute("aria-pressed", String(unlocked));
    const icon = lock.querySelector(".bm-sheet-lock-knob i");
    if (icon) icon.className = `fa-solid ${unlocked ? "fa-lock-open" : "fa-lock"}`;
  }

  toggleCharacteristicsEditLock() {
    if (!canCurrentUserEditCharacteristics()) return;
    this._characteristicsEditEnabled = !this._characteristicsEditEnabled;
    const root = this._bloodmanElementWrapper || getSheetElementWrapper(this);
    this.applyActorSheetInteractivePermissions(root);
    if (this.window?.header?.querySelector?.(".bm-sheet-lock")) this.applyBloodmanWindowLockState();
    else this.renderBloodmanWindowBrand();
    if (this._characteristicsEditEnabled) this.flashUnlockedCharacteristicInputs(root);
  }

  // Unlocking lights up the base values for a moment, one after the other.
  flashUnlockedCharacteristicInputs(rootLike = null) {
    const root = getHTMLElementFromHtmlLike(rootLike) || getSheetHTMLElement(this);
    if (!root) return;
    const inputs = Array.from(root.querySelectorAll(CHARACTERISTIC_BASE_INPUT_SELECTOR));
    inputs.forEach((input, index) => {
      input.classList.remove("bm-unlock-flash");
      input.style.setProperty("--bm-unlock-delay", `${index * 35}ms`);
      void input.offsetWidth;
      input.classList.add("bm-unlock-flash");
    });
    clearTimeout(this._bmUnlockFlashTimer);
    this._bmUnlockFlashTimer = setTimeout(() => {
      for (const input of inputs) input.classList.remove("bm-unlock-flash");
    }, 1200);
  }

  resolveBloodmanSheetRenderRoot() {
    const candidates = [];
    const seen = new Set();
    const addCandidate = element => {
      if (!element || typeof element !== "object" || seen.has(element)) return;
      seen.add(element);
      if (element.matches?.(".bloodman-sheet")) candidates.push(element);
      if (
        element.querySelector?.(".sheet-header")
        && element.querySelector?.(".sheet-tabs")
        && element.querySelector?.(".sheet-body")
      ) {
        candidates.push(element);
      }
      const nested = typeof element.querySelectorAll === "function"
        ? Array.from(element.querySelectorAll(".bloodman-sheet"))
        : [];
      for (const candidate of nested) {
        if (!candidate || seen.has(candidate)) continue;
        seen.add(candidate);
        candidates.push(candidate);
      }
    };

    addCandidate(this.element);
    addCandidate(this.window?.content);
    addCandidate(this.form);

    const sheetRoot = [...candidates].reverse().find(candidate => (
      candidate.querySelector?.(".sheet-header")
      && candidate.querySelector?.(".sheet-tabs")
      && candidate.querySelector?.(".sheet-body")
    ));
    return sheetRoot || this.form || this.window?.content || this.element;
  }

  ensureBloodmanSheetRootClasses(sheetRoot) {
    if (!sheetRoot?.classList) return sheetRoot;
    const typeClass = this.actor?.type === NPC_ACTOR_TYPE ? "npc-sheet" : "pj-sheet";
    const otherTypeClass = typeClass === "npc-sheet" ? "pj-sheet" : "npc-sheet";
    // ApplicationV2 keeps only the children of a root template part: the sheet root is the
    // window content, so the classes the CSS relies on are added here.
    sheetRoot.classList.add("bloodman-sheet", "bm-sheet", typeClass);
    sheetRoot.classList.remove(otherTypeClass);
    return sheetRoot;
  }

  getMinimumUsableSheetSize() {
    const configuredPosition = this.options?.position || this.constructor?.DEFAULT_OPTIONS?.position || {};
    const configuredWidth = Math.max(320, Number(configuredPosition.width) || 1195);
    const configuredHeight = Math.max(420, Number(configuredPosition.height) || (this.actor?.type === NPC_ACTOR_TYPE ? 815 : 670));
    const viewportWidth = Math.max(
      Number(globalThis?.innerWidth) || 0,
      Number(globalThis?.document?.documentElement?.clientWidth) || 0,
      0
    );
    const viewportHeight = Math.max(
      Number(globalThis?.innerHeight) || 0,
      Number(globalThis?.document?.documentElement?.clientHeight) || 0,
      0
    );
    const maxWidth = viewportWidth > 0 ? Math.max(320, viewportWidth - 24) : configuredWidth;
    const maxHeight = viewportHeight > 0 ? Math.max(420, viewportHeight - 32) : configuredHeight;
    const preferredMinWidth = Math.min(configuredWidth, 760);
    const preferredMinHeight = Math.min(configuredHeight, this.actor?.type === NPC_ACTOR_TYPE ? 620 : 560);
    return {
      width: Math.min(preferredMinWidth, maxWidth),
      height: Math.min(preferredMinHeight, maxHeight),
      maxWidth,
      maxHeight
    };
  }

  // Folding panel: the lower part of the sheet (tabs) can be folded away. The choice is kept per
  // actor in this browser, so the sheet reopens as it was left.
  getSheetFoldStorageKey() {
    return `bloodman.sheetFolded.${this.actor?.uuid || this.actor?.id || ""}`;
  }

  isSheetFolded() {
    try {
      return globalThis.localStorage?.getItem(this.getSheetFoldStorageKey()) === "1";
    } catch (_error) {
      return false;
    }
  }

  storeSheetFolded(folded) {
    try {
      globalThis.localStorage?.setItem(this.getSheetFoldStorageKey(), folded ? "1" : "0");
    } catch (_error) {
      // Private browsing or full storage: the panel still folds, it is just not remembered.
    }
  }

  applySheetFoldState(rootLike = null) {
    const wrapper = rootLike || this._bloodmanElementWrapper || getSheetElementWrapper(this);
    const sheetRoot = wrapper?.get?.(0) || wrapper?.[0] || wrapper;
    if (!(sheetRoot instanceof HTMLElement)) return;
    const folded = this.isSheetFolded();
    sheetRoot.classList.toggle("is-folded", folded);
    this.element?.classList?.toggle?.("bm-sheet-folded", folded);
    if (this._minimized || this.minimized) return;
    if (folded) {
      // Remember the unfolded height once, before shrinking the window to the top area.
      if (!this._bmSheetFoldApplied) {
        const currentHeight = Math.ceil(Number(this.position?.height) || 0);
        if (currentHeight > 0) this._bmExpandedSheetHeight = currentHeight;
      }
      this._bmSheetFoldApplied = true;
      const headerHeight = Math.ceil(this.window?.header?.offsetHeight || 50);
      const topHeight = Math.ceil(sheetRoot.querySelector(".bm-top")?.offsetHeight || 0);
      if (topHeight > 0) this.setPosition({ height: headerHeight + topHeight + 2 });
      return;
    }
    if (this._bmSheetFoldApplied) {
      this._bmSheetFoldApplied = false;
      const configuredHeight = Number(this.options?.position?.height) || ACTOR_SHEET_DEFAULT_HEIGHT;
      this.setPosition({ height: this._bmExpandedSheetHeight || configuredHeight });
    }
  }

  // Folding and unfolding glide: the window height follows a short transition and the lower part
  // fades. Only for a click on the button or a tab: renders keep the sheet still.
  startSheetFoldAnimation(folding) {
    const app = this.element?.[0] || this.element;
    if (!(app instanceof HTMLElement) || this._minimized || this.minimized) return;
    clearTimeout(this._bmSheetFoldAnimationTimer);
    app.classList.add("bm-sheet-fold-animating");
    app.classList.toggle("bm-sheet-unfolding", !folding);
    this._bmSheetFoldAnimationTimer = setTimeout(() => {
      app.classList.remove("bm-sheet-fold-animating", "bm-sheet-unfolding");
    }, 340);
  }

  toggleSheetFold() {
    const folded = !this.isSheetFolded();
    this.storeSheetFolded(folded);
    if (!folded && !this._bmSheetFoldApplied) this._bmSheetFoldApplied = true;
    this.startSheetFoldAnimation(folded);
    this.applySheetFoldState();
    // Text areas hidden while folded are sized once they show again.
    if (!folded) this.queueAutoGrowTextareaRefresh();
  }

  ensureUsableActorSheetPosition() {
    if (this._minimized || this.minimized) return;
    // A folded sheet is meant to be short: no minimum height then.
    if (this.isSheetFolded()) return;
    const size = this.getMinimumUsableSheetSize();
    const rect = this.element?.getBoundingClientRect?.();
    const currentWidth = Math.ceil(Number(this.position?.width) || Number(rect?.width) || 0);
    const currentHeight = Math.ceil(Number(this.position?.height) || Number(rect?.height) || 0);
    const nextPosition = {};
    if (!currentWidth || currentWidth < size.width) nextPosition.width = size.width;
    if (!currentHeight || currentHeight < size.height) nextPosition.height = size.height;
    if (!Object.keys(nextPosition).length) return;
    this.setPosition(nextPosition);
  }

  _prepareSubmitData(event, form, formData, updateData) {
    const submitData = typeof this._processFormData === "function"
      ? this._processFormData(event, form, formData)
      : normalizeSheetSubmitData(formData);
    if (updateData) {
      foundry.utils.mergeObject(submitData, updateData, { applyOperators: true });
      foundry.utils.mergeObject(submitData, updateData, { applyOperators: false });
    }
    return submitData;
  }

  async _processSubmitData(event, _form, submitData, options = {}) {
    return this._updateObject(event, normalizeSheetSubmitData(submitData), options);
  }

  render(forceOrOptions = {}, maybeOptions = {}) {
    registerBloodmanHandlebarsHelpers();
    const legacyOptions = typeof forceOrOptions === "boolean" ? maybeOptions : forceOrOptions;
    const options = typeof forceOrOptions === "boolean"
      ? { ...(maybeOptions || {}), force: forceOrOptions }
      : { ...(forceOrOptions || {}) };
    if (legacyOptions?.bloodmanResetRerollState === true) this.clearRerollDisplayState();
    this.captureActorSheetNumericFocus();
    this.captureTokenDocumentReference(legacyOptions?.token || null);
    this.sanitizeStoredSheetOptions();
    return super.render(sanitizeRenderOptions(options));
  }

  // Window title: the character's name alone (seen when the window is minimized).
  get title() {
    return String(this.actor?.name || "").trim() || super.title;
  }

  // The resize corner is followed while it is dragged: pulling a folded sheet downwards unfolds it.
  watchSheetResizeHandle() {
    const handle = this.element?.querySelector?.(".window-resize-handle");
    if (!(handle instanceof HTMLElement) || handle.dataset.bmFoldResize === "1") return;
    handle.dataset.bmFoldResize = "1";
    handle.addEventListener("pointerdown", () => {
      this._bmResizeDragActive = true;
      globalThis.addEventListener("pointerup", () => {
        this._bmResizeDragActive = false;
      }, { once: true });
    }, true);
  }

  setPosition(options = {}) {
    // Dragging the resize corner of a folded sheet downwards unfolds it, instead of showing an
    // empty area under the top part.
    if (this._bmResizeDragActive && this.isSheetFolded?.()
      && Number(options?.height) > (Number(this.position?.height) || 0) + 24) {
      this.toggleSheetFold();
      return this.position;
    }
    const viewportWidth = Math.max(
      Number(globalThis?.innerWidth) || 0,
      Number(globalThis?.document?.documentElement?.clientWidth) || 0,
      0
    );
    const viewportHeight = Math.max(
      Number(globalThis?.innerHeight) || 0,
      Number(globalThis?.document?.documentElement?.clientHeight) || 0,
      0
    );
    const usableSize = typeof this.getMinimumUsableSheetSize === "function"
      ? this.getMinimumUsableSheetSize()
      : { width: 320, height: 420 };
    const minWidth = Number(usableSize.width) || 320;
    const isFolded = typeof this.isSheetFolded === "function" && this.isSheetFolded();
    const minHeight = isFolded ? 160 : (Number(usableSize.height) || 420);
    const maxWidth = Math.max(minWidth, viewportWidth - 24);
    const maxHeight = Math.max(minHeight, viewportHeight - 32);
    const nextPosition = { ...options };
    const candidateWidth = Number(nextPosition.width ?? this.position?.width ?? this.options?.position?.width);
    const candidateHeight = Number(nextPosition.height ?? this.position?.height ?? this.options?.position?.height);
    const candidateLeft = Number(nextPosition.left ?? this.position?.left);
    const candidateTop = Number(nextPosition.top ?? this.position?.top);

    if (Number.isFinite(candidateWidth)) nextPosition.width = Math.min(Math.max(candidateWidth, minWidth), maxWidth);
    if (Number.isFinite(candidateHeight)) nextPosition.height = Math.min(Math.max(candidateHeight, minHeight), maxHeight);
    if (Number.isFinite(candidateLeft) && Number.isFinite(nextPosition.width)) {
      nextPosition.left = Math.max(12, Math.min(candidateLeft, viewportWidth - nextPosition.width - 12));
    }
    if (Number.isFinite(candidateTop) && Number.isFinite(nextPosition.height)) {
      nextPosition.top = Math.max(12, Math.min(candidateTop, viewportHeight - nextPosition.height - 12));
    }

    const position = super.setPosition(nextPosition);
    this.applyResponsiveActorSheetLayoutState();
    return position;
  }

  async close(options = {}) {
    // Text still being typed is saved before the sheet goes away (closing button or Escape).
    await this._bmTextAutosave?.flush();
    // The characteristics lock is closed again every time the sheet is reopened.
    this._characteristicsEditEnabled = false;
    this.clearRerollDisplayState();
    this.clearPowerUseState();
    this.clearDeferredSheetUiTasks();
    this.clearActorSheetNativeEditHandlers();
    this.disconnectResponsiveActorSheetLayoutObserver();
    this._responsiveActorSheetLayoutState = null;
    this._resourceBubbleRuntimeMap = null;
    clearUiMicrotask(this._pvGaugePulseTimer);
    clearUiMicrotask(this._ppGaugePulseTimer);
    this._pvGaugePulseTimer = null;
    this._ppGaugePulseTimer = null;
    this._lastAutoResizeKey = "";
    this._bloodmanElementWrapper = null;
    this._itemDropInFlightKeys = null;
    this._equiperAvecDropTarget = null;
    this._actorSheetNumericFocusState = null;
    return super.close(options);
  }

  callBaseOnDrop(event) {
    return callPrototypeMethod(BloodmanActorSheetV2Base.prototype, this, "_onDrop", [event]);
  }

  async callBaseOnDropItem(event, data) {
    const item = data?.documentName === "Item"
      ? data
      : await this.resolveDroppedItemDocument(data);
    if (!item) return null;
    if (!this.actor?.isOwner) return null;
    if (this.actor?.uuid === item.parent?.uuid) {
      return callPrototypeMethod(BloodmanActorSheetV2Base.prototype, this, "_onDropItem", [event, item]);
    }
    const keepId = !this.actor?.items?.has?.(item.id);
    const itemData = item.inCompendium && game.items?.fromCompendium
      ? game.items.fromCompendium(item, { clearFolder: true, keepId })
      : item.toObject();
    const created = await this._onDropItemCreate(itemData);
    if (Array.isArray(created)) return created[0] || null;
    return created || null;
  }

  callBaseOnDropItemCreate(itemData) {
    const payload = Array.isArray(itemData) ? itemData : [itemData];
    return this.actor?.createEmbeddedDocuments?.("Item", payload) || null;
  }
}

class BloodmanNpcSheetV2 extends BloodmanActorSheetV2 {
  static DEFAULT_OPTIONS = foundry.utils.mergeObject(BloodmanActorSheetV2.DEFAULT_OPTIONS, {
    id: "bloodman-npc-{id}",
    position: {
      width: ACTOR_SHEET_DEFAULT_WIDTH,
      height: ACTOR_SHEET_DEFAULT_HEIGHT
    }
  }, { inplace: false });

  static PARTS = {
    sheet: {
      template: NPC_ACTOR_SHEET_TEMPLATE_PATH,
      root: true
    }
  };

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.activateBloodmanNpcListeners(this._bloodmanElementWrapper || getSheetElementWrapper(this));
  }
}

function copyActorSheetBehaviorToV2() {
  const excluded = new Set([
    "constructor",
    "_getHeaderButtons",
    "_render",
    "render",
    "setPosition",
    "close",
    "getData",
    "activateListeners",
    "callBaseOnDrop",
    "callBaseOnDropItem",
    "callBaseOnDropItemCreate"
  ]);
  for (const name of Object.getOwnPropertyNames(BloodmanActorSheet.prototype)) {
    if (excluded.has(name)) continue;
    if (Object.prototype.hasOwnProperty.call(BloodmanActorSheetV2.prototype, name)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(BloodmanActorSheet.prototype, name);
    if (descriptor) Object.defineProperty(BloodmanActorSheetV2.prototype, name, descriptor);
  }
  for (const name of Object.getOwnPropertyNames(BloodmanNpcSheet.prototype)) {
    if (name === "constructor" || name === "activateListeners") continue;
    if (Object.prototype.hasOwnProperty.call(BloodmanNpcSheetV2.prototype, name)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(BloodmanNpcSheet.prototype, name);
    if (descriptor) Object.defineProperty(BloodmanNpcSheetV2.prototype, name, descriptor);
  }
}

copyActorSheetBehaviorToV2();

// Display data of the item sheet. data.item is a plain copy of the item, safe to adjust for display.
function prepareBloodmanItemSheetData(sheet, data) {
    const itemType = String(sheet.item.type || "").trim().toLowerCase();
    if (!data.item.system) data.item.system = {};

    const supportsWeapon = itemType === "arme";
    const supportsPrice = isPriceManagedItemType(itemType);

    const systemData = data.item.system;
    systemData.audioFile = String(sheet.item.system?.audioFile ?? "").trim();
    const linkData = resolveItemLinkState(sheet.item);
    const isLinkedChild = Boolean(getLinkedParentItemId(sheet.item, sheet.item?.actor || sheet.item?.parent || null));
    const keepTemplateSourceReference = !sheet.item?.actor;
    const supportsEquiperAvec = isItemLinkSupportedType(itemType) && !isLinkedChild;
    const supportsCarryCount = CARRIED_ITEM_TYPES.has(itemType);
    systemData.link = systemData.link && typeof systemData.link === "object"
      ? systemData.link
      : {};
    systemData.link.parentItemId = linkData.parentItemId;
    systemData.link.equiperAvecEnabled = supportsEquiperAvec
      ? Boolean(linkData.equiperAvecEnabled)
      : false;
    systemData.link.equiperAvec = supportsEquiperAvec
      ? [...linkData.equiperAvec]
      : [];
    systemData.link.containerCountsForCarry = supportsCarryCount
      ? Boolean(linkData.containerCountsForCarry)
      : true;
    const templateEntries = supportsEquiperAvec
      ? normalizeItemLinkTemplateEntries(sheet.item.system?.link?.equiperAvecTemplates, { keepSourceReference: keepTemplateSourceReference })
      : [];
    const actorLinkedChildren = supportsEquiperAvec && sheet.item?.actor
      ? getEquiperAvecChildItemsForParent(sheet.item.actor, sheet.item)
      : [];
    const displayedLinkEntries = sheet.item?.actor
      ? actorLinkedChildren.map((childItem, index) => buildActorLinkedItemSheetDisplayData(childItem, index))
      : templateEntries.map((entry, index) => buildItemLinkTemplateDisplayData(entry, index));
    systemData.link.equiperAvecTemplates = templateEntries;
    data.itemLinkSupported = isItemLinkSupportedType(itemType);
    data.itemLinkIsLinkedChild = isLinkedChild;
    data.itemLinkSupportsEquiperAvec = supportsEquiperAvec;
    data.itemLinkSupportsCarryCount = supportsCarryCount;
    data.itemLinkAcceptedTypes = ITEM_LINK_EQUIPER_AVEC_ACCEPTED_TYPES;
    data.itemLinkEquiperAvecEntries = displayedLinkEntries;
    data.itemLinkHasEquiperAvecEntries = displayedLinkEntries.length > 0;

    const usableFieldPath = itemType === "pouvoir" ? "system.usableEnabled" : "system.useEnabled";
    let usableValue = false;
    if (itemType === "pouvoir") usableValue = isPowerUsableEnabled(sheet.item.system?.usableEnabled);
    else if (itemType === "ration") usableValue = true;
    else usableValue = toCheckboxBoolean(sheet.item.system?.useEnabled, false);
    data.itemUsableLocked = itemType === "ration";
    if (itemType === "pouvoir") systemData.usableEnabled = usableValue;
    else systemData.useEnabled = usableValue;

    if (supportsWeapon) {
      // Weapons predate the damageEnabled flag; treat missing as enabled for backward compatibility.
      systemData.damageEnabled = sheet.item.system?.damageEnabled !== false;
    } else {
      systemData.damageEnabled = toCheckboxBoolean(sheet.item.system?.damageEnabled, false);
    }
    systemData.damageDie = String(sheet.item.system?.damageDie ?? "").trim();
    systemData.ignoreArmor = toCheckboxBoolean(sheet.item.system?.ignoreArmor, false);

    if (itemType === "soin") {
      systemData.healEnabled = true;
    } else {
      systemData.healEnabled = toCheckboxBoolean(sheet.item.system?.healEnabled, false);
    }
    systemData.healDie = String(sheet.item.system?.healDie ?? "").trim();

    const rawWeaponType = normalizeWeaponType(sheet.item.system?.weaponType);
    const weaponType = rawWeaponType === "corps"
      ? "corps"
      : (rawWeaponType === "distance" ? "distance" : (supportsWeapon ? "distance" : ""));
    const magazineCapacity = normalizeNonNegativeInteger(sheet.item.system?.magazineCapacity, 0);
    const infiniteAmmo = toCheckboxBoolean(sheet.item.system?.infiniteAmmo, false);
    const consumesAmmo = weaponType === "distance" && !infiniteAmmo;
    const loadedAmmo = normalizeWeaponLoadedAmmoValue(sheet.item.system?.loadedAmmo, 0, consumesAmmo ? magazineCapacity : 0);
    data.weaponTypeDistance = weaponType === "distance";
    data.weaponTypeMelee = weaponType === "corps";
    systemData.infiniteAmmo = infiniteAmmo;
    systemData.magazineCapacity = magazineCapacity;
    systemData.loadedAmmo = loadedAmmo;
    data.weaponUsesAmmo = consumesAmmo;
    data.weaponUsesMagazine = consumesAmmo && magazineCapacity > 0;
    // Any item can have a magazine (DISTANCE ticked and MUN on), not only a weapon.
    data.canEditMagazineCapacity = isAssistantOrHigherRole(game.user?.role);

    systemData.xpVoyageCost = normalizeNonNegativeInteger(sheet.item.system?.xpVoyageCost, 0);
    systemData.powerCostEnabled = toCheckboxBoolean(sheet.item.system?.powerCostEnabled, false);
    systemData.powerCost = normalizeNonNegativeInteger(sheet.item.system?.powerCost, 0);
    systemData.singleUseEnabled = toCheckboxBoolean(sheet.item.system?.singleUseEnabled, false);
    // "Not taken in a search": only on the carried items, and only the GM changes it.
    systemData.searchExcluded = toCheckboxBoolean(sheet.item.system?.searchExcluded, false);
    data.itemSearchExcludable = CARRIED_ITEM_TYPES.has(itemType);
    data.searchExcludedLocked = !isAssistantOrHigherRole(game.user?.role);
    systemData.singleUseCount = normalizeSingleUseCountValue(sheet.item.system?.singleUseCount, {
      enabled: systemData.singleUseEnabled,
      fallbackEnabled: 1
    });
    systemData.inventorySlots = normalizeCarriedItemInventorySlots(sheet.item.system?.inventorySlots, 1);
    data.singleUseCountInputDisabled = !systemData.singleUseEnabled;

    systemData.rawBonusEnabled = toCheckboxBoolean(sheet.item.system?.rawBonusEnabled, false);
    systemData.rawBonuses = {
      pv: toFiniteNumber(sheet.item.system?.rawBonuses?.pv, 0),
      pp: toFiniteNumber(sheet.item.system?.rawBonuses?.pp, 0)
    };

    systemData.characteristicBonusEnabled = toCheckboxBoolean(sheet.item.system?.characteristicBonusEnabled, false);
    const characteristicBonuses = {};
    for (const characteristic of CHARACTERISTICS) {
      characteristicBonuses[characteristic.key] = toFiniteNumber(
        sheet.item.system?.characteristicBonuses?.[characteristic.key],
        0
      );
    }
    systemData.characteristicBonuses = characteristicBonuses;

    systemData.pa = toFiniteNumber(sheet.item.system?.pa, 0);
    const defaultProtectionEnabled = itemType === "protection" || Number(systemData.pa || 0) !== 0;
    systemData.protectionEnabled = toCheckboxBoolean(sheet.item.system?.protectionEnabled, defaultProtectionEnabled);

    systemData.price = String(sheet.item.system?.price ?? "").trim();
    systemData.salePrice = String(sheet.item.system?.salePrice ?? "").trim();
    data.itemComputedSellPrice = "";
    data.itemPriceError = "";
    if (supportsPrice) {
      const preview = resolveItemSalePriceState(systemData.price, systemData.salePrice);
      data.itemComputedSellPrice = preview.salePrice;
      data.itemPriceError = preview.errorMessage;
      systemData.salePrice = preview.salePrice;
    }

    const currentError = String(sheet.item.system?.erreur ?? "").trim();
    systemData.erreur = currentError || null;

    data.itemNoteFieldPath = "system.note";
    data.itemNoteValue = String(sheet.item.system?.note ?? sheet.item.system?.notes ?? "");
    systemData.noteHidden = toCheckboxBoolean(sheet.item.system?.noteHidden, false);
    data.itemUsableFieldPath = usableFieldPath;
    data.itemUsableValue = usableValue;

    data.damageInputDisabled = !systemData.damageEnabled;
    data.powerCostInputDisabled = !systemData.powerCostEnabled;
    data.protectionInputDisabled = !systemData.protectionEnabled;
    data.rawBonusInputDisabled = !systemData.rawBonusEnabled;
    data.characteristicBonusInputDisabled = !systemData.characteristicBonusEnabled;
    data.healInputDisabled = !systemData.healEnabled;
    return data;
}

const ITEM_SHEET_DEFAULT_WIDTH = 860;
const ITEM_SHEET_DEFAULT_HEIGHT = 720;
const ITEM_SHEET_LOCKED_BONUS_KEYS = Object.freeze(["pv", "pp"]);
const ResolvedBloodmanItemSheetV2Base = getHandlebarsItemSheetV2Base();
const BloodmanItemSheetV2Base = ResolvedBloodmanItemSheetV2Base || class {};

// Item sheet on Foundry's ApplicationV2. The form saves on every change; values whose lock is
// off are disabled inputs, so they are not sent and keep their stored value.
class BloodmanItemSheet extends BloodmanItemSheetV2Base {
  static DEFAULT_OPTIONS = foundry.utils.mergeObject(BloodmanItemSheetV2Base.DEFAULT_OPTIONS || {}, {
    classes: ["bloodman", "sheet", "item", "bm-item-window"],
    position: {
      width: ITEM_SHEET_DEFAULT_WIDTH,
      height: ITEM_SHEET_DEFAULT_HEIGHT
    },
    window: {
      resizable: true
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false
    }
  }, { inplace: false });

  static PARTS = {
    sheet: {
      template: ITEM_SHEET_TEMPLATE_PATH
    }
  };

  get item() {
    return this.document;
  }

  async _prepareContext(options = {}) {
    const startedAt = startPerfTimer();
    registerBloodmanHandlebarsHelpers();
    const context = typeof super._prepareContext === "function"
      ? await super._prepareContext(options)
      : {};
    const data = prepareBloodmanItemSheetData(this, {
      ...context,
      item: this.item.toObject(false),
      editable: this.isEditable
    });
    const systemData = data.item.system;
    const itemType = String(this.item.type || "").trim().toLowerCase();

    // One lock per value: PV and PP bonuses, and each characteristic bonus.
    systemData.rawBonusToggles = {};
    for (const key of ITEM_SHEET_LOCKED_BONUS_KEYS) {
      systemData.rawBonusToggles[key] = isItemRawBonusEnabled(this.item.system, key);
    }
    data.rawBonusPvDisabled = !systemData.rawBonusToggles.pv;
    data.rawBonusPpDisabled = !systemData.rawBonusToggles.pp;
    data.characteristicBonusRows = SHEET_CHARACTERISTIC_ORDER
      .map(key => CHARACTERISTICS.find(characteristic => characteristic.key === key))
      .filter(Boolean)
      .map(characteristic => {
        const enabled = isItemCharacteristicBonusEnabled(this.item.system, characteristic.key);
        return {
          key: characteristic.key,
          icon: characteristic.icon,
          label: t(characteristic.labelKey),
          value: systemData.characteristicBonuses?.[characteristic.key] ?? 0,
          enabled,
          disabled: !enabled
        };
      });

    // The MUN lock says whether the weapon uses ammunition: it is the opposite of "infinite ammo".
    data.weaponConsumesAmmo = !systemData.infiniteAmmo;
    data.isHealItem = itemType === "soin";
    data.itemTypeLabel = t(`TYPES.Item.${itemType}`);
    logSheetPerformance("item-sheet.prepareContext", {
      itemId: this.item?.id || "",
      itemType,
      durationMs: Number(endPerfTimer(startedAt).toFixed(2))
    });
    return data;
  }

  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    if (data && Object.prototype.hasOwnProperty.call(data, "bmUsesAmmo")) {
      const usesAmmo = Boolean(data.bmUsesAmmo);
      delete data.bmUsesAmmo;
      data.system = data.system && typeof data.system === "object" ? data.system : {};
      data.system.infiniteAmmo = !usesAmmo;
    }
    return data;
  }

  async _onRender(context, options) {
    const renderStartedAt = startPerfTimer();
    if (typeof super._onRender === "function") await super._onRender(context, options);
    const sheetRoot = this.element?.querySelector?.(".bm-item-form") || this.element;
    const jq = globalThis.jQuery || globalThis.$;
    // Listeners go on the rendered part, which is replaced at each render: nothing piles up.
    const html = typeof jq === "function" ? jq(sheetRoot) : sheetRoot;
    this._bloodmanElementWrapper = html;
    itemSheetControlsController.activateAudioFilePickerListeners(this, html);
    this.getTextAutosave().attach(this.element);
    this.activatePricePreviewListeners(html);
    this.refreshItemSheetAutoGrowTextareas(html);
    this.queueItemSheetAutoGrowTextareaRefresh(html);
    itemSheetEquipWithController.activateItemSheetEquiperAvecListeners(this, html);
    html.on?.("input change", "textarea[data-autogrow='true']", ev => {
      this.resizeItemSheetAutoGrowTextarea(ev.currentTarget);
    });
    this.fitItemSheetStatText(sheetRoot);
    sheetRoot?.addEventListener?.("input", event => {
      if (event.target?.matches?.("[data-fit-text]")) this.fitItemSheetStatText(sheetRoot, event.target);
    });
    this.renderBloodmanItemWindowBrand();
    logSheetPerformance("item-sheet.render", {
      itemId: this.item?.id || "",
      durationMs: Number(endPerfTimer(renderStartedAt).toFixed(2))
    });
  }

  // Dice formulas live in round fields: the text shrinks when it gets long, then the circle
  // stretches into a pill so that a formula like 2d6+3 stays readable.
  fitItemSheetStatText(root, onlyField = null) {
    const fields = onlyField ? [onlyField] : Array.from(root?.querySelectorAll?.("[data-fit-text]") || []);
    for (const field of fields) {
      const length = String(field.value || field.placeholder || "").trim().length;
      field.classList.toggle("is-long", length >= 5 && length < 7);
      field.classList.toggle("is-pill", length >= 7);
    }
  }

  renderBloodmanItemWindowBrand() {
    const header = this.window?.header;
    if (!(header instanceof HTMLElement)) return;
    header.querySelector(":scope > .bm-window-brand")?.remove();
    const brand = document.createElement("div");
    brand.className = "bm-window-brand";
    const logo = document.createElement("span");
    logo.className = "bm-window-logo";
    logo.textContent = "BLOODMAN";
    brand.append(logo);
    header.prepend(brand);
  }

  async close(options = {}) {
    // Text still being typed is saved before the sheet goes away (closing button or Escape).
    await this._bmTextAutosave?.flush();
    this.clearQueuedPricePreviewRefresh();
    this.clearQueuedItemSheetAutoGrowRefresh();
    this._bloodmanElementWrapper = null;
    return super.close(options);
  }

  // Notes and the name: saved while typing, when the sheet closes, and kept as they are (text,
  // cursor) when the sheet redraws itself before they are saved. Formulas, prices and the sound
  // path are left to the usual save when the field is left (a half-typed value would be refused).
  getTextAutosave() {
    this._bmTextAutosave ||= createTextAutosave({
      isEligible: control => String(control?.tagName || "").toUpperCase() === "TEXTAREA" || control?.name === "name",
      save: control => {
        if (!this.isEditable || isBlankNameControl(control)) return null;
        return this.document?.update?.({ [control.name]: control.value });
      },
      onError: (error, name) => bmLog.warn("item-sheet:text autosave failed", { itemId: this.document?.id || "", name, error })
    });
    return this._bmTextAutosave;
  }

  _replaceHTML(result, content, options) {
    const autosave = this.getTextAutosave();
    const drafts = autosave.captureDrafts(content);
    if (typeof super._replaceHTML === "function") {
      autosave.runReplacement(this.element, () => super._replaceHTML(result, content, options));
    }
    autosave.restoreDrafts(content, drafts);
  }

  openItemAudioFilePicker() {
    return itemSheetControlsController.openItemAudioFilePicker(this);
  }

  clearQueuedItemSheetAutoGrowRefresh() {
    return itemSheetLayoutController.clearQueuedItemSheetAutoGrowRefresh(this);
  }

  resizeItemSheetAutoGrowTextarea(textarea) {
    return itemSheetLayoutController.resizeItemSheetAutoGrowTextarea(this, textarea);
  }

  refreshItemSheetAutoGrowTextareas(htmlLike = null) {
    return itemSheetLayoutController.refreshItemSheetAutoGrowTextareas(this, htmlLike);
  }

  queueItemSheetAutoGrowTextareaRefresh(rootLike = null) {
    return itemSheetLayoutController.queueItemSheetAutoGrowTextareaRefresh(this, rootLike);
  }

  clearQueuedPricePreviewRefresh() {
    return itemSheetControlsController.clearQueuedPricePreviewRefresh(this);
  }

  queuePricePreviewRefresh(rootLike = null) {
    return itemSheetControlsController.queuePricePreviewRefresh(this, rootLike);
  }

  syncPricePreviewSaleManualState(htmlLike = null) {
    return itemSheetControlsController.syncPricePreviewSaleManualState(this, htmlLike);
  }

  buildItemSheetDragPayload() {
    return itemSheetEquipWithController.buildItemSheetDragPayload(this);
  }

  setItemSheetDragTransferData(dataTransfer, mimeType, payload) {
    return itemSheetEquipWithController.setItemSheetDragTransferData(dataTransfer, mimeType, payload);
  }

  onItemSheetDragStart(eventLike) {
    return itemSheetEquipWithController.onItemSheetDragStart(this, eventLike);
  }

  getItemSheetEquiperAvecDropContainerFromEvent(eventLike) {
    return itemSheetEquipWithController.getItemSheetEquiperAvecDropContainerFromEvent(eventLike);
  }

  getItemSheetEquiperAvecAcceptedTypes(container) {
    return itemSheetEquipWithController.getItemSheetEquiperAvecAcceptedTypes(container);
  }

  getItemSheetEquiperAvecTemplateEntries() {
    return itemSheetEquipWithController.getItemSheetEquiperAvecTemplateEntries(this);
  }

  getItemSheetEquiperAvecTemplateIndexFromEvent(eventLike) {
    return itemSheetEquipWithController.getItemSheetEquiperAvecTemplateIndexFromEvent(eventLike);
  }

  async resolveDroppedItemDocument(data) {
    return itemSheetEquipWithController.resolveDroppedItemDocument(data);
  }

  isItemSheetEquiperAvecTypeAccepted(itemType, acceptedTypes = null) {
    return itemSheetEquipWithController.isItemSheetEquiperAvecTypeAccepted(itemType, acceptedTypes);
  }

  async updateItemSheetEquiperAvecTemplates(nextTemplates, options = {}) {
    return itemSheetEquipWithController.updateItemSheetEquiperAvecTemplates(this, nextTemplates, options);
  }

  async addItemSheetEquiperAvecTemplateFromDocument(itemDocument, acceptedTypes = null) {
    return itemSheetEquipWithController.addItemSheetEquiperAvecTemplateFromDocument(this, itemDocument, acceptedTypes);
  }

  async removeItemSheetEquiperAvecTemplateByIndex(index) {
    return itemSheetEquipWithController.removeItemSheetEquiperAvecTemplateByIndex(this, index);
  }

  async onItemSheetEquiperAvecDrop(eventLike) {
    return itemSheetEquipWithController.onItemSheetEquiperAvecDrop(this, eventLike);
  }

  refreshPricePreview(htmlLike = null) {
    return itemSheetControlsController.refreshPricePreview(this, htmlLike);
  }

  activatePricePreviewListeners(html) {
    return itemSheetControlsController.activatePricePreviewListeners(this, html);
  }

  async rollAbilityDamage() {
    if (!this.item.actor) {
      ui.notifications?.warn(t("BLOODMAN.Notifications.AbilityNoActor"));
      return;
    }
    const formula = normalizeRollDieFormula(this.item.system?.damageDie, "d4");
    const beforeRoll = async () => applyPowerCost(this.item.actor, this.item);
    const result = await doDirectDamageRoll(this.item.actor, formula, this.item.name, {
      canRoll: () => canApplyPowerCost(this.item.actor, this.item),
      spendResources: beforeRoll,
      itemId: this.item.id,
      itemType: this.item.type
    });
    if (!result) return;
    await playItemAudio(this.item);

    const singleUseEnabled = toBooleanFlag(this.item?.system?.singleUseEnabled, false);
    if (!singleUseEnabled) return;
    const remaining = normalizeSingleUseCountValue(this.item?.system?.singleUseCount, {
      enabled: true,
      fallbackEnabled: 1
    });
    const nextRemaining = Math.max(0, remaining - 1);
    if (nextRemaining <= 0) {
      try {
        await this.item.delete();
      } catch (_error) {
        safeWarn(tl(
          "BLOODMAN.Notifications.ItemDeleteRequiresGM",
          "Suppression impossible: aucun MJ ou assistant actif."
        ));
      }
      return;
    }

    try {
      await this.item.update({ [ITEM_SINGLE_USE_COUNT_PATH]: nextRemaining });
    } catch (_error) {
      safeWarn(tl(
        "BLOODMAN.Notifications.ItemSingleUseCounterUpdateFailed",
        "Mise a jour impossible du compteur d'usage unique."
      ));
    }
  }
}

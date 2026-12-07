import { rememberAppliedDamage, withDamageDocumentLock } from "../rules/damage-reroll-application.mjs";
import { getEffectiveProtectionPA } from "../rules/damage-protection.mjs";

import { bmLog } from "../core/logger.mjs";
import { createBloodmanDialog as createDialog } from "../ui/dialog-rendering.mjs";
import { SYSTEM_ID, SYSTEM_ITEM_TYPES, SYSTEM_SOCKET } from "../core/constants.mjs";
import { toCheckboxBoolean } from "../core/value-normalization.mjs";
import { isItemCharacteristicBonusEnabled, isItemRawBonusEnabled, isProtectionStowedInBag } from "../rules/item-bonus-toggles.mjs";
import { createActorModifierRules } from "../rules/actor-modifiers.mjs";
import { createGrowthRollRules } from "../rules/growth-roll.mjs";
import { CHARACTERISTICS } from "../config/actors.mjs";
import {
  canUserProcessPrivilegedRequests,
  getActivePrivilegedOperatorIds,
  isCurrentUserPrimaryPrivilegedOperator
} from "../core/privileged-users.mjs";
import {
  createRoll,
  hasSocket,
  socketEmit,
  updateDocument
} from "../compat/index.mjs";
import {
  buildDamageSplitDialogContent,
  computeDamageSplitAllocatedTotal,
  normalizeDamageSplitAllocations,
  resolveDamageSplitAllocatedState
} from "../ui/damage-split-dialog.mjs";
import {
  buildDamageRollFlavorMarkup,
  buildGmDamageSummaryMarkup
} from "../ui/damage-chat.mjs";
import {
  getLinkedParentItemId,
  isActorItemLinkedChild
} from "../rules/item-links.mjs";
import {
  getWeaponCategory,
  normalizeWeaponType
} from "./weapon-category.mjs";
import {
  createCustomDamageOption,
  getDamageOptionByFormula,
  normalizeDamageFormula,
  validateDamageFormula
} from "./damage-config-options.mjs";
import {
  getRememberedDamageDialogConfig,
  rememberDamageDialogConfig
} from "./damage-dialog-memory.mjs";

export { getWeaponCategory, normalizeWeaponType } from "./weapon-category.mjs";
// Helpers pour centraliser les jets (caractéristiques et dégâts)

const BONUS_KEYS = new Set(["MEL", "VIS", "ESP", "PHY", "MOU", "ADR", "PER", "SOC", "SAV"]);
const BONUS_ITEM_TYPES = new Set(["aptitude", "pouvoir"]);
// Every item type gives its bonuses and armour points (the item sheet offers them on all).
const CHARACTERISTIC_BONUS_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const PA_BONUS_ITEM_TYPES = new Set(SYSTEM_ITEM_TYPES);
const ENABLE_CHAT_TRANSPORT_FALLBACK = false;
const DAMAGE_REQUEST_CHAT_MARKUP = "<span style='display:none'>bloodman-damage-request</span>";
const DAMAGE_CONFIG_POPUP_CHAT_MARKUP = "<span style='display:none'>bloodman-damage-config-popup</span>";
const DAMAGE_SPLIT_POPUP_CHAT_MARKUP = "<span style='display:none'>bloodman-damage-split-popup</span>";
const DAMAGE_CONFIG_POPUP_SOCKET_TYPE = "damageConfigPopup";
const DAMAGE_SPLIT_POPUP_SOCKET_TYPE = "damageSplitPopup";
const CHAT_ROLL_TYPES = Object.freeze({
  CHARACTERISTIC: "characteristic",
  DAMAGE: "damage",
  HEAL: "heal",
  EXPERIENCE: "experience"
});

function t(key, data = null) {
  if (!globalThis.game?.i18n) return key;
  return data ? game.i18n.format(key, data) : game.i18n.localize(key);
}

function tl(key, fallback, data = null) {
  if (!globalThis.game?.i18n) return fallback || key;
  const localized = data ? game.i18n.format(key, data) : game.i18n.localize(key);
  // Foundry returns the key itself if the localization entry is missing.
  if (!localized || localized === key) return fallback || key;
  return localized;
}

function escapeHtml(value) {
  const raw = String(value ?? "");
  if (typeof globalThis.foundry?.utils?.escapeHTML === "function") {
    return globalThis.foundry.utils.escapeHTML(raw);
  }
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildChatRollFlags(chatRollType, extraBloodman = null) {
  const type = String(chatRollType || "").trim().toLowerCase() || "generic";
  const bloodmanFlags = { chatRollType: type };
  if (extraBloodman && typeof extraBloodman === "object") Object.assign(bloodmanFlags, extraBloodman);
  return { bloodman: bloodmanFlags };
}

function safeWarn(message) {
  try {
    ui.notifications?.warn(message);
  } catch (error) {
    bmLog.warn("notify.warn failed", { message, error });
  }
}

function buildCharacteristicSummaryFlavor({
  outcome = "",
  characteristicLabel = "",
  rollTotal = 0,
  success = false
} = {}) {
  const statusClass = success ? "success" : "failure";
  return `<div class="bm-char-roll-summary bm-char-roll-summary--${statusClass}">
    <span class="bm-char-roll-status bm-char-roll-status--${statusClass}">${escapeHtml(outcome)}</span>
    <span class="bm-char-roll-summary-separator">-</span>
    <span class="bm-char-roll-summary-label">${escapeHtml(characteristicLabel)}</span>
    <span class="bm-char-roll-summary-separator">-</span>
    <span class="bm-char-roll-summary-total">${escapeHtml(rollTotal)}</span>
  </div>`;
}

function isBonusItem(item) {
  return BONUS_ITEM_TYPES.has(item?.type);
}

function getItemBonus(actor, key) {
  const characteristicKey = normalizeCharacteristicKey(key);
  if (!characteristicKey || !actor?.items) return 0;

  let total = 0;
  for (const item of actor.items) {
    if (isActorItemLinkedChild(item, actor)) continue;
    const type = String(item?.type || "").trim().toLowerCase();
    if (!CHARACTERISTIC_BONUS_ITEM_TYPES.has(type)) continue;
    if (!isItemCharacteristicBonusEnabled(item?.system, characteristicKey)) continue;
    const bonus = Number(item.system?.characteristicBonuses?.[characteristicKey]);
    if (Number.isFinite(bonus)) total += bonus;
  }
  return total;
}

function getRawDamageBonus(actor) {
  if (!actor?.items) return 0;
  let total = 0;
  for (const item of actor.items) {
    if (isActorItemLinkedChild(item, actor)) continue;
    if (!isBonusItem(item)) continue;
    if (!isItemRawBonusEnabled(item.system, "deg")) continue;
    const bonus = Number(item.system?.rawBonuses?.deg);
    if (Number.isFinite(bonus)) total += bonus;
  }
  return total;
}

function normalizeCharacteristicKey(value) {
  const key = String(value || "").trim().toUpperCase();
  return BONUS_KEYS.has(key) ? key : "";
}

function getCharacteristicDisplayLabel(key) {
  const normalized = normalizeCharacteristicKey(key);
  if (!normalized) return String(key || "").trim().toUpperCase() || "CARACTERISTIQUE";
  return tl(`BLOODMAN.Characteristics.Keys.${normalized}`, normalized);
}

function normalizeArchetypeBonusValue(value, fallback = 0) {
  if (value == null || value === "") return Math.trunc(Number(fallback) || 0);
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.trunc(numeric);
}

function getArchetypeBonus(actor, key) {
  const profile = actor?.system?.profile || {};
  const selectedKey = normalizeCharacteristicKey(profile.archetypeBonusCharacteristic);
  if (!selectedKey || selectedKey !== normalizeCharacteristicKey(key)) return 0;
  return normalizeArchetypeBonusValue(profile.archetypeBonusValue, 0);
}

const { getEffectiveModifierTotals } = createActorModifierRules({ characteristics: CHARACTERISTICS });

function getEffectiveCharacteristic(actor, key) {
  const base = Number(actor.system.characteristics?.[key]?.base || 0);
  const modifierTotals = getEffectiveModifierTotals(actor.system.modifiers || {});
  const globalMod = Number(modifierTotals.all || 0);
  const keyMod = Number(modifierTotals[key] || 0);
  const itemBonus = getItemBonus(actor, key);
  const archetypeBonus = getArchetypeBonus(actor, key);
  return base + globalMod + keyMod + itemBonus + archetypeBonus;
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
    const rawPa = Number(item?.system?.pa || 0);
    const defaultProtectionEnabled = type === "protection" || rawPa !== 0;
    const protectionEnabled = toCheckboxBoolean(item?.system?.protectionEnabled, defaultProtectionEnabled);
    if (!protectionEnabled) continue;
    const pa = Math.floor(rawPa);
    if (Number.isFinite(pa) && pa > 0) total += pa;
  }
  return total;
}

function getTokenDocument(tokenLike) {
  if (!tokenLike) return null;
  return tokenLike.document || tokenLike;
}

function getTokenActor(tokenLike) {
  if (!tokenLike) return null;
  return tokenLike.actor || tokenLike.document?.actor || tokenLike.object?.actor || null;
}

function getTokenCurrentPv(tokenLike) {
  const tokenDocument = getTokenDocument(tokenLike);
  const actor = getTokenActor(tokenLike);
  const actorCurrent = Number(actor?.system?.resources?.pv?.current);
  if (Number.isFinite(actorCurrent)) return actorCurrent;
  const deltaCurrent = Number(foundry.utils.getProperty(tokenDocument, "delta.system.resources.pv.current"));
  if (Number.isFinite(deltaCurrent)) return deltaCurrent;
  const actorDataCurrent = Number(foundry.utils.getProperty(tokenDocument, "actorData.system.resources.pv.current"));
  if (Number.isFinite(actorDataCurrent)) return actorDataCurrent;
  return NaN;
}

function getDamageChatRecipientIds() {
  return { gmAssistantIds: getActivePrivilegedOperatorIds() };
}

export async function postDamageTakenChatMessage({
  name = "Cible",
  amount = 0,
  pa = 0,
  speakerAlias = "",
  attackerName = "",
  formula = "",
  rollResults = [],
  bonusBrut = 0,
  penetration = 0,
  rolledTotalDamage = 0,
  assignedDamage = 0,
  paInitial = 0,
  paEffective = null,
  finalDamage = null,
  hpBefore = Number.NaN,
  hpAfter = Number.NaN,
  sourceName = "",
  ignoreArmor = false,
  isReroll = false
} = {}) {
  if (typeof ChatMessage?.create !== "function") return;
  const safeName = String(name || "Cible").trim() || "Cible";
  const safeAmount = toNonNegativeInt(amount, 0);
  const safePa = toNonNegativeInt(pa, 0);
  const hasDetailedSummary = Boolean(
    String(attackerName || "").trim()
    || String(formula || "").trim()
    || (Array.isArray(rollResults) && rollResults.length)
    || bonusBrut != null
    || rolledTotalDamage != null
    || finalDamage != null
  );
  if (safeAmount <= 0 && !hasDetailedSummary) return;
  const alias = String(speakerAlias || attackerName || safeName).trim() || safeName;
  const speaker = { alias };
  const { gmAssistantIds } = getDamageChatRecipientIds();

  if (!gmAssistantIds.length) return;
  try {
    const content = hasDetailedSummary
      ? buildGmDamageSummaryMarkup({
        attackerName: String(attackerName || alias).trim() || alias,
        targetName: safeName,
        formula: String(formula || "").trim() || "1d4",
        rollResults: Array.isArray(rollResults) ? rollResults : [],
        bonusBrut,
        penetration,
        rolledTotalDamage,
        assignedDamage,
        paInitial,
        paEffective: paEffective ?? safePa,
        finalDamage: finalDamage ?? safeAmount,
        hpBefore,
        hpAfter,
        sourceName: String(sourceName || "").trim(),
        ignoreArmor: toCheckboxBoolean(ignoreArmor, false),
        isReroll: isReroll === true
      })
      : t("BLOODMAN.Rolls.Damage.Take", { name: safeName, amount: safeAmount, pa: safePa });
    await ChatMessage.create({
      speaker,
      whisper: gmAssistantIds,
      content,
      flags: hasDetailedSummary ? { bloodman: { gmDamageSummary: true } } : undefined
    });
  } catch (error) {
    bmLog.error("damage:chat armor detail failed", { error });
  }
}

function getDamageConfigPopupViewerIds(requesterUserId = "") {
  const ids = new Set(getActivePrivilegedOperatorIds());
  const requesterId = String(requesterUserId || "").trim();
  if (requesterId) ids.add(requesterId);
  return [...ids];
}

function emitDamageConfigPopup(actor, sourceName, config, options = {}) {
  if (!hasSocket()) return false;
  const requesterUserId = String(game.user?.id || "").trim();
  const viewerIds = getDamageConfigPopupViewerIds(requesterUserId);
  if (!viewerIds.length) return false;
  if (viewerIds.length === 1 && viewerIds[0] === requesterUserId) return false;

  const requestId = String(options.requestId || generateRandomId()).trim() || generateRandomId();
  const eventId = generateRandomId();
  const action = String(options.action || "open").trim().toLowerCase() || "open";
  const useChatFallback = options.useChatFallback === true;
  const dialogVariant = String(options.dialogVariant || "").trim().toLowerCase();
  const payload = {
    type: DAMAGE_CONFIG_POPUP_SOCKET_TYPE,
    eventId,
    requestId,
    action,
    requesterUserId,
    viewerIds,
    actorId: String(actor?.id || ""),
    actorUuid: String(actor?.uuid || ""),
    actorName: String(actor?.name || "").trim(),
    sourceName: String(sourceName || "").trim(),
    dialogVariant,
    config: {
      degats: String(config?.degats || "").trim().toUpperCase(),
      formula: normalizeDamageFormula(config?.formula),
      bonusBrut: toNonNegativeInt(config?.bonusBrut, 0),
      penetration: toNonNegativeInt(config?.penetration, 0)
    }
  };
  if (!socketEmit(SYSTEM_SOCKET, payload)) {
    bmLog.error("damage:config popup socket emit failed", { payloadType: payload?.type });
    return false;
  }
  const observerIds = viewerIds.filter(id => id && id !== requesterUserId);
  if (ENABLE_CHAT_TRANSPORT_FALLBACK && useChatFallback && observerIds.length && typeof ChatMessage?.create === "function") {
    void ChatMessage.create({
      content: DAMAGE_CONFIG_POPUP_CHAT_MARKUP,
      whisper: observerIds,
      flags: { bloodman: { damageConfigPopup: payload } }
    }).catch(error => {
      bmLog.error("damage:config popup chat fallback failed", { error });
    });
  }
  return true;
}

function normalizeDamageSplitPopupAllocations(allocations = []) {
  return normalizeDamageSplitAllocations(allocations, {
    fallbackName: "Cible",
    toFiniteNumber: toNonNegativeInt
  });
}

function emitDamageSplitPopup(actor, sourceName, splitData, options = {}) {
  if (!hasSocket()) return false;
  const requesterUserId = String(game.user?.id || "").trim();
  const viewerIds = getDamageConfigPopupViewerIds(requesterUserId);
  if (!viewerIds.length) return false;
  if (viewerIds.length === 1 && viewerIds[0] === requesterUserId) return false;

  const requestId = String(options.requestId || generateRandomId()).trim() || generateRandomId();
  const eventId = generateRandomId();
  const action = String(options.action || "open").trim().toLowerCase() || "open";
  const useChatFallback = options.useChatFallback === true;
  const allocations = normalizeDamageSplitPopupAllocations(splitData?.allocations);
  const payload = {
    type: DAMAGE_SPLIT_POPUP_SOCKET_TYPE,
    eventId,
    requestId,
    action,
    requesterUserId,
    viewerIds,
    actorId: String(actor?.id || ""),
    actorUuid: String(actor?.uuid || ""),
    actorName: String(actor?.name || "").trim(),
    sourceName: String(sourceName || "").trim(),
    totalDamage: toNonNegativeInt(splitData?.totalDamage, 0),
    allocatedTotal: allocations.reduce((sum, entry) => sum + toNonNegativeInt(entry.value, 0), 0),
    allocations
  };
  if (!socketEmit(SYSTEM_SOCKET, payload)) {
    bmLog.error("damage:split popup socket emit failed", { payloadType: payload?.type });
    return false;
  }
  const observerIds = viewerIds.filter(id => id && id !== requesterUserId);
  if (ENABLE_CHAT_TRANSPORT_FALLBACK && useChatFallback && observerIds.length && typeof ChatMessage?.create === "function") {
    void ChatMessage.create({
      content: DAMAGE_SPLIT_POPUP_CHAT_MARKUP,
      whisper: observerIds,
      flags: { bloodman: { damageSplitPopup: payload } }
    }).catch(error => {
      bmLog.error("damage:split popup chat fallback failed", { error });
    });
  }
  return true;
}

function hasActorUpdatePayload(updateData) {
  if (!updateData || typeof updateData !== "object") return false;
  return Object.keys(foundry.utils.flattenObject(updateData)).length > 0;
}

function requestActorSheetUpdate(actor, updateData, options = {}) {
  if (!actor || !hasSocket() || !hasActorUpdatePayload(updateData)) return false;
  const ok = socketEmit(SYSTEM_SOCKET, {
    type: "updateActorSheetData",
    requesterId: String(game.user?.id || ""),
    actorUuid: String(actor.uuid || ""),
    actorId: String(actor.id || ""),
    actorBaseId: getSocketActorBaseId(actor),
    updateData,
    options: {
      allowCharacteristicBase: Boolean(options.allowCharacteristicBase),
      allowVitalResourceUpdate: Boolean(options.allowVitalResourceUpdate),
      allowAmmoUpdate: Boolean(options.allowAmmoUpdate)
    }
  });
  if (!ok) {
    bmLog.error("actor:update socket emit failed", { actorId: actor?.id });
    return false;
  }
  return true;
}

function getSocketActorBaseId(actor) {
  return String(actor?.token?.actorId || actor?.parent?.actorId || actor?.baseActor?.id || actor?.id || "");
}

function requestDeleteActorItem(actor, item) {
  if (!actor || !item || !hasSocket()) return false;
  const ok = socketEmit(SYSTEM_SOCKET, {
    type: "deleteActorItem",
    requesterId: String(game.user?.id || ""),
    actorUuid: String(actor.uuid || ""),
    actorId: String(actor.id || ""),
    actorBaseId: getSocketActorBaseId(actor),
    itemId: String(item.id || ""),
    itemUuid: String(item.uuid || ""),
    itemType: String(item.type || ""),
    itemName: String(item.name || "")
  });
  if (!ok) {
    bmLog.error("item:delete socket emit failed", { actorId: actor?.id, itemId: item?.id });
    return false;
  }
  return true;
}

async function updateActorWithFallback(actor, updateData, options = {}) {
  if (!actor || !hasActorUpdatePayload(updateData)) return null;
  const allowCharacteristicBase = Boolean(options.allowCharacteristicBase);
  const allowVitalResourceUpdate = Boolean(options.allowVitalResourceUpdate);
  const allowAmmoUpdate = Boolean(options.allowAmmoUpdate);
  if (actor.isOwner || game.user?.isGM) {
    return updateDocument(actor, updateData, {
      bloodmanAllowCharacteristicBase: allowCharacteristicBase,
      bloodmanAllowVitalResourceUpdate: allowVitalResourceUpdate,
      bloodmanAllowAmmoUpdate: allowAmmoUpdate
    });
  }
  const sent = requestActorSheetUpdate(actor, updateData, {
    allowCharacteristicBase,
    allowVitalResourceUpdate,
    allowAmmoUpdate
  });
  if (!sent) {
    safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
  }
  return null;
}

async function deleteItemWithFallback(item, actor = null) {
  if (!item) return false;
  const parentActor = actor || item.actor || null;
  if (item.isOwner || parentActor?.isOwner || game.user?.isGM) {
    try {
      await item.delete();
    } catch (error) {
      bmLog.warn("item:delete direct failed, fallback to socket", { error });
    }
    const itemId = String(item.id || "");
    if (itemId && !parentActor?.items?.has(itemId)) return true;
  }
  const sent = requestDeleteActorItem(parentActor, item);
  if (!sent) {
    safeWarn(tl("BLOODMAN.Notifications.ItemDeleteRequiresGM", "Suppression impossible: aucun MJ ou assistant actif."));
  }
  return sent;
}

function toNonNegativeInt(value, fallback = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.floor(numeric));
}

function getWeaponMagazineCapacity(item) {
  return toNonNegativeInt(item?.system?.magazineCapacity, 0);
}

function normalizeWeaponLoadedAmmoValue(value, fallback = 0, capacity = 0) {
  const normalizedCapacity = toNonNegativeInt(capacity, 0);
  const numeric = toNonNegativeInt(value, fallback);
  if (normalizedCapacity <= 0) return 0;
  return Math.min(numeric, normalizedCapacity);
}

function getWeaponLoadedAmmo(item, options = {}) {
  const capacity = getWeaponMagazineCapacity(item);
  const fallback = toNonNegativeInt(options.fallback, 0);
  return normalizeWeaponLoadedAmmoValue(item?.system?.loadedAmmo, fallback, capacity);
}

function generateRandomId() {
  return foundry.utils?.randomID ? foundry.utils.randomID() : Math.random().toString(36).slice(2);
}

function getChaosValue() {
  return Math.max(0, Math.floor(Number(game.settings.get(SYSTEM_ID, "chaosDice") || 0)));
}

async function setChaosValue(nextValue) {
  if (!isCurrentUserPrimaryPrivilegedOperator()) return;
  const clamped = Math.max(0, Math.floor(Number(nextValue) || 0));
  await game.settings.set(SYSTEM_ID, "chaosDice", clamped);
}

function getRollValues(roll) {
  const values = [];
  for (const die of roll?.dice || []) {
    for (const result of die?.results || []) {
      const value = Number(result?.result);
      if (Number.isFinite(value)) values.push(value);
    }
  }
  return values;
}

async function evaluateDamageRoll(config = {}) {
  const formula = normalizeDamageFormula(config?.formula) || "1d4";
  const roll = await createRoll(formula).evaluate();
  return {
    roll,
    rollResults: getRollValues(roll),
    rawTotal: Number(roll.total) || 0,
    modeTag: ""
  };
}

async function evaluateConfiguredDamageOutcome(config = {}) {
  const rollEval = await evaluateDamageRoll(config);
  const bonus = toNonNegativeInt(config?.bonusBrut, 0);
  return {
    roll: rollEval.roll,
    rollResults: Array.isArray(rollEval.rollResults) ? rollEval.rollResults : [],
    totalDamage: Math.max(0, Number(rollEval.rawTotal || 0) + bonus),
    modeTag: String(rollEval.modeTag || "")
  };
}

function buildDamageApplyOptions(actor, config, outcome, options = {}) {
  const sourceName = String(options.sourceName || "");
  const totalDamage = Number.isFinite(Number(options.totalDamage))
    ? Number(options.totalDamage)
    : Number(outcome?.totalDamage || 0);
  return {
    ...config,
    rollResults: Array.isArray(outcome?.rollResults) ? outcome.rollResults : [],
    attackerId: actor?.id || "",
    attackerUuid: actor?.uuid || "",
    attackerName: actor?.name || "",
    sourceName,
    inputPayload: options.inputPayload,
    rollId: String(options.rollId || ""),
    itemId: String(options.itemId || ""),
    itemType: String(options.itemType || ""),
    itemName: String(options.itemName || sourceName),
    ignoreArmor: toCheckboxBoolean(options.ignoreArmor, false),
    totalDamage
  };
}

function buildDamageRollContextResult(actor, config, outcome, options = {}) {
  const sourceName = String(options.sourceName || "");
  return buildDamageContext(actor, config, {
    rollId: String(options.rollId || ""),
    itemId: String(options.itemId || ""),
    itemType: String(options.itemType || ""),
    itemName: String(options.itemName || sourceName),
    ignoreArmor: toCheckboxBoolean(options.ignoreArmor, false),
    totalDamage: Number.isFinite(Number(options.totalDamage))
      ? Number(options.totalDamage)
      : Number(outcome?.totalDamage || 0),
    targets: Array.isArray(options.targets) ? options.targets : []
  });
}

const DAMAGE_DIE_LADDER = Object.freeze([4, 6, 8, 10, 12]);

// Moves the first die of a formula one step along d4, d6, d8, d10, d12 and keeps the rest:
// 2d6+3 becomes 2d8+3. A die outside the ladder jumps to the nearest step in that direction.
export function stepDamageFormulaDie(formula, delta) {
  const source = String(formula || "").trim();
  const match = source.match(/^(.*?)(\d*)([dD])(\d+)(.*)$/);
  if (!match) return delta > 0 ? "1d4" : source;
  const [, prefix, count, dieLetter, faces, rest] = match;
  const size = Number(faces);
  let nextSize = size;
  if (delta > 0) nextSize = DAMAGE_DIE_LADDER.find(step => step > size) ?? DAMAGE_DIE_LADDER.at(-1);
  else if (delta < 0) nextSize = [...DAMAGE_DIE_LADDER].reverse().find(step => step < size) ?? DAMAGE_DIE_LADDER[0];
  if (size > DAMAGE_DIE_LADDER.at(-1) && delta > 0) nextSize = size;
  return `${prefix}${count || "1"}${dieLetter.toLowerCase()}${nextSize}${rest}`;
}

async function promptDamageConfiguration({
  actor,
  sourceName = "",
  defaultFormula = "1d4",
  defaultBonus = 0,
  defaultPenetration = 0,
  dialogVariant = "",
  fixedFormula = "",
  lockFormula = false,
  rememberConfig = true
} = {}) {
  const variant = String(dialogVariant || "").trim().toLowerCase();
  const isSimpleAttackVariant = variant === "simple-attack";
  const normalizedDefaultFormula = normalizeDamageFormula(defaultFormula) || "1d4";
  const normalizedFixedFormula = normalizeDamageFormula(fixedFormula);
  const lockFormulaSelection = Boolean(lockFormula);
  const restrictedFormula = normalizedFixedFormula || normalizedDefaultFormula;
  const rememberedConfig = getRememberedDamageDialogConfig();
  const selectedFormula = lockFormulaSelection
    ? restrictedFormula
    : normalizedDefaultFormula;
  const selectedDefault = getDamageOptionByFormula(selectedFormula)
    || createCustomDamageOption(selectedFormula, normalizedDefaultFormula);
  const initialBonus = rememberedConfig
    ? toNonNegativeInt(rememberedConfig.bonusBrut, toNonNegativeInt(defaultBonus, 0))
    : toNonNegativeInt(defaultBonus, 0);
  const initialPenetration = rememberedConfig
    ? toNonNegativeInt(rememberedConfig.penetration, toNonNegativeInt(defaultPenetration, 0))
    : toNonNegativeInt(defaultPenetration, 0);
  const titleSource = sourceName ? ` (${sourceName})` : "";
  const titleLabel = tl("BLOODMAN.Dialogs.DamageConfig.Title", "Configuration du jet de degats");
  const rawBonusCardLabel = tl("BLOODMAN.Dialogs.DamageConfig.RawBonusCardLabel", "Degats bruts");
  const penetrationCardLabel = tl("BLOODMAN.Dialogs.DamageConfig.PenetrationCardLabel", "Penetration");
  const stepperDecreaseLabel = tl("BLOODMAN.Dialogs.DamageConfig.StepperDecrease", "Diminuer");
  const stepperIncreaseLabel = tl("BLOODMAN.Dialogs.DamageConfig.StepperIncrease", "Augmenter");
  const highlightedNumberClass = "bm-damage-config-value-active";
  const formulaSectionCompactLabel = tl("BLOODMAN.Dialogs.DamageConfig.FormulaSectionCompactLabel", "Degats");
  const sourceDisplay = String(sourceName || "").trim() || tl("BLOODMAN.Common.Name", "Source");

  const formVariantClass = isSimpleAttackVariant ? " bm-damage-config--simple-attack" : "";


  const headingLabel = tl("BLOODMAN.Dialogs.DamageConfig.Heading", "Réglages des dégâts");
  const formulaStepperDisabledAttr = lockFormulaSelection ? " disabled" : "";
  const buildStepperRow = ({ label, field, value, inputType, extraClass = "", disabledAttr = "" }) => `
        <div class="bm-damage-row${extraClass}">
          <span class="bm-damage-row-label">${label}</span>
          <button type="button" class="bm-damage-config-stepper-btn" data-action="increment" data-target="${field}" aria-label="${stepperIncreaseLabel}"${disabledAttr}><i class="fa-solid fa-circle-plus" aria-hidden="true"></i></button>
          <input class="bm-damage-circle" type="${inputType}" name="${field}" value="${value}"${inputType === "number" ? ' min="0" step="1"' : ' data-fit-text placeholder="1d6"'}${disabledAttr} aria-label="${label}" />
          <button type="button" class="bm-damage-config-stepper-btn" data-action="decrement" data-target="${field}" aria-label="${stepperDecreaseLabel}"${disabledAttr}><i class="fa-solid fa-circle-minus" aria-hidden="true"></i></button>
        </div>`;
  const content = `<div class="bm-damage-config bm-dialog-body${formVariantClass}">
      <p class="bm-dialog-title"><i class="fa-solid fa-skull" aria-hidden="true"></i> ${headingLabel}</p>
      ${sourceName ? `<p class="bm-dialog-subtitle">${escapeHtml(sourceDisplay)}</p>` : ""}
      <div class="bm-damage-rows">
        ${buildStepperRow({ label: formulaSectionCompactLabel, field: "degats", value: selectedDefault.formula, inputType: "text", extraClass: " is-primary", disabledAttr: formulaStepperDisabledAttr })}
        ${buildStepperRow({ label: rawBonusCardLabel, field: "bonus_brut", value: initialBonus, inputType: "number" })}
        ${buildStepperRow({ label: penetrationCardLabel, field: "penetration", value: initialPenetration, inputType: "number" })}
      </div>
  </div>`;

  const popupRequestId = generateRandomId();
  const initialPopupConfig = {
    degats: selectedDefault.label,
    formula: selectedDefault.formula,
    bonusBrut: initialBonus,
    penetration: initialPenetration
  };
  let lastPopupConfig = { ...initialPopupConfig };
  let popupUpdateTimer = null;
  let popupUpdatePendingConfig = null;
  const emitPopupState = (nextConfig, action = "update", { useChatFallback = false } = {}) => {
    const payloadConfig = {
      degats: String(nextConfig?.degats || initialPopupConfig.degats || "").trim().toUpperCase(),
      formula: normalizeDamageFormula(nextConfig?.formula || initialPopupConfig.formula || "1d4"),
      bonusBrut: toNonNegativeInt(nextConfig?.bonusBrut, initialPopupConfig.bonusBrut),
      penetration: toNonNegativeInt(nextConfig?.penetration, initialPopupConfig.penetration)
    };
    lastPopupConfig = payloadConfig;
    emitDamageConfigPopup(actor, sourceName, payloadConfig, {
      requestId: popupRequestId,
      action,
      useChatFallback,
      dialogVariant: variant
    });
  };
  const flushPopupUpdate = ({ useChatFallback = true } = {}) => {
    if (!popupUpdatePendingConfig) return;
    const pending = popupUpdatePendingConfig;
    popupUpdatePendingConfig = null;
    if (popupUpdateTimer) {
      clearTimeout(popupUpdateTimer);
      popupUpdateTimer = null;
    }
    emitPopupState(pending, "update", { useChatFallback });
  };
  const schedulePopupUpdate = nextConfig => {
    popupUpdatePendingConfig = nextConfig;
    if (popupUpdateTimer) return;
    popupUpdateTimer = setTimeout(() => {
      popupUpdateTimer = null;
      if (!popupUpdatePendingConfig) return;
      const pending = popupUpdatePendingConfig;
      popupUpdatePendingConfig = null;
      emitPopupState(pending, "update", { useChatFallback: true });
    }, 120);
  };

  // Mirror the opened configuration dialog to GM/assistant observers.
  emitPopupState(initialPopupConfig, "open", { useChatFallback: true });

  return new Promise(resolve => {
    let settled = false;
    let removeDamageStepperListeners = null;
    const asRootElement = container => {
      if (!container) return null;
      if (typeof container.querySelector === "function") return container;
      if (typeof container.get === "function") {
        const candidate = container.get(0);
        if (candidate && typeof candidate.querySelector === "function") return candidate;
      }
      if (container[0] && typeof container[0].querySelector === "function") return container[0];
      return null;
    };
    const findFirst = (container, selector) => {
      if (container && typeof container.find === "function") {
        const found = container.find(selector).first();
        if (found?.length) return found;
      }
      const root = asRootElement(container);
      return root?.querySelector(selector) || null;
    };
    const findAll = (container, selector) => {
      if (container && typeof container.find === "function") {
        return container.find(selector).toArray();
      }
      const root = asRootElement(container);
      return root ? Array.from(root.querySelectorAll(selector)) : [];
    };
    const getInputValue = (container, fieldName) => {
      const node = findFirst(container, `input[name='${fieldName}']`);
      if (!node) return "";
      if (typeof node.val === "function") return String(node.val() ?? "");
      return String(node.value ?? "");
    };
    const setInputValue = (container, fieldName, value) => {
      const node = findFirst(container, `input[name='${fieldName}']`);
      if (!node) return;
      if (typeof node.val === "function") {
        node.val(String(value));
        return;
      }
      node.value = String(value);
    };
    const toggleInputClass = (container, fieldName, className, shouldApply) => {
      const node = findFirst(container, `input[name='${fieldName}']`);
      if (!node) return;
      if (typeof node.toggleClass === "function") {
        node.toggleClass(className, shouldApply);
        return;
      }
      node.classList?.toggle?.(className, Boolean(shouldApply));
    };
    const finish = value => {
      if (settled) return;
      settled = true;
      if (typeof removeDamageStepperListeners === "function") {
        removeDamageStepperListeners();
        removeDamageStepperListeners = null;
      }
      if (popupUpdateTimer) {
        clearTimeout(popupUpdateTimer);
        popupUpdateTimer = null;
      }
      popupUpdatePendingConfig = null;
      resolve(value);
    };

    createDialog(
      {
        title: `${titleLabel}${titleSource}`,
        content,
        render: html => {
          const hasJqueryApi = Boolean(html && typeof html.find === "function" && typeof html.on === "function");
          const rootElement = asRootElement(html);
          // Long formulas shrink, then the circle stretches into a pill (same rule as the item sheet).
          const fitDamageFormulaField = () => {
            const node = rootElement?.querySelector?.("input[name='degats']");
            if (!node) return;
            const length = String(node.value || "").trim().length;
            node.classList.toggle("is-long", length >= 5 && length < 7);
            node.classList.toggle("is-pill", length >= 7);
          };
          if (!lockFormulaSelection) {
            const current = normalizeDamageFormula(getInputValue(html, "degats"));
            if (current !== normalizedDefaultFormula) {
              setInputValue(html, "degats", normalizedDefaultFormula);
            }
          }
          const syncDamageInputHighlights = () => {
            const bonusValue = toNonNegativeInt(getInputValue(html, "bonus_brut"), initialBonus);
            const penetrationValue = toNonNegativeInt(getInputValue(html, "penetration"), initialPenetration);
            toggleInputClass(html, "bonus_brut", highlightedNumberClass, bonusValue > 0);
            toggleInputClass(html, "penetration", highlightedNumberClass, penetrationValue > 0);
          };
          const adjustStepperInputValue = (fieldName, delta) => {
            if (fieldName === "degats") {
              if (lockFormulaSelection) return;
              setInputValue(html, "degats", stepDamageFormulaDie(getInputValue(html, "degats"), delta));
              fitDamageFormulaField();
              return;
            }
            const current = toNonNegativeInt(getInputValue(html, fieldName), 0);
            const next = Math.max(0, current + delta);
            setInputValue(html, fieldName, String(next));
          };
          const readCurrentConfig = () => {
            const selectedFormula = lockFormulaSelection
              ? selectedDefault.formula
              : normalizeDamageFormula(getInputValue(html, "degats"));
            const option = getDamageOptionByFormula(selectedFormula)
              || createCustomDamageOption(selectedFormula, selectedDefault.formula);
            return {
              degats: option?.label || selectedFormula.toUpperCase(),
              formula: option?.formula || selectedFormula,
              bonusBrut: toNonNegativeInt(getInputValue(html, "bonus_brut"), initialBonus),
              penetration: toNonNegativeInt(getInputValue(html, "penetration"), initialPenetration)
            };
          };
          syncDamageInputHighlights();
          fitDamageFormulaField();
          const onFieldInput = () => {
            syncDamageInputHighlights();
            fitDamageFormulaField();
            schedulePopupUpdate(readCurrentConfig());
          };
          const onStepperClick = button => {
            const targetName = String(button?.dataset?.target || "").trim();
            const action = String(button?.dataset?.action || "").trim().toLowerCase();
            const delta = action === "increment" ? 1 : (action === "decrement" ? -1 : 0);
            if (!targetName || delta === 0) return;
            adjustStepperInputValue(targetName, delta);
            syncDamageInputHighlights();
            schedulePopupUpdate(readCurrentConfig());
          };
          const installStepperListener = () => {
            if (!rootElement || typeof rootElement.addEventListener !== "function") return;
            if (typeof removeDamageStepperListeners === "function") removeDamageStepperListeners();
            const onRootStepperClick = event => {
              const button = event?.target?.closest?.(".bm-damage-config-stepper-btn");
              if (!button || !rootElement.contains(button)) return;
              event.preventDefault();
              event.stopPropagation();
              onStepperClick(button);
            };
            rootElement.addEventListener("click", onRootStepperClick, true);
            removeDamageStepperListeners = () => {
              rootElement.removeEventListener("click", onRootStepperClick, true);
            };
          };
          installStepperListener();
          if (hasJqueryApi) {
            html.on("input change", "input[name='degats'], input[name='bonus_brut'], input[name='penetration']", onFieldInput);
            html.on("click", ".bm-damage-config-stepper-btn", event => {
              event.preventDefault();
              onStepperClick(event.currentTarget);
            });
          } else if (rootElement) {
            rootElement.addEventListener("input", event => {
              const target = event?.target;
              if (!(target instanceof HTMLInputElement)) return;
              if (!target.matches("input[name='degats'], input[name='bonus_brut'], input[name='penetration']")) return;
              onFieldInput();
            });
            rootElement.addEventListener("change", event => {
              const target = event?.target;
              if (!(target instanceof HTMLInputElement)) return;
              if (!target.matches("input[name='degats'], input[name='bonus_brut'], input[name='penetration']")) return;
              onFieldInput();
            });
            findAll(rootElement, ".bm-damage-config-stepper-btn").forEach(button => {
              button.addEventListener("click", event => {
                event.preventDefault();
                onStepperClick(button);
              });
            });
          }
        },
        buttons: {
          roll: {
            label: tl("BLOODMAN.Common.Roll", "Lancer"),
            callback: html => {
              const selectedFormula = lockFormulaSelection
                ? selectedDefault.formula
                : normalizeDamageFormula(getInputValue(html, "degats"));
              const formulaValidation = validateDamageFormula(selectedFormula);
              if (!formulaValidation.valid) {
                const baseMessage = tl("BLOODMAN.Notifications.InvalidDamageFormula", "Selection de degats invalide.");
                const compactReason = String(formulaValidation.error || "").split(/\r?\n/u)[0].trim();
                safeWarn(`${baseMessage} ${compactReason}`.trim());
                return false;
              }
              const option = getDamageOptionByFormula(selectedFormula)
                || createCustomDamageOption(selectedFormula, selectedDefault.formula);

              const bonusRaw = getInputValue(html, "bonus_brut");
              const penetrationRaw = getInputValue(html, "penetration");
              const bonus = Number(bonusRaw);
              const penetration = Number(penetrationRaw);
              if (!Number.isFinite(bonus) || bonus < 0) {
                safeWarn(tl("BLOODMAN.Notifications.InvalidRawDamageBonus", "La valeur Degats bruts + doit etre un nombre entier >= 0."));
                return false;
              }
              if (!Number.isFinite(penetration) || penetration < 0) {
                safeWarn(tl("BLOODMAN.Notifications.InvalidPenetration", "La valeur Penetration + doit etre un nombre entier >= 0."));
                return false;
              }

              const config = {
                degats: option.label,
                formula: option.formula,
                bonusBrut: Math.floor(bonus),
                penetration: Math.floor(penetration),
                attaquant_id: actor?.id || ""
              };
              if (rememberConfig) void rememberDamageDialogConfig(config);
              flushPopupUpdate({ useChatFallback: true });
              emitPopupState(config, "update", { useChatFallback: true });
              finish(config);
            }
          }
        },
        default: "roll",
        close: () => {
          flushPopupUpdate({ useChatFallback: true });
          emitPopupState(lastPopupConfig, "close", { useChatFallback: true });
          finish(null);
        }
      },
      {
        classes: isSimpleAttackVariant
          ? ["bm-dialog", "bloodman-damage-dialog", "bloodman-damage-config-dialog", "bloodman-damage-dialog-simple-attack"]
          : ["bm-dialog", "bloodman-damage-dialog", "bloodman-damage-config-dialog"],
        width: 340
      }
    ).render(true);
  });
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

function getCurrentDamageTargetNames() {
  const names = [];
  const seen = new Set();
  for (const target of Array.from(game.user?.targets || [])) {
    const tokenDoc = getTokenDocument(target);
    const targetActor = getTokenActor(target);
    const targetName = resolveCombatTargetName(
      tokenDoc?.name || target?.name,
      targetActor?.name,
      "Cible"
    );
    if (!targetName || seen.has(targetName)) continue;
    seen.add(targetName);
    names.push(targetName);
  }
  return names;
}

function buildDamageRequestPayload(token, damage, options = {}) {
  const tokenDocument = getTokenDocument(token);
  const targetActor = getTokenActor(token);
  const requestId = generateRandomId();
  const tokenUuid = tokenDocument?.uuid;
  const tokenId = tokenDocument?.id || token?.id;
  const sceneId = tokenDocument?.parent?.id || token?.scene?.id || tokenDocument?.scene?.id || canvas?.scene?.id;
  const worldActorId = tokenDocument?.actorId || targetActor?.id || "";
  const actorId = worldActorId || targetActor?.id;
  const worldActorUuid = worldActorId ? game.actors?.get(worldActorId)?.uuid : "";
  const actorUuid = worldActorUuid || targetActor?.uuid;
  const targetActorLink = Boolean(tokenDocument?.actorLink);
  const targetName = resolveCombatTargetName(tokenDocument?.name || token?.name, targetActor?.name, "");
  const targetPvCurrent = Number(getTokenCurrentPv(token));
  const targetPA = Number(getProtectionPA(targetActor));
  const penetration = toNonNegativeInt(options.penetration, 0);
  const bonusBrut = toNonNegativeInt(options.bonusBrut, 0);
  const damageFormula = normalizeDamageFormula(options.formula);
  const damageLabel = String(options.degats || "").trim().toUpperCase();
  const attackerId = String(options.attaquant_id || options.attackerId || "").trim();
  const attackerName = String(options.attackerName || "").trim();
  const rollResults = Array.isArray(options.rollResults) ? options.rollResults : [];
  const attackerUserId = String(options.attackerUserId || game.user?.id || "").trim();
  const rollId = String(options.rollId || "").trim();
  const itemId = String(options.itemId || "").trim();
  const itemName = String(options.itemName || "").trim();
  const itemType = String(options.itemType || "").trim();
  const totalDamage = Number(options.totalDamage);

  return {
    requestId,
    type: "applyDamage",
    kind: "item-damage",
    rollId,
    itemId,
    itemName,
    itemType,
    totalDamage,
    tokenUuid,
    tokenId,
    sceneId,
    actorId,
    actorUuid,
    targetActorLink,
    targetName,
    targetPvCurrent,
    targetPA,
    damage,
    penetration,
    ignoreArmor: toCheckboxBoolean(options.ignoreArmor, false),
    bonusBrut,
    damageFormula,
    damageLabel,
    attackerUserId,
    attackerId,
    attackerUuid: String(options.attackerUuid || ""),
    attackerName,
    rollResults,
    degats: damageLabel || damageFormula.toUpperCase(),
    bonus_brut: bonusBrut,
    cible_id: tokenId || actorId || "",
    attaquant_id: attackerId
  };
}

function buildDamageBackendInput(actor, config) {
  const targetIds = Array.from(game.user.targets || []).map(token => token?.id).filter(Boolean);
  return {
    degats: config.degats,
    bonus_brut: config.bonusBrut,
    penetration: config.penetration,
    cible_id: targetIds[0] || "",
    attaquant_id: actor?.id || ""
  };
}

function buildDamageContext(actor, config, {
  rollId = "",
  itemId = "",
  itemType = "",
  itemName = "",
  ignoreArmor = false,
  totalDamage = 0,
  targets = []
} = {}) {
  return {
    kind: "item-damage",
    rollId,
    itemId: String(itemId || ""),
    itemType: String(itemType || ""),
    itemName: String(itemName || ""),
    ignoreArmor: toCheckboxBoolean(ignoreArmor, false),
    attackerId: actor?.id || "",
    attackerUuid: actor?.uuid || "",
    attackerUserId: game.user?.id || "",
    formula: config.formula,
    degats: config.degats,
    bonusBrut: config.bonusBrut,
    penetration: config.penetration,
    totalDamage,
    targets: Array.isArray(targets) ? targets : []
  };
}

export async function doCharacteristicRoll(actor, key, options = {}) {
  const effective = getEffectiveCharacteristic(actor, key);
  const characteristicLabel = getCharacteristicDisplayLabel(key);

  const r = await createRoll("1d100").evaluate();
  const rollTotal = Number(r.total) || 0;
  const isCritSuccess = rollTotal >= 1 && rollTotal <= 5;
  const isCritFailure = rollTotal >= 96 && rollTotal <= 100;
  const success = isCritSuccess ? true : isCritFailure ? false : rollTotal <= effective;
  const critical = isCritSuccess ? "success" : isCritFailure ? "failure" : "";
  const outcome = t(
    critical === "success"
      ? "BLOODMAN.Rolls.CriticalSuccess"
      : critical === "failure"
        ? "BLOODMAN.Rolls.CriticalFailure"
        : success
          ? "BLOODMAN.Rolls.Success"
          : "BLOODMAN.Rolls.Failure"
  );
  const flavor = critical
    ? `<div class="bm-char-roll-result bm-char-roll-result--critical">
      <div class="bm-char-roll-title bm-char-roll-title--critical bm-char-roll-title--crit-${critical}">${outcome}</div>
      <div class="bm-char-roll-critical-summary">
        <span class="bm-char-roll-meta">${characteristicLabel}</span>
        <span class="bm-char-roll-summary-separator">-</span>
        <span class="bm-char-roll-total">${rollTotal}</span>
      </div>
    </div>`
    : buildCharacteristicSummaryFlavor({ outcome, characteristicLabel, rollTotal, success });
  const messageData = {
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor,
    // The characteristic and its result light up its tile on the open sheets (src/ui/sheet-motion.mjs).
    flags: buildChatRollFlags(CHAT_ROLL_TYPES.CHARACTERISTIC, {
      characteristicKey: String(key || ""),
      rollOutcome: critical ? `crit-${critical}` : (success ? "success" : "failure"),
      ...(options?.reroll === true ? { chatRollReroll: true } : {})
    })
  };
  // Private rolls use Foundry's own roll modes (GM roll, blind roll).
  await r.toMessage(messageData);
  return { roll: r, success, effective, critical };
}

function resolveHealRollTargetActor(defaultActor, explicitTargetActor = null) {
  if (explicitTargetActor) return explicitTargetActor;
  const fallbackActor = defaultActor || null;
  const targets = Array.from(game.user?.targets || []);
  if (!targets.length) return fallbackActor;
  if (targets.length > 1) {
    safeWarn(tl("BLOODMAN.Notifications.HealSingleTargetOnly", "Selectionnez une seule cible pour le soin."));
    return null;
  }
  const token = targets[0];
  const targetActor = token?.actor || token?.document?.actor || token?.object?.actor || null;
  if (!targetActor) {
    safeWarn(tl("BLOODMAN.Notifications.HealTargetResolveFailed", "Impossible de resoudre la cible de soin."));
    return null;
  }
  return targetActor;
}

async function requestDamageFromGM(token, damage, options = {}) {
  if (!hasSocket()) return false;
  const payload = buildDamageRequestPayload(token, damage, options);
  bmLog.debug("damage:send", payload);
  if (!socketEmit(SYSTEM_SOCKET, payload)) {
    bmLog.error("damage:socket emit failed", { payloadType: payload?.type });
    return false;
  }

  const privilegedIds = getActivePrivilegedOperatorIds();
  if (ENABLE_CHAT_TRANSPORT_FALLBACK && privilegedIds.length) {
    try {
      await ChatMessage.create({
        content: DAMAGE_REQUEST_CHAT_MARKUP,
        whisper: privilegedIds,
        flags: { bloodman: { damageRequest: payload } }
      });
    } catch (error) {
      bmLog.error("damage:fallback chat failed", { error });
      // Socket delivery already succeeded; keep reroll context available to players.
    }
  }
  return true;
}

export async function applyDamageToActor(targetActor, damage, options = {}) {
  if (!targetActor) return null;
  return withDamageDocumentLock(targetActor, async () => {
  const share = Number(damage);
  if (!Number.isFinite(share) || share <= 0) return null;
  const penetration = toNonNegativeInt(options.penetration, 0);
  const paInitial = getProtectionPA(targetActor);
  const ignoreArmor = toCheckboxBoolean(options.ignoreArmor, false);
  const paEffective = getEffectiveProtectionPA(paInitial, penetration, ignoreArmor);
  const finalDamage = Math.max(0, share - paEffective);
  const current = Number(targetActor.system.resources?.pv?.current || 0);
  const nextValue = Math.max(0, current - finalDamage);
  const displayName = resolveCombatTargetName(options?.targetName, targetActor?.name, targetActor?.name || "Cible");

  await updateActorWithFallback(
    targetActor,
    { "system.resources.pv.current": nextValue },
    { allowVitalResourceUpdate: true }
  );
  // Killing blow: real damage taken while already at 0 PV.
  if (current <= 0 && finalDamage > 0) globalThis.Hooks?.callAll?.("bloodmanKillingBlow", targetActor);
  // A hit with no real damage (all stopped by the armour): the PV do not move, so the token
  // animation is triggered here to show a "0".
  if (finalDamage === 0) globalThis.Hooks?.callAll?.("bloodmanDamageAbsorbed", targetActor);

  await postDamageTakenChatMessage({
    name: displayName,
    amount: finalDamage,
    pa: paEffective,
    speakerAlias: String(options?.speakerAlias || options?.attackerName || displayName).trim() || displayName,
    attackerName: String(options?.attackerName || "").trim(),
    formula: String(options?.formula || "").trim(),
    rollResults: Array.isArray(options?.rollResults) ? options.rollResults : [],
    bonusBrut: options?.bonusBrut,
    penetration,
    rolledTotalDamage: options?.rolledTotalDamage ?? share,
    assignedDamage: options?.assignedDamage ?? share,
    paInitial,
    paEffective,
    finalDamage,
    hpBefore: current,
    hpAfter: nextValue,
    sourceName: String(options?.sourceName || "").trim(),
    ignoreArmor
  });

  return {
    finalDamage,
    penetration,
    ignoreArmor,
    pa: paEffective,
    paInitial,
    paEffective,
    hpBefore: current,
    hpAfter: nextValue
  };
  });
}

function buildDamageFlavor(actor, amount, config, sourceName = "", tag = "", options = {}) {
  return buildDamageRollFlavorMarkup({
    attackerName: actor?.name || tl("BLOODMAN.Common.Name", "Attaquant"),
    targetNames: Array.isArray(options?.targetNames) ? options.targetNames : [],
    formula: String(config?.formula || "").trim() || "1d4",
    rollResults: Array.isArray(options?.rollResults) ? options.rollResults : [],
    bonusBrut: config?.bonusBrut,
    penetration: config?.penetration,
    totalDamage: amount,
    sourceName,
    modeTag: tag
  });
}

function buildDamageContextTargetEntry(token, targetActor, share, options = {}) {
  const tokenDoc = getTokenDocument(token);
  const targetName = String(options.targetName || resolveCombatTargetName(
    tokenDoc?.name || token?.name,
    targetActor?.name,
    "Cible"
  ));
  const entry = {
    tokenId: String(tokenDoc?.id || token?.id || ""),
    tokenUuid: String(tokenDoc?.uuid || ""),
    sceneId: String(tokenDoc?.parent?.id || tokenDoc?.scene?.id || canvas?.scene?.id || ""),
    actorId: String(tokenDoc?.actorId || targetActor?.id || ""),
    targetActorLink: Boolean(tokenDoc?.actorLink),
    targetName,
    share: Number.isFinite(Number(share)) ? Number(share) : 0,
    hpBefore: options.hpBefore ?? null,
    hpAfter: options.hpAfter ?? null,
    pending: options.pending === true,
    revision: 0
  };
  if (options.finalDamage != null) entry.finalDamage = options.finalDamage;
  return entry;
}

// Ask how a rolled total is shared between several targets. Resolves null when the attack is cancelled.
async function promptDamageSplit(sourceActor, totalDamage, targetTokens, { sourceName = "" } = {}) {
  if (targetTokens.length <= 1) return null;
  const base = Math.floor(totalDamage / targetTokens.length);
  const remainder = totalDamage - base * targetTokens.length;
  const titleLabel = tl("BLOODMAN.Dialogs.DamageSplit.Title", "Repartition des degats");
  const eyebrowLabel = tl("BLOODMAN.Dialogs.DamageSplit.Eyebrow", "Repartition");
  const sourceLabel = String(sourceName || "").trim() || tl("BLOODMAN.Common.SimpleAttack", "Attaque");
  const rolledTotalLabel = tl("BLOODMAN.Dialogs.DamageSplit.RolledTotal", "Jet");
  const allocatedTotalLabel = tl("BLOODMAN.Dialogs.DamageSplit.AllocatedTotal", "Total attribue");
  const targetCountLabel = tl("BLOODMAN.Dialogs.DamageSplit.TargetCount", "Cibles");
  const freeHintLabel = tl(
    "BLOODMAN.Dialogs.DamageSplit.FreeHint",
    "Le total attribue peut etre libre et depasser le jet."
  );
  const defaults = targetTokens.map((token, index) => {
    const targetActor = getTokenActor(token);
    const displayName = resolveCombatTargetName(
      token?.name || token?.document?.name,
      targetActor?.name,
      "Cible"
    );
    return {
    id: token.id,
    name: displayName,
    value: base + (index < remainder ? 1 : 0)
    };
  });

  const byName = new Map();
  for (const entry of defaults) {
    const count = byName.get(entry.name) || 0;
    byName.set(entry.name, count + 1);
  }
  for (const [name, count] of byName.entries()) {
    if (count <= 1) continue;
    let index = 0;
    for (const entry of defaults) {
      if (entry.name !== name) continue;
      index += 1;
      entry.name = `${name} #${index}`;
    }
  }

  const getEntriesAllocatedTotal = entries => computeDamageSplitAllocatedTotal(entries, { toFiniteNumber: toNonNegativeInt });
  const resolveAllocatedStateClass = entries => resolveDamageSplitAllocatedState(totalDamage, getEntriesAllocatedTotal(entries), {
    toFiniteNumber: toNonNegativeInt
  });
  const buildContent = entries => buildDamageSplitDialogContent({
    actorDisplay: String(sourceActor?.name || "").trim() || tl("BLOODMAN.Common.Name", "Acteur"),
    sourceDisplay: sourceLabel,
    totalDamage,
    allocations: entries,
    labels: {
      eyebrow: eyebrowLabel,
      title: titleLabel,
      rolledTotal: rolledTotalLabel,
      allocatedTotal: allocatedTotalLabel,
      targetCount: targetCountLabel,
      freeHint: freeHintLabel
    },
    editable: true,
    escapeHtml
  });
  const collectEntriesFromHtml = html => {
    const entries = [];
    html.find("input[data-target-id]").each((_, input) => {
      entries.push({
        id: String(input?.dataset?.targetId || "").trim(),
        name: String(input?.dataset?.targetName || "").trim() || "Cible",
        value: toNonNegativeInt(input?.value, 0)
      });
    });
    return entries;
  };
  const buildAllocationMap = entries => {
    const allocations = {};
    for (const entry of entries) {
      if (!entry?.id) continue;
      allocations[entry.id] = toNonNegativeInt(entry.value, 0);
    }
    return allocations;
  };
  const observerRequestId = generateRandomId();
  const syncObserverPopup = (entries, action = "update") => {
    emitDamageSplitPopup(sourceActor, sourceLabel, {
      totalDamage,
      allocations: entries
    }, {
      requestId: observerRequestId,
      action,
      useChatFallback: true
    });
  };
  syncObserverPopup(defaults, "open");

  return new Promise(resolve => {
    let resolved = false;
    const finish = value => {
      if (resolved) return;
      resolved = true;
      syncObserverPopup([], "close");
      resolve(value);
    };

    createDialog({
      title: titleLabel,
      content: buildContent(defaults),
      buttons: {
        apply: {
          label: t("BLOODMAN.Common.Apply"),
          callback: html => {
            const entries = collectEntriesFromHtml(html);
            finish(buildAllocationMap(entries));
          }
        },
        cancel: {
          label: t("BLOODMAN.Common.Cancel"),
          callback: () => finish(null)
        }
      },
      default: "apply",
      render: html => {
        const syncSummary = () => {
          const entries = collectEntriesFromHtml(html);
          html.find("[data-bm-damage-split-field='allocated']").text(String(getEntriesAllocatedTotal(entries)));
          html.find("[data-bm-damage-split-field='count']").text(String(entries.length));
          const allocatedCard = html.find("[data-bm-damage-split-field='allocated-card']");
          allocatedCard.removeClass("is-over is-under is-match").addClass(resolveAllocatedStateClass(entries));
          syncObserverPopup(entries, "update");
        };
        syncSummary();
        html.on("input change", "input[data-target-id]", () => {
          syncSummary();
        });
      },
      close: () => finish(null)
    }, {
      classes: ["bloodman-damage-dialog", "bloodman-damage-split-dialog"],
      width: 540
    }).render(true);
  });
}

async function postDamageAttackCancelledMessage(actor, sourceName = "") {
  const label = tl("BLOODMAN.Chat.AttackCancelled", "Attaque annulée. Aucune ressource n'a été dépensée.");
  const source = String(sourceName || "").trim();
  try {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p class="bm-damage-chat-cancelled">${source ? `<strong>${escapeHtml(source)}</strong> ` : ""}${escapeHtml(label)}</p>`
    });
  } catch (error) {
    bmLog.warn("damage:cancelled message failed", { error });
  }
}

// Closing the split of a multi-target attack cancels the attack, so the split is
// confirmed before ammo, PP or single-use items are spent.
async function confirmDamageSplitBeforeSpending(actor, totalDamage, sourceName = "") {
  const targets = Array.from(game.user?.targets || []);
  if (targets.length <= 1) return { cancelled: false, allocations: null };
  const allocations = await promptDamageSplit(actor, totalDamage, targets, { sourceName });
  if (allocations) return { cancelled: false, allocations };
  await postDamageAttackCancelledMessage(actor, sourceName);
  return { cancelled: true, allocations: null };
}

// What gives a blow, for the shot drawn on the map: the type of the item and distance or melee as
// ticked on it (a weapon without a choice is a distance weapon). Nothing without an item.
function describeShotSource(sourceActor, itemId, itemType = "") {
  const item = itemId ? sourceActor?.items?.get?.(itemId) || null : null;
  const type = String(item?.type || itemType || "").trim();
  const ticked = normalizeWeaponType(item?.system?.weaponType);
  let weaponCategory = ticked === "corps" || ticked === "distance" ? ticked : "";
  if (!weaponCategory && type === "arme") weaponCategory = "distance";
  return { itemType: type, weaponCategory };
}

async function applyDamageToTargets(sourceActor, total, options = {}) {
  const targets = Array.from(game.user.targets || []);
  if (!targets.length) {
    safeWarn(t("BLOODMAN.Notifications.NoTargetSelected"));
    return { outputs: [], contextTargets: [] };
  }
  const hasActivePrivilegedOperator = game.users?.some(user => canUserProcessPrivilegedRequests(user)) || false;
  const penetration = toNonNegativeInt(options.penetration, 0);
  const ignoreArmor = toCheckboxBoolean(options.ignoreArmor, false);
  const outputs = [];
  const contextTargets = [];
  const rollId = String(options.rollId || "");
  const itemId = String(options.itemId || "");
  const itemName = String(options.itemName || "");
  const totalDamage = Number.isFinite(Number(options.totalDamage)) ? Number(options.totalDamage) : total;
  const shotSource = describeShotSource(sourceActor, itemId, options.itemType);

  // The split is normally confirmed by the caller before any resource is spent.
  let allocations = options.allocations && typeof options.allocations === "object" ? options.allocations : null;
  if (!allocations && targets.length > 1) {
    allocations = await promptDamageSplit(sourceActor, totalDamage, targets, { sourceName: options?.sourceName });
    if (!allocations) return { outputs: [], contextTargets: [], cancelled: true };
  }

  for (const token of targets) {
    const share = allocations ? Number(allocations[token.id] || 0) : totalDamage;
    if (!Number.isFinite(share) || share <= 0) continue;
    // Tells every client where the blow comes from and what gives it, before the damage lands
    // (shot on the map, then the token animation).
    globalThis.Hooks?.callAll?.("bloodmanHitIncoming", { target: token, sourceActor, ...shotSource });
    if (!canUserProcessPrivilegedRequests(game.user) && hasActivePrivilegedOperator) {
      const ok = await requestDamageFromGM(token, share, {
        ...options,
        rollId,
        itemId,
        itemName,
        totalDamage,
        penetration
      });
      if (!ok) {
        safeWarn(tl("BLOODMAN.Notifications.DamageRequestFailed", "Le message de degats n'a pas pu etre transmis au MJ."));
      } else {
        const targetActor = getTokenActor(token);
        contextTargets.push(buildDamageContextTargetEntry(token, targetActor, share, { pending: true }));
      }
      continue;
    }
    const targetActor = getTokenActor(token);
    if (!targetActor) continue;
    if (!targetActor.isOwner && !canUserProcessPrivilegedRequests(game.user)) {
      safeWarn(t("BLOODMAN.Notifications.NoActiveGMApplyDamage"));
      continue;
    }
    const targetName = resolveCombatTargetName(
      token?.name || token?.document?.name,
      targetActor?.name,
      "Cible"
    );
    const result = await applyDamageToActor(targetActor, share, {
      targetName,
      penetration,
      ignoreArmor,
      speakerAlias: sourceActor?.name || targetName,
      attackerName: sourceActor?.name || "",
      formula: String(options?.formula || "").trim() || "1d4",
      rollResults: Array.isArray(options?.rollResults) ? options.rollResults : [],
      bonusBrut: options?.bonusBrut,
      rolledTotalDamage: options?.totalDamage ?? share,
      assignedDamage: share,
      sourceName: String(options?.sourceName || options?.itemName || "").trim()
    });
    if (!result) {
      safeWarn(tl("BLOODMAN.Notifications.DamageApplyFailed", "Impossible d'appliquer les degats a la cible."));
      continue;
    }
    const tokenDoc = getTokenDocument(token);
    const confirmedTarget = { tokenUuid: tokenDoc?.uuid || "", tokenId: tokenDoc?.id || "", actorId: targetActor.id };
    await rememberAppliedDamage(tokenDoc && !tokenDoc.actorLink ? tokenDoc : targetActor,
      { ...options, attackerId: sourceActor?.id || options.attackerId, rollId }, confirmedTarget, result, share);
    contextTargets.push(buildDamageContextTargetEntry(token, targetActor, share, {
      targetName,
      hpBefore: result.hpBefore,
      hpAfter: result.hpAfter,
      finalDamage: result.finalDamage,
      pending: false
    }));
    if (typeof globalThis.__bmSyncZeroPvStatusForToken === "function") {
      const actorType = targetActor?.type || tokenDoc?.actor?.type || "";
      if (tokenDoc && actorType && Number.isFinite(result.hpAfter)) {
        await globalThis.__bmSyncZeroPvStatusForToken(tokenDoc, actorType, result.hpAfter);
      }
    }

    const output = {
      degats_selectionnes: String(options.degats || options.damageLabel || options.formula || "").toUpperCase(),
      jet_de: Array.isArray(options.rollResults) ? options.rollResults : [],
      bonus_brut: toNonNegativeInt(options.bonusBrut, 0),
      penetration: result.penetration,
      armure_initiale: result.paInitial,
      armure_effective: result.paEffective,
      degats_totaux: result.finalDamage,
      points_de_vie_avant: result.hpBefore,
      points_de_vie_apres: result.hpAfter,
      icones_a_afficher: [],
      erreur: null
    };

    if (Number.isFinite(result.hpAfter) && result.hpAfter <= 0) {
      output.icones_a_afficher.push(targetActor.type === "personnage-non-joueur" ? "mort" : "sang");
    }
    if (result.finalDamage >= 5) output.icones_a_afficher.push("degats_forts");

    if (!Number.isFinite(output.points_de_vie_apres)) {
      output.erreur = tl("BLOODMAN.Notifications.DamageApplyFailed", "Impossible d'appliquer les degats a la cible.");
    }
    bmLog.debug("damage:output", output);
    outputs.push(output);

  }
  return { outputs, contextTargets };
}

function ensureDamageTargetsSelectedBeforeRoll() {
  const targets = Array.from(game.user?.targets || []);
  if (targets.length > 0) return true;
  safeWarn(t("BLOODMAN.Notifications.NoTargetSelected"));
  return false;
}

// Damage of any item: its die, its ammunition when it fires at distance, its PP cost.
// options.formula: the die the sheet shows. options.weaponCategory: "distance", "corps" or "" (an item
// that is not a weapon and has no choice ticked). options.canRoll only checks (enough PP) once the
// dialog is confirmed; options.spendResources pays once the attack is confirmed.
export async function doDamageRoll(actor, item, options = {}) {
  const ignoreArmor = toCheckboxBoolean(item?.system?.ignoreArmor, false);
  const hasFormula = typeof options.formula === "string" && options.formula.trim();
  if (!hasFormula && item?.system?.damageEnabled === false) {
    ui.notifications?.warn(tl("BLOODMAN.Notifications.WeaponDamageDisabled", "Cette arme n'a pas de dé de dégâts."));
    return null;
  }
  const die = hasFormula ? options.formula.trim() : (item.system.damageDie || "d4");
  const weaponType = typeof options.weaponCategory === "string"
    ? options.weaponCategory
    : getWeaponCategory(item.system?.weaponType);
  const infiniteAmmo = Boolean(item.system.infiniteAmmo);
  const consumesAmmo = weaponType === "distance" && !infiniteAmmo;
  const itemType = String(options.itemType || item?.type || "");
  const magazineCapacity = getWeaponMagazineCapacity(item);
  const usesDirectStock = consumesAmmo && magazineCapacity <= 0;
  const ammoStock = consumesAmmo ? toNonNegativeInt(actor?.system?.ammo?.stock, 0) : 0;
  const currentMagazine = usesDirectStock
    ? 0
    : getWeaponLoadedAmmo(item, { fallback: 0 });
  if (consumesAmmo) {
    const currentAmmo = usesDirectStock
      ? Number(ammoStock)
      : Number(currentMagazine);
    if (!Number.isFinite(currentAmmo) || currentAmmo <= 0) {
      ui.notifications?.warn(t("BLOODMAN.Notifications.NoAmmo"));
      // The sheet shows its "no more ammunition" warning for a few minutes.
      globalThis.Hooks?.callAll?.("bloodmanAmmoEmpty", actor);
      return null;
    }
  }
  if (!ensureDamageTargetsSelectedBeforeRoll()) return null;

  const rawDie = die.toString();
  const defaultFormula = normalizeDamageFormula(rawDie) || "1d4";
  const defaultBonus = getRawDamageBonus(actor);
  const config = await promptDamageConfiguration({
    actor,
    sourceName: item?.name || "",
    defaultFormula,
    defaultBonus,
    defaultPenetration: 0
  });
  if (!config) return null;

  if (typeof options.canRoll === "function") {
    let allowed = false;
    try {
      allowed = Boolean(await options.canRoll(config));
    } catch (error) {
      bmLog.error("damage:canRoll failed", { error });
      allowed = false;
    }
    if (!allowed) return null;
  }

  const backendInput = buildDamageBackendInput(actor, config);
  bmLog.debug("damage:input", backendInput);

  const rollId = generateRandomId();
  const damageOutcome = await evaluateConfiguredDamageOutcome(config);
  const roll = damageOutcome.roll;
  const totalDamage = damageOutcome.totalDamage;
  const sourceName = item?.name || "";
  const targetNames = getCurrentDamageTargetNames();

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: buildDamageFlavor(actor, totalDamage, config, sourceName, damageOutcome.modeTag, {
      targetNames,
      rollResults: damageOutcome.rollResults
    }),
    flags: buildChatRollFlags(CHAT_ROLL_TYPES.DAMAGE)
  });

  const split = await confirmDamageSplitBeforeSpending(actor, totalDamage, sourceName);
  if (split.cancelled) return null;

  if (typeof options.spendResources === "function") {
    let spent = false;
    try {
      spent = Boolean(await options.spendResources(config));
    } catch (error) {
      bmLog.error("damage:spendResources failed", { error });
      spent = false;
    }
    if (!spent) {
      await postDamageAttackCancelledMessage(actor, sourceName);
      return null;
    }
  }

  if (consumesAmmo) {
    if (usesDirectStock) {
      const nextStock = Math.max(0, ammoStock - 1);
      await updateActorWithFallback(
        actor,
        {
          "system.ammo.stock": nextStock,
          "system.ammo.value": nextStock
        },
        { allowAmmoUpdate: true }
      );
    } else {
      const nextMagazine = Math.max(0, currentMagazine - 1);
      try {
        await updateDocument(item, { "system.loadedAmmo": nextMagazine });
      } catch (error) {
        bmLog.warn("damage:weapon loaded ammo update failed", {
          actorId: actor?.id,
          itemId: item?.id,
          nextMagazine,
          error
        });
        safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
        await postDamageAttackCancelledMessage(actor, sourceName);
        return null;
      }
    }
  }

  const applyResult = await applyDamageToTargets(
    actor,
    totalDamage,
    {
      ...buildDamageApplyOptions(actor, config, damageOutcome, {
        sourceName,
        inputPayload: backendInput,
        rollId,
        itemId: item?.id || "",
        itemType,
        itemName: sourceName,
        ignoreArmor,
        totalDamage
      }),
      allocations: split.allocations
    }
  );
  return {
    roll,
    context: buildDamageRollContextResult(actor, config, damageOutcome, {
      rollId,
      itemId: item?.id || "",
      itemType,
      itemName: sourceName,
      ignoreArmor,
      sourceName,
      totalDamage,
      targets: applyResult?.contextTargets || []
    })
  };
}

export async function doHealRoll(actor, item, options = {}) {
  if (!actor || !item) return null;
  const resolvedTargetActor = resolveHealRollTargetActor(actor, options?.targetActor);
  if (!resolvedTargetActor) return null;
  const rawFormula = String(options?.formula || item.system?.healDie || "d4");
  const formula = normalizeDamageFormula(rawFormula) || "1d4";
  const roll = await createRoll(formula).evaluate();

  if (resolvedTargetActor.isOwner || game.user?.isGM) {
    await withDamageDocumentLock(resolvedTargetActor, async () => {
      const current = Number(resolvedTargetActor.system.resources?.pv?.current || 0);
      const max = Number(resolvedTargetActor.system.resources?.pv?.max || 0);
      const nextValue = max > 0 ? Math.min(current + roll.total, max) : current + roll.total;
      await updateActorWithFallback(
        resolvedTargetActor,
        { "system.resources.pv.current": nextValue },
        { allowVitalResourceUpdate: true }
      );
    });
  } else {
    // Healing a different character is a bounded gameplay operation. It must not
    // grant general sheet-update permission on the target to the healer.
    const operators = getActivePrivilegedOperatorIds();
    if (!operators.length || !hasSocket() || !socketEmit(SYSTEM_SOCKET, {
      type: "healActor",
      requestId: generateRandomId(),
      sourceActorId: String(actor.id || ""),
      sourceActorUuid: String(actor.uuid || ""),
      itemId: String(item.id || ""),
      targetActorId: String(resolvedTargetActor.id || ""),
      targetActorUuid: String(resolvedTargetActor.uuid || ""),
      amount: Number(roll.total)
    })) {
      safeWarn(tl("BLOODMAN.Notifications.ActorUpdateRequiresGM", "Mise a jour impossible: aucun MJ ou assistant actif."));
      return null;
    }
  }

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: t("BLOODMAN.Rolls.Heal.Gain", { name: resolvedTargetActor.name, amount: roll.total }),
    flags: buildChatRollFlags(
      CHAT_ROLL_TYPES.HEAL,
      options?.reroll === true ? { chatRollReroll: true } : null
    )
  });

  if (options?.consumeItem === true) {
    await deleteItemWithFallback(item, actor);
  }
  return roll;
}

export async function doDirectDamageRoll(actor, formula, sourceName = "", options = {}) {
  if (!actor) return null;
  if (!ensureDamageTargetsSelectedBeforeRoll()) return null;
  const sourceItem = actor.items?.get?.(String(options.itemId || ""));
  const ignoreArmor = toCheckboxBoolean(options.ignoreArmor ?? sourceItem?.system?.ignoreArmor, false);
  const defaultFormula = normalizeDamageFormula(formula) || "1d4";
  const defaultBonus = getRawDamageBonus(actor);
  const damageDialogOptions = options?.damageDialog && typeof options.damageDialog === "object"
    ? options.damageDialog
    : {};
  const config = await promptDamageConfiguration({
    actor,
    sourceName,
    defaultFormula,
    defaultBonus,
    defaultPenetration: 0,
    dialogVariant: String(damageDialogOptions.variant || "").trim().toLowerCase(),
    fixedFormula: String(damageDialogOptions.fixedFormula || "").trim(),
    lockFormula: damageDialogOptions.lockFormula === true,
    rememberConfig: damageDialogOptions.rememberConfig !== false
  });
  if (!config) return null;

  // canRoll only checks (e.g. enough PP); spendResources spends once the attack is confirmed.
  if (typeof options.canRoll === "function") {
    let allowed = false;
    try {
      allowed = Boolean(await options.canRoll(config));
    } catch (error) {
      bmLog.error("damage:canRoll failed", { error });
      allowed = false;
    }
    if (!allowed) return null;
  }

  if (typeof options.beforeRoll === "function") {
    let allowed = false;
    try {
      allowed = Boolean(await options.beforeRoll(config));
    } catch (error) {
      bmLog.error("damage:beforeRoll failed", { error });
      allowed = false;
    }
    if (!allowed) return null;
  }

  const backendInput = buildDamageBackendInput(actor, config);
  bmLog.debug("damage:input", backendInput);

  const rollId = generateRandomId();
  const damageOutcome = await evaluateConfiguredDamageOutcome(config);
  const roll = damageOutcome.roll;
  const totalDamage = damageOutcome.totalDamage;
  const resolvedSource = sourceName || "";
  const targetNames = getCurrentDamageTargetNames();

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: buildDamageFlavor(actor, totalDamage, config, resolvedSource, damageOutcome.modeTag, {
      targetNames,
      rollResults: damageOutcome.rollResults
    }),
    flags: buildChatRollFlags(CHAT_ROLL_TYPES.DAMAGE)
  });

  const split = await confirmDamageSplitBeforeSpending(actor, totalDamage, resolvedSource);
  if (split.cancelled) return null;
  if (typeof options.spendResources === "function") {
    let spent = false;
    try {
      spent = Boolean(await options.spendResources(config));
    } catch (error) {
      bmLog.error("damage:spendResources failed", { error });
      spent = false;
    }
    if (!spent) {
      await postDamageAttackCancelledMessage(actor, resolvedSource);
      return null;
    }
  }

  const applyResult = await applyDamageToTargets(
    actor,
    totalDamage,
    {
      ...buildDamageApplyOptions(actor, config, damageOutcome, {
        sourceName: resolvedSource,
        inputPayload: backendInput,
        rollId,
        itemId: String(options?.itemId || ""),
        itemType: String(options?.itemType || ""),
        itemName: resolvedSource,
        ignoreArmor,
        totalDamage
      }),
      allocations: split.allocations
    }
  );
  return {
    roll,
    context: buildDamageRollContextResult(actor, config, damageOutcome, {
      rollId,
      itemId: String(options?.itemId || ""),
      itemType: String(options?.itemType || ""),
      itemName: resolvedSource,
      ignoreArmor,
      sourceName: resolvedSource,
      totalDamage,
      targets: applyResult?.contextTargets || []
    })
  };
}

const growthRollRules = createGrowthRollRules();

// Experience test: above the raw characteristic, +1; the three boxes are emptied either way.
export async function doGrowthRoll(actor, key) {
  const base = Number(actor.system.characteristics?.[key]?.base || 0);
  const effective = growthRollRules.computeGrowthEffectiveScore({ base });
  const characteristicLabel = getCharacteristicDisplayLabel(key);

  const roll = await createRoll("1d100").evaluate();
  const rollTotal = Number(roll.total) || 0;
  const { success } = growthRollRules.resolveGrowthOutcome({ rollTotal, effectiveScore: effective });
  const { nextBase, nextXp } = growthRollRules.buildGrowthUpdateData({ base, success, xpSlots: 3 });
  const outcome = t(success ? "BLOODMAN.Rolls.Success" : "BLOODMAN.Rolls.Failure");
  const xpPath = `system.characteristics.${key}.xp`;
  const basePath = `system.characteristics.${key}.base`;

  await updateActorWithFallback(
    actor,
    {
      [basePath]: nextBase,
      [xpPath]: nextXp
    },
    { allowCharacteristicBase: true }
  );

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: buildCharacteristicSummaryFlavor({ outcome, characteristicLabel, rollTotal, success }),
    flags: buildChatRollFlags(CHAT_ROLL_TYPES.EXPERIENCE)
  });

  return { roll, success, effective, grew: success };
}

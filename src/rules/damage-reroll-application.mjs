import { getEffectiveProtectionPA } from "./damage-protection.mjs";
import { toBooleanFlag } from "./damage-payload-fields.mjs";

// Keep the confirmed contribution of each roll on the document whose HP changes.
// A revision and the HP adjustment are saved together, so a replay cannot credit HP twice.
const queues = new Map();
const LEDGER_PATH = "flags.bloodman.damageRolls";
// Only the latest roll of an attacker can be rerolled: older entries are pruned so
// a long campaign does not grow the target document forever.
export const DAMAGE_LEDGER_MAX_ENTRIES = 30;

export async function withDamageDocumentLock(document, operation) {
  const key = (document?.isToken ? document.token?.uuid : null) || document?.uuid || document;
  const previous = queues.get(key) || Promise.resolve();
  const pending = previous.catch(() => {}).then(operation);
  queues.set(key, pending);
  try {
    return await pending;
  } finally {
    if (queues.get(key) === pending) queues.delete(key);
  }
}

function rollKey(data, target = {}) {
  const rollId = String(data?.rollId || "");
  if (!rollId) return "";
  return encodeURIComponent(JSON.stringify([
    String(data?.attackerId || data?.attaquant_id || ""), rollId,
    String(target.tokenUuid || target.tokenId || target.actorId || "")
  ])).replaceAll(".", "%2E");
}

function ledger(document) {
  return document?.flags?.bloodman?.damageRolls || {};
}

function getDeletionOperator() {
  const ForcedDeletion = globalThis.foundry?.data?.operators?.ForcedDeletion;
  return typeof ForcedDeletion === "function" ? new ForcedDeletion() : null;
}

// Deletions keeping the newest entries once a new key is added. Entries written before
// timestamps existed count as the oldest.
export function buildDamageLedgerPruneUpdate(document, addedKey = "", maxEntries = DAMAGE_LEDGER_MAX_ENTRIES) {
  const entries = Object.entries(ledger(document)).filter(([key]) => key !== addedKey);
  const overflow = entries.length + (addedKey ? 1 : 0) - Math.max(1, Number(maxEntries) || DAMAGE_LEDGER_MAX_ENTRIES);
  if (overflow <= 0) return {};
  const deletion = getDeletionOperator();
  if (!deletion) return {};
  entries.sort((left, right) => (Number(left[1]?.at) || 0) - (Number(right[1]?.at) || 0));
  const update = {};
  for (const [key] of entries.slice(0, overflow)) update[`${LEDGER_PATH}.${key}`] = deletion;
  return update;
}

function nonNegative(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
}

export function buildAppliedDamageUpdate(data, target, result, share, document = null) {
  const key = rollKey(data, target);
  if (!key || !Number.isFinite(Number(result?.finalDamage))) return {};
  return {
    ...(document ? buildDamageLedgerPruneUpdate(document, key) : {}),
    [`${LEDGER_PATH}.${key}`]: {
      at: Date.now(),
      revision: 0,
      share: nonNegative(share),
      finalDamage: nonNegative(result.finalDamage),
      appliedDamage: result.hpBefore != null && result.hpAfter != null
        && Number.isFinite(Number(result.hpBefore)) && Number.isFinite(Number(result.hpAfter))
        ? Math.max(0, Number(result.hpBefore) - Number(result.hpAfter))
        : nonNegative(result.finalDamage),
      penetration: nonNegative(result.penetration),
      ignoreArmor: toBooleanFlag(result.ignoreArmor ?? data?.ignoreArmor),
      requestId: String(data?.requestId || "")
    }
  };
}

export async function rememberAppliedDamage(document, data, target, result, share) {
  if (!document?.update || !rollKey(data, target)) return;
  await withDamageDocumentLock(document, async () => {
    if (Object.hasOwn(ledger(document), rollKey(data, target))) return;
    const update = buildAppliedDamageUpdate(data, target, result, share, document);
    if (!Object.keys(update).length) return;
    await document.update(update, { render: false });
  });
}

// What a reroll changes besides the PV, like a first hit does: a "0" over the token when nothing
// gets through the armour, and the killing blow (real damage taken at 0 PV) gained or lost. Both
// hits are judged on the PV the target had before the replaced hit.
function announceRerollOutcome(document, result) {
  const hooks = globalThis.Hooks;
  if (typeof hooks?.callAll !== "function") return;
  const actor = document?.actor || document;
  const pvBeforeHit = result.hpBefore + result.previousAppliedDamage;
  const wasKillingBlow = pvBeforeHit <= 0 && nonNegative(result.previousFinalDamage) > 0;
  const isKillingBlow = pvBeforeHit <= 0 && result.finalDamage > 0;
  if (result.finalDamage === 0 && result.share > 0) hooks.callAll("bloodmanDamageAbsorbed", actor);
  if (isKillingBlow && !wasKillingBlow) hooks.callAll("bloodmanKillingBlow", actor);
  if (wasKillingBlow && !isKillingBlow) hooks.callAll("bloodmanKillingBlowUndone", actor);
}

export async function applyDamageReroll({
  document, data, target, currentHp, maxHp, hpPath,
  paInitial = 0, penetration = 0, share = 0
}) {
  if (!document?.update) return null;
  return withDamageDocumentLock(document, async () => {
    const key = rollKey(data, target);
    const previous = key && ledger(document)[key];
    // Only a confirmed initial application can be replaced. Never trust hpBefore
    // or a claimed previous damage amount coming from a player's message.
    if (!previous) return null;
    const revision = Number(target?.revision);
    const requestId = String(data?.requestId || "");
    if (!Number.isInteger(revision) || revision < 1) return null;
    if (revision <= previous.revision) {
      return { duplicate: true, revision: previous.revision, share: previous.share,
        ignoreArmor: toBooleanFlag(previous.ignoreArmor),
        finalDamage: previous.finalDamage, hpBefore: Number(currentHp()), hpAfter: Number(currentHp()) };
    }
    if (revision !== previous.revision + 1) return null;
    const hpBefore = Number(currentHp());
    if (!Number.isFinite(hpBefore)) return null;
    const rawMax = Number(maxHp());
    const maximum = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : Infinity;
    // A reroll keeps the original item's option, even if the item was edited meanwhile.
    const ignoreArmor = toBooleanFlag(previous.ignoreArmor);
    const paEffective = getEffectiveProtectionPA(nonNegative(paInitial), nonNegative(penetration), ignoreArmor);
    const finalDamage = Math.max(0, nonNegative(share) - paEffective);
    // Track the part actually committed to HP when a previous result hit a bound.
    // Otherwise an overkill followed by a smaller roll would resurrect damage
    // from other attacks, or create HP that the replaced roll never removed.
    const previousAppliedDamage = nonNegative(previous.appliedDamage ?? previous.finalDamage);
    const damageDelta = finalDamage - previousAppliedDamage;
    const hpAfter = Math.min(maximum, Math.max(0, hpBefore - damageDelta));
    const appliedDamage = Math.max(0, previousAppliedDamage + hpBefore - hpAfter);
    const result = { hpBefore, hpAfter, finalDamage, damageDelta,
      previousFinalDamage: previous.finalDamage, previousAppliedDamage, appliedDamage, penetration: nonNegative(penetration),
      paInitial: nonNegative(paInitial), paEffective, pa: paEffective, ignoreArmor, revision, share: nonNegative(share) };
    await document.update({
      [hpPath]: hpAfter,
      [`${LEDGER_PATH}.${key}`]: { at: Date.now(), revision, share: nonNegative(share), finalDamage, appliedDamage,
        penetration: result.penetration, ignoreArmor, requestId }
    }, { bloodmanAllowVitalResourceUpdate: true });
    announceRerollOutcome(document, result);
    return result;
  });
}

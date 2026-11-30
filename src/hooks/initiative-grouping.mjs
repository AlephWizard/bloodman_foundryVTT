export function buildInitiativeGroupingHooks({
  initiativeGroupBufferMs,
  getProperty,
  getCombatantDisplayName,
  escapeChatMarkup,
  getGame,
  createChatMessage
} = {}) {
  const resolveMs = Number.isFinite(Number(initiativeGroupBufferMs))
    ? Number(initiativeGroupBufferMs)
    : 180;
  const readProperty = typeof getProperty === "function"
    ? getProperty
    : (object, path) => {
      if (!object || !path) return undefined;
      return String(path).split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), object);
    };
  const resolveGame = typeof getGame === "function" ? getGame : () => globalThis.game;
  const writeChatMessage = typeof createChatMessage === "function"
    ? createChatMessage
    : async data => ChatMessage.create(data);
  const formatCombatantDisplayName = typeof getCombatantDisplayName === "function"
    ? getCombatantDisplayName
    : combatant => combatant?.name || "";
  const escapeMarkup = typeof escapeChatMarkup === "function"
    ? escapeChatMarkup
    : value => String(value ?? "");
  const initiativeGroupBuffer = new Map();

  function isInitiativeRollMessage(message) {
    if (!message) return false;
    if (readProperty(message, "flags.bloodman.initiativeGroupSummary")) return false;
    // Foundry marks its initiative messages with "core.initiativeRoll", possibly kept as a dotted key.
    const coreFlag = readProperty(message, "flags.core.initiativeRoll") ?? message?.flags?.["core.initiativeRoll"];
    if (coreFlag != null) return Boolean(coreFlag);
    // Otherwise a roll whose flavor speaks of initiative (Foundry 14 speakers carry no combatant id).
    if (!Array.isArray(message.rolls) || message.rolls.length === 0) return false;
    const flavor = String(message.flavor || "").toLowerCase();
    return flavor.includes("initiative");
  }

  function getInitiativeRollTotalFromMessage(message, combat) {
    const roll = Array.isArray(message?.rolls) && message.rolls.length ? message.rolls[0] : null;
    const total = Number(roll?.total);
    if (Number.isFinite(total)) return total;
    const combatantId = message?.speaker?.combatant;
    const combatant = combatantId ? combat?.combatants?.get(combatantId) : null;
    const initiative = Number(combatant?.initiative);
    return Number.isFinite(initiative) ? initiative : 0;
  }

  function getInitiativeNameFromMessage(message, combat) {
    const combatantId = message?.speaker?.combatant;
    const combatant = combatantId ? combat?.combatants?.get(combatantId) : null;
    if (combatant) return formatCombatantDisplayName(combatant) || combatant.name || message?.speaker?.alias || "Combattant";
    return message?.speaker?.alias || message?.alias || "Combattant";
  }

  // Combatant of an initiative message: by id when the speaker has one, else by token or actor
  // (Foundry 14 speakers only carry token and actor ids).
  function resolveMessageCombatant(message, combat) {
    const speaker = message?.speaker || {};
    const direct = speaker.combatant ? combat?.combatants?.get?.(speaker.combatant) : null;
    if (direct) return direct;
    const all = Array.from(combat?.combatants?.values?.() || combat?.combatants || []);
    if (speaker.token) {
      const byToken = all.find(combatant => String(combatant.tokenId || combatant.token?.id || "") === String(speaker.token));
      if (byToken) return byToken;
    }
    if (speaker.actor) return all.find(combatant => String(combatant.actorId || combatant.actor?.id || "") === String(speaker.actor)) || null;
    return null;
  }

  // The latest initiative summary of a combat, among the recent chat messages.
  function findInitiativeSummary(gameRef, combatId) {
    const contents = gameRef?.messages?.contents;
    if (!Array.isArray(contents) || !combatId) return null;
    for (let index = contents.length - 1, seen = 0; index >= 0 && seen < 200; index -= 1, seen += 1) {
      const message = contents[index];
      if (!readProperty(message, "flags.bloodman.initiativeGroupSummary")) continue;
      if (String(readProperty(message, "flags.bloodman.initiativeCombatId") || "") === combatId) return message;
    }
    return null;
  }

  function canGroupPublicInitiative(message, combat) {
    if (message?.blind || message?.whisper?.length) return false;
    const direct = combat?.combatants?.get(message?.speaker?.combatant);
    if (direct) return !direct.hidden;
    // Core v14 speakers contain token/actor ids, not a combatant id.
    const speaker = message?.speaker || {};
    const candidates = Array.from(combat?.combatants?.values?.() || combat?.combatants || []);
    return !candidates.some(combatant => combatant.hidden && (
      speaker.token ? String(combatant.tokenId || combatant.token?.id || "") === String(speaker.token)
        : speaker.actor && String(combatant.actorId || combatant.actor?.id || "") === String(speaker.actor)
    ));
  }

  async function flushInitiativeGroupBuffer(key) {
    const entry = initiativeGroupBuffer.get(key);
    if (!entry) return;
    initiativeGroupBuffer.delete(key);
    if (entry.timer) clearTimeout(entry.timer);

    const gameRef = resolveGame();
    const combat = gameRef?.combats?.get(entry.combatId) || gameRef?.combat || null;
    const messages = entry.messages.filter(message => message && !message.deleted && canGroupPublicInitiative(message, combat));
    if (!messages.length) return;
    // One summary per combat. The rows of the previous summary are kept (minus combatants that left
    // or became hidden), a combatant who rolls again replaces its row, and the new summary takes the
    // previous one's place at the bottom of the chat.
    const combatId = String(combat?.id || entry.combatId || "");
    const previous = findInitiativeSummary(gameRef, combatId);
    const rowsByKey = new Map();
    const previousRows = readProperty(previous, "flags.bloodman.initiativeRows");
    for (const row of Array.isArray(previousRows) ? previousRows : []) {
      if (!row?.key) continue;
      if (row.combatantId) {
        const combatant = combat?.combatants?.get?.(row.combatantId);
        if (!combatant || combatant.hidden) continue;
      }
      rowsByKey.set(row.key, row);
    }
    for (const message of messages) {
      const combatant = resolveMessageCombatant(message, combat);
      const name = getInitiativeNameFromMessage(message, combat);
      const speaker = message?.speaker || {};
      const key = combatant?.id ? `c:${combatant.id}` : `s:${speaker.token || ""}:${speaker.actor || ""}:${name}`;
      rowsByKey.set(key, {
        key,
        combatantId: String(combatant?.id || ""),
        img: String(combatant?.img || combatant?.token?.texture?.src || combatant?.actor?.img || ""),
        name,
        total: getInitiativeRollTotalFromMessage(message, combat)
      });
    }
    const rows = [...rowsByKey.values()].sort((a, b) => Number(b.total) - Number(a.total));

    // One card for the whole combat: a row per combatant (portrait, name, score), highest first.
    const contentRows = rows
      .map((row, index) => {
        const safeName = escapeMarkup(row.name);
        const safeTotal = escapeMarkup(String(row.total));
        const image = row.img ? `<img class="bm-initiative-img" src="${escapeMarkup(row.img)}" alt="" />` : `<span class="bm-initiative-img"></span>`;
        return `<li class="bm-initiative-row${index === 0 ? " is-first" : ""}">${image}<span class="bm-initiative-name">${safeName}</span><span class="bm-initiative-total">${safeTotal}</span></li>`;
      })
      .join("");
    const summary = await writeChatMessage({
      speaker: { alias: combat?.name || "Initiative" },
      content: `<div class="bm-initiative-group"><div class="bm-initiative-title">Initiative</div><ol class="bm-initiative-list">${contentRows}</ol></div>`,
      flags: { bloodman: { initiativeGroupSummary: true, initiativeCombatId: combatId, initiativeRows: rows } }
    }).catch(() => null);
    if (!summary) return;

    if (previous?.id && previous.isOwner && typeof previous.delete === "function") {
      await previous.delete().catch(() => null);
    }

    for (const message of messages) {
      if (!message?.id || !message.isOwner) continue;
      await message.delete().catch(() => null);
    }
  }

  function queueInitiativeRollMessage(message) {
    const gameRef = resolveGame();
    const combatId = String(message?.speaker?.combat || gameRef?.combat?.id || "");
    if (!combatId) return;
    const combat = gameRef?.combats?.get(combatId) || gameRef?.combat || null;
    // Keep private and hidden-combatant messages intact with Foundry's visibility.
    if (!canGroupPublicInitiative(message, combat)) return;
    const key = `${combatId}:${gameRef?.user?.id || ""}`;
    const existing = initiativeGroupBuffer.get(key);
    if (existing) {
      existing.messages.push(message);
      if (existing.timer) clearTimeout(existing.timer);
      existing.timer = setTimeout(() => {
        flushInitiativeGroupBuffer(key);
      }, resolveMs);
      return;
    }
    const timer = setTimeout(() => {
      flushInitiativeGroupBuffer(key);
    }, resolveMs);
    initiativeGroupBuffer.set(key, { combatId, messages: [message], timer });
  }

  return {
    isInitiativeRollMessage,
    queueInitiativeRollMessage,
    flushInitiativeGroupBuffer
  };
}

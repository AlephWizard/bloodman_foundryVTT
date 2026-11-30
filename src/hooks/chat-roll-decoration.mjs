function defaultGetProperty(object, path) {
  if (!object || !path) return undefined;
  return String(path).split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), object);
}

export function buildChatRollDecorationHooks({
  getGame,
  getCanvas,
  getProperty,
  normalizeChatRollType,
  chatRollTypes,
  t,
  tl,
  escapeChatMarkup,
  isHtmlElement
} = {}) {
  const resolveGame = typeof getGame === "function" ? getGame : () => globalThis.game;
  const resolveCanvas = typeof getCanvas === "function" ? getCanvas : () => globalThis.canvas;
  const readProperty = typeof getProperty === "function" ? getProperty : defaultGetProperty;
  const normalizeType = typeof normalizeChatRollType === "function"
    ? normalizeChatRollType
    : value => String(value || "").trim().toLowerCase();
  const types = chatRollTypes || {
    GENERIC: "generic",
    CHARACTERISTIC: "characteristic",
    DAMAGE: "damage",
    EXPERIENCE: "experience",
    HEAL: "heal",
    LUCK: "luck"
  };
  const translate = typeof t === "function" ? t : key => key;
  const translateWithFallback = typeof tl === "function" ? tl : (_key, fallback) => fallback;
  const escapeMarkup = typeof escapeChatMarkup === "function" ? escapeChatMarkup : value => String(value ?? "");
  const isDomElement = typeof isHtmlElement === "function"
    ? isHtmlElement
    : value => {
      if (!value) return false;
      if (typeof globalThis.HTMLElement === "function") return value instanceof globalThis.HTMLElement;
      return Boolean(value?.querySelector && value?.classList);
    };

  function getChatSpeakerTokenDocument(message) {
    if (!message) return null;
    const tokenId = String(message?.speaker?.token || "");
    if (!tokenId) return null;
    const canvasRef = resolveCanvas();
    const gameRef = resolveGame();
    const sceneId = String(message?.speaker?.scene || canvasRef?.scene?.id || "");
    const scene = sceneId ? gameRef?.scenes?.get(sceneId) : canvasRef?.scene;
    if (!scene) return null;
    return scene.tokens?.get(tokenId) || scene.tokens?.contents?.find(token => token.id === tokenId) || null;
  }

  function getChatSpeakerActor(message) {
    const gameRef = resolveGame();
    const actorId = String(message?.speaker?.actor || "");
    if (actorId) {
      const actor = gameRef?.actors?.get(actorId) || null;
      if (actor) return actor;
    }
    const tokenDoc = getChatSpeakerTokenDocument(message);
    return tokenDoc?.actor || (tokenDoc?.actorId ? gameRef?.actors?.get(tokenDoc.actorId) : null) || null;
  }

  function resolveChatTokenImage(actor, tokenDoc) {
    const tokenSrc = String(readProperty(tokenDoc, "texture.src") || "").trim();
    if (tokenSrc) return tokenSrc;
    const prototypeSrc = String(readProperty(actor, "prototypeToken.texture.src") || "").trim();
    if (prototypeSrc) return prototypeSrc;
    const actorImage = String(actor?.img || "").trim();
    if (actorImage) return actorImage;
    return "icons/svg/mystery-man.svg";
  }

  function normalizeChatCssColor(value, fallback = "#2f66d9") {
    const raw = String(value || "").trim();
    if (!raw) return fallback;
    const supportsApi = Boolean(globalThis.CSS && typeof globalThis.CSS.supports === "function");
    if (!supportsApi) return raw;
    return globalThis.CSS.supports("color", raw) ? raw : fallback;
  }

  function readUserCssColor(user) {
    const raw = user?.color;
    if (typeof raw === "string" && raw.trim()) return normalizeChatCssColor(raw.trim(), "");
    const cssValue = typeof raw?.css === "string"
      ? raw.css
      : (typeof raw?.css === "function" ? raw.css() : "");
    if (cssValue) return normalizeChatCssColor(cssValue, "");
    const fallback = String(raw || "").trim();
    if (fallback && fallback !== "[object Object]") return normalizeChatCssColor(fallback, "");
    return "";
  }

  // The band beside the portrait takes the colour of the player who owns the character (the
  // roller when he is one of its players). NPCs, and characters without a player, get no band.
  function resolveChatPlayerAccentColor(actor, message) {
    if (!actor || String(actor.type || "").trim().toLowerCase() === "personnage-non-joueur") return "";
    const gameRef = resolveGame();
    const usersSource = gameRef?.users;
    const users = typeof usersSource?.values === "function" ? Array.from(usersSource.values()) : Array.from(usersSource || []);
    const actorId = String(actor.id || "");
    const ownerLevel = Number(globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3);
    const isPlayerOwner = user => {
      if (!user || user.isGM) return false;
      if (String(user.character?.id || user.character || "") === actorId) return true;
      if (typeof actor.testUserPermission === "function") return actor.testUserPermission(user, "OWNER");
      return Number(actor.ownership?.[user.id] ?? actor.ownership?.default ?? 0) >= ownerLevel;
    };
    const authorId = String(message?.user?.id || message?.user || message?.author?.id || "");
    const author = authorId ? (usersSource?.get?.(authorId) || null) : null;
    const owner = (isPlayerOwner(author) ? author : null)
      || users.find(user => !user?.isGM && String(user?.character?.id || user?.character || "") === actorId)
      || users.find(isPlayerOwner);
    return owner ? readUserCssColor(owner) : "";
  }

  function resolveChatPseudoName(actor, message) {
    const candidates = [
      readProperty(actor, "system.profile.pseudonyme"),
      readProperty(actor, "system.profile.pseudo"),
      actor?.name,
      message?.speaker?.alias,
      message?.alias
    ];
    for (const candidate of candidates) {
      const label = String(candidate || "").trim();
      if (label) return label;
    }
    return translate("BLOODMAN.Common.Name");
  }

  function resolveChatRollType(message) {
    const flaggedType = normalizeType(readProperty(message, "flags.bloodman.chatRollType"));
    if (flaggedType !== types.GENERIC) return flaggedType;
    if (readProperty(message, "flags.bloodman.luckRoll")) return types.LUCK;
    return types.GENERIC;
  }

  function isChatRollReroll(message) {
    return readProperty(message, "flags.bloodman.chatRollReroll") === true
      || readProperty(message, "flags.bloodman.chatRollReroll") === "true"
      || readProperty(message, "flags.bloodman.reroll") === true;
  }

  function resolveChatRollTypeLabel(chatRollType) {
    const type = normalizeType(chatRollType);
    if (type === types.CHARACTERISTIC) return translateWithFallback("BLOODMAN.Chat.RollTypes.Characteristic", "Caracteristique");
    if (type === types.DAMAGE) return translateWithFallback("BLOODMAN.Chat.RollTypes.Damage", "Degats");
    if (type === types.EXPERIENCE) return translateWithFallback("BLOODMAN.Chat.RollTypes.Experience", "Experience");
    if (type === types.HEAL) return translateWithFallback("BLOODMAN.Chat.RollTypes.Heal", "Soin");
    if (type === types.LUCK) return translateWithFallback("BLOODMAN.Chat.RollTypes.Luck", "Chance");
    return translateWithFallback("BLOODMAN.Chat.RollTypes.Generic", "Jet");
  }

  function toChatRollTypeClassSuffix(chatRollType) {
    const type = normalizeType(chatRollType);
    return /^[a-z0-9-]+$/.test(type) ? type : types.GENERIC;
  }

  function shouldDecorateChatRollMessage(message, actor) {
    if (!message) return false;
    const hasRoll = Array.isArray(message?.rolls) && message.rolls.length > 0;
    const hasLuckFlag = Boolean(readProperty(message, "flags.bloodman.luckRoll"));
    const hasChatRollTypeFlag = Boolean(String(readProperty(message, "flags.bloodman.chatRollType") || "").trim());
    if (!hasRoll && !hasLuckFlag && !hasChatRollTypeFlag) return false;
    const actorType = String(actor?.type || "");
    return actorType === "personnage" || actorType === "personnage-non-joueur" || hasLuckFlag || hasChatRollTypeFlag;
  }

  function decorateBloodmanChatRollMessage(message, html) {
    const root = html?.[0] || html;
    if (!isDomElement(root)) return;
    if (root.classList.contains("bm-chat-roll")) return;

    const actor = getChatSpeakerActor(message);
    if (!shouldDecorateChatRollMessage(message, actor)) return;
    // A roll whose flavor is another module's own card (blocks or images without any Bloodman
    // class, such as the destiny oracle) keeps its look: the Bloodman card would hide that flavor.
    // Inline formatting (bold name of a heal sentence...) is not a card.
    const flavorEl = root.querySelector(".message-header .flavor-text");
    const hasForeignBlock = Boolean(flavorEl?.querySelector?.(":not(b, strong, i, em, u, span, br, a, small, sup, sub)"));
    if (hasForeignBlock && !flavorEl.querySelector?.('[class*="bm-"]')) return;
    const contentEl = root.querySelector(".message-content");
    if (!contentEl) return;
    if (contentEl.querySelector(".bm-chat-roll-frame")) return;

    const tokenDoc = getChatSpeakerTokenDocument(message);
    // The card shows the character portrait (a rectangle), the token image only as a fallback.
    const tokenImage = String(actor?.img || "").trim() || resolveChatTokenImage(actor, tokenDoc);
    const pseudo = resolveChatPseudoName(actor, message);
    const accent = resolveChatPlayerAccentColor(actor, message);
    const chatRollType = resolveChatRollType(message);
    const chatRollTypeClass = toChatRollTypeClassSuffix(chatRollType);
    const chatRollTypeLabel = resolveChatRollTypeLabel(chatRollType);
    const chatRollIsReroll = isChatRollReroll(message);
    const rerollLabel = translateWithFallback("BLOODMAN.Common.Reroll", "Relance");

    const escapedPseudo = escapeMarkup(pseudo);
    const escapedImage = escapeMarkup(tokenImage);
    const escapedAccent = escapeMarkup(accent);
    const escapedTypeLabel = escapeMarkup(chatRollTypeLabel);
    const escapedRerollLabel = escapeMarkup(rerollLabel);
    const originalContent = contentEl.innerHTML;
    const rerollBadge = chatRollIsReroll
      ? `<span class="bm-chat-roll-reroll">${escapedRerollLabel}</span>`
      : "";

    const frameAccentAttributes = accent
      ? `class="bm-chat-roll-frame" style="--bm-chat-roll-author-accent:${escapedAccent};"`
      : `class="bm-chat-roll-frame bm-chat-roll-frame--no-player"`;
    contentEl.innerHTML = `<div ${frameAccentAttributes}>
    <div class="bm-chat-roll-head">
      <span class="bm-chat-roll-accent-band" aria-hidden="true"></span>
      <div class="bm-chat-roll-token"><img src="${escapedImage}" alt="${escapedPseudo}" /></div>
      <div class="bm-chat-roll-pseudo-wrap">
        <div class="bm-chat-roll-pseudo">${escapedPseudo}</div>
        <div class="bm-chat-roll-badges">
          <div class="bm-chat-roll-type">${escapedTypeLabel}</div>
          ${rerollBadge}
        </div>
      </div>
    </div>
    <div class="bm-chat-roll-inner bm-chat-roll-native">${originalContent}</div>
  </div>`;
    const frameEl = contentEl.querySelector(".bm-chat-roll-frame");
    if (chatRollType === types.CHARACTERISTIC && frameEl) {
      const pseudoWrapEl = frameEl.querySelector(".bm-chat-roll-pseudo-wrap");
      const typeBadgeEl = pseudoWrapEl?.querySelector(".bm-chat-roll-type");
      const criticalResultEl = frameEl.querySelector(".bm-char-roll-result--critical");
      const criticalTitleEl = criticalResultEl?.querySelector(".bm-char-roll-title--critical");
      if (pseudoWrapEl && typeBadgeEl && criticalTitleEl) {
        criticalTitleEl.classList.add("bm-char-roll-title--head-inline");
        typeBadgeEl.insertAdjacentElement("afterend", criticalTitleEl);
        if (criticalTitleEl.classList.contains("bm-char-roll-title--crit-success")) {
          root.classList.add("bm-chat-roll--crit-success");
        } else if (criticalTitleEl.classList.contains("bm-char-roll-title--crit-failure")) {
          root.classList.add("bm-chat-roll--crit-failure");
        }
      }
    }
    // Foundry puts the roll flavor (outcome - characteristic - total) in the message header.
    // The card reads it there: the outcome is copied into the card, the rest of the line is hidden.
    const findInRoot = selector => (typeof root.querySelector === "function" ? root.querySelector(selector) : null);
    const headerEl = findInRoot(".message-header");
    const characteristicLabel = String(
      findInRoot(".bm-char-roll-summary-label, .bm-char-roll-meta")?.textContent || ""
    ).trim();
    // Damage rolls: "ATTACKER → TARGET" under the type, raw damage and penetration under the dice.
    // Other rolls with a plain flavor (heal, free rolls): the flavor sentence becomes that line.
    let subjectOverride = "";
    const outcomeInFlavor = findInRoot(".bm-char-roll-title--critical") || findInRoot(".bm-char-roll-status");
    const damageSummary = findInRoot(".message-header .bm-damage-chat");
    if (damageSummary && frameEl && typeof document !== "undefined") {
      const names = Array.from(damageSummary.querySelectorAll(".bm-damage-chat-title strong:not(.bm-damage-chat-title-damage)"))
        .map(node => String(node.textContent || "").trim())
        .filter(Boolean);
      if (names.length >= 2) subjectOverride = `${names[0]} → ${names[names.length - 1]}`;
      if (!frameEl.querySelector(".bm-chat-roll-details")) {
        const details = document.createElement("div");
        details.className = "bm-chat-roll-details";
        for (const card of damageSummary.querySelectorAll(".bm-damage-chat-card:not(.bm-damage-chat-card--result), .bm-damage-chat-pill")) {
          details.append(card.cloneNode(true));
        }
        if (details.children.length) frameEl.append(details);
      }
      headerEl?.classList?.add?.("bm-chat-roll-header--outcome-moved");
    } else if (!outcomeInFlavor) {
      const flavorText = String(findInRoot(".message-header .flavor-text")?.textContent || "").replace(/\s+/g, " ").trim();
      if (flavorText) {
        subjectOverride = flavorText;
        headerEl?.classList?.add?.("bm-chat-roll-header--outcome-moved");
      }
    }
    if (headerEl && typeof headerEl.insertAdjacentHTML === "function" && !headerEl.querySelector?.(".bm-chat-roll-kicker")) {
      const subject = subjectOverride || (characteristicLabel ? `${pseudo} - ${characteristicLabel}` : pseudo);
      const rerollTag = chatRollIsReroll ? `<span class="bm-chat-roll-reroll-tag">${escapedRerollLabel}</span>` : "";
      headerEl.insertAdjacentHTML(
        "afterbegin",
        `<div class="bm-chat-roll-kicker"><span class="bm-chat-roll-kind">${escapedTypeLabel}${rerollTag}</span><span class="bm-chat-roll-subject">${escapeMarkup(subject)}</span></div>`
      );
    }
    const outcomeSource = findInRoot(".bm-char-roll-title--critical") || findInRoot(".bm-char-roll-status");
    if (frameEl && outcomeSource && typeof outcomeSource.cloneNode === "function" && !frameEl.querySelector?.(".bm-chat-roll-outcome")) {
      const outcomeEl = outcomeSource.cloneNode(true);
      outcomeEl.classList.add("bm-chat-roll-outcome");
      frameEl.prepend(outcomeEl);
      headerEl?.classList?.add?.("bm-chat-roll-header--outcome-moved");
    }
    // Card colours: green success, red failure; critical results also tint the whole card.
    if (findInRoot(".bm-char-roll-title--crit-success")) root.classList.add("bm-chat-roll--crit-success", "bm-chat-roll--success");
    else if (findInRoot(".bm-char-roll-title--crit-failure")) root.classList.add("bm-chat-roll--crit-failure", "bm-chat-roll--failure");
    else if (findInRoot(".bm-char-roll-status--success")) root.classList.add("bm-chat-roll--success");
    else if (findInRoot(".bm-char-roll-status--failure")) root.classList.add("bm-chat-roll--failure");
    root.classList.add("bm-chat-roll", `bm-chat-roll--${chatRollTypeClass}`);
    if (chatRollIsReroll) root.classList.add("bm-chat-roll--reroll");
    root.dataset.bmChatRollType = chatRollTypeClass;
    root.dataset.bmChatRollReroll = chatRollIsReroll ? "true" : "false";
  }

  return {
    decorateBloodmanChatRollMessage,
    normalizeChatCssColor,
    resolveChatRollTypeLabel
  };
}

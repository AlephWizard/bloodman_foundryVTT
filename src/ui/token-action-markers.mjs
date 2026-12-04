export const TOKEN_ACTION_MARKER_FLAG = "actionMarkers";
export const TOKEN_ACTION_MARKER_ACTIVE_FLAG = "actionMarkerActiveTurn";
export const TOKEN_ACTION_SIMPLE = "simple";
export const TOKEN_ACTION_COMPLEX = "complex";

const MARKER_CONTAINER_PROPERTY = "__bloodmanActionMarkerContainer";
const DEFAULT_MARKER_SIZE_MIN = 12;
const DEFAULT_MARKER_SIZE_MAX = 22;
// Two small gears on the top-right edge of the token: complex action (red) at 60 degrees above the
// horizontal, simple action (green) at 30 degrees. Each keeps its place when the other one is spent.
const MARKER_ANGLES = Object.freeze({ simple: -30, complex: -60 });

function normalizeBoolean(value, fallback = true) {
  if (value === true || value === false) return value;
  if (value === 1 || value === 0) return value === 1;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "on" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "off" || normalized === "no") return false;
  return Boolean(fallback);
}

function getCollectionEntry(collection, id) {
  if (!collection || !id) return null;
  if (typeof collection.get === "function") return collection.get(id) || null;
  if (Array.isArray(collection)) return collection.find(entry => String(entry?.id || "") === String(id)) || null;
  if (Array.isArray(collection.contents)) {
    return collection.contents.find(entry => String(entry?.id || "") === String(id)) || null;
  }
  return null;
}

function toCombatantsArray(combatants) {
  if (!combatants) return [];
  if (Array.isArray(combatants)) return combatants;
  if (Array.isArray(combatants.contents)) return combatants.contents;
  return Array.from(combatants);
}

function getDocumentFlag(document, systemId, key) {
  if (typeof document?.getFlag === "function") return document.getFlag(systemId, key);
  return document?.flags?.[systemId]?.[key];
}

function getCombatScene(combat, canvas) {
  if (combat?.scene) return combat.scene;
  const sceneId = String(combat?.sceneId || "");
  if (sceneId && canvas?.scene?.id === sceneId) return canvas.scene;
  return canvas?.scene || null;
}

function resolveCombatantTokenDocument(combatant, combat, canvas) {
  if (combatant?.token) return combatant.token;
  const tokenId = String(combatant?.tokenId || "");
  if (!tokenId) return null;
  const scene = getCombatScene(combat || combatant?.combat, canvas);
  return scene?.tokens?.get?.(tokenId) || null;
}

function resolveCombatantTokenObject(combatant, combat, canvas) {
  const tokenDoc = resolveCombatantTokenDocument(combatant, combat, canvas);
  if (tokenDoc?.object) return tokenDoc.object;
  const tokenId = String(tokenDoc?.id || combatant?.tokenId || "");
  return tokenId ? canvas?.tokens?.get?.(tokenId) || null : null;
}

function resolveCombatantActor(combatant, combat, canvas) {
  const tokenDoc = resolveCombatantTokenDocument(combatant, combat, canvas);
  return tokenDoc?.actor || combatant?.actor || null;
}

function getCombatantId(combatant) {
  return String(combatant?.id || combatant?._id || "").trim();
}

function getActiveCombatant(combat) {
  if (!combat?.active) return null;
  if (combat.combatant) return combat.combatant;
  const currentId = String(combat.current?.combatantId || "").trim();
  if (currentId) {
    const byId = getCollectionEntry(combat.combatants, currentId);
    if (byId) return byId;
  }
  const turn = Number(combat.turn ?? -1);
  if (!Number.isInteger(turn) || turn < 0) return null;
  if (Array.isArray(combat.turns) && combat.turns[turn]) return combat.turns[turn];
  return toCombatantsArray(combat.combatants)[turn] || null;
}

function getCombatantTurnKey(combat, combatant) {
  const combatId = String(combat?.id || "");
  const combatantId = getCombatantId(combatant);
  const round = Number(combat?.round ?? 0);
  const turn = Number(combat?.turn ?? -1);
  if (!combatId || !combatantId || round <= 0 || turn < 0) return "";
  return `${combatId}:${round}:${turn}:${combatantId}`;
}

function isSameActiveTurnState(value, combat, combatant) {
  const combatantId = getCombatantId(combatant);
  if (!combatantId) return false;
  return String(value?.combatantId || "") === combatantId
    && Number(value?.round ?? 0) === Number(combat?.round ?? 0)
    && Number(value?.turn ?? -1) === Number(combat?.turn ?? -1);
}

function isActiveCombatant(combat, combatant) {
  if (!combat?.active || !combatant) return false;
  return getCombatantId(getActiveCombatant(combat)) === getCombatantId(combatant);
}

async function setDocumentFlag(document, systemId, key, value) {
  if (!document) return false;
  if (typeof document.setFlag === "function") {
    await document.setFlag(systemId, key, value);
    return true;
  }
  if (typeof document.update === "function") {
    await document.update({ [`flags.${systemId}.${key}`]: value });
    return true;
  }
  return false;
}

function destroyMarkerContainer(token) {
  const container = token?.[MARKER_CONTAINER_PROPERTY] || null;
  if (!container) return false;
  try {
    container.parent?.removeChild?.(container);
  } catch (_error) {
    // Token may already have detached the child during a redraw.
  }
  container.destroy?.({ children: true });
  token[MARKER_CONTAINER_PROPERTY] = null;
  return true;
}

function getTokenGridSize(token, canvas) {
  const dimensions = canvas?.scene?.dimensions || canvas?.dimensions || {};
  const gridSize = Number(dimensions.size || canvas?.grid?.size || 0);
  if (Number.isFinite(gridSize) && gridSize > 0) return gridSize;
  const tokenWidth = Number(token?.w || token?.width || 0);
  return Number.isFinite(tokenWidth) && tokenWidth > 0 ? tokenWidth : 100;
}

function clamp(value, min, max) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return min;
  return Math.max(min, Math.min(max, numeric));
}

function getSpriteTexture(PIXIClass, iconPath) {
  if (typeof PIXIClass?.Texture?.from === "function") return PIXIClass.Texture.from(iconPath);
  return iconPath;
}

function makeInteractive(displayObject) {
  if (!displayObject) return;
  displayObject.eventMode = "static";
  displayObject.cursor = "pointer";
  displayObject.interactive = true;
}

function setMarkerHitArea(displayObject, PIXIClass, x, y, width, height) {
  if (!displayObject || typeof PIXIClass?.Rectangle !== "function") return;
  displayObject.hitArea = new PIXIClass.Rectangle(x, y, width, height);
}

function attachPointerHandler(sprite, handler) {
  if (!sprite || typeof handler !== "function") return;
  const wrapped = event => {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    handler(event);
  };
  if (typeof sprite.on === "function") {
    sprite.on("pointertap", wrapped);
    return;
  }
  sprite.pointertap = wrapped;
}

function getPointerLocalPosition(event, displayObject) {
  if (!event || !displayObject) return null;
  if (typeof event.getLocalPosition === "function") return event.getLocalPosition(displayObject);
  if (typeof event.data?.getLocalPosition === "function") return event.data.getLocalPosition(displayObject);
  if (event.global && typeof displayObject.toLocal === "function") return displayObject.toLocal(event.global);
  const x = Number(event.x ?? event.clientX);
  const y = Number(event.y ?? event.clientY);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function attachMarkerGroupPointerHandler(container, targets, handler) {
  if (!container || !Array.isArray(targets) || typeof handler !== "function") return;
  const wrapped = event => {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    const local = getPointerLocalPosition(event, container);
    let target = null;
    if (local) {
      let best = Infinity;
      for (const entry of targets) {
        const distance = Math.hypot(local.x - entry.x, local.y - entry.y);
        if (distance <= entry.reach && distance < best) {
          best = distance;
          target = entry;
        }
      }
    } else {
      target = targets[0];
    }
    if (target?.action) handler(target.action);
  };
  if (typeof container.on === "function") {
    container.on("pointertap", wrapped);
    return;
  }
  container.pointertap = wrapped;
}

function createMarkerSprite({ PIXIClass, iconPath, size, x, y = 0, action, onClick }) {
  const texture = getSpriteTexture(PIXIClass, iconPath);
  const SpriteClass = PIXIClass?.Sprite;
  const sprite = typeof SpriteClass === "function"
    ? new SpriteClass(texture)
    : null;
  if (!sprite) return null;
  if (sprite.anchor?.set) sprite.anchor.set(0.5, 0.5);
  sprite.width = size;
  sprite.height = size;
  sprite.x = x;
  sprite.y = y;
  sprite.name = `bloodman-action-marker-${action}`;
  makeInteractive(sprite);
  // No hit area on the sprite itself (its texture size is only known once the SVG is loaded): the
  // gear's own bounds are used, and the group around both gears picks the nearest one.
  attachPointerHandler(sprite, () => onClick(action));
  return sprite;
}

export function normalizeTokenActionMarkerState(value = null) {
  const source = value && typeof value === "object" ? value : {};
  return {
    simpleAvailable: normalizeBoolean(source.simpleAvailable, true),
    complexAvailable: normalizeBoolean(source.complexAvailable, true),
    turnKey: String(source.turnKey || ""),
    updatedAt: Number(source.updatedAt || 0) || 0
  };
}

export function isTokenActionMarkerAction(action) {
  const normalized = String(action || "").trim().toLowerCase();
  return normalized === TOKEN_ACTION_SIMPLE || normalized === TOKEN_ACTION_COMPLEX;
}

export function buildTokenActionMarkerStateUpdate(currentState, action, available) {
  const normalizedAction = String(action || "").trim().toLowerCase();
  if (!isTokenActionMarkerAction(normalizedAction)) return null;
  const nextState = normalizeTokenActionMarkerState(currentState);
  if (normalizedAction === TOKEN_ACTION_SIMPLE) nextState.simpleAvailable = Boolean(available);
  if (normalizedAction === TOKEN_ACTION_COMPLEX) nextState.complexAvailable = Boolean(available);
  nextState.updatedAt = Date.now();
  return nextState;
}

export function canUserControlCombatantActionMarker(combatant, user, {
  combat = null,
  canvas = globalThis.canvas,
  ownerLevel = Number(globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3)
} = {}) {
  if (!combatant || !user) return false;
  if (user.isGM) return true;

  const tokenDoc = resolveCombatantTokenDocument(combatant, combat, canvas);
  if (typeof tokenDoc?.testUserPermission === "function" && tokenDoc.testUserPermission(user, ownerLevel, { exact: false })) {
    return true;
  }

  const actor = resolveCombatantActor(combatant, combat, canvas);
  if (typeof actor?.testUserPermission === "function") {
    return actor.testUserPermission(user, ownerLevel, { exact: false });
  }

  return false;
}

export function createTokenActionMarkerController({
  systemId = "bloodman",
  systemSocket = "system.bloodman",
  simpleIconPath = "systems/bloodman/images/action-simple-gear.svg",
  complexIconPath = "systems/bloodman/images/action-complex-gear.svg",
  actionFlag = TOKEN_ACTION_MARKER_FLAG,
  activeTurnFlag = TOKEN_ACTION_MARKER_ACTIVE_FLAG,
  getGame = () => globalThis.game,
  getCanvas = () => globalThis.canvas,
  getPixi = () => globalThis.PIXI,
  socketEmit = () => false,
  hasSocket = () => false,
  isCurrentUserPrimaryPrivilegedOperator = () => Boolean(getGame()?.user?.isGM),
  hasActivePrivilegedOperator = () => Boolean(isCurrentUserPrimaryPrivilegedOperator()),
  advanceCombatTurn = async combat => {
    if (typeof combat?.nextTurn === "function") {
      await combat.nextTurn();
      return true;
    }
    return false;
  },
  safeWarn = () => {},
  translate = key => key,
  logger = null
} = {}) {
  const combatOperationQueues = new WeakMap();
  const autoAdvanceInFlight = new WeakMap();
  const lastAutoAdvanceTurnKeys = new WeakMap();

  function queueCombatOperation(combat, operation) {
    if (!combat || typeof combat !== "object") return Promise.resolve(false);
    const previous = combatOperationQueues.get(combat) || Promise.resolve();
    const pending = previous.catch(() => {}).then(operation);
    combatOperationQueues.set(combat, pending);
    void pending.finally(() => {
      if (combatOperationQueues.get(combat) === pending) combatOperationQueues.delete(combat);
    }).catch(() => {});
    return pending;
  }

  function getCombatantState(combatant) {
    return normalizeTokenActionMarkerState(getDocumentFlag(combatant, systemId, actionFlag));
  }

  async function setCombatantState(combatant, state) {
    return setDocumentFlag(combatant, systemId, actionFlag, normalizeTokenActionMarkerState(state));
  }

  function findCombatantForToken(token, combat = null) {
    const game = getGame();
    const startedCombat = combat || game?.combat || null;
    if (!startedCombat?.active) return null;
    const tokenDocId = String(token?.document?.id || token?.id || "");
    if (!tokenDocId) return null;
    return toCombatantsArray(startedCombat.combatants).find(combatant => {
      const combatantTokenId = String(combatant?.tokenId || combatant?.token?.id || "");
      return combatantTokenId === tokenDocId;
    }) || null;
  }

  function findCombatantCombat(combatant) {
    if (combatant?.combat) return combatant.combat;
    const combatId = String(combatant?.parent?.id || combatant?.combatId || "");
    const game = getGame();
    if (combatId) return getCollectionEntry(game?.combats, combatId);
    return game?.combat || null;
  }

  function refreshTokenActionMarkers(token) {
    const canvas = getCanvas();
    const game = getGame();
    const combat = game?.combat || null;
    const combatant = findCombatantForToken(token, combat);
    if (!combatant || !combat?.active) {
      destroyMarkerContainer(token);
      return false;
    }
    return renderTokenActionMarkers(token, combatant, combat);
  }

  function refreshCombatantActionMarkers(combatant, combat = null) {
    const canvas = getCanvas();
    const token = resolveCombatantTokenObject(combatant, combat || findCombatantCombat(combatant), canvas);
    if (!token) return false;
    return refreshTokenActionMarkers(token);
  }

  function refreshAllTokenActionMarkers() {
    const canvas = getCanvas();
    const tokens = canvas?.tokens?.placeables || [];
    let refreshed = 0;
    for (const token of tokens) {
      if (refreshTokenActionMarkers(token)) refreshed += 1;
    }
    return refreshed;
  }

  function clearAllTokenActionMarkers() {
    const canvas = getCanvas();
    for (const token of canvas?.tokens?.placeables || []) destroyMarkerContainer(token);
  }

  async function consumeCombatantActionMarker(combatant, action) {
    const normalizedAction = String(action || "").trim().toLowerCase();
    if (!isTokenActionMarkerAction(normalizedAction)) return false;

    const game = getGame();
    const user = game?.user || null;
    const combat = findCombatantCombat(combatant);
    const canvas = getCanvas();
    if (!canUserControlCombatantActionMarker(combatant, user, { combat, canvas })) {
      safeWarn(translate("BLOODMAN.Notifications.ActionMarkerPermissionDenied"));
      return false;
    }

    if (!combat?.active) return false;
    const turnKey = getCombatantTurnKey(combat, combatant);

    if (user?.isGM || isCurrentUserPrimaryPrivilegedOperator()) {
      return queueCombatOperation(combat, () => applyActionConsumption(combatant, combat, normalizedAction, turnKey));
    }

    const payload = {
      type: "consumeCombatActionMarker",
      requesterId: String(user?.id || ""),
      combatId: String(combat?.id || ""),
      combatantId: getCombatantId(combatant),
      action: normalizedAction,
      turnKey
    };
    if (hasSocket() && hasActivePrivilegedOperator() && socketEmit(systemSocket, payload)) return true;

    try {
      return await queueCombatOperation(combat, () => applyActionConsumption(combatant, combat, normalizedAction, turnKey));
    } catch (error) {
      logger?.warn?.("[bloodman] action marker update failed", error);
      safeWarn(translate("BLOODMAN.Notifications.ActionMarkerUpdateFailed"));
      return false;
    }
  }

  async function applyActionConsumption(combatant, combat, action, turnKey) {
    if (!combat?.active || getCombatantTurnKey(combat, combatant) !== turnKey) return false;
    const currentState = getCombatantState(combatant);
    const available = action === TOKEN_ACTION_SIMPLE ? currentState.simpleAvailable : currentState.complexAvailable;
    if (!available) {
      // A failed automatic advance may be retried without writing the spent action again.
      return advanceCombatAfterActionMarkerUpdate(combatant, combat, currentState);
    }
    const nextState = buildTokenActionMarkerStateUpdate(currentState, action, false);
    if (!nextState || !await setCombatantState(combatant, nextState)) return false;
    refreshCombatantActionMarkers(combatant, combat);
    if (getCombatantTurnKey(combat, combatant) === turnKey) {
      await advanceCombatAfterActionMarkerUpdate(combatant, combat, nextState);
    }
    return true;
  }

  async function advanceCombatAfterActionMarkerUpdate(combatant, combat, state) {
    if (!combat?.active || !combatant) return false;
    if (state?.simpleAvailable || state?.complexAvailable) return false;
    if (!isCurrentUserPrimaryPrivilegedOperator()) return false;
    if (!isActiveCombatant(combat, combatant)) return false;

    const advanceKey = getCombatantTurnKey(combat, combatant);
    if (!advanceKey || advanceKey === lastAutoAdvanceTurnKeys.get(combat) || autoAdvanceInFlight.has(combat)) return false;

    // Reserve before the asynchronous update so another event cannot advance the same turn.
    autoAdvanceInFlight.set(combat, advanceKey);
    try {
      const advanced = await advanceCombatTurn(combat);
      if (advanced) lastAutoAdvanceTurnKeys.set(combat, advanceKey);
      return Boolean(advanced);
    } catch (error) {
      logger?.warn?.("[bloodman] action marker auto turn advance failed", error);
      return false;
    } finally {
      autoAdvanceInFlight.delete(combat);
    }
  }

  function renderTokenActionMarkers(token, combatant, combat) {
    const PIXIClass = getPixi();
    if (!PIXIClass?.Container || !PIXIClass?.Sprite) return false;
    const state = getCombatantState(combatant);
    const entries = [
      state.simpleAvailable ? { action: TOKEN_ACTION_SIMPLE, iconPath: simpleIconPath } : null,
      state.complexAvailable ? { action: TOKEN_ACTION_COMPLEX, iconPath: complexIconPath } : null
    ].filter(Boolean);

    destroyMarkerContainer(token);
    if (!entries.length) return false;

    const container = new PIXIClass.Container();
    container.name = "bloodman-action-markers";
    container.sortableChildren = true;
    container.zIndex = 10_000;
    makeInteractive(container);

    const gridSize = getTokenGridSize(token, getCanvas());
    const tokenWidth = Number(token?.w || token?.width || gridSize);
    const tokenHeight = Number(token?.h || token?.height || gridSize);
    const radius = Math.min(tokenWidth, tokenHeight) / 2;
    const size = clamp(radius * 0.28, DEFAULT_MARKER_SIZE_MIN, DEFAULT_MARKER_SIZE_MAX);
    // On the edge of the round image, but inside the token square: Foundry ignores clicks outside it.
    const distance = Math.min((radius - size / 2) / Math.sin(Math.PI / 3), radius * 1.05);
    container.x = tokenWidth / 2;
    container.y = tokenHeight / 2;

    const markerHitTargets = [];
    entries.forEach(entry => {
      const angle = (MARKER_ANGLES[entry.action] ?? -45) * Math.PI / 180;
      const x = distance * Math.cos(angle);
      const y = distance * Math.sin(angle);
      markerHitTargets.push({ action: entry.action, x, y, reach: size * 0.75 });
      const sprite = createMarkerSprite({
        PIXIClass,
        iconPath: entry.iconPath,
        size,
        x,
        y,
        action: entry.action,
        onClick: clickedAction => {
          void consumeCombatantActionMarker(combatant, clickedAction).catch(error => {
            logger?.warn?.("[bloodman] action marker click failed", error);
          });
        }
      });
      if (sprite) container.addChild(sprite);
    });
    const xs = markerHitTargets.map(target => target.x);
    const ys = markerHitTargets.map(target => target.y);
    const pad = size * 0.75;
    setMarkerHitArea(
      container,
      PIXIClass,
      Math.min(...xs) - pad,
      Math.min(...ys) - pad,
      Math.max(...xs) - Math.min(...xs) + pad * 2,
      Math.max(...ys) - Math.min(...ys) + pad * 2
    );
    attachMarkerGroupPointerHandler(container, markerHitTargets, clickedAction => {
      void consumeCombatantActionMarker(combatant, clickedAction).catch(error => {
        logger?.warn?.("[bloodman] action marker click failed", error);
      });
    });

    if (!container.children?.length) {
      container.destroy?.({ children: true });
      return false;
    }
    token.addChild?.(container);
    token[MARKER_CONTAINER_PROPERTY] = container;
    return true;
  }

  async function ensureActiveCombatantActionMarkers(combat) {
    if (!combat?.active) {
      clearAllTokenActionMarkers();
      return false;
    }
    if (!isCurrentUserPrimaryPrivilegedOperator()) {
      refreshAllTokenActionMarkers();
      return false;
    }

    const combatant = getActiveCombatant(combat);
    if (!combatant) {
      refreshAllTokenActionMarkers();
      return false;
    }

    const turnKey = getCombatantTurnKey(combat, combatant);
    const round = Number(combat.round ?? 0);
    const turn = Number(combat.turn ?? -1);
    return queueCombatOperation(combat, async () => {
      if (!combat.active || !isActiveCombatant(combat, combatant) || getCombatantTurnKey(combat, combatant) !== turnKey) return false;
      const activeState = getDocumentFlag(combat, systemId, activeTurnFlag) || {};
      if (isSameActiveTurnState(activeState, combat, combatant)) {
        refreshAllTokenActionMarkers();
        return false;
      }

      // Re-entering a previously played turn must allow a fresh automatic advance.
      lastAutoAdvanceTurnKeys.delete(combat);
      const nextState = normalizeTokenActionMarkerState({
        simpleAvailable: true,
        complexAvailable: true,
        turnKey,
        updatedAt: Date.now()
      });
      await setCombatantState(combatant, nextState);
      if (!combat.active || !isActiveCombatant(combat, combatant) || getCombatantTurnKey(combat, combatant) !== turnKey) return false;
      await setDocumentFlag(combat, systemId, activeTurnFlag, {
        combatantId: getCombatantId(combatant),
        round,
        turn,
        turnKey: nextState.turnKey,
        updatedAt: nextState.updatedAt
      });
      refreshAllTokenActionMarkers();
      return true;
    });
  }

  async function initializeCombatantActionMarkers(combatant) {
    if (!combatant) return false;
    if (!isCurrentUserPrimaryPrivilegedOperator()) {
      refreshCombatantActionMarkers(combatant);
      return false;
    }
    return queueCombatOperation(findCombatantCombat(combatant), async () => {
      const current = getDocumentFlag(combatant, systemId, actionFlag);
      if (current) {
        refreshCombatantActionMarkers(combatant);
        return false;
      }
      await setCombatantState(combatant, {
        simpleAvailable: true,
        complexAvailable: true,
        turnKey: "",
        updatedAt: Date.now()
      });
      refreshCombatantActionMarkers(combatant);
      return true;
    });
  }

  async function handleConsumeCombatActionMarkerRequest(data, { requester, senderId } = {}) {
    if (!data || !isCurrentUserPrimaryPrivilegedOperator()) return false;
    const game = getGame();
    if (!requester || !senderId || String(requester.id || "") !== String(senderId)) return false;
    const combat = getCollectionEntry(game?.combats, String(data.combatId || ""));
    if (!combat?.active) return false;
    const combatant = getCollectionEntry(combat.combatants, String(data.combatantId || ""));
    if (!combatant) return false;
    const action = String(data.action || "").trim().toLowerCase();
    if (!isTokenActionMarkerAction(action)) return false;
    if (!canUserControlCombatantActionMarker(combatant, requester, { combat, canvas: getCanvas() })) return false;
    if (typeof data.turnKey !== "string" || data.turnKey !== getCombatantTurnKey(combat, combatant)) return false;
    return queueCombatOperation(combat, () => {
      if (!canUserControlCombatantActionMarker(combatant, requester, { combat, canvas: getCanvas() })) return false;
      return applyActionConsumption(combatant, combat, action, data.turnKey);
    });
  }

  function removeTokenActionMarkers(token) {
    return destroyMarkerContainer(token);
  }

  return {
    getCombatantState,
    setCombatantState,
    refreshTokenActionMarkers,
    refreshCombatantActionMarkers,
    refreshAllTokenActionMarkers,
    clearAllTokenActionMarkers,
    consumeCombatantActionMarker,
    ensureActiveCombatantActionMarkers,
    initializeCombatantActionMarkers,
    handleConsumeCombatActionMarkerRequest,
    advanceCombatAfterActionMarkerUpdate,
    removeTokenActionMarkers
  };
}

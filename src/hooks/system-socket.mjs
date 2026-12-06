import { authorizeSystemRequest } from "./request-security.mjs";
import { applyChaosDelta } from "../rules/chaos-updates.mjs";

export function buildSystemSocketHooks({
  systemSocket,
  hasSocket,
  socketOn,
  socketOff,
  isCurrentUserPrimaryPrivilegedOperator,
  handleDamageConfigPopupMessage,
  handleDamageSplitPopupMessage,
  handlePowerUsePopupMessage,
  handleDamageAppliedMessage,
  handleTokenDamageAbsorbedMessage,
  handleTokenHitSourceMessage,
  handleDamageRerollRequest,
  handleVitalResourceUpdateRequest,
  handleActorSheetUpdateRequest,
  handleDeleteItemRequest,
  handleReorderActorItemsRequest,
  handleActorItemTransferRequest,
  handleConsumeCombatActionMarkerRequest,
  handleHealActorRequest,
  wasChaosRequestProcessed,
  rememberChaosRequest,
  setChaosValue,
  getChaosValue,
  announceChaosDelta,
  handleIncomingDamageRequest,
  logError = () => {}
} = {}) {
  const onDamageConfigPopup = typeof handleDamageConfigPopupMessage === "function"
    ? handleDamageConfigPopupMessage
    : async () => {};
  const onDamageSplitPopup = typeof handleDamageSplitPopupMessage === "function"
    ? handleDamageSplitPopupMessage
    : async () => {};
  const onPowerUsePopup = typeof handlePowerUsePopupMessage === "function"
    ? handlePowerUsePopupMessage
    : async () => {};
  const onDamageApplied = typeof handleDamageAppliedMessage === "function"
    ? handleDamageAppliedMessage
    : async () => {};
  const onTokenDamageAbsorbed = typeof handleTokenDamageAbsorbedMessage === "function"
    ? handleTokenDamageAbsorbedMessage
    : async () => {};
  const onTokenHitSource = typeof handleTokenHitSourceMessage === "function"
    ? handleTokenHitSourceMessage
    : () => {};
  const onDamageReroll = typeof handleDamageRerollRequest === "function"
    ? handleDamageRerollRequest
    : async () => {};
  const onVitalResourceUpdate = typeof handleVitalResourceUpdateRequest === "function"
    ? handleVitalResourceUpdateRequest
    : async () => {};
  const onActorSheetUpdate = typeof handleActorSheetUpdateRequest === "function"
    ? handleActorSheetUpdateRequest
    : async () => {};
  const onDeleteItem = typeof handleDeleteItemRequest === "function"
    ? handleDeleteItemRequest
    : async () => {};
  const onReorderActorItems = typeof handleReorderActorItemsRequest === "function"
    ? handleReorderActorItemsRequest
    : async () => {};
  const onActorItemTransfer = typeof handleActorItemTransferRequest === "function"
    ? handleActorItemTransferRequest
    : async () => {};
  const onConsumeCombatActionMarker = typeof handleConsumeCombatActionMarkerRequest === "function"
    ? handleConsumeCombatActionMarkerRequest
    : async () => {};
  const onHealActor = typeof handleHealActorRequest === "function" ? handleHealActorRequest : async () => {};
  const onIncomingDamage = typeof handleIncomingDamageRequest === "function"
    ? handleIncomingDamageRequest
    : async () => {};

  function registerDamageSocketHandlers() {
    if (typeof hasSocket !== "function" || !hasSocket()) return;
    const previousHandler = globalThis.__bmDamageSocketHandler;
    if (previousHandler) socketOff(systemSocket, previousHandler);

    const dispatch = async (rawData, senderId) => {
      const authorized = await authorizeSystemRequest(rawData, senderId);
      if (!authorized) return;
      const { data, context } = authorized;
      const canHandlePrivilegedRequests = isCurrentUserPrimaryPrivilegedOperator();
      if (data.type === "damageConfigPopup") {
        await onDamageConfigPopup(data, "socket");
        return;
      }
      if (data.type === "damageSplitPopup") {
        await onDamageSplitPopup(data, "socket");
        return;
      }
      if (data.type === "powerUsePopup") {
        await onPowerUsePopup(data, "socket");
        return;
      }
      if (data.type === "damageApplied") {
        await onDamageApplied(data);
        return;
      }
      if (data.type === "tokenDamageAbsorbed") {
        await onTokenDamageAbsorbed(data);
        return;
      }
      if (data.type === "tokenHitSource") {
        onTokenHitSource(data);
        return;
      }
      if (data.type === "rerollDamage") {
        if (canHandlePrivilegedRequests) await onDamageReroll(data, context);
        return;
      }
      if (data.type === "updateVitalResources") {
        if (canHandlePrivilegedRequests) await onVitalResourceUpdate(data, context);
        return;
      }
      if (data.type === "updateActorSheetData") {
        if (canHandlePrivilegedRequests) await onActorSheetUpdate(data, context);
        return;
      }
      if (data.type === "deleteActorItem") {
        if (canHandlePrivilegedRequests) await onDeleteItem(data, context);
        return;
      }
      if (data.type === "reorderActorItems") {
        if (canHandlePrivilegedRequests) await onReorderActorItems(data, context);
        return;
      }
      if (data.type === "transferActorItem") {
        if (canHandlePrivilegedRequests) await onActorItemTransfer(data, context);
        return;
      }
      if (data.type === "consumeCombatActionMarker") {
        if (canHandlePrivilegedRequests) await onConsumeCombatActionMarker(data, context);
        return;
      }
      if (data.type === "healActor") {
        if (canHandlePrivilegedRequests) await onHealActor(data, context);
        return;
      }
      if (data.type === "adjustChaosDice") {
        if (!canHandlePrivilegedRequests) return;
        const delta = Number(data.delta);
        if (!Number.isFinite(delta) || delta === 0) return;
        const requestId = String(data.requestId || "");
        if (requestId && wasChaosRequestProcessed(requestId)) return;
        if (requestId) rememberChaosRequest(requestId);
        await applyChaosDelta({ getValue: getChaosValue, setValue: setChaosValue }, delta);
        announceChaosDelta?.(data, context);
        return;
      }
      if (data.type !== "applyDamage") return;
      if (!canHandlePrivilegedRequests) return;
      await onIncomingDamage(data, "socket");
    };
    const handler = (data, senderId) => Promise.resolve(dispatch(data, senderId)).catch(error => {
      logError("socket message handling failed", { type: String(data?.type || ""), error });
    });

    if (!socketOn(systemSocket, handler)) return;
    globalThis.__bmDamageSocketHandler = handler;
    globalThis.__bmDamageSocketReady = true;
  }

  return {
    registerDamageSocketHandlers
  };
}

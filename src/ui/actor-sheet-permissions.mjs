// Player and NPC sheets share the characteristic values, locked until the lock of the window
// header is opened.
const CHARACTERISTIC_LOCK_ACTOR_TYPES = new Set(["personnage", "personnage-non-joueur"]);

export function createActorSheetPermissionController({
  isBasicPlayerRole,
  canCurrentUserEditCharacteristics,
  getUserRole,
  getSheetElementWrapper,
  vitalResourceInputSelector,
  characteristicBaseInputSelector
} = {}) {
  function applyInteractivePermissions(sheet, htmlLike = null) {
    const root = htmlLike?.find ? htmlLike : getSheetElementWrapper?.(sheet);
    if (!root?.length) return false;

    const userRole = getUserRole?.();
    const basicPlayer = Boolean(isBasicPlayerRole?.(userRole));
    const canToggleCharacteristicsEdit = Boolean(canCurrentUserEditCharacteristics?.());
    const characteristicsUnlocked = canToggleCharacteristicsEdit && Boolean(sheet?._characteristicsEditEnabled);
    const hasCharacteristicLock = CHARACTERISTIC_LOCK_ACTOR_TYPES.has(String(sheet?.actor?.type || ""));
    root.toggleClass?.(
      "characteristics-edit-active",
      hasCharacteristicLock && characteristicsUnlocked
    );

    if (basicPlayer) {
      root.find("input, textarea, select, button").prop("disabled", false).removeAttr("disabled");
    }
    if (canToggleCharacteristicsEdit) {
      root.find(".char-edit-toggle").prop("disabled", false).removeAttr("disabled");
      root
        .find(vitalResourceInputSelector)
        .prop("disabled", false)
        .prop("readonly", false)
        .removeAttr("disabled")
        .removeAttr("readonly");
    }

    if (hasCharacteristicLock) {
      const characteristicInputs = root.find(characteristicBaseInputSelector);
      if (characteristicsUnlocked) {
        characteristicInputs
          .prop("disabled", false)
          .prop("readonly", false)
          .removeAttr("disabled")
          .removeAttr("readonly")
          .removeClass("is-locked");
        root.find(".char-edit-toggle").addClass("is-active");
      } else {
        characteristicInputs
          .prop("readonly", true)
          .attr("readonly", "readonly")
          .addClass("is-locked");
        root.find(".char-edit-toggle").removeClass("is-active");
      }
    }

    return true;
  }

  return {
    applyInteractivePermissions
  };
}

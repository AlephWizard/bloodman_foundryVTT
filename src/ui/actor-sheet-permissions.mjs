// Player and NPC sheets share the characteristic values, locked until the lock of the window
// header is opened.
const CHARACTERISTIC_LOCK_ACTOR_TYPES = new Set(["personnage", "personnage-non-joueur"]);
// Fields and buttons of a sheet opened only to look at it. Folding the sheet or one of its blocks
// stays possible: it only changes what is shown.
export const READ_ONLY_LOCKED_CONTROLS = "input, textarea, select, button:not(.bm-sheet-fold):not(.bm-block-toggle)";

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
    // A sheet the user may only look at (not their own character) stays as Foundry locked it.
    const editable = sheet?.isEditable !== false;
    const canToggleCharacteristicsEdit = editable && Boolean(canCurrentUserEditCharacteristics?.());
    const characteristicsUnlocked = canToggleCharacteristicsEdit && Boolean(sheet?._characteristicsEditEnabled);
    const hasCharacteristicLock = CHARACTERISTIC_LOCK_ACTOR_TYPES.has(String(sheet?.actor?.type || ""));
    root.toggleClass?.(
      "characteristics-edit-active",
      hasCharacteristicLock && characteristicsUnlocked
    );
    // Foundry greys out a read-only sheet only when the sheet is a form, and the Bloodman sheet is
    // not one: its fields are locked here.
    root.toggleClass?.("bm-sheet-readonly", !editable);
    if (!editable) root.find(READ_ONLY_LOCKED_CONTROLS).prop("disabled", true).attr("disabled", "disabled");

    if (basicPlayer && editable) {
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

// Text typed in a sheet is never lost:
// - it is saved while typing, a short moment after the last key;
// - it is saved when the sheet closes, even with Escape (flush);
// - when the sheet redraws itself in the meantime (an update from someone else, or the save
//   itself), the text being typed, the cursor and the scroll of the field are put back
//   (captureDrafts before Foundry replaces the HTML, restoreDrafts right after);
// - the redraw itself never saves anything: taking the field out of the page makes the browser
//   report it as left (focusout, blur, change), and these reports are stopped (runReplacement).
//   Without this, a redraw saved the text it was about to replace, the save redrew the sheet
//   again, and two versions of the text could take turns forever while letters got lost.
// A field where a half-typed text means nothing (a calculation in the money box) is left out of
// the saves while typing (saveWhileTyping): it is saved when left, its text is still kept on a redraw.

export const TEXT_AUTOSAVE_SELECTOR = "textarea[name], input[name][type='text'], input[name]:not([type])";
export const TEXT_AUTOSAVE_DELAY_MS = 800;
const FIELD_LEAVE_EVENTS = ["focusout", "blur", "change"];

const escapeAttribute = value => String(value).replace(/["\\]/g, "\\$&");

export function createTextAutosave({
  save,
  isEligible = () => true,
  saveWhileTyping = () => true,
  delay = TEXT_AUTOSAVE_DELAY_MS,
  setTimer = (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimer = id => globalThis.clearTimeout(id),
  onError = () => {}
} = {}) {
  const pending = new Map();
  // Saves sent and not answered yet: until then, the sheet can be redrawn with an older text.
  const inFlight = new Map();
  // Fields typed in since the user entered them. While the user stays in such a field, the text
  // on screen wins over the redrawn one (the server may have trimmed a final space, or answered an
  // older save); a field merely clicked in still takes someone else's change.
  const edited = new Set();
  let root = null;

  const isTextControl = control => Boolean(control?.matches?.(TEXT_AUTOSAVE_SELECTOR));
  const canSave = control => isTextControl(control) && !control.disabled && !control.readOnly && isEligible(control);
  const findControl = (container, name) => {
    const control = container?.querySelector?.(`[name="${escapeAttribute(name)}"]`);
    return isTextControl(control) ? control : null;
  };

  async function commit(name) {
    if (!pending.has(name)) return false;
    clearTimer(pending.get(name));
    pending.delete(name);
    const control = findControl(root, name);
    if (!control || !canSave(control)) return false;
    inFlight.set(name, (inFlight.get(name) || 0) + 1);
    try {
      await save(control);
      return true;
    } catch (error) {
      onError(error, name);
      return false;
    } finally {
      const left = (inFlight.get(name) || 1) - 1;
      if (left > 0) inFlight.set(name, left);
      else inFlight.delete(name);
    }
  }

  function onInput(event) {
    const control = event?.target;
    if (!canSave(control)) return;
    const name = String(control.name || "");
    if (!name) return;
    edited.add(name);
    if (!saveWhileTyping(control)) return;
    if (pending.has(name)) clearTimer(pending.get(name));
    pending.set(name, setTimer(() => { void commit(name); }, delay));
  }

  // The sheet saves the field itself when it is left (change): nothing is left to do here.
  function onChange(event) {
    const name = String(event?.target?.name || "");
    if (!pending.has(name)) return;
    clearTimer(pending.get(name));
    pending.delete(name);
  }

  // The user left the field (a redraw never gets here, see runReplacement).
  function onFocusOut(event) {
    edited.delete(String(event?.target?.name || ""));
  }

  return {
    attach(element) {
      if (!element || element === root) return;
      root?.removeEventListener?.("input", onInput, true);
      root?.removeEventListener?.("change", onChange, true);
      root?.removeEventListener?.("focusout", onFocusOut, true);
      root = element;
      root.addEventListener("input", onInput, true);
      root.addEventListener("change", onChange, true);
      root.addEventListener("focusout", onFocusOut, true);
    },

    hasPending(name) {
      return pending.has(String(name || ""));
    },

    // Saves at once everything that is still waiting (sheet closing).
    async flush() {
      const names = [...pending.keys()];
      await Promise.all(names.map(name => commit(name)));
    },

    // Runs the redraw (Foundry replacing the HTML). Taking the focused field out of the page makes
    // the browser report it as left: for text fields these reports are stopped before any listener
    // sees them. The user has not left the field, the draft brings it back with its text, and its
    // pending save still happens (the sheet would otherwise save the text being replaced).
    runReplacement(element, replace) {
      const view = element?.ownerDocument?.defaultView || null;
      if (typeof view?.addEventListener !== "function") return replace();
      const stopLeaveEvent = event => {
        if (isTextControl(event?.target)) event.stopImmediatePropagation();
      };
      for (const type of FIELD_LEAVE_EVENTS) view.addEventListener(type, stopLeaveEvent, true);
      try {
        return replace();
      } finally {
        for (const type of FIELD_LEAVE_EVENTS) view.removeEventListener(type, stopLeaveEvent, true);
      }
    },

    // Fields being typed in (focused, or not saved yet), read just before the sheet redraws.
    // A field whose save is still on its way counts as not saved: the redraw may carry older text.
    // So does the field the user is typing in.
    captureDrafts(container) {
      const drafts = [];
      const active = container?.ownerDocument?.activeElement || null;
      for (const control of container?.querySelectorAll?.(TEXT_AUTOSAVE_SELECTOR) || []) {
        const name = String(control.name || "");
        const focused = control === active;
        const dirty = pending.has(name) || inFlight.has(name) || (focused && edited.has(name));
        if (!name || (!focused && !dirty)) continue;
        drafts.push({
          name,
          value: control.value,
          focused,
          dirty,
          selectionStart: control.selectionStart,
          selectionEnd: control.selectionEnd,
          selectionDirection: control.selectionDirection,
          scrollTop: control.scrollTop
        });
      }
      return drafts;
    },

    // Puts the typed text, the cursor and the scroll back into the redrawn fields.
    restoreDrafts(container, drafts = []) {
      for (const draft of drafts) {
        const control = findControl(container, draft.name);
        if (!control || control.disabled) continue;
        if (draft.dirty && control.value !== draft.value) control.value = draft.value;
        if (!draft.focused) continue;
        control.focus?.({ preventScroll: true });
        try {
          control.setSelectionRange?.(draft.selectionStart, draft.selectionEnd, draft.selectionDirection || "none");
        } catch (_error) {
          // Some inputs do not keep a cursor; the focus is enough.
        }
        if (Number.isFinite(draft.scrollTop)) control.scrollTop = draft.scrollTop;
      }
    }
  };
}

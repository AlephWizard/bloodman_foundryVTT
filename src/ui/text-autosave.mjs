// Text typed in a sheet is never lost:
// - it is saved while typing, a short moment after the last key;
// - it is saved when the sheet closes, even with Escape (flush);
// - when the sheet redraws itself in the meantime (an update from someone else, or the save
//   itself), the text being typed, the cursor and the scroll of the field are put back
//   (captureDrafts before Foundry replaces the HTML, restoreDrafts right after).

export const TEXT_AUTOSAVE_SELECTOR = "textarea[name], input[name][type='text'], input[name]:not([type])";
export const TEXT_AUTOSAVE_DELAY_MS = 800;

const escapeAttribute = value => String(value).replace(/["\\]/g, "\\$&");

export function createTextAutosave({
  save,
  isEligible = () => true,
  delay = TEXT_AUTOSAVE_DELAY_MS,
  setTimer = (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimer = id => globalThis.clearTimeout(id),
  onError = () => {}
} = {}) {
  const pending = new Map();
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
    try {
      await save(control);
      return true;
    } catch (error) {
      onError(error, name);
      return false;
    }
  }

  function onInput(event) {
    const control = event?.target;
    if (!canSave(control)) return;
    const name = String(control.name || "");
    if (!name) return;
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

  return {
    attach(element) {
      if (!element || element === root) return;
      root?.removeEventListener?.("input", onInput, true);
      root?.removeEventListener?.("change", onChange, true);
      root = element;
      root.addEventListener("input", onInput, true);
      root.addEventListener("change", onChange, true);
    },

    hasPending(name) {
      return pending.has(String(name || ""));
    },

    // Saves at once everything that is still waiting (sheet closing).
    async flush() {
      const names = [...pending.keys()];
      await Promise.all(names.map(name => commit(name)));
    },

    // Fields being typed in (focused, or not saved yet), read just before the sheet redraws.
    captureDrafts(container) {
      const drafts = [];
      const active = container?.ownerDocument?.activeElement || null;
      for (const control of container?.querySelectorAll?.(TEXT_AUTOSAVE_SELECTOR) || []) {
        const name = String(control.name || "");
        const focused = control === active;
        const dirty = pending.has(name);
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

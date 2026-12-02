import assert from "node:assert/strict";
import { createTextAutosave } from "../../src/ui/text-autosave.mjs";

// Minimal DOM: a sheet content holding text fields, and a document knowing the focused field.
function createField(name, value = "", { tag = "TEXTAREA", disabled = false } = {}) {
  return {
    name,
    value,
    tagName: tag,
    disabled,
    readOnly: false,
    selectionStart: 0,
    selectionEnd: 0,
    selectionDirection: "none",
    scrollTop: 0,
    focused: false,
    matches: selector => selector.includes(tag === "TEXTAREA" ? "textarea[name]" : "input[name]"),
    focus() { this.focused = true; ownerDocument.activeElement = this; },
    setSelectionRange(start, end, direction) {
      this.selectionStart = start;
      this.selectionEnd = end;
      this.selectionDirection = direction;
    }
  };
}

const ownerDocument = { activeElement: null };
function createContainer(fields) {
  const listeners = {};
  return {
    fields,
    ownerDocument,
    addEventListener(type, callback) { listeners[type] = callback; },
    removeEventListener(type) { delete listeners[type]; },
    fire(type, target) { listeners[type]?.({ target }); },
    querySelector(selector) {
      const name = selector.match(/\[name="(.+)"\]/)?.[1]?.replace(/\\(.)/g, "$1");
      return this.fields.find(field => field.name === name) || null;
    },
    querySelectorAll() { return this.fields; }
  };
}

let timers = [];
const setTimer = callback => { timers.push(callback); return timers.length; };
const clearTimer = id => { if (timers[id - 1]) timers[id - 1] = null; };
const runTimers = () => {
  const due = timers;
  timers = [];
  for (const callback of due) callback?.();
};

async function run() {
  const saved = [];
  const autosave = createTextAutosave({
    save: async control => { saved.push([control.name, control.value]); },
    isEligible: control => control.name !== "system.locked",
    setTimer,
    clearTimer
  });
  const note = createField("system.note");
  const locked = createField("system.locked");
  const disabled = createField("system.other", "", { disabled: true });
  const content = createContainer([note, locked, disabled]);
  autosave.attach(content);

  // Typing: saved a moment after the last key, once.
  note.value = "Fumée";
  content.fire("input", note);
  note.value = "Fumée épaisse";
  content.fire("input", note);
  assert.equal(autosave.hasPending("system.note"), true);
  runTimers();
  await Promise.resolve();
  assert.deepEqual(saved, [["system.note", "Fumée épaisse"]]);
  assert.equal(autosave.hasPending("system.note"), false);

  // Fields that must not be saved this way are left alone.
  content.fire("input", locked);
  content.fire("input", disabled);
  assert.equal(autosave.hasPending("system.locked"), false);
  assert.equal(autosave.hasPending("system.other"), false);

  // Leaving the field: the sheet saves it itself, nothing waits any more.
  note.value = "Fumée opaque";
  content.fire("input", note);
  content.fire("change", note);
  assert.equal(autosave.hasPending("system.note"), false);

  // Closing (even with Escape): what is still waiting is saved at once.
  saved.length = 0;
  note.value = "Dure 1D4 tours";
  content.fire("input", note);
  await autosave.flush();
  assert.deepEqual(saved, [["system.note", "Dure 1D4 tours"]]);

  // Redraw while typing: the typed text, the cursor and the focus come back in the new field.
  note.value = "Texte pas encore enregistré";
  content.fire("input", note);
  note.focus();
  note.selectionStart = 5;
  note.selectionEnd = 5;
  note.scrollTop = 12;
  const drafts = autosave.captureDrafts(content);
  const redrawnNote = createField("system.note", "Ancien texte");
  content.fields = [redrawnNote, locked, disabled];
  autosave.restoreDrafts(content, drafts);
  assert.equal(redrawnNote.value, "Texte pas encore enregistré");
  assert.equal(redrawnNote.focused, true);
  assert.equal(redrawnNote.selectionStart, 5);
  assert.equal(redrawnNote.scrollTop, 12);

  // The waiting save then reads the redrawn field.
  saved.length = 0;
  runTimers();
  await Promise.resolve();
  assert.deepEqual(saved, [["system.note", "Texte pas encore enregistré"]]);

  // A field neither focused nor waiting takes the value of the redraw (someone else's change).
  ownerDocument.activeElement = null;
  const quiet = autosave.captureDrafts(content);
  assert.deepEqual(quiet, []);
}

run()
  .then(() => console.log("text-autosave.test.mjs: OK"))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

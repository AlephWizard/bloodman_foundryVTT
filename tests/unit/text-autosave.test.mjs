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

  await testRedrawDoesNotSave();
  await testSaveOnItsWay();
  await testFieldBeingTypedIn();
}

// The redraw takes the focused field out of the page: the browser reports it as left, which the
// sheet listens to for saving. During the redraw these reports are stopped for text fields only.
async function testRedrawDoesNotSave() {
  const listeners = new Map();
  const view = {
    addEventListener(type, callback, capture) { listeners.set(`${type}:${capture}`, callback); },
    removeEventListener(type, callback, capture) {
      if (listeners.get(`${type}:${capture}`) === callback) listeners.delete(`${type}:${capture}`);
    }
  };
  const element = { ownerDocument: { defaultView: view } };
  const autosave = createTextAutosave({ save: async () => {}, setTimer, clearTimer });
  const field = createField("system.profile.vice", "", { tag: "INPUT" });
  const counter = { matches: () => false };
  const fire = (type, target) => {
    let stopped = false;
    listeners.get(`${type}:true`)?.({ target, stopImmediatePropagation() { stopped = true; } });
    return stopped;
  };
  const stopped = autosave.runReplacement(element, () => ({
    focusout: fire("focusout", field),
    blur: fire("blur", field),
    change: fire("change", field),
    counter: fire("change", counter)
  }));
  assert.deepEqual(stopped, { focusout: true, blur: true, change: true, counter: false });
  // Once the redraw is done, leaving a field is reported again.
  assert.equal(listeners.size, 0);

  // Without a window (tests, closed sheet) the redraw simply runs.
  assert.equal(autosave.runReplacement({}, () => "drawn"), "drawn");
}

// A save sent and not answered yet: a redraw in the meantime may carry an older text.
async function testSaveOnItsWay() {
  let answer;
  const autosave = createTextAutosave({
    save: () => new Promise(resolve => { answer = resolve; }),
    setTimer,
    clearTimer
  });
  const field = createField("system.profile.vice", "", { tag: "INPUT" });
  const content = createContainer([field]);
  autosave.attach(content);
  ownerDocument.activeElement = null;
  field.value = "Joueur";
  content.fire("input", field);
  content.fire("focusout", field);
  runTimers();
  const drafts = autosave.captureDrafts(content);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].dirty, true);
  const redrawn = createField("system.profile.vice", "", { tag: "INPUT" });
  content.fields = [redrawn];
  autosave.restoreDrafts(content, drafts);
  assert.equal(redrawn.value, "Joueur");
  answer();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(autosave.captureDrafts(content), []);
}

// The field the user is typing in keeps its text, even once saved (the server may have trimmed
// the final space). A field only clicked in takes the redrawn value (someone else's change).
async function testFieldBeingTypedIn() {
  const autosave = createTextAutosave({ save: async () => {}, setTimer, clearTimer });
  const field = createField("name", "", { tag: "INPUT" });
  const content = createContainer([field]);
  autosave.attach(content);
  field.focus();
  field.value = "Jean ";
  content.fire("input", field);
  runTimers();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(autosave.hasPending("name"), false);
  let drafts = autosave.captureDrafts(content);
  const redrawn = createField("name", "Jean", { tag: "INPUT" });
  content.fields = [redrawn];
  autosave.restoreDrafts(content, drafts);
  assert.equal(redrawn.value, "Jean ");
  assert.equal(redrawn.focused, true);

  // Left, then clicked again without typing: the redraw wins.
  content.fire("focusout", redrawn);
  redrawn.focus();
  drafts = autosave.captureDrafts(content);
  const fromGm = createField("name", "Jean Dupont", { tag: "INPUT" });
  content.fields = [fromGm];
  autosave.restoreDrafts(content, drafts);
  assert.equal(fromGm.value, "Jean Dupont");
  assert.equal(fromGm.focused, true);
}

// The money box: a half-typed calculation ("100-") is never sent while typing, but its text is kept
// when the sheet redraws in the meantime.
async function testNoSaveWhileTyping() {
  const saved = [];
  const autosave = createTextAutosave({
    save: async control => { saved.push([control.name, control.value]); },
    saveWhileTyping: control => control.name !== "system.equipment.monnaiesActuel",
    setTimer,
    clearTimer
  });
  const money = createField("system.equipment.monnaiesActuel", "100", { tag: "INPUT" });
  const content = createContainer([money]);
  autosave.attach(content);
  money.focus();
  money.value = "100-";
  content.fire("input", money);
  assert.equal(autosave.hasPending("system.equipment.monnaiesActuel"), false);
  runTimers();
  await autosave.flush();
  assert.deepEqual(saved, [], "nothing sent while typing");
  const drafts = autosave.captureDrafts(content);
  const redrawn = createField("system.equipment.monnaiesActuel", "100", { tag: "INPUT" });
  content.fields = [redrawn];
  autosave.restoreDrafts(content, drafts);
  assert.equal(redrawn.value, "100-", "the text being typed comes back after a redraw");
  assert.equal(redrawn.focused, true);
}

run()
  .then(testNoSaveWhileTyping)
  .then(() => console.log("text-autosave.test.mjs: OK"))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

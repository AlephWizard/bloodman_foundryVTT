import assert from "node:assert/strict";
import { applyActiveSheetTab } from "../../src/ui/sheet-tabs.mjs";

// Fresh HTML of a sheet: every tab closed. The open tab must come back before the field being typed
// in gets its focus back (a hidden field cannot take the focus).
const makeNode = tab => {
  const classes = new Set();
  return { dataset: { tab }, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), has: name => classes.has(name) } };
};
const links = ["equipement", "pouvoirs", "identite"].map(makeNode);
const sections = ["equipement", "pouvoirs", "identite"].map(makeNode);
const root = {
  querySelectorAll: selector => (selector.startsWith(".sheet-tabs") ? links : sections)
};

assert.equal(applyActiveSheetTab(root, "identite"), true);
assert.deepEqual(sections.map(node => node.classList.has("active")), [false, false, true]);
assert.deepEqual(links.map(node => node.classList.has("active")), [false, false, true]);
assert.equal(applyActiveSheetTab(root, "absent"), false);
assert.equal(applyActiveSheetTab(null, "identite"), false);

console.log("sheet-tabs.test.mjs: OK");

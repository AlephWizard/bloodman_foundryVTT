import assert from "node:assert/strict";
import { createTokenActionMenu, createTokenMenu, placeTokenMenu } from "../../src/ui/token-menu.mjs";

// --- Where the menu goes ---
const screen = { width: 160, height: 70, screenWidth: 1000, screenHeight: 600 };
assert.deepEqual(placeTokenMenu({ ...screen, x: 100, y: 100 }), { left: 106, top: 106 });
// Too close to the right side: on the left of the pointer.
assert.deepEqual(placeTokenMenu({ ...screen, x: 950, y: 100 }), { left: 784, top: 106 });
// Too close to the bottom: above the pointer.
assert.deepEqual(placeTokenMenu({ ...screen, x: 100, y: 580 }), { left: 106, top: 504 });
// Never off the screen.
assert.deepEqual(placeTokenMenu({ ...screen, x: -50, y: -50 }), { left: 8, top: 8 });

// --- A small page, enough for the menu ---
class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.className = "";
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(child => child !== this);
    this.parent = null;
  }
  contains(node) {
    for (let current = node; current; current = current.parent) if (current === this) return true;
    return false;
  }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] || []).filter(l => l !== listener); }
  dispatch(type, event = {}) {
    const full = { type, target: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...event };
    for (const listener of [...(this.listeners[type] || [])]) listener(full);
    return full;
  }
  getBoundingClientRect() { return { width: 160, height: 70 }; }
  find(className) {
    if (this.className === className) return this;
    for (const child of this.children) {
      const found = child.find?.(className);
      if (found) return found;
    }
    return null;
  }
}

const body = new FakeElement("body");
const doc = {
  body,
  listeners: {},
  createElement: tag => new FakeElement(tag),
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); },
  removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] || []).filter(l => l !== listener); },
  dispatch(type, event) { for (const listener of [...(this.listeners[type] || [])]) listener({ preventDefault() {}, stopPropagation() {}, ...event }); }
};
const win = { innerWidth: 1000, innerHeight: 600, addEventListener() {}, removeEventListener() {} };
const timers = [];
const runTimers = () => { while (timers.length) timers.shift()(); };
const traded = [];
const menu = createTokenMenu({
  getDocument: () => doc,
  getWindow: () => win,
  onChoose: (action, token) => traded.push(`${action}:${token.name}`),
  setTimer: callback => { timers.push(callback); return timers.length; },
  clearTimer: () => {}
});
const peter = { name: "Peter" };
const tradeOnly = [{ action: "trade", label: "Échanger", icon: "fa-solid fa-right-left" }];

// Opened by the pointer, with the name of the character and the button.
let element = menu.open({ token: peter, name: "Peter", x: 300, y: 200, entries: tradeOnly });
assert.ok(element && menu.isOpen());
assert.equal(body.children.length, 1);
assert.equal(element.style.left, "306px");
assert.equal(element.style.top, "206px");
assert.equal(element.find("bm-token-menu-name").textContent, "Peter");
const button = element.find("bm-token-menu-item");
assert.equal(button.children[1].textContent, "Échanger");
// The right click that opened it does not close it: the page listens a moment later.
assert.equal((doc.listeners.pointerdown || []).length, 0);
runTimers();
assert.equal(doc.listeners.pointerdown.length, 1);

// A click inside the menu keeps it open; the button sends the proposal and closes it.
doc.dispatch("pointerdown", { target: button });
assert.ok(menu.isOpen());
button.dispatch("click");
assert.deepEqual(traded, ["trade:Peter"]);
assert.equal(menu.isOpen(), false);
assert.equal(body.children.length, 0);
assert.equal(doc.listeners.pointerdown.length, 0);

// A click elsewhere closes it without sending anything.
menu.open({ token: peter, name: "Peter", x: 300, y: 200, entries: tradeOnly });
runTimers();
doc.dispatch("pointerdown", { target: new FakeElement("canvas") });
assert.equal(menu.isOpen(), false);
assert.deepEqual(traded, ["trade:Peter"]);

// Escape and the mouse wheel close it too.
menu.open({ token: peter, name: "Peter", x: 300, y: 200, entries: tradeOnly });
runTimers();
doc.dispatch("keydown", { key: "a" });
assert.ok(menu.isOpen());
doc.dispatch("keydown", { key: "Escape" });
assert.equal(menu.isOpen(), false);
menu.open({ token: peter, name: "Peter", x: 300, y: 200, entries: tradeOnly });
runTimers();
doc.dispatch("wheel", {});
assert.equal(menu.isOpen(), false);

// A second right click opens a single menu, and close() empties the page.
menu.open({ token: peter, name: "Peter", x: 300, y: 200, entries: tradeOnly });
menu.open({ token: { name: "Mia" }, name: "Mia", x: 320, y: 220, entries: tradeOnly });
assert.equal(body.children.length, 1);
assert.equal(menu.getToken().name, "Mia");
assert.equal(menu.close(), true);
assert.equal(menu.close(), false);
assert.equal(body.children.length, 0);
assert.deepEqual(traded, ["trade:Peter"]);

// Nothing to offer: no menu.
assert.equal(menu.open({ token: peter, name: "Peter", x: 1, y: 1, entries: [] }), null);
assert.equal(body.children.length, 0);

// Two choices: "Échanger" and "Fouiller", each one runs its own action.
{
  const ran = [];
  const actionMenu = createTokenActionMenu({
    getDocument: () => doc,
    getWindow: () => win,
    translate: key => ({ "BLOODMAN.Trade.MenuTrade": "Échanger", "BLOODMAN.Search.MenuSearch": "Fouiller" })[key] || key,
    setTimer: callback => { timers.push(callback); return timers.length; },
    clearTimer: () => {},
    actions: [
      { id: "trade", label: "BLOODMAN.Trade.MenuTrade", icon: "fa-solid fa-right-left", isAvailable: token => token.player, run: token => ran.push("trade:" + token.name) },
      { id: "search", label: "BLOODMAN.Search.MenuSearch", icon: "fa-solid fa-magnifying-glass", isAvailable: () => true, run: token => ran.push("search:" + token.name) }
    ]
  });
  const player = { name: "Peter", player: true, actor: { name: "Peter" } };
  const npc = { name: "Garde", player: false, actor: { name: "Garde" } };
  assert.deepEqual(actionMenu.getEntries(player).map(entry => entry.label), ["Échanger", "Fouiller"]);
  assert.deepEqual(actionMenu.getEntries(npc).map(entry => entry.label), ["Fouiller"], "a NPC can only be searched");
  const opened = actionMenu.open(npc, { clientX: 50, clientY: 60 });
  const items = opened.children.filter(child => child.className === "bm-token-menu-item");
  assert.equal(items.length, 1);
  assert.equal(items[0].dataset.tokenMenu, "search");
  items[0].dispatch("click");
  assert.deepEqual(ran, ["search:Garde"]);
  assert.equal(actionMenu.isOpen(), false);
  const both = actionMenu.open(player, { clientX: 50, clientY: 60 });
  const buttons = both.children.filter(child => child.className === "bm-token-menu-item");
  assert.deepEqual(buttons.map(button => button.dataset.tokenMenu), ["trade", "search"]);
  buttons[0].dispatch("click");
  assert.deepEqual(ran, ["search:Garde", "trade:Peter"]);
  const nobody = { name: "X", player: false, actor: { name: "X" } };
  const none = createTokenActionMenu({ getDocument: () => doc, getWindow: () => win, actions: [] });
  assert.equal(none.canOpen(nobody), false);
}

console.log("token-menu.test.mjs: OK");

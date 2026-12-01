import assert from "node:assert/strict";
import { SCRAMBLE_CHARACTERS, attachScrambleHover, scrambleFrame } from "../../src/ui/scramble-hover.mjs";

// Frames: random characters first, letters locked from left to right, spaces kept.
assert.equal(scrambleFrame("ATTAQUE", 0, () => 0), "AAAAAAA".replace(/A/g, SCRAMBLE_CHARACTERS[0]));
assert.equal(scrambleFrame("ATTAQUE", 1, () => 0.5), "ATTAQUE");
assert.equal(scrambleFrame("ATTAQUE", 3 / 7, () => 0.999).slice(0, 3), "ATT");
assert.equal(scrambleFrame("A B", 0, () => 0)[1], " ");
assert.equal(scrambleFrame("", 0.5), "");
// Dice: only the digits roll, the letters stay.
const rolled = scrambleFrame("2D6+1", 0, () => 0.5, { digitsOnly: true });
assert.equal(rolled.replace(/\d/g, "#"), "#D#+#");
assert.equal(scrambleFrame("2D6+1", 1, () => 0.5, { digitsOnly: true }), "2D6+1");

// Hover: the text decrypts, the button keeps its width, then everything is given back.
function createButton(text) {
  const listeners = {};
  const classes = new Set();
  return {
    textContent: text,
    dataset: {},
    style: {
      width: "",
      removeProperty(name) { this[name] = ""; }
    },
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name)
    },
    getBoundingClientRect: () => ({ width: 58 }),
    addEventListener(type, callback) { listeners[type] = callback; },
    fire(type) { listeners[type]?.(); },
    listeners
  };
}

let clock = 0;
const frames = [];
const options = {
  now: () => clock,
  requestFrame: callback => frames.push(callback),
  cancelFrame: () => {},
  prefersReducedMotion: () => false,
  random: () => 0
};
const runFrame = () => frames.shift()?.();

const button = createButton("Attaque");
attachScrambleHover(button, options);
attachScrambleHover(button, options);
button.fire("mouseenter");
assert.equal(button.style.width, "58px", "The button keeps its width while its letters change");
assert.equal(button.classList.contains("is-glitching"), true);
clock = 50;
runFrame();
assert.notEqual(button.textContent, "Attaque");
assert.equal(button.textContent.length, 7);
clock = 500;
runFrame();
assert.equal(button.textContent, "Attaque");
assert.equal(button.classList.contains("is-glitching"), false);
assert.equal(button.style.width, "");
assert.equal(frames.length, 0, "The animation stops by itself");

// Leaving the button in the middle gives the text back at once.
button.fire("mouseenter");
clock = 560;
runFrame();
button.fire("mouseleave");
assert.equal(button.textContent, "Attaque");
assert.equal(button.classList.contains("is-glitching"), false);

// Reduced motion: nothing changes.
const calm = createButton("Attaque");
attachScrambleHover(calm, { ...options, prefersReducedMotion: () => true });
calm.fire("mouseenter");
assert.equal(calm.classList.contains("is-glitching"), false);
assert.equal(calm.textContent, "Attaque");

console.log("scramble-hover.test.mjs: OK");

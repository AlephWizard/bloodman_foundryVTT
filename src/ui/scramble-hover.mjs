// "Decryption" on hover: the letters of a button run through random characters, then lock in one
// after the other, from left to right, while the button glitches (activeClass, CSS side).
// With digitsOnly, only the digits change ("1D6" rolls like a die) and the letters stay.
// The button keeps its width during the effect, and its text is always given back at the end or
// as soon as the pointer leaves.

export const SCRAMBLE_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&@$<>/";
export const SCRAMBLE_DIGITS = "123456789";
const SCRAMBLE_DURATION_MS = 420;
const SCRAMBLE_STEP_MS = 45;

const isDigit = character => character >= "0" && character <= "9";

// Text shown at a given progress (0 to 1): the first characters are already locked, the others are
// random. Spaces stay spaces; with digitsOnly, only the digits change.
export function scrambleFrame(text, progress, random = Math.random, { digitsOnly = false } = {}) {
  const letters = Array.from(String(text || ""));
  const count = letters.length;
  if (!count) return "";
  const done = Math.max(0, Math.min(1, Number(progress) || 0));
  const pool = digitsOnly ? SCRAMBLE_DIGITS : SCRAMBLE_CHARACTERS;
  return letters.map((letter, index) => {
    if (letter.trim() === "" || done >= (index + 1) / count) return letter;
    if (digitsOnly && !isDigit(letter)) return letter;
    const pick = Math.floor(random() * pool.length) % pool.length;
    return pool[pick];
  }).join("");
}

export function attachScrambleHover(element, {
  duration = SCRAMBLE_DURATION_MS,
  digitsOnly = false,
  activeClass = "is-glitching",
  now = () => globalThis.performance?.now?.() ?? Date.now(),
  requestFrame = callback => globalThis.requestAnimationFrame(callback),
  cancelFrame = id => globalThis.cancelAnimationFrame(id),
  prefersReducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  random = Math.random
} = {}) {
  if (!element || element.dataset?.bmScrambleBound) return;
  element.dataset.bmScrambleBound = "true";
  let frame = null;
  let original = "";

  const stop = () => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
    if (original) element.textContent = original;
    original = "";
    element.classList.remove(activeClass);
    element.style.removeProperty("width");
    element.style.removeProperty("box-sizing");
  };

  element.addEventListener("mouseenter", () => {
    if (prefersReducedMotion() || frame !== null) return;
    original = element.textContent;
    if (!original.trim()) return;
    // A label without digits ("Dégâts") is decrypted like ATTACK instead.
    const onlyDigits = digitsOnly && Array.from(original).some(isDigit);
    element.style.boxSizing = "border-box";
    element.style.width = `${element.getBoundingClientRect().width}px`;
    element.classList.add(activeClass);
    const start = now();
    let lastStep = -Infinity;
    const step = () => {
      const elapsed = now() - start;
      if (elapsed >= duration) {
        stop();
        return;
      }
      if (elapsed - lastStep >= SCRAMBLE_STEP_MS) {
        lastStep = elapsed;
        element.textContent = scrambleFrame(original, elapsed / duration, random, { digitsOnly: onlyDigits });
      }
      frame = requestFrame(step);
    };
    frame = requestFrame(step);
  });
  element.addEventListener("mouseleave", stop);
}

// Movement on the character sheets, kept short (a quarter to half a second) so the sheet never
// feels slow:
// - PV, PP, travel XP and money roll to their new value like a counter, upwards when it goes up
//   and downwards when it goes down. Money that goes up also catches a golden glint.
// - Items glide to their new place when the lists change (equip, reorder, move); a removed row
//   folds away instead of vanishing. A sold row turns gold and a coin flies into the wallet.
// - After a characteristic roll, its tile lights up in green (success) or red (failure), stronger
//   for a critical.
// - When a tab is opened, its rows come in one after the other, very quickly.
// A sheet is drawn again many times (each change of the actor): every movement remembers when it
// started and goes on where it left off on the new drawing.

export const ROLL_MS = 460;
const ROLL_STAGGER_MS = 40;
const EDIT_QUIET_MS = 1500;
const GOLD_MS = 1100;
const MOVE_MS = 260;
const FOLD_MS = 260;
const SOLD_MS = 4000;
const FLY_MS = 650;
const RESULT_MS = 1400;
const CRIT_RESULT_MS = 1900;
const CASCADE_STEP_MS = 22;
const CASCADE_MAX = 14;
const CASCADE_ROW_MS = 260;
export const ROW_SELECTOR = "li[data-item-id], li[data-linked-child-item-id]";
export const ROLLING_FIELDS = Object.freeze([
  "system.resources.pv.current",
  "system.resources.pp.current",
  "system.resources.voyage.current",
  "system.resources.voyage.total",
  "system.equipment.monnaiesActuel"
]);
const MONEY_FIELD = "system.equipment.monnaiesActuel";
export const ROLL_OUTCOMES = Object.freeze(["success", "failure", "crit-success", "crit-failure"]);

// "1 250,50" -> 1250.5; anything that is not a number -> NaN.
export function parseDisplayedNumber(text) {
  const cleaned = String(text ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/**
 * The columns of a number rolling from one text to another, aligned on the right. Each column
 * keeps its character or rolls from the old one to the new one. "up": the value grows.
 */
export function planNumberRoll(fromText, toText) {
  const from = String(fromText ?? "");
  const to = String(toText ?? "");
  const width = Math.max(from.length, to.length);
  const before = from.padStart(width, " ");
  const after = to.padStart(width, " ");
  const a = parseDisplayedNumber(from);
  const b = parseDisplayedNumber(to);
  const up = !(Number.isFinite(a) && Number.isFinite(b)) || b >= a;
  const columns = [];
  for (let index = 0; index < width; index += 1) {
    columns.push({ from: before[index], to: after[index], changed: before[index] !== after[index] });
  }
  return { from, to, up, gain: Number.isFinite(a) && Number.isFinite(b) && b > a, columns, changed: from !== to };
}

// Start of each column: the rightmost column first, the others a little later.
export function rollColumnDelay(index, count) {
  return Math.max(0, (count - 1 - index)) * ROLL_STAGGER_MS;
}

export function rollTotalMs(plan) {
  return ROLL_MS + rollColumnDelay(0, plan?.columns?.length || 1);
}

// Index of a row in the cascade of a tab: the first ones one after the other, then all together.
export function cascadeIndex(index) {
  return Math.max(0, Math.min(CASCADE_MAX, Math.floor(Number(index) || 0)));
}

export function cascadeTotalMs() {
  return (CASCADE_MAX * CASCADE_STEP_MS) + CASCADE_ROW_MS;
}

// Kind of glow for a roll: a critical keeps its own colour.
export function resolveRollOutcome({ success, critical } = {}) {
  if (critical === "success") return "crit-success";
  if (critical === "failure") return "crit-failure";
  return success ? "success" : "failure";
}

export function rollResultMs(outcome) {
  return String(outcome || "").startsWith("crit-") ? CRIT_RESULT_MS : RESULT_MS;
}

function rowId(row) {
  return String(row?.dataset?.itemId || row?.dataset?.linkedChildItemId || "");
}

function escapeValue(value) {
  const text = String(value ?? "");
  return globalThis.CSS?.escape ? globalThis.CSS.escape(text) : text.replace(/["\\]/g, "\\$&");
}

/**
 * Where the rows were and where they are now -> how far each one has to glide back from. A row
 * inside a moving row only moves by the difference. Rows hidden before or after (closed tab) do
 * not move.
 */
export function planRowMoves(before, after, minimum = 1) {
  const moves = new Map();
  for (const [key, now] of after) {
    const old = before.get(key);
    if (!old) continue;
    let dx = old.x - now.x;
    let dy = old.y - now.y;
    const parent = now.parentKey ? moves.get(now.parentKey) : null;
    if (parent) {
      dx -= parent.dx;
      dy -= parent.dy;
    }
    if (Math.abs(dx) < minimum && Math.abs(dy) < minimum) continue;
    if (Math.abs(dy) > 3000 || Math.abs(dx) > 3000) continue;
    moves.set(key, { dx, dy });
  }
  return moves;
}

export function createSheetMotion({
  now = () => Date.now(),
  reducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  setTimer = (callback, delay) => setTimeout(callback, delay)
} = {}) {
  let values = null;
  const rolls = new Map();
  const edits = new Map();
  const sold = new Map();
  const results = new Map();
  let gold = null;
  let snapshot = null;

  function findScroller(element, root, cache) {
    let node = element?.parentElement || null;
    while (node && node !== root?.parentElement) {
      if (cache.has(node)) return cache.get(node);
      const style = node.ownerDocument?.defaultView?.getComputedStyle?.(node);
      const scrolls = style && /(auto|scroll)/.test(style.overflowY || "");
      if (scrolls) {
        cache.set(node, node);
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  // Place of every visible row, inside the content that scrolls (so a scroll does not count as a move).
  function measureRows(root) {
    const rows = new Map();
    if (!root?.querySelectorAll) return rows;
    const cache = new Map();
    const seen = new Map();
    for (const row of root.querySelectorAll(ROW_SELECTOR)) {
      const id = rowId(row);
      if (!id) continue;
      const count = seen.get(id) || 0;
      seen.set(id, count + 1);
      const key = count ? `${id}#${count}` : id;
      const rect = row.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const scroller = findScroller(row, root, cache);
      const base = scroller ? scroller.getBoundingClientRect() : { left: 0, top: 0 };
      const parentRow = row.parentElement?.closest?.(ROW_SELECTOR) || null;
      rows.set(key, {
        row,
        x: rect.left - base.left + (scroller?.scrollLeft || 0),
        y: rect.top - base.top + (scroller?.scrollTop || 0),
        height: rect.height,
        parentKey: parentRow ? rowId(parentRow) : ""
      });
    }
    return rows;
  }

  function listDescriptor(row) {
    const list = row?.parentElement;
    if (!list) return null;
    const data = Object.entries(list.dataset || {}).map(([name, value]) => (
      `[data-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}="${escapeValue(value)}"]`
    ));
    const classes = Array.from(list.classList || []).filter(name => !name.startsWith("is-")).map(name => `.${escapeValue(name)}`);
    return `${list.tagName.toLowerCase()}${classes.join("")}${data.join("")}`;
  }

  // A copy of a removed row that folds away: no form field, no item id, nothing to click.
  function buildGhost(oldRow) {
    const ghost = oldRow.cloneNode(true);
    const strip = element => {
      element.removeAttribute?.("name");
      element.removeAttribute?.("id");
      element.removeAttribute?.("data-item-id");
      element.removeAttribute?.("data-linked-child-item-id");
    };
    strip(ghost);
    for (const element of ghost.querySelectorAll("*")) strip(element);
    ghost.classList.add("bm-row-ghost");
    ghost.classList.remove("bm-row-new");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    return ghost;
  }

  function placeGhost(root, oldRow, after) {
    const findNew = id => (id ? after.get(id)?.row || null : null);
    for (let next = oldRow.nextElementSibling; next; next = next.nextElementSibling) {
      const target = findNew(rowId(next));
      if (target) return { parent: target.parentElement, before: target };
    }
    for (let previous = oldRow.previousElementSibling; previous; previous = previous.previousElementSibling) {
      const target = findNew(rowId(previous));
      if (target) return { parent: target.parentElement, before: target.nextSibling };
    }
    const selector = listDescriptor(oldRow);
    if (!selector) return null;
    try {
      const list = root.querySelector(selector);
      return list ? { parent: list, before: null } : null;
    } catch (_error) {
      return null;
    }
  }

  // A gold coin leaves the SELL button of the sold row and drops into the wallet.
  function flyToWallet(root, ghost) {
    const wallet = root.querySelector?.(`input[name="${MONEY_FIELD}"]`);
    const doc = ghost.ownerDocument;
    if (!wallet || !doc?.body) return;
    const button = ghost.querySelector?.(".item-sell") || ghost;
    const from = button.getBoundingClientRect();
    const to = wallet.getBoundingClientRect();
    if (!from.width || !to.width) return;
    const coin = doc.createElement("i");
    coin.className = "fa-solid fa-coins bm-sale-coin";
    coin.setAttribute("aria-hidden", "true");
    const startX = from.left + (from.width / 2);
    const startY = from.top + (from.height / 2);
    Object.assign(coin.style, { left: `${startX}px`, top: `${startY}px` });
    doc.body.appendChild(coin);
    const dx = (to.left + (to.width / 2)) - startX;
    const dy = (to.top + (to.height / 2)) - startY;
    // A small arc: up first, then down into the wallet.
    const lift = Math.min(60, Math.abs(dy) * 0.35 + 24);
    const animation = coin.animate?.([
      { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.15}px), calc(-50% + ${(dy * 0.15) - lift}px)) scale(1.35)`, opacity: 1, offset: 0.25 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7)`, opacity: 0.9, offset: 0.92 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.4)`, opacity: 0 }
    ], { duration: FLY_MS, easing: "cubic-bezier(0.45, 0, 0.55, 1)", fill: "forwards" });
    const done = () => coin.remove();
    if (animation) animation.onfinish = done;
    setTimer(done, FLY_MS + 100);
  }

  function foldGhost(ghost, height) {
    Object.assign(ghost.style, { overflow: "hidden", boxSizing: "border-box", height: `${height}px` });
    const animation = ghost.animate?.([
      { height: `${height}px`, opacity: 1 },
      { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px", paddingTop: "0px", paddingBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" }
    ], { duration: FOLD_MS, easing: "ease-in", fill: "forwards" });
    const done = () => ghost.remove();
    if (animation) animation.onfinish = done;
    setTimer(done, FOLD_MS + 100);
  }

  function playRowMotion(root) {
    const before = snapshot;
    snapshot = null;
    if (!before?.size) return;
    const current = measureRows(root);
    const time = now();
    // Removed rows fold away where they were (a sold one sends a coin to the wallet).
    for (const [key, old] of before) {
      if (current.has(key) || key.includes("#")) continue;
      const place = placeGhost(root, old.row, current);
      if (!place?.parent) continue;
      const ghost = buildGhost(old.row);
      const wasSold = time - (sold.get(key) || -Infinity) < SOLD_MS;
      if (wasSold) ghost.classList.add("bm-row-sold");
      place.parent.insertBefore(ghost, place.before || null);
      if (wasSold) {
        sold.delete(key);
        flyToWallet(root, ghost);
      }
      foldGhost(ghost, old.height);
    }
    // The other rows glide from their old place to the new one.
    const after = measureRows(root);
    for (const [key, move] of planRowMoves(before, after)) {
      const row = after.get(key)?.row;
      row?.animate?.([
        { transform: `translate(${move.dx}px, ${move.dy}px)` },
        { transform: "translate(0, 0)" }
      ], { duration: MOVE_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }

  function mountNumberRoll(input, plan, elapsed) {
    const parent = input?.parentElement;
    const view = input?.ownerDocument?.defaultView;
    if (!parent || !view) return;
    const style = view.getComputedStyle(input);
    const doc = input.ownerDocument;
    const overlay = doc.createElement("span");
    overlay.className = "bm-roll";
    overlay.setAttribute("aria-hidden", "true");
    const align = String(style.textAlign || "");
    Object.assign(overlay.style, {
      left: `${input.offsetLeft}px`,
      top: `${input.offsetTop}px`,
      width: `${input.offsetWidth}px`,
      height: `${input.offsetHeight}px`,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      letterSpacing: style.letterSpacing,
      textShadow: style.textShadow,
      color: style.color,
      paddingLeft: style.paddingLeft,
      paddingRight: style.paddingRight,
      justifyContent: align === "center" ? "center" : (/right|end/.test(align) ? "flex-end" : "flex-start")
    });
    const count = plan.columns.length;
    plan.columns.forEach((column, index) => {
      const cell = doc.createElement("span");
      cell.className = "bm-roll-col";
      const delay = rollColumnDelay(index, count) - elapsed;
      cell.style.setProperty("--bm-roll-delay", `${delay}ms`);
      cell.style.setProperty("--bm-roll-w-from", column.from === " " ? "0ch" : "1ch");
      cell.style.setProperty("--bm-roll-w-to", column.to === " " ? "0ch" : "1ch");
      if (!column.changed) {
        cell.textContent = column.to;
      } else {
        const strip = doc.createElement("span");
        strip.className = `bm-roll-strip ${plan.up ? "is-up" : "is-down"}`;
        const first = doc.createElement("span");
        const second = doc.createElement("span");
        // Up: the new character comes from below. Down: it comes from above.
        first.textContent = plan.up ? column.from : column.to;
        second.textContent = plan.up ? column.to : column.from;
        strip.append(first, second);
        cell.appendChild(strip);
      }
      overlay.appendChild(cell);
    });
    parent.appendChild(overlay);
    input.classList.add("bm-roll-hidden");
    const finish = () => {
      overlay.remove();
      input.classList.remove("bm-roll-hidden");
    };
    input.addEventListener("focus", finish, { once: true });
    setTimer(finish, rollTotalMs(plan) - elapsed + 40);
  }

  function playNumberRolls(root, reduced) {
    const time = now();
    const next = {};
    for (const name of ROLLING_FIELDS) {
      const input = root.querySelector?.(`input[name="${name}"]`);
      if (!input) continue;
      const value = String(input.value ?? "");
      next[name] = value;
      const previous = values?.[name];
      const typed = time - (edits.get(name) || -Infinity) < EDIT_QUIET_MS;
      if (values && previous !== undefined && previous !== value && !typed) {
        const plan = planNumberRoll(previous, value);
        if (plan.changed) rolls.set(name, { plan, startedAt: time });
        if (name === MONEY_FIELD && plan.gain) gold = { startedAt: time };
      }
      const running = rolls.get(name);
      if (!running) continue;
      const elapsed = time - running.startedAt;
      if (elapsed >= rollTotalMs(running.plan) || running.plan.to !== value) {
        rolls.delete(name);
        continue;
      }
      if (!reduced) mountNumberRoll(input, running.plan, elapsed);
    }
    values = next;
    // Money that goes up: a golden glint on the wallet.
    if (gold) {
      const elapsed = time - gold.startedAt;
      const wallet = root.querySelector?.(`input[name="${MONEY_FIELD}"]`);
      if (elapsed >= GOLD_MS) gold = null;
      else if (wallet && !reduced) replayClass(wallet.parentElement, "bm-money-gain", elapsed, GOLD_MS);
    }
  }

  function replayClass(element, className, elapsed, duration) {
    if (!element?.classList) return;
    element.classList.remove(className);
    element.style.setProperty("--bm-motion-offset", `${-elapsed}ms`);
    void element.offsetWidth;
    element.classList.add(className);
    setTimer(() => element.classList.remove(className), duration - elapsed + 50);
  }

  function playResults(root) {
    const time = now();
    for (const [key, result] of results) {
      const duration = rollResultMs(result.outcome);
      const elapsed = time - result.startedAt;
      if (elapsed >= duration) {
        results.delete(key);
        continue;
      }
      const value = root.querySelector?.(`.bm-char-value[data-key="${escapeValue(key)}"]`);
      const tile = value?.closest?.(".bm-char") || value;
      if (!tile) continue;
      for (const outcome of ROLL_OUTCOMES) tile.classList.remove(`bm-roll-result--${outcome}`);
      replayClass(tile, `bm-roll-result--${result.outcome}`, elapsed, duration);
    }
  }

  return {
    // The player typed in a field: its own change does not roll.
    noteEdit(name) {
      if (name) edits.set(String(name), now());
    },
    // An item is being sold: its row turns gold and sends a coin to the wallet.
    noteSold(itemId) {
      if (itemId) sold.set(String(itemId), now());
    },
    // Just before the sheet is drawn again: where the rows are.
    captureBeforeRender(root) {
      snapshot = reducedMotion() ? null : measureRows(root);
    },
    // Just after: numbers, rows and roll results go on.
    afterRender(root) {
      if (!root) return;
      const reduced = reducedMotion();
      playNumberRolls(root, reduced);
      if (!reduced) playRowMotion(root);
      else snapshot = null;
      if (!reduced) playResults(root);
    },
    // A characteristic was rolled: its tile lights up with the result.
    playResult(root, key, outcome) {
      if (!key || !ROLL_OUTCOMES.includes(outcome) || reducedMotion()) return;
      results.set(String(key), { outcome, startedAt: now() });
      if (root) playResults(root);
    },
    // A tab was opened: its rows come in one after the other.
    playTabCascade(panel) {
      if (!panel?.querySelectorAll || reducedMotion()) return;
      let index = 0;
      for (const row of panel.querySelectorAll(ROW_SELECTOR)) {
        if (!row.getClientRects?.().length) continue;
        row.style.setProperty("--bm-row-i", String(cascadeIndex(index)));
        index += 1;
      }
      if (!index) return;
      panel.classList.remove("bm-tab-cascade");
      void panel.offsetWidth;
      panel.classList.add("bm-tab-cascade");
      setTimer(() => panel.classList.remove("bm-tab-cascade"), cascadeTotalMs() + 50);
    }
  };
}

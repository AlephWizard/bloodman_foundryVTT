// PV and PP as token bars. Foundry reads a bar from an object with { value, max }; Bloodman stores
// its resources as { current, max }. These helpers translate between the two without changing the
// stored data.

export const TOKEN_RESOURCE_BAR_ATTRIBUTES = Object.freeze(["resources.pv", "resources.pp"]);
export const BLOODMAN_TOKEN_ACTOR_TYPES = Object.freeze(["personnage", "personnage-non-joueur"]);
// CONST.TOKEN_DISPLAY_MODES.OWNER: the owners (the player for a character, the GM for an NPC)
// always see the bars; the other players never do.
export const TOKEN_BARS_DEFAULT_DISPLAY_MODE = 40;

function isCurrentMaxResource(data) {
  return Boolean(data) && typeof data === "object" && ("current" in data) && ("max" in data) && !("value" in data);
}

function toInteger(value) {
  const number = Number.parseInt(value ?? 0, 10);
  return Number.isFinite(number) ? number : 0;
}

// Bar data for Token#getBarAttribute, or null when the attribute is not a { current, max } resource.
export function resolveCurrentMaxBar(data, attribute) {
  if (!isCurrentMaxResource(data)) return null;
  return { type: "bar", attribute, value: toInteger(data.current), max: toInteger(data.max), editable: true };
}

// New current value when a bar is edited from the token HUD (absolute or +/- delta), kept in 0..max.
export function computeCurrentMaxBarUpdate(data, value, isDelta = false) {
  if (!isCurrentMaxResource(data)) return null;
  const current = toInteger(data.current);
  const max = Math.max(0, toInteger(data.max));
  const requested = isDelta ? current + Number(value || 0) : Number(value);
  if (!Number.isFinite(requested)) return null;
  return Math.min(max, Math.max(0, Math.round(requested)));
}

// Migration of an existing token (or prototype token): PV on bar 1 and PP on bar 2 when the bars
// are empty, shown to the owners when the bars were hidden. Bars set by hand are left untouched.
export function computeTokenBarsMigrationData(tokenSource = {}) {
  const update = {};
  if (!String(tokenSource?.bar1?.attribute || "").trim()) update["bar1.attribute"] = TOKEN_RESOURCE_BAR_ATTRIBUTES[0];
  if (!String(tokenSource?.bar2?.attribute || "").trim()) update["bar2.attribute"] = TOKEN_RESOURCE_BAR_ATTRIBUTES[1];
  if (Object.keys(update).length && !Number(tokenSource?.displayBars)) update.displayBars = TOKEN_BARS_DEFAULT_DISPLAY_MODE;
  return Object.keys(update).length ? update : null;
}

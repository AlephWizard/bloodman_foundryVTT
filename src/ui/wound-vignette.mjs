// Wound veil: the edges of the player's screen turn red as their character loses PV (nothing above
// half, strongest at 0), with a short flash at each loss. Only for the player's own character
// (game.user.character). Drawn above the map and under Foundry's interface.

export function computeWoundVeilOpacity(current, max) {
  const value = Number(current);
  const maximum = Number(max);
  if (!Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, value / maximum));
  if (ratio >= 0.5) return 0;
  return Math.round(((0.5 - ratio) / 0.5) * 0.6 * 1000) / 1000;
}

export function createWoundVignette({
  getGame = () => globalThis.game,
  getDocument = () => globalThis.document,
  isEnabled = () => true
} = {}) {
  let element = null;
  let lastPv = null;

  function ensureElement() {
    const doc = getDocument();
    if (!doc?.body) return null;
    if (element?.isConnected) return element;
    element = doc.createElement("div");
    element.id = "bm-wound-vignette";
    element.setAttribute("aria-hidden", "true");
    doc.body.append(element);
    return element;
  }

  function refresh({ animate = true } = {}) {
    const veil = ensureElement();
    if (!veil) return;
    const character = getGame()?.user?.character || null;
    const pv = character?.system?.resources?.pv || null;
    if (!isEnabled() || !pv) {
      veil.style.setProperty("--bm-wound-opacity", "0");
      veil.classList.remove("is-dying", "is-hit");
      lastPv = null;
      return;
    }
    const current = Number(pv.current);
    veil.style.setProperty("--bm-wound-opacity", String(computeWoundVeilOpacity(current, pv.max)));
    veil.classList.toggle("is-dying", current <= 0);
    if (animate && Number.isFinite(lastPv) && current < lastPv) {
      veil.classList.remove("is-hit");
      void veil.offsetWidth;
      veil.classList.add("is-hit");
      setTimeout(() => veil.classList.remove("is-hit"), 750);
    }
    lastPv = Number.isFinite(current) ? current : null;
  }

  return {
    onReady() {
      refresh({ animate: false });
    },
    onUpdateActor(actor) {
      const character = getGame()?.user?.character;
      if (!character || actor?.id !== character.id) return;
      refresh();
    },
    onUpdateUser(user) {
      if (user?.id === getGame()?.user?.id) refresh({ animate: false });
    },
    refresh
  };
}

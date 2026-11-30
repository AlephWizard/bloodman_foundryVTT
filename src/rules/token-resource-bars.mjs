// PV and PP token bars were tried in 0.16.0 and withdrawn. This helper undoes what the 0.16.0
// migration set on the tokens: PV on bar 1, PP on bar 2, bars shown to the owners.

export const BLOODMAN_TOKEN_ACTOR_TYPES = Object.freeze(["personnage", "personnage-non-joueur"]);

export function computeTokenBarsRevertData(tokenSource = {}) {
  const update = {};
  if (tokenSource?.bar1?.attribute === "resources.pv") update["bar1.attribute"] = null;
  if (tokenSource?.bar2?.attribute === "resources.pp") update["bar2.attribute"] = null;
  const bothCleared = ("bar1.attribute" in update) && ("bar2.attribute" in update);
  if (bothCleared && Number(tokenSource?.displayBars) === 40) update.displayBars = 0;
  return Object.keys(update).length ? update : null;
}

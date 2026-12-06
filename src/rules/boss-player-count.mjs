// A lone boss ("boss seul") has its PV max multiplied by the number of player characters facing it. A
// scene may have several levels (Foundry 14): only the player tokens on the level of the boss count,
// not those on the other floors. A boss with no token on the scene counts every player token there.
export function countPlayersFacingBoss({
  tokens = [],
  bossTokens = [],
  getActorType = token => token?.actor?.type
} = {}) {
  const bossLevels = new Set();
  for (const token of Array.from(bossTokens || [])) {
    const level = String(token?.level ?? "").trim();
    if (level) bossLevels.add(level);
  }
  let count = 0;
  for (const token of Array.from(tokens || [])) {
    if (getActorType(token) !== "personnage") continue;
    if (bossLevels.size && !bossLevels.has(String(token?.level ?? "").trim())) continue;
    count += 1;
  }
  return count;
}

// The boss tokens on the scene: the token itself for a boss placed as an unlinked token, otherwise every
// token of the boss actor.
export function findBossTokens({ actor = null, tokens = [] } = {}) {
  if (!actor) return [];
  if (actor.isToken && actor.token) return [actor.token];
  const actorId = String(actor.id || "").trim();
  if (!actorId) return [];
  return Array.from(tokens || []).filter(token => String(token?.actorId || "") === actorId);
}

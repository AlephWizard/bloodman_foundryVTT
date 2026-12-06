import test from "node:test";
import assert from "node:assert/strict";
import { countPlayersFacingBoss, findBossTokens } from "../../src/rules/boss-player-count.mjs";

const player = (id, level) => ({ id, actorId: `actor-${id}`, level, actor: { type: "personnage" } });
const npc = (id, level, actorId = `actor-${id}`) => ({ id, actorId, level, actor: { type: "personnage-non-joueur" } });

test("only the player characters on the level of the boss count", () => {
  const boss = npc("boss", "cave");
  const tokens = [player("a", "cave"), player("b", "cave"), player("c", "roof"), npc("rat", "cave"), boss];
  assert.equal(countPlayersFacingBoss({ tokens, bossTokens: [boss] }), 2);
});

test("a boss on two levels counts the players of both", () => {
  const bossCave = npc("boss-1", "cave", "actor-boss");
  const bossRoof = npc("boss-2", "roof", "actor-boss");
  const tokens = [player("a", "cave"), player("c", "roof"), player("d", "attic"), bossCave, bossRoof];
  assert.equal(countPlayersFacingBoss({ tokens, bossTokens: [bossCave, bossRoof] }), 2);
});

test("without a boss token or without levels, every player token of the scene counts", () => {
  const tokens = [player("a", "cave"), player("c", "roof")];
  assert.equal(countPlayersFacingBoss({ tokens, bossTokens: [] }), 2);
  const flat = [player("a"), player("b"), npc("boss")];
  assert.equal(countPlayersFacingBoss({ tokens: flat, bossTokens: [flat[2]] }), 2);
});

test("the boss tokens are its own token when unlinked, otherwise every token of its actor", () => {
  const tokens = [npc("t1", "cave", "actor-boss"), npc("t2", "roof", "actor-boss"), npc("t3", "cave", "actor-rat")];
  assert.deepEqual(findBossTokens({ actor: { id: "actor-boss" }, tokens }).map(t => t.id), ["t1", "t2"]);
  assert.deepEqual(findBossTokens({ actor: { id: "actor-boss", isToken: true, token: tokens[1] }, tokens }).map(t => t.id), ["t2"]);
  assert.deepEqual(findBossTokens({ actor: null, tokens }), []);
});

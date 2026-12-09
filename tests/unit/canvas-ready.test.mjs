import assert from "node:assert/strict";
import { buildCanvasReadyHooks } from "../../src/hooks/canvas-ready.mjs";

// The lone boss counts the players of the scene the client looks at: with a GM and an assistant
// on different scenes, only the primary one may write its PV max (audit E2, 09/12/2026).
async function run() {
  const previousGame = globalThis.game;
  globalThis.game = { user: { isGM: true, id: "assistant" } };
  try {
    let refreshes = 0;
    const secondary = buildCanvasReadyHooks({
      refreshBossSoloNpcPvMax: async () => { refreshes += 1; },
      isPrimaryPrivilegedOperator: () => false
    });
    await secondary.applyCanvasReadyBossSoloRefresh();
    assert.equal(refreshes, 0, "a GM who is not the primary one leaves the boss alone");

    const primary = buildCanvasReadyHooks({
      refreshBossSoloNpcPvMax: async () => { refreshes += 1; },
      isPrimaryPrivilegedOperator: () => true
    });
    await primary.applyCanvasReadyBossSoloRefresh();
    assert.equal(refreshes, 1, "the primary GM recomputes the boss");
  } finally {
    globalThis.game = previousGame;
  }
}

run()
  .then(() => {
    console.log("canvas-ready.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

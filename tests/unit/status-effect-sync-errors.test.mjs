import assert from "node:assert/strict";
import { removeTokenStatusOverrides } from "../../src/rules/status-effect-sync.mjs";

// A token state that Foundry refuses to write must leave a trace in the console instead of
// disappearing silently, and must not break the caller (audit J1, 09/12/2026).
async function run() {
  const logged = [];
  const previousError = console.error;
  console.error = (...args) => logged.push(args);
  try {
    const tokenDoc = {
      uuid: "Scene.s.Token.t",
      statuses: ["dead", "prone"],
      update: async () => { throw new Error("Token does not exist"); }
    };
    assert.equal(await removeTokenStatusOverrides(tokenDoc, ["dead"]), true);
  } finally {
    console.error = previousError;
  }
  assert.equal(logged.length, 1);
  assert.match(String(logged[0][0]), /token status overrides not removed/);
  assert.equal(logged[0][1].tokenUuid, "Scene.s.Token.t");
}

run()
  .then(() => {
    console.log("status-effect-sync-errors.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

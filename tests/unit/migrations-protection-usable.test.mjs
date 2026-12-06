import assert from "node:assert/strict";
import { buildProtectionUsableResetUpdate } from "../../src/migrations/index.mjs";

// Protections were usable from the start for nothing: the GM chose to set them all to NO once.
function run() {
  assert.deepEqual(buildProtectionUsableResetUpdate({ type: "protection", system: {} }), { "system.useEnabled": false });
  assert.deepEqual(buildProtectionUsableResetUpdate({ type: "protection", system: { useEnabled: true } }), { "system.useEnabled": false });
  assert.equal(buildProtectionUsableResetUpdate({ type: "protection", system: { useEnabled: false } }), null, "Already NO: no write");
  assert.equal(buildProtectionUsableResetUpdate({ type: "objet", system: { useEnabled: true } }), null, "Other types untouched");
}

run();
console.log("migrations-protection-usable.test.mjs: OK");

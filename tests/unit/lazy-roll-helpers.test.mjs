import assert from "node:assert/strict";

import {
  applyDamageToActor,
  doCharacteristicRoll,
  doDamageRoll,
  doDirectDamageRoll,
  doGrowthRoll,
  doHealRoll,
  loadRollHelpers,
  postDamageTakenChatMessage
} from "../../src/dice/lazy-roll-helpers.mjs";

async function run() {
  const firstLoad = loadRollHelpers();
  const secondLoad = loadRollHelpers();
  assert.equal(firstLoad, secondLoad, "Concurrent callers should share one roll helper import");

  const loadedModule = await firstLoad;
  for (const functionName of [
    "applyDamageToActor",
    "doCharacteristicRoll",
    "doDamageRoll",
    "doDirectDamageRoll",
    "doGrowthRoll",
    "doHealRoll",
    "postDamageTakenChatMessage"
  ]) {
    assert.equal(typeof loadedModule[functionName], "function");
  }

  for (const wrapper of [
    applyDamageToActor,
    doCharacteristicRoll,
    doDamageRoll,
    doDirectDamageRoll,
    doGrowthRoll,
    doHealRoll,
    postDamageTakenChatMessage
  ]) {
    assert.equal(wrapper.constructor.name, "AsyncFunction");
  }
}

run()
  .then(() => console.log("lazy-roll-helpers.test.mjs: OK"))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

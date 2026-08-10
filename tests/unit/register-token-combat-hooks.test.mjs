import assert from "node:assert/strict";

import { registerTokenCombatHooks } from "../../src/hooks/register-token-combat-hooks.mjs";

function createTokenCombatHooks() {
  const handler = () => {};
  return {
    onPreCreateToken: handler,
    onDrawToken: handler,
    onRefreshToken: handler,
    onCreateToken: handler,
    onDeleteToken: handler,
    onPreCreateCombatant: handler,
    onCreateCombatant: handler,
    onUpdateCombatant: handler,
    onDeleteCombatant: handler,
    onUpdateCombat: handler,
    onCombatTurnChange: handler,
    onCombatStart: handler,
    onDeleteCombat: handler,
    onCanvasReady: handler,
    onPreUpdateToken: handler,
    onUpdateToken: handler
  };
}

async function run() {
  const calls = [];
  const warnings = [];
  const hooks = {
    on: (hookName, handler) => calls.push({ hookName, handler })
  };
  const cacheHandler = () => {};
  const registered = registerTokenCombatHooks({
    hooks,
    tokenCombatHooks: createTokenCombatHooks(),
    clearResolvedActorDocumentCaches: cacheHandler,
    syncNpcDeadStatusToZeroPvFromActiveEffect: async () => {},
    logWarn: (message, context) => warnings.push([message, context.error.message])
  });

  assert.deepEqual(registered, [
    "preCreateToken",
    "drawToken",
    "refreshToken",
    "createToken",
    "deleteToken",
    "createToken",
    "updateToken",
    "deleteToken",
    "preCreateCombatant",
    "createCombatant",
    "updateCombatant",
    "deleteCombatant",
    "updateCombat",
    "combatTurnChange",
    "combatStart",
    "deleteCombat",
    "canvasReady",
    "preUpdateToken",
    "updateToken",
    "createActiveEffect",
    "updateActiveEffect"
  ]);
  assert.equal(calls.length, registered.length);
  assert.equal(calls[5].handler, cacheHandler);
  assert.equal(calls[6].handler, cacheHandler);
  assert.equal(calls[7].handler, cacheHandler);

  const rejectedHooks = createTokenCombatHooks();
  rejectedHooks.onCreateToken = async () => {
    throw new Error("create failed");
  };
  const rejectedCalls = [];
  registerTokenCombatHooks({
    hooks: { on: (hookName, handler) => rejectedCalls.push({ hookName, handler }) },
    tokenCombatHooks: rejectedHooks,
    logWarn: (message, context) => warnings.push([message, context.error.message])
  });
  await rejectedCalls.find(entry => entry.hookName === "createToken").handler({});
  assert.deepEqual(warnings, [["hook:createToken async task failed", "create failed"]]);

  assert.deepEqual(registerTokenCombatHooks({ hooks: null, tokenCombatHooks: createTokenCombatHooks() }), []);
  assert.deepEqual(registerTokenCombatHooks({ hooks, tokenCombatHooks: null }), []);
}

run()
  .then(() => {
    console.log("register-token-combat-hooks.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

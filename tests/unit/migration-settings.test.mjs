import assert from "node:assert/strict";

import {
  INCLUDE_COMPENDIUMS_SETTING_KEY,
  LAST_REPORT_SETTING_KEY,
  SCHEMA_SETTING_KEY,
  registerBloodmanMigrationSettings
} from "../../src/migrations/settings.mjs";

function run() {
  const previousGame = globalThis.game;
  const registrations = [];
  globalThis.game = {
    settings: {
      settings: new Map(),
      register: (namespace, key, config) => registrations.push({ namespace, key, config })
    }
  };

  try {
    registerBloodmanMigrationSettings();
    assert.deepEqual(
      registrations.map(entry => [entry.namespace, entry.key]),
      [
        ["bloodman", SCHEMA_SETTING_KEY],
        ["bloodman", INCLUDE_COMPENDIUMS_SETTING_KEY],
        ["bloodman", LAST_REPORT_SETTING_KEY]
      ]
    );
    assert.deepEqual(registrations.map(entry => entry.config.scope), ["world", "world", "world"]);
  } finally {
    globalThis.game = previousGame;
  }
}

run();
console.log("migration-settings.test.mjs: OK");

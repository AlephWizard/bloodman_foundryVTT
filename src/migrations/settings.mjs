import { SYSTEM_ID } from "../core/constants.mjs";

export const SCHEMA_SETTING_KEY = "schemaVersion";
export const INCLUDE_COMPENDIUMS_SETTING_KEY = "includeCompendiumMigrations";
export const LAST_REPORT_SETTING_KEY = "lastMigrationReport";

export function hasBloodmanMigrationSettingsRegistry() {
  return Boolean(globalThis.game?.settings && typeof game.settings.register === "function");
}

export function registerBloodmanMigrationSettings() {
  if (!hasBloodmanMigrationSettingsRegistry()) return;
  const registerSettingIfMissing = (settingKey, config) => {
    const settingPath = `${SYSTEM_ID}.${settingKey}`;
    if (game.settings.settings?.has?.(settingPath)) return false;
    game.settings.register(SYSTEM_ID, settingKey, config);
    return true;
  };

  registerSettingIfMissing(SCHEMA_SETTING_KEY, {
    name: "Bloodman schema version",
    hint: "Internal schema migration version for Bloodman.",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  registerSettingIfMissing(INCLUDE_COMPENDIUMS_SETTING_KEY, {
    name: "Bloodman include compendiums in startup migrations",
    hint: "When enabled, unlocked Actor and Item compendiums are migrated at startup.",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  registerSettingIfMissing(LAST_REPORT_SETTING_KEY, {
    name: "Bloodman last migration report",
    hint: "Internal JSON report of the last migration run.",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });
}

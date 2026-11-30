import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SYSTEM_ROOT = path.resolve(__dirname, "../..");

function readText(relativePath) {
  return fs.readFileSync(path.join(SYSTEM_ROOT, relativePath), "utf8");
}

function collectStaticModuleSpecifiers(sourceText) {
  const specifiers = [];
  const patterns = [
    /\bimport\s+(?:[^"'()]*?\s+from\s+)?["']([^"']+)["']/g,
    /\bexport\s+[^"'()]*?\s+from\s+["']([^"']+)["']/g
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(sourceText))) specifiers.push(String(match[1] || "").trim());
  }
  return specifiers.filter(Boolean);
}

function resolveLocalModule(importerPath, specifier) {
  const importerDirectory = path.posix.dirname(importerPath);
  const unresolved = path.posix.normalize(path.posix.join(importerDirectory, specifier));
  return path.posix.extname(unresolved) ? unresolved : `${unresolved}.mjs`;
}

function collectStaticStartupModules(entryPath, seen = new Set()) {
  if (seen.has(entryPath)) return seen;
  seen.add(entryPath);
  for (const specifier of collectStaticModuleSpecifiers(readText(entryPath))) {
    if (!specifier.startsWith(".")) continue;
    collectStaticStartupModules(resolveLocalModule(entryPath, specifier), seen);
  }
  return seen;
}

function run() {
  const startupModules = collectStaticStartupModules("bloodman.mjs");

  assert.equal(startupModules.has("src/dice/lazy-roll-helpers.mjs"), true);
  assert.equal(startupModules.has("src/dice/roll-helpers.mjs"), false);
  assert.equal(startupModules.has("src/dice/damage-config-options.mjs"), false);
  assert.equal(startupModules.has("src/dice/damage-dialog-memory.mjs"), false);
  assert.equal(startupModules.has("src/migrations/settings.mjs"), true);
  assert.equal(startupModules.has("src/migrations/index.mjs"), false);

  const lazyRollHelpers = readText("src/dice/lazy-roll-helpers.mjs");
  assert.equal(lazyRollHelpers.includes('import("./roll-helpers.mjs")'), true);

  const mainSource = readText("bloodman.mjs");
  assert.equal(mainSource.includes('import("./src/migrations/index.mjs")'), true);

  // AppV1 disappears in V16: the actor sheet behaviour no longer extends a V1 sheet class, and only
  // the ApplicationV2 sheets are registered.
  assert.equal(mainSource.includes('class BloodmanActorSheet {'), true);
  assert.equal(mainSource.includes('extends BaseActorSheet'), false);
  assert.equal(mainSource.includes('const actorSheetClass = BloodmanActorSheetV2;'), true);
  // The item sheet is on ApplicationV2, with the same fallback if the base class is missing.
  assert.equal(mainSource.includes('const BloodmanItemSheetV2Base = ResolvedBloodmanItemSheetV2Base || class {};'), true);
  assert.equal(mainSource.includes('class BloodmanItemSheet extends BloodmanItemSheetV2Base {'), true);
}

run();
console.log("startup-loading.test.mjs: OK");

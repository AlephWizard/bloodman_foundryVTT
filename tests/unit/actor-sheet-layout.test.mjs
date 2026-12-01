import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createActorSheetLayoutRules } from "../../src/ui/actor-sheet-layout.mjs";

async function run() {
  const rules = createActorSheetLayoutRules();

  // The characteristics lock is shown on player AND NPC sheets: without it, the locked values of
  // an NPC could never be edited.
  const mainSource = readFileSync(new URL("../../bloodman.mjs", import.meta.url), "utf8");
  assert.ok(
    mainSource.includes('const SHEET_CHARACTERISTIC_ORDER = Object.freeze(["MEL", "VIS", "ESP", "PHY", "MOU", "ADR", "PER", "SOC", "SAV"]);'),
    "Sheets show ESP before PHY"
  );
  const brandSource = mainSource.slice(mainSource.indexOf("renderBloodmanWindowBrand() {"), mainSource.indexOf("applyBloodmanWindowLockState("));
  assert.ok(brandSource.includes("if (this.actor?.type === PLAYER_ACTOR_TYPE || this.actor?.type === NPC_ACTOR_TYPE) {"));
  assert.ok(brandSource.includes('lock.className = "header-control bm-sheet-lock";'));

  assert.equal(
    rules.resolveAutoResizeKey({
      activeTab: " equipement ",
      itemCounts: { total: 7, aptitudes: 1, pouvoirs: 2, carried: 3 },
      transportCount: 2.9
    }),
    "equipement|7|1|2|3|2"
  );
  assert.equal(
    rules.resolveAutoResizeKey({
      activeTab: "",
      itemCounts: null,
      transportCount: -5
    }),
    "|0|0|0|0|0"
  );

  const baseLayout = rules.resolveTextareaAutoGrowState({
    style: {
      fontSize: "14px",
      lineHeight: "",
      paddingTop: "2px",
      paddingBottom: "2px",
      borderTopWidth: "1px",
      borderBottomWidth: "1px"
    },
    rows: 2,
    minRows: 2,
    maxRows: 5,
    scrollHeight: 40
  });
  assert.equal(baseLayout.lineHeight, 19);
  assert.equal(baseLayout.minHeight, 44);
  assert.equal(baseLayout.maxHeight, 101);
  assert.equal(baseLayout.nextHeight, 44);
  assert.equal(baseLayout.overflowY, "hidden");

  const cappedLayout = rules.resolveTextareaAutoGrowState({
    style: {
      fontSize: "14px",
      lineHeight: "20px",
      paddingTop: "2px",
      paddingBottom: "2px",
      borderTopWidth: "1px",
      borderBottomWidth: "1px"
    },
    rows: 2,
    minRows: 2,
    maxRows: 4,
    scrollHeight: 400
  });
  assert.equal(cappedLayout.maxHeight, 86);
  assert.equal(cappedLayout.nextHeight, 86);
  assert.equal(cappedLayout.overflowY, "auto");

  assert.equal(
    rules.resolveSheetWindowTargetHeight({
      configuredMinHeight: 500,
      formNaturalHeight: 420,
      headerHeight: 40
    }),
    500
  );
  assert.equal(
    rules.resolveSheetWindowTargetHeight({
      configuredMinHeight: 300,
      formNaturalHeight: 10,
      headerHeight: 10
    }),
    420
  );
  assert.equal(
    rules.resolveSheetWindowTargetHeight({
      configuredMinHeight: Number.NaN,
      formNaturalHeight: 100,
      headerHeight: 20
    }),
    820
  );

  assert.deepEqual(
    rules.resolveSheetWindowPosition({
      requestedPosition: { width: 1600, height: 100, left: 2000, top: -20 },
      currentPosition: { width: 800, height: 600 },
      defaultOptions: { width: 1195, height: 670 },
      viewportWidth: 1280,
      viewportHeight: 720
    }),
    { width: 1256, height: 420, left: 12, top: 12 }
  );
  assert.deepEqual(
    rules.resolveSheetWindowPosition({
      requestedPosition: {},
      currentPosition: { width: 900, height: 500, left: 40, top: 50 },
      defaultOptions: { width: 1195, height: 670 },
      viewportWidth: 1440,
      viewportHeight: 900
    }),
    { width: 900, height: 500, left: 40, top: 50 }
  );

  assert.equal(rules.resolveResponsiveLayoutMode({ width: 900, height: 900, activeTab: "carac" }), "narrow");
  assert.equal(rules.resolveResponsiveLayoutMode({ width: 1200, height: 900, activeTab: "carac" }), "compact");
  assert.equal(rules.resolveResponsiveLayoutMode({ width: 1300, height: 640, activeTab: "carac" }), "compact");
  assert.equal(rules.resolveResponsiveLayoutMode({ width: 1300, height: 900, activeTab: " equipement " }), "compact");
  assert.equal(rules.resolveResponsiveLayoutMode({ width: 1500, height: 900, activeTab: "pouvoirs" }), "wide");

  // The states line (with its reset button) lives in the always-visible top shared by both sheets.
  const topPartial = readFileSync(new URL("../../templates/partials/actor-top.html", import.meta.url), "utf8");
  assert.equal((topPartial.match(/state-modifiers-reset/g) || []).length, 1);
  assert.equal(topPartial.includes("BLOODMAN.StateBar.ResetManualModifiers"), true);
  assert.equal(topPartial.includes('type="button" class="state-ankh state-modifiers-reset"'), true);

  for (const templateName of ["actor-joueur.html", "actor-non-joueur.html"]) {
    const template = readFileSync(new URL(`../../templates/${templateName}`, import.meta.url), "utf8");
    assert.equal(template.includes("state-modifiers-reset"), false);
    assert.equal(template.includes('{{> "systems/bloodman/templates/partials/actor-equipment.html"}}'), true);
  }

  // The equipment tab is shared by both sheets.
  const equipment = readFileSync(new URL("../../templates/partials/actor-equipment.html", import.meta.url), "utf8");
  assert.equal(equipment.includes("{{#if this.equiperAvecEnabled}}"), false);
  assert.equal(equipment.includes("{{#if this.equiperAvecVisible}}"), true);
  assert.equal(equipment.includes("equip-title equip-title-row equip-title-weapons"), true);
  assert.equal(equipment.includes('{{localize "BLOODMAN.Common.Attack"}}'), true);
  assert.equal(equipment.includes('{{localize "BLOODMAN.Common.SimpleAttack"}}'), false);
  assert.equal(equipment.indexOf('class="weapon-simple-attack"') < equipment.indexOf('name="system.equipment.armes"'), true);
  assert.equal(equipment.includes("equip-title equip-title-row equip-title-ammo"), true);
  assert.equal(equipment.includes('class="ammo-controls-row"'), false);
  assert.equal(equipment.indexOf('class="ammo-line-toolbar') < equipment.indexOf('class="ammo-lines'), true);
  assert.equal((equipment.match(/class="weapon-simple-attack"/g) || []).length, 1);
  assert.equal((equipment.match(/ammo-line-add/g) || []).length, 1);
  assert.equal((equipment.match(/ammo-line-remove/g) || []).length, 1);
  assert.equal((equipment.match(/ammo-line-select/g) || []).length, 1);
  // Currencies and transports sit in the left column, under the protections, before the bag.
  const bagIndex = equipment.indexOf("bm-equipment-bag");
  assert.equal(equipment.indexOf('name="system.equipment.monnaies"') < bagIndex, true);
  assert.equal(equipment.indexOf("data-transport-drop") < bagIndex, true);
  assert.equal(equipment.indexOf('name="system.equipment.protections"') < equipment.indexOf('name="system.equipment.monnaies"'), true);
}

run()
  .then(() => {
    console.log("actor-sheet-layout.test.mjs: OK");
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

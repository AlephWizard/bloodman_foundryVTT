import assert from "node:assert/strict";
import {
  createTokenNameController,
  planDuplicatedActorPrototypeName,
  planLegacyDuplicatedActorNameRepair,
  planNpcActorNameConsistency,
  planPlacedTokenNamePropagation,
  planPreUpdateActorNamePropagation
} from "../../src/rules/token-names.mjs";

function getProperty(source, path) {
  return String(path || "").split(".").reduce((cursor, key) => cursor?.[key], source);
}

async function run() {
  assert.deepEqual(planPreUpdateActorNamePropagation({
    actorName: "Ancien nom",
    prototypeTokenName: "Ancien nom",
    changes: { name: "Nouveau nom" }
  }), {
    kind: "rename",
    previousActorName: "Ancien nom",
    previousPrototypeName: "Ancien nom",
    nextActorName: "Nouveau nom",
    hasExplicitPrototypeName: false,
    propagateInheritedName: true,
    prototypeTokenNameUpdate: "Nouveau nom"
  });

  const customPrototypePlan = planPreUpdateActorNamePropagation({
    actorName: "Ancien nom",
    prototypeTokenName: "Chef masqué",
    changes: { name: "Nouveau nom" }
  });
  assert.equal(customPrototypePlan.propagateInheritedName, false);
  assert.equal(customPrototypePlan.prototypeTokenNameUpdate, null);

  const explicitPrototypePlan = planPreUpdateActorNamePropagation({
    actorName: "Ancien nom",
    prototypeTokenName: "Ancien nom",
    changes: { name: "Nouveau nom", "prototypeToken.name": "Alias explicite" }
  });
  assert.equal(explicitPrototypePlan.hasExplicitPrototypeName, true);
  assert.equal(explicitPrototypePlan.propagateInheritedName, false);

  const strictNpcRenamePlan = planPreUpdateActorNamePropagation({
    actorName: "Ancien nom",
    prototypeTokenName: "CORPO MILITAIRE",
    changes: { name: "MEI TOGOSHI", "prototypeToken.name": "Autre alias" },
    forcePrototypeMatch: true
  });
  assert.equal(strictNpcRenamePlan.propagateInheritedName, true);
  assert.equal(strictNpcRenamePlan.prototypeTokenNameUpdate, "MEI TOGOSHI");

  assert.deepEqual(planPlacedTokenNamePropagation({
    tokenName: "Ancien nom",
    actorLink: true,
    previousActorName: "Ancien nom",
    nextActorName: "Nouveau nom",
    propagateInheritedName: true
  }), { name: "Nouveau nom" });

  assert.deepEqual(planPlacedTokenNamePropagation({
    tokenName: "Ancien nom",
    actorLink: false,
    deltaName: "Ancien nom",
    previousActorName: "Ancien nom",
    nextActorName: "Nouveau nom",
    propagateInheritedName: true
  }), { name: "Nouveau nom", "delta.name": "Nouveau nom" });

  assert.deepEqual(planPlacedTokenNamePropagation({
    tokenName: "Surnom personnalisé",
    actorLink: false,
    deltaName: "Surnom personnalisé",
    previousActorName: "Ancien nom",
    nextActorName: "Nouveau nom",
    propagateInheritedName: true
  }), {});

  assert.deepEqual(planPlacedTokenNamePropagation({
    tokenName: "CORPO MILITAIRE",
    actorLink: false,
    deltaName: "CORPO MILITAIRE",
    nextActorName: "MEI TOGOSHI",
    forceMatch: true
  }), { name: "MEI TOGOSHI", "delta.name": "MEI TOGOSHI" });

  assert.deepEqual(planNpcActorNameConsistency({
    actorType: "personnage-non-joueur",
    actorName: "MEI TOGOSHI",
    prototypeTokenName: "CORPO MILITAIRE"
  }), {
    kind: "repair",
    previousPrototypeName: "CORPO MILITAIRE",
    nextActorName: "MEI TOGOSHI",
    updates: { "prototypeToken.name": "MEI TOGOSHI" }
  });
  assert.deepEqual(planNpcActorNameConsistency({
    actorType: "personnage",
    actorName: "Heros",
    prototypeTokenName: "Alias"
  }), { kind: "none" });

  assert.deepEqual(planDuplicatedActorPrototypeName({
    actorName: "Copie de Garde",
    prototypeTokenName: "Garde",
    addSource: true
  }), { "prototypeToken.name": "Copie de Garde" });
  assert.deepEqual(planDuplicatedActorPrototypeName({
    actorName: "Garde",
    prototypeTokenName: "Alias du token"
  }), {});

  assert.deepEqual(planLegacyDuplicatedActorNameRepair({
    actorName: "Anabelle Cardone",
    prototypeTokenName: "INCONNUS, PASSANT",
    duplicateSource: "Actor.source-id",
    sourceActorName: "INCONNUS, PASSANT",
    sourcePrototypeTokenName: "INCONNUS, PASSANT"
  }), {
    kind: "repair",
    previousPrototypeName: "INCONNUS, PASSANT",
    nextActorName: "Anabelle Cardone",
    updates: { "prototypeToken.name": "Anabelle Cardone" }
  });
  assert.deepEqual(planLegacyDuplicatedActorNameRepair({
    actorName: "Anabelle Cardone",
    prototypeTokenName: "Alias volontaire",
    duplicateSource: "Actor.source-id",
    sourceActorName: "INCONNUS, PASSANT",
    sourcePrototypeTokenName: "INCONNUS, PASSANT"
  }), { kind: "none" });

  const linkedToken = {
    name: "Ancien nom",
    actorLink: true,
    updates: [],
    async update(data, options) {
      this.updates.push({ data, options });
    }
  };
  const unlinkedToken = {
    name: "Ancien nom",
    actorLink: false,
    delta: { name: "Ancien nom" },
    updates: [],
    async update(data, options) {
      this.updates.push({ data, options });
    }
  };
  const customToken = {
    name: "Chef masqué",
    actorLink: false,
    delta: { name: "Chef masqué" },
    updates: [],
    async update(data, options) {
      this.updates.push({ data, options });
    }
  };
  const controller = createTokenNameController({
    getGame: () => ({ user: { isGM: true } }),
    getTokenDocumentsForActor: () => [linkedToken, unlinkedToken, customToken],
    getProperty,
    isCharacterLikeActorType: type => type === "personnage" || type === "personnage-non-joueur"
  });
  const updatedCount = await controller.syncSceneTokenNamesFromActorName({
    name: "Nouveau nom",
    type: "personnage-non-joueur"
  }, {
    previousActorName: "Ancien nom",
    nextActorName: "Nouveau nom",
    propagateInheritedName: true
  });
  assert.equal(updatedCount, 3);
  assert.deepEqual(linkedToken.updates, [{
    data: { name: "Nouveau nom" },
    options: { bloodmanActorNameSync: true }
  }]);
  assert.deepEqual(unlinkedToken.updates, [{
    data: { name: "Nouveau nom", "delta.name": "Nouveau nom" },
    options: { bloodmanActorNameSync: true }
  }]);
  assert.deepEqual(customToken.updates, [{
    data: { name: "Nouveau nom", "delta.name": "Nouveau nom" },
    options: { bloodmanActorNameSync: true }
  }]);
}

run()
  .then(() => console.log("token-names.test.mjs: OK"))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });

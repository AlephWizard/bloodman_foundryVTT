import assert from "node:assert/strict";
import {
  getActivePrivilegedOperatorIds,
  invalidatePrivilegedUsersCache,
  isCurrentUserPrimaryPrivilegedOperator
} from "../../src/core/privileged-users.mjs";

// The primary GM runs the automations and receives the questions (search, trade). With the GM and
// an assistant connected together, it must be the GM, as Foundry's game.users.activeGM (audit E1).
function withUsers(users, currentId, callback) {
  const previousGame = globalThis.game;
  const previousConst = globalThis.CONST;
  globalThis.CONST = { USER_ROLES: { PLAYER: 1, TRUSTED: 2, ASSISTANT: 3, GAMEMASTER: 4 } };
  globalThis.game = { users, user: users.find(user => user.id === currentId) };
  invalidatePrivilegedUsersCache();
  try {
    return callback();
  } finally {
    globalThis.game = previousGame;
    globalThis.CONST = previousConst;
    invalidatePrivilegedUsersCache();
  }
}

const gm = { id: "zzzGameMaster", role: 4, isGM: true, active: true };
const assistant = { id: "aaaAssistant", role: 3, isGM: true, active: true };
const player = { id: "000Player", role: 1, isGM: false, active: true };

withUsers([assistant, player, gm], gm.id, () => {
  assert.deepEqual(getActivePrivilegedOperatorIds(), [gm.id, assistant.id]);
  assert.equal(isCurrentUserPrimaryPrivilegedOperator(), true, "the GM comes before the assistant");
});

withUsers([assistant, player, gm], assistant.id, () => {
  assert.equal(isCurrentUserPrimaryPrivilegedOperator(), false);
});

withUsers([assistant, player, { ...gm, active: false }], assistant.id, () => {
  assert.equal(isCurrentUserPrimaryPrivilegedOperator(), true, "without the GM, the assistant takes over");
});

// Two GMs: the smallest id by code point, as Foundry's String#compare ("B" before "a").
withUsers([
  { id: "aGm", role: 4, isGM: true, active: true },
  { id: "BGm", role: 4, isGM: true, active: true }
], "BGm", () => {
  assert.equal(isCurrentUserPrimaryPrivilegedOperator(), true);
});

console.log("privileged-users.test.mjs: OK");

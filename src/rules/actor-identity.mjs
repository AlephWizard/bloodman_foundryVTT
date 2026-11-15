// Unlinked token actors share their model's id, but have independent inventories.
export function getActorIdentity(actor) {
  if (!actor) return "";
  if (actor.uuid) return String(actor.uuid);
  const id = String(actor.id || "");
  const tokenUuid = actor.token?.uuid || actor.parent?.documentName === "Token" && actor.parent.uuid;
  if (tokenUuid && actor.token?.actorLink !== true) return `${tokenUuid}.Actor.${id}`;
  return id ? `Actor.${id}` : "";
}

export function isSameActor(left, right) {
  const identity = getActorIdentity(left);
  return Boolean(identity && identity === getActorIdentity(right));
}

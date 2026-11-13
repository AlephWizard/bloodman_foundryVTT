export function setDotPath(object, path, value) {
  const keys = path.split(".");
  const leaf = keys.pop();
  let cursor = object;
  for (const key of keys) cursor = cursor[key] ||= {};
  cursor[leaf] = structuredClone(value);
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function attachUpdates(document) {
  document.flags = {};
  document.updates = [];
  document.update = async function (data, options = {}) {
    await this.beforeUpdate?.(data, options);
    for (const [path, value] of Object.entries(data)) setDotPath(this, path, value);
    if (Object.hasOwn(data, "delta.system.resources.pv.current") && this.actor) {
      this.actor.system.resources.pv.current = data["delta.system.resources.pv.current"];
    }
    this.updates.push({ data: structuredClone(data), options: { ...options } });
    return this;
  };
  return document;
}

export function createDamageActor({ id = "target", hp = 14, max = 20, pa = 0 } = {}) {
  return attachUpdates({
    id, uuid: `Actor.${id}`, name: `Actor ${id}`, type: "personnage", pa,
    system: { resources: { pv: { current: hp, max } } }
  });
}

export function createDamageToken({ id = "token", actor = createDamageActor(), linked = false, hp } = {}) {
  const uuid = `Scene.scene.Token.${id}`;
  const tokenActor = linked ? actor : createDamageActor({
    id: actor.id, hp: hp ?? actor.system.resources.pv.current,
    max: actor.system.resources.pv.max, pa: actor.pa
  });
  if (!linked) tokenActor.uuid = `${uuid}.Actor.${actor.id}`;
  return attachUpdates({
    id, uuid, actorId: actor.id, name: `Token ${id}`, actorLink: linked,
    actor: tokenActor,
    delta: { system: { resources: { pv: { current: hp ?? actor.system.resources.pv.current } } } }
  });
}

export function hpOf(document) {
  return document.actorLink === false
    ? document.delta.system.resources.pv.current
    : document.system.resources.pv.current;
}

export function damageTarget(token) {
  return {
    tokenId: token.id, tokenUuid: token.uuid, actorId: token.actorId,
    targetActorLink: token.actorLink, targetName: token.name
  };
}

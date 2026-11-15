// Socket, chat fallback and local GM controls share the same read/write queue.
let pending = Promise.resolve();

export function applyChaosDelta({ getValue, setValue }, delta) {
  const operation = pending.catch(() => {}).then(() => setValue(getValue() + delta));
  pending = operation;
  return operation;
}

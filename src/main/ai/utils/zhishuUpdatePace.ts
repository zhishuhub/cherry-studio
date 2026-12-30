const lastUpdates = new WeakMap<object, number>()

/**
 * Some updates send the window a whole reply again and can come many times a second: the step a sub-agent is on, the
 * output of a command that goes on after its reply. The copies the window has not read yet pile up until it runs out
 * of memory, so an update of `owner` is left out while its last one is less than `intervalMs` ago. Ask only about
 * updates that a later one repeats, never about the last of its kind.
 */
export function isUpdateTooSoon(owner: object, intervalMs: number): boolean {
  const now = performance.now()
  const last = lastUpdates.get(owner)
  if (last !== undefined && now - last < intervalMs) return true
  lastUpdates.set(owner, now)
  return false
}

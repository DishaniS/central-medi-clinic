// In-memory signals only: no inventory, counts, identity or credentials are cached.
const mutations = new Set<() => void>()
const refreshes = new Set<(required: boolean) => void>()
function subscribe(listeners: Set<() => void>, listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function onInventoryMutation(listener: () => void) {
  return subscribe(mutations, listener)
}
export function notifyInventoryMutation() {
  mutations.forEach((listener) => listener())
}
export function onInventoryRefresh(listener: (required: boolean) => void) {
  refreshes.add(listener)
  return () => {
    refreshes.delete(listener)
  }
}
export function refreshInventory(required = false) {
  refreshes.forEach((listener) => listener(required))
}

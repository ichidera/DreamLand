/** Stable far-to-near ordering for drawing (ties keep their original order). */
export function sortFarToNear<T>(items: readonly T[], getDepth: (item: T) => number): T[] {
  return items
    .map((item, index) => ({ item, index, depth: getDepth(item) }))
    .sort((a, b) => b.depth - a.depth || a.index - b.index)
    .map((entry) => entry.item);
}

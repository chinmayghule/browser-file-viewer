// Tree helpers shared by the store (selection ranges) and the tree renderer.

import type { Entry } from './api'

export type TreeRow = { entry: Entry; depth: number }

/**
 * Depth-first rows in display order: a directory's children follow it when it
 * is expanded. Selection ranges walk exactly this order.
 */
export function flattenTree(
  entries: Record<string, Entry[]>,
  expanded: Record<string, boolean>,
): TreeRow[] {
  const rows: TreeRow[] = []
  const walk = (path: string, depth: number) => {
    for (const entry of entries[path] ?? []) {
      rows.push({ entry, depth })
      if (entry.dir && expanded[entry.path]) walk(entry.path, depth + 1)
    }
  }
  walk('', 0)
  return rows
}

/** Drops nested paths: deleting a folder already deletes what is inside it. */
export function topLevelPaths(paths: string[]): string[] {
  const unique = [...new Set(paths.filter(Boolean))].sort()
  return unique.filter((p) => !unique.some((other) => other !== p && p.startsWith(`${other}/`)))
}

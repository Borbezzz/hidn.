import { hierarchy, treemap, treemapSquarify } from 'd3-hierarchy'
import type { Expense, ExpenseKind } from '../../lib/contracts.ts'

export type SlabPose = {
  x: number
  y: number
  z: number
  width: number
  height: number
  depth: number
}

export type SceneLayer = {
  expense: Expense
  rank: number
  stack: SlabPose
  tile: SlabPose | null
}

const categoryRank: Record<ExpenseKind, number> = {
  item: 0,
  tax: 1,
  delivery: 2,
  fee: 3,
  rounding: 4,
  discount: 5,
  add_on: 6,
}

const tileHeight = 0.026

type TreemapDatum = { id: string; amountMinor: number; children?: TreemapDatum[] }

export function getSceneLayout(expenses: readonly Expense[], removeIds: readonly string[], proportional = false): SceneLayer[] {
  const ordered = expenses.filter(({ amountMinor }) => amountMinor > 0).sort((a, b) => {
    const byCategory = categoryRank[a.kind] - categoryRank[b.kind]
    if (byCategory) return byCategory
    if (a.id === b.id) return 0
    return a.id < b.id ? -1 : 1
  })

  const removed = new Set(removeIds)
  const retained = ordered.filter(({ id }) => !removed.has(id))
  const tiles = new Map<string, SlabPose>()

  if (retained.length) {
    const root = hierarchy<TreemapDatum>({ id: '', amountMinor: 0, children: retained })
      .sum(({ amountMinor }) => amountMinor)
      .sort((a, b) => b.data.amountMinor - a.data.amountMinor)

    for (const { data, x0, x1, y0, y1 } of treemap<TreemapDatum>().tile(treemapSquarify)(root).leaves()) {
      tiles.set(data.id, {
        x: (x0 + x1) / 2 - 0.5,
        y: tileHeight / 2,
        z: (y0 + y1) / 2 - 0.5,
        width: x1 - x0,
        height: tileHeight,
        depth: y1 - y0,
      })
    }
  }

  const total = retained.reduce((sum, expense) => sum + expense.amountMinor, 0)
  let bottom = 0.06
  return ordered.map((expense, rank) => {
    const height = proportional && total ? expense.amountMinor / total * 1.2 : 0.07
    const y = proportional ? bottom + height / 2 : 0.14 + rank * 0.18
    if (proportional && !removed.has(expense.id)) bottom += height
    return {
      expense, rank, stack: { x: 0, y, z: 0, width: 1, height, depth: 1 },
      tile: tiles.get(expense.id) ?? null,
    }
  })
}

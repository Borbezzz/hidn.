import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Expense } from '../../lib/contracts.ts'
import { checkoutFixtures } from '../../lib/fixtures.ts'
import { getSceneLayout } from './scene-layout.ts'

const baseline = checkoutFixtures.ready.session.baseline
assert.ok(baseline)
const { lines } = baseline

test('keeps deterministic slab order and receives tiles in the original footprint', () => {
  const layers = getSceneLayout(lines, ['cover'])
  assert.deepEqual(getSceneLayout([...lines].reverse(), ['cover']), layers)
  assert.deepEqual(layers.map(({ expense }) => expense.id), ['item-headphones', 'tax', 'delivery', 'cover'])

  let area = 0
  for (const { expense, rank, stack, tile } of layers) {
    assert.equal(stack.y, 0.14 + rank * 0.18)
    if (expense.id === 'cover') {
      assert.equal(tile, null)
      continue
    }

    assert.ok(tile)
    assert.equal(tile.y - tile.height / 2, 0)
    assert.ok(Math.abs(tile.x) + tile.width / 2 <= 0.5 + 1e-12)
    assert.ok(Math.abs(tile.z) + tile.depth / 2 <= 0.5 + 1e-12)
    const actualArea = tile.width * tile.depth
    assert.ok(Math.abs(actualArea - expense.amountMinor / 12800) < 1e-12)
    area += actualArea
  }
  assert.ok(Math.abs(area - 1) < 1e-12)
})

test('keeps an empty receiving square for nonpositive lines or a fully removed plan', () => {
  const noCharge: Expense = {
    id: 'delivery', label: 'Delivery', kind: 'delivery', amountMinor: 0, removable: false, evidenceIds: [],
  }
  const discount: Expense = { ...noCharge, id: 'promo', label: 'Promo', kind: 'discount', amountMinor: -300 }
  assert.deepEqual(getSceneLayout([noCharge, discount], []), [])

  const optional = lines.filter(({ removable }) => removable)
  assert.equal(optional.length, 1)
  const removed = getSceneLayout([...optional, noCharge, discount], ['cover'])
  assert.equal(removed.length, 1)
  assert.equal(removed[0]?.tile, null)
  assert.deepEqual(getSceneLayout(optional, [])[0]?.tile, {
    x: 0, y: 0.013, z: 0, width: 1, height: 0.026, depth: 1,
  })
})

test('flight breakdown tiles start at a proportional, contiguous stack', () => {
  const retained = getSceneLayout(lines, ['cover'], true).filter(({ tile }) => tile)
  const bottom = ({ y, height }: { y: number; height: number }) => y - height / 2
  for (const [index, { expense, stack }] of retained.entries()) {
    assert.ok(Math.abs(stack.height / 1.2 - expense.amountMinor / 12_800) < 1e-12)
    if (index > 0) {
      const previous = retained[index - 1].stack
      assert.ok(Math.abs(bottom(stack) - previous.y - previous.height / 2) < 1e-12)
    }
  }
})

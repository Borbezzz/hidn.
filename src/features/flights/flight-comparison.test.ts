import assert from 'node:assert/strict'
import test from 'node:test'
import { flightLayerKey, flightTotal, rankFlightOptions, toggleComparedFare } from './flight-comparison.ts'
import { flightOptions, sampleFlightOptions } from './flight-fixtures.test-data.ts'
import { flightStackFrame, flightStackScale, layoutFlightStack } from './flight-stack.ts'

test('compares equivalent layers and keeps checked baggage distinct', () => {
  const bag = flightOptions[0].expenses[2]
  assert.equal(flightLayerKey(bag), flightLayerKey({ ...bag, id: 'another-id', label: 'Carry-on luggage' }))
  assert.notEqual(flightLayerKey(bag), flightLayerKey({ ...bag, id: 'another-id', label: 'Checked baggage' }))
  assert.equal(flightLayerKey(flightOptions[1].expenses[0]), 'item')
})

test('deducts only removed charges from the selected fare', () => {
  assert.equal(flightTotal(flightOptions[0].expenses), 12900)
  assert.equal(flightTotal(flightOptions[0].expenses, ['bag']), 10100)
  assert.equal(flightTotal(flightOptions[1].expenses), 12000)
})

test('ranks projected fare totals within each currency', () => {
  const ranked = rankFlightOptions([
    ...flightOptions,
    { ...flightOptions[0], id: 'dollars', currency: 'USD' },
  ], { aster: ['bag'] })
  assert.deepEqual(ranked.map(({ option, total }) => [option.id, total]),
    [['aster', 10100], ['daylight', 12000], ['northline', 12600], ['dollars', 12900]])
})

test('checks and unchecks fares without displacing a checked fare at the limit', () => {
  const checked = ['aster', 'daylight', 'northline']
  assert.deepEqual(toggleComparedFare([], 'aster'), ['aster'])
  assert.deepEqual(toggleComparedFare(checked, 'dollars'), checked)
  const remaining = toggleComparedFare(checked, 'daylight')
  assert.deepEqual(remaining, ['aster', 'northline'])
  assert.deepEqual(toggleComparedFare(remaining, 'dollars'), ['aster', 'northline', 'dollars'])
})

test('both legs keep the cabin bag and two suitcases after removing the extras', () => {
  const remove = ['insurance', 'bike', 'seat']
  const totals = sampleFlightOptions.map((leg) => leg.map(({ expenses }) => {
    const kept = expenses.filter(({ id }) => !remove.includes(id))
    assert.deepEqual(kept.map(({ id }) => id), ['fare', 'taxes', 'bag', 'checked-bags'])
    assert.deepEqual(kept.slice(2).map(flightLayerKey), ['cabin-bag', 'checked-bag'])
    assert.ok(remove.every((id) => expenses.some((expense) => expense.id === id && expense.removable)))
    return [flightTotal(expenses), flightTotal(expenses, remove)]
  }))
  assert.deepEqual(totals, [
    [[75000, 60700], [68900, 60300], [70100, 58700]],
    [[86300, 70400], [79900, 70000], [81000, 67900]],
  ])
})

test('fare stacks share a price scale and reserve separate slots for thin charges', () => {
  const [aster, daylight] = sampleFlightOptions[0]
  const frame = flightStackFrame(aster.expenses.length)
  const scale = flightStackScale(sampleFlightOptions[0], aster)
  const first = layoutFlightStack(aster.expenses, scale, frame)
  const second = layoutFlightStack(daylight.expenses, scale, frame)
  assert.ok(Math.abs(first.height / second.height - flightTotal(aster.expenses) / flightTotal(daylight.expenses)) < 1e-9)
  const removed = layoutFlightStack(aster.expenses, scale, frame, ['seat'])
  assert.ok(Math.abs(first.height - removed.height - first.layers.find(({ expense }) => expense.id === 'seat')!.height) < 1e-9)
  const callouts = first.layers.flatMap(({ callout }) => callout ? [callout] : [])
  assert.ok(callouts.length > 1)
  assert.ok(callouts.every(({ position, side }, index) => position >= 22 && position <= frame - 22
    && side === (index % 2 ? 'left' : 'right')
    && (index < 2 || position - callouts[index - 2].position >= 44)))
  assert.deepEqual(
    removed.layers.map(({ expense, callout }) => [expense.id, callout?.side]),
    first.layers.filter(({ expense }) => expense.id !== 'seat').map(({ expense, callout }) => [expense.id, callout?.side]),
  )
})

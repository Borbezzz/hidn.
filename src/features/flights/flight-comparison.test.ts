import assert from 'node:assert/strict'
import test from 'node:test'
import { flightLayerKey, flightTotal } from './flight-comparison.ts'
import { flightOptions, sampleFlightOptions } from './flight-data.ts'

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

test('both demo legs keep the cabin bag and two suitcases after removing the extras', () => {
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

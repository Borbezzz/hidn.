import assert from 'node:assert/strict'
import test from 'node:test'
import { flightLayerKey, flightTotal } from './flight-comparison.ts'
import { flightOptions } from './flight-data.ts'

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

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFlightRequest } from './flight-request.ts'

const today = '2026-11-28'

test('reads a one-way route and the explicitly requested options', () => {
  const result = readFlightRequest(
    'One-way from New York to São Paulo on 2026-12-02 for two adults, premium economy, checked bag and window seat',
    today,
  )
  assert.deepEqual(result, {
    origin: 'New York',
    destination: 'São Paulo',
    departure: '2026-12-02',
    returnDate: '',
    trip: 'one-way',
    fareClass: 'Premium economy',
    travellers: 2,
    seat: 'Window',
    baggage: 'Checked bag',
  })

  const shorthand = readFlightRequest('One-way London to Amsterdam, 2026-12-04, 4 passengers', today)
  assert.deepEqual([shorthand.origin, shorthand.trip, shorthand.travellers], ['London', 'one-way', 4])
})

test('reads a date range and carries an unspecified return year forward', () => {
  const weekend = readFlightRequest('London → Lisbon 12–16 December, cabin bag', today)
  assert.deepEqual([weekend.origin, weekend.destination, weekend.departure, weekend.returnDate, weekend.baggage],
    ['London', 'Lisbon', '2026-12-12', '2026-12-16', 'Cabin bag'])

  const acrossYears = readFlightRequest('From Manchester to Dublin, 28 December to 3 January', today)
  assert.equal(acrossYears.returnDate, '2027-01-03')
})

test('keeps missing and invalid dates open for editing', () => {
  const invalid = readFlightRequest('Bristol to Málaga, 2027-02-30', today)
  assert.equal(invalid.departure, '')
  assert.equal(invalid.returnDate, '')

  const incomplete = readFlightRequest('Find a flight next week', today)
  assert.equal(incomplete.destination, '')
  assert.equal(incomplete.departure, '')
})

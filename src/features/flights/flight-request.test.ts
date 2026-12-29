import assert from 'node:assert/strict'
import test from 'node:test'
import { flightRequestErrors, isGoogleFlightsUrl, matchesFlightDeparture, publicFlightUrl, readFlightItinerary, readFlightRequest } from './flight-request.ts'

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

test('reads stopover preferences and lets a pasted result supply its own trip details', () => {
  const result = readFlightRequest('London to Lisbon, 4–7 December, return with a cabin bag, up to one stop, layovers under 3h, £20/hour', today)
  assert.equal(result.maxStops, '1')
  assert.equal(result.maxLayoverHours, 3)
  assert.equal(result.timeValuePerHour, 20)
  assert.deepEqual(flightRequestErrors(result, today), {})

  const link = 'https://www.google.com/travel/flights/s/demo'
  const linkOnly = readFlightRequest(link, today)
  assert.equal(linkOnly.flightUrl, link)
  assert.deepEqual(flightRequestErrors(linkOnly, today), {})
  assert.equal(isGoogleFlightsUrl('https://www.google.com.example.org/travel/flights'), false)

  const short = readFlightRequest('London to Amsterdam nonstop, one-way on 4 December', today)
  assert.equal(short.destination, 'Amsterdam')
  assert.equal(short.maxStops, '0')
  assert.deepEqual(flightRequestErrors(short, today), {})
})

test('reads a multi-city trip, a week-long stay, and flexibility from the prompt', () => {
  const legs = readFlightItinerary('London to San Francisco on 8 February 2027 ±2 days, stay there for a week, then to Sydney with a window seat', today)
  assert.deepEqual(legs.map(({ origin, destination, departure, trip, flexDays, seat }) => (
    [origin, destination, departure, trip, flexDays, seat]
  )), [
    ['London', 'San Francisco', '2027-02-08', 'one-way', 2, 'Window'],
    ['San Francisco', 'Sydney', '2027-02-15', 'one-way', undefined, 'Window'],
  ])
  assert.deepEqual(readFlightItinerary('London → San Francisco → Sydney', today).map((leg) => leg.destination), ['San Francisco', 'Sydney'])
})

test('uses public non-Google flight links and reads dates embedded in results URLs', () => {
  const url = 'https://www.kayak.co.uk/flights/LHR-SFO/2027-02-08'
  const { flightUrl, origin, destination, departure, trip } = readFlightRequest(url, today)
  assert.deepEqual([flightUrl, origin, destination, departure, trip], [url, 'LHR', 'SFO', '2027-02-08', 'one-way'])
  assert.equal(publicFlightUrl('https://192.168.1.2/flights'), undefined)
  assert.equal(publicFlightUrl('https://someone:password@www.kayak.com/flights'), undefined)
})


test('keeps the requested extras on every leg and ignores declined insurance', () => {
  const legs = readFlightItinerary('London to San Francisco on 8 February 2027, stay there for a week, then to Sydney with two large checked suitcases, a cabin bag, a bicycle and no travel insurance', today)
  assert.equal(legs.length, 2)
  for (const leg of legs) {
    assert.equal(leg.baggage, 'Cabin bag')
    assert.deepEqual(leg.extras, { checkedBags: 2, bike: true, insurance: false })
  }
})

test('reads distinct departure times for itinerary legs and a requested stroller', () => {
  const legs = readFlightItinerary(
    'London to San Francisco on 8 Feb 2027 in the morning, then San Francisco to Sydney on 15 Feb 2027 in the evening with a baby stroller',
    today,
  )
  assert.deepEqual(legs.map((leg) => leg.departurePeriod), ['Morning', 'Evening'])
  assert.ok(legs.every((leg) => leg.extras?.stroller))
  assert.equal(readFlightRequest('London to Paris without a baby stroller', today).extras?.stroller, undefined)
})

test('departure periods meet at six-hour boundaries in airport local time', () => {
  assert.ok(matchesFlightDeparture('00:00', 'Overnight'))
  assert.ok(matchesFlightDeparture('06:00', 'Morning'))
  assert.ok(matchesFlightDeparture('11:59', 'Morning'))
  assert.equal(matchesFlightDeparture('12:00', 'Morning'), false)
  assert.ok(matchesFlightDeparture('12:00', 'Afternoon'))
  assert.ok(matchesFlightDeparture('18:00', 'Evening'))
  assert.ok(matchesFlightDeparture('02:45', undefined))
})

test('supports explicit month-first dates and stays of different lengths', () => {
  const trip = readFlightRequest('Madrid to Rome March 4–9, 2027 for 2 adults', today)
  assert.deepEqual([trip.destination, trip.departure, trip.returnDate], ['Rome', '2027-03-04', '2027-03-09'])
  const legs = readFlightItinerary('Paris to Berlin on March 4, 2027, staying there for 3 nights, then to Rome, then to Lisbon two weeks later', today)
  assert.deepEqual(legs.map(({ destination, departure }) => [destination, departure]), [
    ['Berlin', '2027-03-04'], ['Rome', '2027-03-07'], ['Lisbon', '2027-03-21'],
  ])
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { flightOptions, sampleFlightItinerary } from './flight-data.ts'
import { collectMapRoutes, flightArc, projectPoint } from './flight-route-map.ts'

const [outbound, onward] = sampleFlightItinerary.requests

test('the Pacific route wraps at the map edges instead of crossing the whole map', () => {
  const path = flightArc([-122.375, 37.619], [151.177, -33.946])
  assert.equal(path.split('M').length, 3)
  assert.match(path, /L20\.0 [\d.]+M980\.0 /)
  assert.doesNotMatch(path, /NaN|Infinity/)
  assert.deepEqual(projectPoint([0, 0]), [500, 230])
})

test('identical routes group their fares while keeping each requested leg', () => {
  const routes = collectMapRoutes([
    { request: outbound, options: flightOptions },
    { request: onward, options: flightOptions.slice(0, 1) },
  ])
  assert.equal(routes.length, 2)
  assert.equal(routes[0].origin.label, 'London')
  assert.deepEqual(routes[0].faresByLeg, { 0: flightOptions.map(({ id }) => id) })
  assert.equal(routes[1].destination.label, 'Sydney')
  assert.deepEqual(routes[1].faresByLeg, { 1: [flightOptions[0].id] })
})

test('uses the actual outbound and return airports when the fare supplies both', () => {
  const option = {
    ...flightOptions[0],
    routeLegs: [
      { origin: 'London Heathrow (LHR)', destination: 'SFO', stops: 1 },
      { origin: 'SFO', destination: 'LGW', stops: 0 },
    ],
  }
  const routes = collectMapRoutes([{ request: outbound, options: [option] }])
  assert.deepEqual(routes.map(({ origin, destination }) => [origin.label, destination.label]), [
    ['LHR', 'SFO'], ['SFO', 'LGW'],
  ])
  assert.ok(routes.every(({ path }) => path))
  assert.equal(routes[0].hasUnconfirmedStops, true)
  assert.equal(routes[1].hasUnconfirmedStops, false)
})

test('merges the same airport pair in reverse and preserves text for unknown locations', () => {
  const option = {
    ...flightOptions[0],
    routeLegs: [
      { origin: 'LHR', destination: 'SFO', stops: 0 },
      { origin: 'SFO', destination: 'LHR', stops: 1 },
      { origin: 'Unmapped origin', destination: 'Sydney' },
    ],
  }
  const routes = collectMapRoutes([{ request: outbound, options: [option] }])
  assert.equal(routes.length, 2)
  assert.equal(routes[0].hasUnconfirmedStops, true)
  assert.deepEqual(routes[0].faresByLeg, { 0: [option.id] })
  assert.equal(routes[1].origin.label, 'Unmapped origin')
  assert.equal(routes[1].path, null)
})

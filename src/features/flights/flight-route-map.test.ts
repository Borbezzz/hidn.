import assert from 'node:assert/strict'
import test from 'node:test'
import { flightOptions, sampleFlightItinerary } from './flight-fixtures.test-data.ts'
import { cartesian, collectMapRoutes, flightArc } from './flight-route-map.ts'
import { distanceToPath, globeProjector, rotateView, viewOf, visibleArc } from './flight-globe.ts'

const [outbound, onward] = sampleFlightItinerary.requests

test('the Pacific route follows the sphere across the International Date Line', () => {
  const origin = [-122.375, 37.619] as const
  const destination = [151.177, -33.946] as const
  const arc = flightArc(origin, destination)
  assert.deepEqual(arc[0], cartesian(origin))
  assert.deepEqual(arc.at(-1), cartesian(destination))
  assert.ok(arc.every((point) => Math.abs(Math.hypot(...point) - 1) < 1e-9))
  const view = viewOf(arc[Math.floor(arc.length / 2)])
  assert.equal(visibleArc(arc, globeProjector(view)).length, 1)
})

test('clips routes at the globe horizon and tests hits on the visible segment', () => {
  const project = globeProjector({ longitude: 0, latitude: 0 })
  const [path] = visibleArc(flightArc([0, 0], [160, 0]), project)
  assert.ok(Math.abs((path.at(-1)?.[0] ?? 0) - 1) < .001)
  assert.equal(visibleArc(flightArc([110, 0], [140, 0]), project).length, 0)
  assert.equal(distanceToPath([.5, .25], path), .25)
  assert.deepEqual(rotateView({ longitude: 170, latitude: 82 }, 20, 20), { longitude: -170, latitude: 90 })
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
  assert.ok(routes.every(({ arc }) => arc))
  assert.equal(routes[0].hasUnconfirmedStops, true)
  assert.equal(routes[0].bidirectional, false)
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
  assert.equal(routes[0].bidirectional, true)
  assert.deepEqual(routes[0].faresByLeg, { 0: [option.id] })
  assert.equal(routes[1].origin.label, 'Unmapped origin')
  assert.equal(routes[1].arc, null)
})

test('combines a city route with its airport pair without losing fare IDs', () => {
  const [cityFare, airportFare] = flightOptions
  const airport = { ...airportFare, routeLegs: [{ origin: 'LHR', destination: 'SFO' }] }
  const routes = collectMapRoutes([{ request: outbound, options: [cityFare, airport] }])
  assert.equal(routes.length, 1)
  assert.deepEqual([routes[0].origin.label, routes[0].destination.label], ['London', 'San Francisco'])
  assert.deepEqual([routes[0].origin.code, routes[0].destination.code], ['LHR', 'SFO'])
  assert.deepEqual(routes[0].faresByLeg[0], [airport.id, cityFare.id])
})

test('keeps distinct airport pairs when the city fare could use either', () => {
  const [cityFare, first, second] = flightOptions
  const routes = collectMapRoutes([{ request: outbound, options: [
    cityFare,
    { ...first, routeLegs: [{ origin: 'LHR', destination: 'SFO' }] },
    { ...second, routeLegs: [{ origin: 'LGW', destination: 'SFO' }] },
  ] }])
  assert.equal(routes.length, 3)
  assert.deepEqual(routes.map(({ origin }) => origin.code), [undefined, 'LHR', 'LGW'])
  assert.deepEqual(routes[0].faresByLeg[0], [cityFare.id])
})

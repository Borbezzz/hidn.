import type { FlightOption, FlightRequest } from './flight-data.ts'
import locationData from './flight-map-locations.json' with { type: 'json' }

export type Coordinates = readonly [longitude: number, latitude: number]
type Location = { label: string; coordinates: Coordinates | null; precision: 'airport' | 'city' | 'unknown' }
export type FlightMapLeg = { request: FlightRequest; options: readonly FlightOption[] }

type MapRoute = {
  key: string
  origin: Location
  destination: Location
  faresByLeg: Record<number, string[]>
  hasUnconfirmedStops: boolean
  arc: readonly Vector[] | null
}

// Generated from OurAirports scheduled services and Natural Earth 1:110m populated places.
const airports: Readonly<Record<string, readonly number[]>> = locationData.airports
const cities: Readonly<Record<string, readonly number[]>> = locationData.cities

function coordinatesAt(places: typeof airports, key: string): Coordinates | null {
  if (!Object.hasOwn(places, key)) return null
  const [longitude, latitude] = places[key]
  return [longitude, latitude]
}

function locate(value: string): Location {
  const label = value.trim()
  const code = /^(?<exact>[A-Z]{3})$|\((?<parenthesized>[A-Z]{3})\)$/i.exec(label)?.groups
  const airport = (code?.exact ?? code?.parenthesized)?.toUpperCase()
  const airportCoordinates = airport ? coordinatesAt(airports, airport) : null
  if (airportCoordinates) return { label: airport ?? label, coordinates: airportCoordinates, precision: 'airport' }
  const name = label.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z\d]+/g, ' ').trim()
  const cityCoordinates = coordinatesAt(cities, name)
  if (cityCoordinates) return { label, coordinates: cityCoordinates, precision: 'city' }
  return { label, coordinates: null, precision: 'unknown' }
}

const rad = Math.PI / 180
export type Vector = readonly [number, number, number]

export function cartesian([longitude, latitude]: Coordinates): Vector {
  const lat = latitude * rad
  const lon = longitude * rad
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
}

export function flightArc(origin: Coordinates, destination: Coordinates): Vector[] {
  const from = cartesian(origin)
  const to = cartesian(destination)
  const cosine = Math.min(1, Math.max(-1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]))
  const angle = Math.acos(cosine)
  if (angle < 1e-6) return [from, to]

  // Antipodes permit multiple equal-length arcs. Use a deterministic perpendicular direction.
  const reference: Vector = Math.abs(from[2]) > .9 ? [0, 1, 0] : [0, 0, 1]
  const tangent: Vector = Math.PI - angle < 1e-6
    ? [from[1] * reference[2] - from[2] * reference[1], from[2] * reference[0] - from[0] * reference[2],
      from[0] * reference[1] - from[1] * reference[0]]
    : [to[0] - from[0] * cosine, to[1] - from[1] * cosine, to[2] - from[2] * cosine]
  const norm = Math.hypot(...tangent)
  const steps = Math.max(2, Math.ceil(angle / (2 * rad)))
  const points: Vector[] = [from]

  for (let index = 1; index < steps; index++) {
    const phase = angle * index / steps
    const along = Math.cos(phase)
    const across = Math.sin(phase) / norm
    points.push([
      from[0] * along + tangent[0] * across,
      from[1] * along + tangent[1] * across,
      from[2] * along + tangent[2] * across,
    ])
  }
  points.push(to)
  return points
}

export function collectMapRoutes(legs: readonly FlightMapLeg[]): MapRoute[] {
  const routes = new Map<string, MapRoute>()

  legs.forEach(({ request, options }, legIndex) => {
    // A requested leg can still be drawn even when the search found no fares.
    const fares: readonly (FlightOption | null)[] = options.length ? options : [null]
    fares.forEach((option) => {
      const segments = option?.routeLegs ?? [{
        origin: option?.origin || request.origin,
        destination: option?.destination || request.destination,
        stops: option?.stops,
      }]
      for (const segment of segments) {
        if (!segment.origin || !segment.destination) continue
        const origin = locate(segment.origin)
        const destination = locate(segment.destination)
        const keys = [origin, destination].map(({ label, coordinates }) => coordinates?.join(',') ?? label.toLowerCase())
        // A return between the same airports follows the same schematic arc.
        const key = keys.sort().join('|')
        const existing = routes.get(key)
        const hasUnconfirmedStops = segment.stops !== undefined && segment.stops > 0
        if (existing) {
          const fareIds = existing.faresByLeg[legIndex] ??= []
          if (option && !fareIds.includes(option.id)) fareIds.push(option.id)
          existing.hasUnconfirmedStops ||= hasUnconfirmedStops
        } else {
          routes.set(key, {
            key, origin, destination, faresByLeg: { [legIndex]: option ? [option.id] : [] },
            hasUnconfirmedStops,
            arc: origin.coordinates && destination.coordinates && keys[0] !== keys[1]
              ? flightArc(origin.coordinates, destination.coordinates) : null,
          })
        }
      }
    })
  })

  return [...routes.values()]
}

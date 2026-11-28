import type { Vector } from './flight-route-map.ts'

export type GlobeView = { longitude: number; latitude: number }
type Point = readonly [x: number, y: number]
type Projection = { x: number; y: number; depth: number }
export type GlobeProjector = (point: Vector) => Projection

const radians = Math.PI / 180

export function viewOf([x, y, z]: Vector): GlobeView {
  return { longitude: Math.atan2(y, x) / radians, latitude: Math.atan2(z, Math.hypot(x, y)) / radians }
}

export function rotateView(view: GlobeView, longitude: number, latitude: number): GlobeView {
  return {
    longitude: (((view.longitude + longitude + 180) % 360) + 360) % 360 - 180,
    latitude: Math.max(-90, Math.min(90, view.latitude + latitude)),
  }
}

export function globeProjector(view: GlobeView): GlobeProjector {
  const lon = view.longitude * radians
  const lat = view.latitude * radians
  const cosLon = Math.cos(lon)
  const sinLon = Math.sin(lon)
  const cosLat = Math.cos(lat)
  const sinLat = Math.sin(lat)

  return ([x, y, z]) => {
    const facing = x * cosLon + y * sinLon
    return { x: -x * sinLon + y * cosLon, y: facing * sinLat - z * cosLat, depth: facing * cosLat + z * sinLat }
  }
}

export function visibleArc(arc: readonly Vector[], project: GlobeProjector): Point[][] {
  const paths: Point[][] = []
  let current: Point[] = []
  let previous: Projection | null = null

  for (const vector of arc) {
    const point = project(vector)
    const visible = point.depth >= 0
    if (previous && visible !== (previous.depth >= 0)) {
      const t = previous.depth / (previous.depth - point.depth)
      current.push([previous.x + (point.x - previous.x) * t, previous.y + (point.y - previous.y) * t])
      if (!visible) {
        paths.push(current)
        current = []
      }
    }
    if (visible) current.push([point.x, point.y])
    previous = point
  }

  if (current.length > 1) paths.push(current)
  return paths
}

export function distanceToPath([x, y]: Point, path: readonly Point[]) {
  let closest = Infinity
  for (let index = 1; index < path.length; index++) {
    const [startX, startY] = path[index - 1]
    const [endX, endY] = path[index]
    const dx = endX - startX
    const dy = endY - startY
    const lengthSquared = dx * dx + dy * dy
    const t = lengthSquared ? Math.max(0, Math.min(1, ((x - startX) * dx + (y - startY) * dy) / lengthSquared)) : 0
    closest = Math.min(closest, Math.hypot(x - startX - dx * t, y - startY - dy * t))
  }
  return closest
}

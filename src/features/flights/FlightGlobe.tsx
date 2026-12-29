'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { distanceToPath, globeProjector, rotateView, visibleArc, type GlobeView } from './flight-globe'
import { cartesian, type Vector } from './flight-route-map'
import landCoordinates from './flight-globe-land.json'
import styles from './flight-route-map.module.css'

type GlobeRoute = {
  key: string
  colour: string
  arc: readonly Vector[]
  focused: boolean
  codes: readonly [string | undefined, string | undefined]
}
type Size = { width: number; height: number }
type Drag = { id: number; x: number; y: number; view: GlobeView; moved: boolean }

// Natural Earth 1:110m public-domain land polygons sampled at even intervals on a sphere.
const landDots: Vector[] = []
for (let index = 0; index < landCoordinates.length; index += 2) {
  landDots.push(cartesian([landCoordinates[index] / 10, landCoordinates[index + 1] / 10]))
}

const rotationKeys: Record<string, readonly [longitude: number, latitude: number]> = {
  ArrowLeft: [15, 0],
  ArrowRight: [-15, 0],
  ArrowUp: [0, -12],
  ArrowDown: [0, 12],
}

function sphereRadius({ width, height }: Size) {
  return Math.max(1, Math.min(width, height) / 2 - 13)
}

function drawGlobe(canvas: HTMLCanvasElement, size: Size, view: GlobeView, routes: readonly GlobeRoute[]) {
  const context = canvas.getContext('2d')
  if (!context || !size.width || !size.height) return
  const { width, height } = size
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  const pixelWidth = Math.round(width * pixelRatio)
  const pixelHeight = Math.round(height * pixelRatio)
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight

  const radius = sphereRadius(size)
  const x = width / 2
  const y = height / 2
  const project = globeProjector(view)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, width, height)
  const light = context.createRadialGradient(x - radius * .35, y - radius * .5, radius * .08, x, y, radius)
  light.addColorStop(0, '#24496b')
  light.addColorStop(.72, '#152842')
  light.addColorStop(1, '#0c1629')
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  context.fillStyle = light
  context.fill()
  context.strokeStyle = '#48688e'
  context.lineWidth = 1
  context.stroke()

  context.save()
  context.clip()
  context.fillStyle = '#92b9df'
  context.beginPath()
  for (const point of landDots) {
    const dot = project(point)
    if (dot.depth <= .015) continue
    const dotX = x + dot.x * radius
    const dotY = y + dot.y * radius
    const dotRadius = .27 + dot.depth * .75
    context.moveTo(dotX + dotRadius, dotY)
    context.arc(dotX, dotY, dotRadius, 0, Math.PI * 2)
  }
  context.globalAlpha = .67
  context.fill()

  const hasFocus = routes.some(({ focused }) => focused)
  const labels = new Map<string, { x: number; y: number; colour: string }>()
  for (const { arc, colour, focused, codes } of routes) {
    context.beginPath()
    for (const path of visibleArc(arc, project)) {
      const [[firstX, firstY], ...rest] = path
      context.moveTo(x + firstX * radius, y + firstY * radius)
      for (const [px, py] of rest) context.lineTo(x + px * radius, y + py * radius)
    }
    context.globalAlpha = focused || !hasFocus ? 1 : .52
    context.strokeStyle = '#101a2b'
    context.lineWidth = focused ? 6 : 4
    context.stroke()
    context.strokeStyle = colour
    context.lineWidth = focused ? 3 : 2
    context.lineCap = 'round'
    context.setLineDash([.8, 5])
    context.stroke()
    context.setLineDash([])

    for (const [index, endpoint] of [arc[0], arc[arc.length - 1]].entries()) {
      const marker = project(endpoint)
      if (marker.depth < 0) continue
      const markerX = x + marker.x * radius
      const markerY = y + marker.y * radius
      const code = codes[index]
      if (focused && code && marker.depth > .12) labels.set(code, { x: markerX, y: markerY, colour })
      context.beginPath()
      context.arc(markerX, markerY, focused ? 4.5 : 3, 0, Math.PI * 2)
      context.fillStyle = colour
      context.fill()
      context.lineWidth = 1.25
      context.strokeStyle = '#0c1c30'
      context.stroke()
    }
  }
  context.restore()
  context.font = '600 11px system-ui'
  context.lineWidth = 3
  context.lineJoin = 'round'
  context.strokeStyle = '#0c1629'
  const placed: { x: number; y: number }[] = []
  for (const [code, marker] of labels) {
    // At globe scale nearby airports can be only a pixel apart. Leave crowded labels to the legend.
    const direction = marker.x < x ? -1 : 1
    const centre = [direction, -direction].map((sign) => marker.x + sign * 21)
      .find((cx) => cx >= 14 && cx < width - 14
        && !placed.some((label) => Math.abs(label.x - cx) < 30 && Math.abs(label.y - marker.y) < 16)
        && ![...labels.values()].some((point) => Math.abs(point.x - cx) < 19 && Math.abs(point.y - marker.y) < 11))
    if (centre === undefined) continue
    placed.push({ x: centre, y: marker.y })
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = marker.colour
    context.strokeText(code, centre, marker.y)
    context.fillText(code, centre, marker.y)
  }
}

export function FlightGlobe({ routes, view, resetVersion, autoRotate, onView, onInteractionEnd, onRoute, onReset, descriptionId }: {
  routes: readonly GlobeRoute[]
  view: GlobeView
  resetVersion: number
  autoRotate: boolean
  onView: (view: GlobeView) => void
  onInteractionEnd: () => void
  onRoute: (key: string) => void
  onReset: () => void
  descriptionId: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Drag | null>(null)
  const camera = useRef(view)
  const [visible, setVisible] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })

  useEffect(() => {
    const node = canvas.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    const intersection = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    intersection.observe(node)
    return () => {
      observer.disconnect()
      intersection.disconnect()
    }
  }, [])

  const { longitude, latitude } = view
  useEffect(() => {
    camera.current = { longitude, latitude }
  }, [longitude, latitude, resetVersion])

  useEffect(() => {
    const node = canvas.current
    if (!node || !size.width || !size.height) return
    drawGlobe(node, size, camera.current, routes)
    if (!autoRotate || !visible || dragging) return

    let frame = 0
    let previous = performance.now()
    function tick(now: number) {
      const elapsed = now - previous
      if (elapsed >= 32 && node) {
        // Cap elapsed time so a background tab can resume without jumping.
        if (!drag.current) {
          camera.current = rotateView(camera.current, Math.min(elapsed, 64) * .005, 0)
          drawGlobe(node, size, camera.current, routes)
        }
        previous = now
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [autoRotate, dragging, latitude, longitude, resetVersion, routes, size, visible])

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, view: camera.current, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const pointer = drag.current
    if (pointer?.id !== event.pointerId) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (!pointer.moved && Math.hypot(dx, dy) < 5) return
    pointer.moved = true
    setDragging(true)
    const degrees = 180 / (sphereRadius(size) * Math.PI)
    onView(rotateView(pointer.view, -dx * degrees, dy * degrees))
  }

  function clear(event: PointerEvent<HTMLCanvasElement>) {
    const pointer = drag.current
    if (pointer?.id !== event.pointerId) return
    drag.current = null
    if (pointer.moved) onInteractionEnd()
    setDragging(false)
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    const pointer = drag.current
    if (pointer?.id !== event.pointerId) return
    clear(event)
    if (pointer.moved) return

    const bounds = event.currentTarget.getBoundingClientRect()
    const radius = sphereRadius(size)
    const position = [(event.clientX - bounds.left - size.width / 2) / radius,
      (event.clientY - bounds.top - size.height / 2) / radius] as const
    if (Math.hypot(...position) > 1) return
    const project = globeProjector(camera.current)
    let selected: string | null = null
    let closest = 12 / radius
    for (const route of [...routes].reverse()) {
      for (const path of visibleArc(route.arc, project)) {
        const distance = distanceToPath(position, path)
        if (distance >= closest) continue
        closest = distance
        selected = route.key
      }
    }
    if (selected) onRoute(selected)
  }

  function handleKeys(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === 'Home') {
      event.preventDefault()
      onReset()
    } else if (Object.hasOwn(rotationKeys, event.key)) {
      event.preventDefault()
      onView(rotateView(camera.current, ...rotationKeys[event.key]))
      onInteractionEnd()
    }
  }

  return <canvas ref={canvas} className={styles.globe} data-dragging={dragging}
    role="group" tabIndex={0} aria-label="Rotatable flight globe" aria-describedby={descriptionId}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={clear} onLostPointerCapture={clear}
    onKeyDown={handleKeys} />
}

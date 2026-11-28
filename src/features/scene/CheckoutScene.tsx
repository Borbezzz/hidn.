'use client'

import { Canvas, extend, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { MathUtils, Mesh, OrthographicCamera, Plane, Vector3, type LineBasicMaterial } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { CheckoutSceneProps, Expense, SceneView } from '../../lib/contracts'
import { visualTokens } from '../../lib/visual-tokens'
import { getSceneLayout, type SceneLayer } from './scene-layout'
import styles from './CheckoutScene.module.css'

const slabDuration = 0.52
const stagger = 0.07
const settleDuration = 0.1
const turnDuration = 0.4
const isometricPitch = Math.atan(1 / Math.sqrt(2))
const motionQuery = '(prefers-reduced-motion: reduce)'
const flightTreemapSpan = 1.43
type ScenePresentation = {
  color: (expense: Expense) => string
  treemap: (layers: SceneLayer[], highlightedId: string | null, onHover: (id: string | null) => void) => ReactNode
  label: (expense: Expense) => string
}

const SlabGeometry = extend(RoundedBoxGeometry)
// Keep the +Y face at full color so it matches the flat tile when viewed from above.
const flightFaceShading = new Float32Array([.45, .45, 1, .45, .65, .65].flatMap((shade) => Array<number>(12).fill(shade)))
const rimVertices = new Float32Array([
  -.52, 0, -.52, .52, 0, -.52,
  .52, 0, -.52, .52, 0, .52,
  .52, 0, .52, -.52, 0, .52,
  -.52, 0, .52, -.52, 0, -.52,
])
const shadowVertex = `
  varying vec2 surface;
  void main() {
    surface = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const shadowFragment = `
  varying vec2 surface;
  void main() {
    float opacity = 0.36 * (1.0 - smoothstep(0.14, 0.5, distance(surface, vec2(0.5))));
    gl_FragColor = vec4(0.0, 0.0, 0.0, opacity);
  }
`

function subscribeToMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function isRemovable(expense: Expense) {
  return expense.removable && expense.amountMinor > 0
}

function colorOf(expense: Expense) {
  if (isRemovable(expense)) return visualTokens.addOn
  if (expense.kind === 'item') return visualTokens.item
  if (expense.kind === 'tax') return visualTokens.tax
  if (expense.kind === 'delivery') return visualTokens.delivery
  return visualTokens.muted
}

function statusOf(expense: Expense, removed: boolean) {
  if (removed) return 'Removed from plan'
  if (isRemovable(expense)) return 'Optional'
  if (expense.kind === 'discount') return 'Included discount'
  return 'Required'
}

class SceneBoundary extends Component<{
  children: ReactNode
  onUnavailable: () => void
}, { unavailable: boolean }> {
  state = { unavailable: false }

  static getDerivedStateFromError() {
    return { unavailable: true }
  }

  componentDidCatch() {
    this.props.onUnavailable()
  }

  render() {
    if (this.state.unavailable) return null
    return this.props.children
  }
}

type PointerTarget = Pick<Element, 'setPointerCapture' | 'releasePointerCapture' | 'hasPointerCapture'>

type SlabDrag = {
  id: string
  pointerId: number
  target: PointerTarget
  x: number
  y: number
  overTray: boolean | null
  position: Vector3
  origin: Vector3
  plane: Plane
  offset: Vector3
}

function CheckoutObject({
  layers,
  removeIds,
  selectedId,
  view,
  canEdit,
  onSelect,
  onRemove,
  onViewSettled,
  onUnavailable,
  onDragChange,
  tray,
  reducedMotion,
  presentation,
}: Omit<CheckoutSceneProps, 'expenses'> & {
  layers: SceneLayer[]
  onUnavailable: () => void
  onDragChange: (dragging: boolean, overTray: boolean) => void
  tray: RefObject<HTMLDivElement | null>
  reducedMotion: boolean
  presentation?: ScenePresentation
}) {
  const { gl, invalidate } = useThree()
  const meshes = useRef(new Map<string, Mesh>())
  const rim = useRef<LineBasicMaterial>(null)
  const elapsed = useRef<number | null>(null)
  const settled = useRef<SceneView | null>(null)
  const pointer = useRef<SlabDrag | null>(null)

  const removed = useMemo(() => new Set(removeIds), [removeIds])
  const tileRanks = useMemo(() => new Map(
    layers.filter(({ tile }) => tile).map(({ expense }, index) => [expense.id, index]),
  ), [layers])
  const tilesEnd = tileRanks.size ? slabDuration + (tileRanks.size - 1) * stagger : 0
  const cameraStart = tilesEnd + settleDuration
  const end = cameraStart + turnDuration
  const goal = view === 'stack' ? 0 : end
  const top = (presentation ? layers.findLast(({ tile }) => tile) : layers.at(-1))?.stack
  const stackHeight = top ? top.y + (presentation ? top.height / 2 : 0) : 0

  const clearDrag = useCallback((releaseCapture = true) => {
    const active = pointer.current
    if (!active) return
    pointer.current = null
    if (releaseCapture && active.target.hasPointerCapture(active.pointerId)) {
      active.target.releasePointerCapture(active.pointerId)
    }
    onDragChange(false, false)
    invalidate()
  }, [invalidate, onDragChange])

  useEffect(() => {
    const canvas = gl.domElement
    let captureFrame = 0
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && pointer.current) {
        clearDrag()
        event.preventDefault()
      }
    }
    function onContextLost(event: Event) {
      event.preventDefault()
      clearDrag()
      onUnavailable()
    }
    function onPointerCancel(event: PointerEvent) {
      if (pointer.current?.pointerId === event.pointerId) clearDrag(false)
    }
    function onCaptureLost(event: PointerEvent) {
      const active = pointer.current
      if (active?.pointerId !== event.pointerId) return
      // Browsers can report capture loss before delivering the final pointerup.
      captureFrame = requestAnimationFrame(() => {
        if (pointer.current === active) clearDrag(false)
      })
    }
    window.addEventListener('keydown', onEscape)
    canvas.addEventListener('webglcontextlost', onContextLost)
    canvas.addEventListener('pointercancel', onPointerCancel)
    canvas.addEventListener('lostpointercapture', onCaptureLost)
    return () => {
      cancelAnimationFrame(captureFrame)
      window.removeEventListener('keydown', onEscape)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('lostpointercapture', onCaptureLost)
    }
  }, [clearDrag, gl, onUnavailable])

  useEffect(() => {
    if (view !== 'stack' || !canEdit || (pointer.current && removed.has(pointer.current.id))) {
      clearDrag()
    }
  }, [view, canEdit, removed, clearDrag])

  function overTray(x: number, y: number) {
    const rect = tray.current?.getBoundingClientRect()
    return rect !== undefined && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }

  function startDrag(event: ThreeEvent<PointerEvent>, expense: Expense) {
    event.stopPropagation()
    if (event.button !== 0 || pointer.current || (elapsed.current ?? goal) !== goal) return
    onSelect(expense.id)
    if (view !== 'stack' || !canEdit || !isRemovable(expense) || removed.has(expense.id)) return

    const target = event.target as (EventTarget & PointerTarget) | null
    if (!target) return
    target.setPointerCapture(event.pointerId)
    pointer.current = {
      id: expense.id,
      pointerId: event.pointerId,
      target,
      x: event.clientX,
      y: event.clientY,
      overTray: null,
      position: event.eventObject.position.clone(),
      origin: event.point.clone(),
      plane: new Plane().setFromNormalAndCoplanarPoint(event.camera.getWorldDirection(new Vector3()), event.point),
      offset: new Vector3(),
    }
  }

  function moveDrag(event: ThreeEvent<PointerEvent>, id: string) {
    const active = pointer.current
    if (active?.id !== id || active.pointerId !== event.pointerId) return
    event.stopPropagation()
    if (active.overTray === null && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 8) return
    if (!event.ray.intersectPlane(active.plane, active.offset)) return

    active.offset.sub(active.origin)
    const isOverTray = overTray(event.clientX, event.clientY)
    if (active.overTray !== isOverTray) {
      active.overTray = isOverTray
      onDragChange(true, isOverTray)
    }
    invalidate()
  }

  function finishDrag(event: ThreeEvent<PointerEvent>, id: string) {
    const active = pointer.current
    if (active?.id !== id || active.pointerId !== event.pointerId) return
    event.stopPropagation()
    const discard = active.overTray !== null && canEdit && view === 'stack' && overTray(event.clientX, event.clientY)
    clearDrag()
    if (discard) onRemove(id)
  }

  useFrame(({ camera, size }, delta) => {
    if (!(camera instanceof OrthographicCamera)) return
    const firstFrame = elapsed.current === null
    const previous = MathUtils.clamp(elapsed.current ?? goal, 0, end)
    const deltaTime = Math.min(delta, 0.05)
    const motionStep = reducedMotion ? end : deltaTime * (presentation ? 0.58 : 1)
    const time = Math.abs(goal - previous) <= motionStep
      ? goal
      : previous + Math.sign(goal - previous) * motionStep
    const changingView = previous !== time
    elapsed.current = time

    const turn = MathUtils.smoothstep(time, cameraStart, end)
    const pitch = MathUtils.lerp(isometricPitch, Math.PI / 2, turn)
    const yaw = MathUtils.lerp(Math.PI / 4, 0, turn)
    const targetY = stackHeight * 0.5 * (1 - turn)
    camera.position.set(4 * Math.cos(pitch) * Math.sin(yaw), targetY + 4 * Math.sin(pitch), 4 * Math.cos(pitch) * Math.cos(yaw))
    camera.up.set(-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw))
    camera.lookAt(0, targetY, 0)
    const span = Math.max(presentation ? 2.35 : 1.7, 1.18 + stackHeight)
    camera.zoom = Math.min(size.width, size.height) / (presentation ? MathUtils.lerp(span, flightTreemapSpan, turn) : span)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    if (rim.current) {
      rim.current.opacity = time > tilesEnd && time <= cameraStart ? 0.82 : 0.46
    }

    let needsFrame = time !== goal
    for (const { expense, stack, tile } of layers) {
      const id = expense.id
      const mesh = meshes.current.get(id)
      if (!mesh) continue
      const delay = (tileRanks.get(id) ?? 0) * stagger
      const collapse = tile ? MathUtils.smoothstep(time, delay, delay + slabDuration) : 0
      const active = pointer.current?.id === id ? pointer.current : null
      const selected = selectedId === id && !removed.has(id)
      const lift = selected ? 1 - collapse : 0
      const x = active ? active.position.x + active.offset.x : MathUtils.lerp(stack.x, tile?.x ?? stack.x, collapse) + lift * 0.14
      const y = active ? active.position.y + active.offset.y : MathUtils.lerp(stack.y, tile?.y ?? stack.y, collapse) + lift * 0.035
      const z = active ? active.position.z + active.offset.z : MathUtils.lerp(stack.z, tile?.z ?? stack.z, collapse) - lift * 0.08
      const shrink = removed.has(id) ? 0.001 : 1
      const width = MathUtils.lerp(stack.width, tile?.width ?? stack.width, collapse) * shrink
      const height = MathUtils.lerp(stack.height, tile?.height ?? stack.height, collapse) * shrink
      const depth = MathUtils.lerp(stack.depth, tile?.depth ?? stack.depth, collapse) * shrink
      const blend = firstFrame || reducedMotion || changingView || active ? 1 : 1 - Math.exp(-deltaTime * 24)
      const nearPose = Math.abs(mesh.position.x - x) + Math.abs(mesh.position.y - y) + Math.abs(mesh.position.z - z)
        + Math.abs(mesh.scale.x - width) + Math.abs(mesh.scale.y - height) + Math.abs(mesh.scale.z - depth) < 0.002
      const step = nearPose ? 1 : blend
      mesh.position.set(MathUtils.lerp(mesh.position.x, x, step), MathUtils.lerp(mesh.position.y, y, step), MathUtils.lerp(mesh.position.z, z, step))
      mesh.scale.set(MathUtils.lerp(mesh.scale.x, width, step), MathUtils.lerp(mesh.scale.y, height, step), MathUtils.lerp(mesh.scale.z, depth, step))
      mesh.visible = shrink === 1 || mesh.scale.x > 0.012
      mesh.updateMatrixWorld()
      if (step < 1) needsFrame = true
    }

    if (changingView) settled.current = null
    if (time === goal && settled.current !== view) {
      settled.current = view
      onViewSettled(view)
    }
    if (needsFrame) invalidate()
  })

  return (
    <>
      <ambientLight intensity={1.7} />
      <directionalLight position={[-2, 7, -5]} intensity={3.2} />
      <mesh position-y={-0.055} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.9, 1.9]} />
        <shaderMaterial vertexShader={shadowVertex} fragmentShader={shadowFragment} transparent depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.032, 0]}>
        <boxGeometry args={[1.04, 0.036, 1.04]} />
        <meshStandardMaterial color={visualTokens.panel} roughness={0.93} />
      </mesh>
      <lineSegments position-y={-0.011}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[rimVertices, 3]} />
        </bufferGeometry>
        <lineBasicMaterial ref={rim} color={visualTokens.focus} transparent opacity={0.46} />
      </lineSegments>
      {layers.map(({ expense, stack }) => (
        <mesh
          key={expense.id}
          position={[stack.x, stack.y, stack.z]}
          scale={[stack.width, stack.height, stack.depth]}
          ref={(mesh) => {
            if (mesh) meshes.current.set(expense.id, mesh)
            else meshes.current.delete(expense.id)
          }}
          onPointerDown={(event) => startDrag(event, expense)}
          onPointerMove={(event) => moveDrag(event, expense.id)}
          onPointerUp={(event) => finishDrag(event, expense.id)}
        >
          {presentation ? (
            <>
              <boxGeometry>
                <bufferAttribute attach="attributes-color" args={[flightFaceShading, 3]} />
              </boxGeometry>
              <meshBasicMaterial color={presentation.color(expense)} toneMapped={false} vertexColors />
            </>
          ) : (
            <>
              <SlabGeometry args={[1, 1, 1, 2, 0.026]} attach="geometry" />
              <meshPhysicalMaterial color={colorOf(expense)} emissive={colorOf(expense)}
                emissiveIntensity={selectedId === expense.id ? 0.10 : 0} roughness={0.28}
                clearcoat={0.8} clearcoatRoughness={0.25} transparent
                opacity={selectedId === expense.id ? 0.72 : 0.60} depthWrite={false} />
            </>
          )}
        </mesh>
      ))}
    </>
  )
}

export function CheckoutScene({
  expenses,
  selectedId,
  removeIds,
  view,
  canEdit,
  onSelect,
  onRemove,
  onViewSettled,
  presentation,
}: CheckoutSceneProps & { presentation?: ScenePresentation }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(motionQuery).matches, () => false)
  const proportional = Boolean(presentation)
  const layers = useMemo(() => getSceneLayout(expenses, removeIds, proportional), [expenses, removeIds, proportional])
  const tray = useRef<HTMLDivElement>(null)
  const layerButtons = useRef(new Map<string, HTMLButtonElement>())
  const [unavailable, setUnavailable] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [dragState, setDragState] = useState<'idle' | 'dragging' | 'over'>('idle')
  const [settledView, setSettledView] = useState(view)
  const handleUnavailable = useCallback(() => setUnavailable(true), [])
  const handleDragChange = useCallback((dragging: boolean, over: boolean) => {
    setDragState(over ? 'over' : dragging ? 'dragging' : 'idle')
  }, [])
  const handleViewSettled = useCallback((settled: SceneView) => {
    setSettledView(settled)
    onViewSettled(settled)
  }, [onViewSettled])

  useEffect(() => {
    if (unavailable) onViewSettled(view)
  }, [unavailable, onViewSettled, view])

  const editable = canEdit && view === 'stack' && (unavailable || settledView === 'stack')
  const selected = expenses.find((expense) => expense.id === selectedId)
  const showTray = editable && !unavailable && expenses.some((expense) => isRemovable(expense) && !removeIds.includes(expense.id))
  const empty = !layers.some(({ tile }) => tile)
  const flat = Boolean(presentation) && !empty && view === 'treemap' && settledView === 'treemap'

  return (
    <section className={styles.scene} aria-label={presentation ? 'Fare breakdown layers' : 'Checkout layers'} data-flight={Boolean(presentation)}>
      <div className={styles.viewport} data-flat={flat} aria-hidden="true">
        {unavailable ? (
          <p className={styles.note}>3D view is unavailable. Use the layers below.</p>
        ) : (
          <div className={styles.render} data-drag-enabled={showTray}>
            <SceneBoundary onUnavailable={handleUnavailable}>
              <Canvas
                orthographic
                camera={{ near: 0.1, far: 15, position: [3, 3, 3] }}
                dpr={[1, 1.75]}
                frameloop="demand"
                fallback={<p className={styles.note}>3D view is unavailable. Use the layers below.</p>}
              >
                <CheckoutObject
                  layers={layers}
                  selectedId={selectedId}
                  removeIds={removeIds}
                  view={view}
                  canEdit={editable}
                  onSelect={onSelect}
                  onRemove={onRemove}
                  onViewSettled={handleViewSettled}
                  onUnavailable={handleUnavailable}
                  onDragChange={handleDragChange}
                  tray={tray}
                  reducedMotion={reducedMotion}
                  presentation={presentation}
                />
              </Canvas>
            </SceneBoundary>
          </div>
        )}
        {empty && !unavailable && <p className={styles.note}>No positive charges to show.</p>}
        {flat && presentation?.treemap(layers, hoveredId ?? selectedId, setHoveredId)}
        {showTray && (
          <div className={styles.tray} data-state={dragState} ref={tray}>
            {dragState === 'over' ? 'Release to remove' : 'Drop optional layer to remove'}
          </div>
        )}
      </div>
      {unavailable && <span className={styles.srOnly} role="status">3D view is unavailable. Use the checkout layer controls.</span>}
      <ul className={styles.layers} aria-label={presentation ? 'Select a fare charge' : 'Select a checkout layer'}>
        {expenses.map((expense) => {
          const removed = removeIds.includes(expense.id)
          const status = statusOf(expense, removed)
          return (
            <li key={expense.id}>
              <button
                className={styles.layer}
                type="button"
                aria-pressed={selectedId === expense.id}
                data-layer-id={expense.id}
                data-highlighted={presentation ? hoveredId === expense.id : undefined}
                ref={(button) => {
                  if (button) layerButtons.current.set(expense.id, button)
                  else layerButtons.current.delete(expense.id)
                }}
                onClick={() => onSelect(expense.id)}
                onPointerEnter={presentation ? () => setHoveredId(expense.id) : undefined}
                onPointerLeave={presentation ? () => setHoveredId(null) : undefined}
              >
                <span className={styles.swatch} style={{ backgroundColor: presentation ? presentation.color(expense) : colorOf(expense) }} />
                <span className={styles.label}>{expense.label}</span>
                <span className={styles.status}>
                  {status === 'Required' && <span className={styles.lock} aria-hidden="true" />}
                  {status === 'Optional' && <span className={styles.handle} aria-hidden="true" />}
                  {presentation && !removed ? presentation.label(expense) : status}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {editable && selected && isRemovable(selected) && !removeIds.includes(selected.id) && (
        <button
          className={styles.remove}
          type="button"
          onClick={() => {
            onRemove(selected.id)
            layerButtons.current.get(selected.id)?.focus()
          }}
        >
          Remove {selected.label} from plan
        </button>
      )}
    </section>
  )
}

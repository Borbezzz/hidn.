import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { FlightGlobe } from './FlightGlobe'
import { viewOf, type GlobeView } from './flight-globe'
import { collectMapRoutes, type FlightMapLeg } from './flight-route-map'
import styles from './flight-route-map.module.css'

const routeColours = ['#9ccaff', '#83dcea', '#f3c899', '#a4dec8', '#f1aecf', '#aabcf9']
const motionQuery = '(prefers-reduced-motion: reduce)'
const rotationResumeDelay = 5000

function subscribeToMotion(onChange: () => void) {
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function prefersReducedMotion() {
  return window.matchMedia(motionQuery).matches
}

const worldView: GlobeView = { longitude: -25, latitude: 25 }

export function FlightRouteMap({ legs, activeLeg, activeOptionId }: {
  legs: readonly FlightMapLeg[]
  activeLeg: number
  activeOptionId: string | null
}) {
  const title = useId()
  const instructions = useId()
  const routes = useMemo(() => collectMapRoutes(legs), [legs])
  const [inspection, setInspection] = useState<{ key: string; optionId: string | null } | null>(null)
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => true)
  const [rotationPaused, setRotationPaused] = useState(false)
  const resumeRotation = useRef<number | undefined>(undefined)
  const [resetVersion, setResetVersion] = useState(0)
  const [manual, setManual] = useState<{ key: string | undefined; view: GlobeView } | null>(null)
  const inspected = inspection?.optionId === activeOptionId ? inspection.key : null
  const hasSelectedRoute = activeOptionId !== null && routes.some(({ faresByLeg }) => faresByLeg[activeLeg]?.includes(activeOptionId))
  const display = routes.map((route, index) => ({
    ...route,
    colour: routeColours[index % routeColours.length],
    focused: inspected !== null ? inspected === route.key : hasSelectedRoute
      ? Boolean(route.faresByLeg[activeLeg]?.some((id) => id === activeOptionId))
      : Object.hasOwn(route.faresByLeg, activeLeg),
    fareCount: route.faresByLeg[activeLeg]?.length ?? 0,
  }))
  const drawable = display.flatMap(({ key, colour, arc, focused, origin, destination }) =>
    arc ? [{ key, colour, arc, focused, codes: [origin.code, destination.code] as const }] : [])
  const centered = drawable.find(({ focused }) => focused) ?? drawable[0]
  const centerKey = centered?.key
  const centeredView = centered ? viewOf(centered.arc[Math.floor(centered.arc.length / 2)]) : worldView
  const manualView = manual && manual.key === centerKey ? manual.view : null
  const view = manualView ?? centeredView
  const ordered = [...drawable.filter(({ focused }) => !focused), ...drawable.filter(({ focused }) => focused)]

  useEffect(() => () => window.clearTimeout(resumeRotation.current), [])

  function pauseRotation() {
    window.clearTimeout(resumeRotation.current)
    setRotationPaused(true)
    resumeRotation.current = window.setTimeout(() => setRotationPaused(false), rotationResumeDelay)
  }

  function inspect(key: string) {
    setInspection({ key, optionId: activeOptionId })
    setManual(null)
    pauseRotation()
    setResetVersion((previous) => previous + 1)
  }

  function reset() {
    setInspection(null)
    setManual(null)
    setResetVersion((previous) => previous + 1)
    pauseRotation()
  }

  return (
    <section className={styles.routes} aria-labelledby={title}>
      <h2 id={title} className={styles.heading}>Flight routes</h2>
      {!!drawable.length && (
        <>
          <div className={styles.globeFrame} data-adjusted={Boolean(manualView || inspected)}>
            <FlightGlobe routes={ordered} view={view} resetVersion={resetVersion} autoRotate={!reducedMotion && !rotationPaused}
              onView={(next) => setManual({ key: centerKey, view: next })}
              onInteractionEnd={pauseRotation} onRoute={inspect} onReset={reset} descriptionId={instructions} />
            <button className={styles.reset} type="button" aria-label="Reset globe view" onClick={reset}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 1 2.7 6.4M3 5v7h7" />
              </svg>
            </button>
          </div>
          <p className={styles.srOnly} id={instructions}>Drag or use arrow keys to rotate. Press Home to reset.</p>
        </>
      )}
      {display.length ? (
        <ul className={styles.legend}>
          {display.map(({ key, origin, destination, bidirectional, colour, focused, arc, fareCount, hasUnconfirmedStops }) => {
            const details = [
              fareCount > 0 ? `${fareCount} ${fareCount === 1 ? 'fare' : 'fares'}` : null,
              !arc ? 'Coordinates unavailable' : hasUnconfirmedStops ? 'Stops not plotted' : null,
            ].filter(Boolean).join(' · ')
            const originCode = origin.code && origin.code !== origin.label ? ` (${origin.code})` : ''
            const destinationCode = destination.code && destination.code !== destination.label ? ` (${destination.code})` : ''
            const label = <>
              <span className={styles.routeSwatch} data-unmapped={!arc} aria-hidden="true" />
              <span>
                <strong>{origin.label}<span className={styles.srOnly}>{originCode}</span> <span aria-hidden="true">{bidirectional ? '↔' : '→'}</span>
                  <span className={styles.srOnly}>{bidirectional ? ' to and from ' : ' to '}</span> {destination.label}<span className={styles.srOnly}>{destinationCode}</span></strong>
                {details && <small>{details}</small>}
              </span>
            </>
            return <li key={key} style={{ '--route-colour': colour } as CSSProperties}>
              {arc ? <button type="button" aria-pressed={focused} onClick={() => inspect(key)}>{label}</button>
                : <div className={styles.unmapped}>{label}</div>}
            </li>
          })}
        </ul>
      ) : <p className={styles.instructions}>Route details unavailable for these fares.</p>}
    </section>
  )
}

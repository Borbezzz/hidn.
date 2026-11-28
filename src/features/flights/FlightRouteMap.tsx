import { useId, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { FlightGlobe } from './FlightGlobe'
import { viewOf, type GlobeView } from './flight-globe'
import { collectMapRoutes, type FlightMapLeg } from './flight-route-map'
import styles from './flight-route-map.module.css'

const routeColours = ['#9ccaff', '#83dcea', '#f3c899', '#a4dec8', '#f1aecf', '#aabcf9']
const motionQuery = '(prefers-reduced-motion: reduce)'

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
  const [rotation, setRotation] = useState<boolean | null>(null)
  const [resetVersion, setResetVersion] = useState(0)
  const autoRotate = rotation ?? !reducedMotion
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

  function inspect(key: string) {
    setInspection({ key, optionId: activeOptionId })
    setManual(null)
    setRotation(false)
    setResetVersion((previous) => previous + 1)
  }

  function reset() {
    setInspection(null)
    setManual(null)
    setResetVersion((previous) => previous + 1)
  }

  return (
    <section className={`${styles.routes} flight-glass-panel`} aria-labelledby={title}>
      <div className={styles.header}>
        <h2 id={title}>Flight routes</h2>
        {!!drawable.length && <div className={styles.controls}>
          <button className={styles.reset} type="button" onClick={() => setRotation(!autoRotate)}>
            {autoRotate ? 'Pause rotation' : 'Start rotation'}
          </button>
          <button className={styles.reset} type="button" onClick={reset}>Reset view</button>
        </div>}
      </div>
      {!!drawable.length && (
        <>
          <FlightGlobe routes={ordered} view={view} resetVersion={resetVersion} autoRotate={autoRotate} onView={(next) => setManual({ key: centerKey, view: next })}
            onRoute={inspect} onReset={reset} descriptionId={instructions} />
          <p className={styles.instructions} id={instructions}>Drag or use arrow keys to rotate. Select a route to centre it.</p>
        </>
      )}
      {display.length ? (
        <ul className={styles.legend}>
          {display.map(({ key, origin, destination, colour, focused, arc, fareCount, hasUnconfirmedStops }) => {
            const details = [
              fareCount > 0 ? `${fareCount} ${fareCount === 1 ? 'fare' : 'fares'}` : null,
              !arc ? 'Coordinates unavailable' : hasUnconfirmedStops ? 'Stops not plotted' : null,
            ].filter(Boolean).join(' · ')
            const originCode = origin.code && origin.code !== origin.label ? ` (${origin.code})` : ''
            const destinationCode = destination.code && destination.code !== destination.label ? ` (${destination.code})` : ''
            const label = <>
              <span className={styles.routeSwatch} data-unmapped={!arc} aria-hidden="true" />
              <span>
                <strong>{origin.label}<span className={styles.srOnly}>{originCode}</span> <span aria-hidden="true">→</span>
                  <span className={styles.srOnly}> to </span> {destination.label}<span className={styles.srOnly}>{destinationCode}</span></strong>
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

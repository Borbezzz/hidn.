import { useId, useMemo, type CSSProperties } from 'react'
import { collectMapRoutes, projectPoint, type FlightMapLeg } from './flight-route-map'
import styles from './flight-route-map.module.css'

const routeColours = ['#d3c2ff', '#83dcea', '#f3c899', '#a4dec8', '#f1aecf', '#aabcf9']

export function FlightRouteMap({ legs, activeLeg, activeOptionId }: {
  legs: readonly FlightMapLeg[]
  activeLeg: number
  activeOptionId: string | null
}) {
  const title = useId()
  const routes = useMemo(() => collectMapRoutes(legs), [legs])
  const hasMap = routes.some(({ path }) => path !== null)

  const hasSelectedRoute = activeOptionId !== null && routes.some(({ faresByLeg }) => faresByLeg[activeLeg]?.includes(activeOptionId))
  const display = routes.map((route, index) => ({
    ...route,
    colour: routeColours[index % routeColours.length],
    focused: hasSelectedRoute
      ? Boolean(route.faresByLeg[activeLeg]?.some((id) => id === activeOptionId))
      : Object.hasOwn(route.faresByLeg, activeLeg),
    fareCount: route.faresByLeg[activeLeg]?.length ?? 0,
  }))
  const hasFocus = display.some(({ focused, path }) => focused && path)
  const ordered = [...display.filter(({ focused }) => !focused), ...display.filter(({ focused }) => focused)]

  return (
    <section className={`${styles.routes} flight-glass-panel`} aria-labelledby={title}>
      {hasMap && (
        <svg className={styles.map} viewBox="0 0 1000 430" aria-hidden="true" focusable="false">
          <image href="/flight-map/world.svg" width="1000" height="430" />
          {ordered.map(({ key, path, colour, focused }) => path && (
            <g key={key} data-route-path="" data-highlighted={focused} data-muted={hasFocus && !focused}
              style={{ '--route-colour': colour } as CSSProperties}>
              <path d={path} className={styles.routeHalo} />
              <path d={path} className={styles.routePath} />
            </g>
          ))}
          {ordered.flatMap(({ key, path, colour, focused, origin, destination }) => path
            ? [origin, destination].map(({ coordinates }, index) => {
              if (!coordinates) return null
              const [x, y] = projectPoint(coordinates)
              return <circle key={`${key}-${index}`} cx={x} cy={y} r={focused ? 8 : 6} fill={colour}
                className={styles.endpoint} data-muted={hasFocus && !focused} />
            })
            : [])}
        </svg>
      )}
      <div className={styles.caption}>
        <h2 id={title}>Flight routes</h2>
        {display.length ? (
          <ul className={styles.legend}>
            {display.map(({ key, origin, destination, colour, focused, path, fareCount, hasUnconfirmedStops }) => (
              <li key={key} aria-current={focused || undefined} data-highlighted={focused} style={{ '--route-colour': colour } as CSSProperties}>
                <span className={styles.routeSwatch} data-unmapped={!path} aria-hidden="true" />
                <div>
                  <strong>{origin.label} <span aria-hidden="true">→</span><span className={styles.srOnly}> to </span> {destination.label}</strong>
                  <span className={styles.routeMeta}>
                    {[
                      fareCount > 0 ? `${fareCount} ${fareCount === 1 ? 'fare' : 'fares'}` : null,
                      !path ? 'Map coordinates unavailable' : hasUnconfirmedStops ? 'Stops not mapped' : null,
                    ].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : <p>Route details unavailable for these fares.</p>}
      </div>
    </section>
  )
}

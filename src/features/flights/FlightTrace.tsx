'use client'

import { useEffect, useRef, useState } from 'react'
import type { FlightRequest } from './flight-data'
import styles from './flight-trace.module.css'

const checks = [
  { name: 'Compare airline fares', start: 140, finish: 720 },
  { name: 'Check seat options', start: 270, finish: 950 },
  { name: 'Review baggage allowance', start: 430, finish: 1190 },
  { name: 'Check taxes and fees', start: 550, finish: 1430 },
]

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

function dateLabel(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}

type FlightTraceProps = {
  request: FlightRequest
  onComplete: () => void
  onBack: () => void
}

export function FlightTrace({ request, onComplete, onBack }: FlightTraceProps) {
  const [elapsed, setElapsed] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    const timers = checks.flatMap(({ start, finish }) => [start, finish].map((time) => (
      window.setTimeout(() => setElapsed((previous) => Math.max(previous, time)), time)
    )))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const complete = checks.filter(({ finish }) => elapsed >= finish).length
  const returnTrip = request.trip === 'return'
  const dates = returnTrip
    ? `${dateLabel(request.departure)} to ${dateLabel(request.returnDate)}`
    : dateLabel(request.departure)
  const travellers = `${request.travellers} ${request.travellers === 1 ? 'traveller' : 'travellers'}`
  const criteria = [returnTrip ? 'Return' : 'One way', dates, request.fareClass, travellers, request.seat, request.baggage]

  return (
    <section className={styles.root} aria-labelledby="flight-trace-title">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onBack}>Back</button>
        <span className={styles.source}>Demo replay</span>
      </header>
      <div className={styles.stage}>
        <h1 className={styles.title} id="flight-trace-title" ref={heading} tabIndex={-1}>Checking your flight options</h1>
        <section className={styles.request} aria-label="Confirmed flight request">
          <p className={styles.route}>{request.origin} to {request.destination}</p>
          <p className={styles.criteria}>{criteria.join(' · ')}</p>
        </section>
        <ul className={styles.nodes} role="list" aria-label="Flight checks">
          {checks.map(({ name, start, finish }) => {
            const state = elapsed >= finish ? 'complete' : elapsed >= start ? 'active' : 'queued'
            return (
              <li className={styles.node} key={name} data-state={state}>
                <span className={styles.nodeName}>{name}</span>
                <span className={styles.nodeState}>
                  {state === 'complete' ? 'Complete' : state === 'active' ? 'Checking' : 'Queued'}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <footer className={styles.footer}>
        <div className={styles.progress}>
          <progress aria-label="Flight checks completed" value={complete} max={checks.length} />
          <p role="status">{complete} of {checks.length} checks complete</p>
        </div>
        <button type="button" className={styles.next} disabled={complete < checks.length} onClick={onComplete}>
          View fare comparison
        </button>
      </footer>
    </section>
  )
}

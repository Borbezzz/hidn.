'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { flightChargeTone, formatFlightMoney } from './flight-data'
import type { FlightOption, FlightRequest } from './flight-data'
import { initialFlightProgress, updateFlightProgress } from './flight-search'
import type { FlightSearchEvent, FlightSearchMode } from './flight-search'
import styles from './flight-trace.module.css'
import slab from './flight-slab.module.css'

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
})

type FlightTraceProps = {
  request: FlightRequest
  mode: FlightSearchMode
  active: boolean
  legLabel?: string
  nextLabel: string
  canContinueWithoutFares: boolean
  onComplete: (options: readonly FlightOption[]) => void
  onBack: () => void
}

export function FlightTrace({ request, mode, active, legLabel, nextLabel, canContinueWithoutFares, onComplete, onBack }: FlightTraceProps) {
  const [progress, setProgress] = useState(initialFlightProgress)
  const [attempt, setAttempt] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const { agents, options, status, error } = progress
  const id = useId()

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true })
  }, [active])

  useEffect(() => {
    const controller = new AbortController()

    function record(event: FlightSearchEvent) {
      if (!controller.signal.aborted) setProgress((previous) => updateFlightProgress(previous, event))
    }

    async function search() {
      const response = await fetch('/api/flights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request, mode }),
        signal: controller.signal,
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.message || (typeof payload?.error === 'string' ? payload.error : payload?.error?.message)
          || 'Couldn’t start the flight search.')
      }
      if (!response.body) throw new Error('The flight search returned an empty response.')
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let carry = ''
      let finished = false
      const receive = (line: string) => {
        if (!line.trim()) return
        const event = JSON.parse(line) as FlightSearchEvent
        record(event)
        finished ||= event.type === 'complete' || event.type === 'error'
      }
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          const lines = (carry + value).split('\n')
          carry = lines.pop() ?? ''
          lines.forEach(receive)
        }
        receive(carry)
        if (!finished) throw new Error('The search connection ended early. Try again.')
      } finally {
        void reader.cancel().catch(() => {})
        reader.releaseLock()
      }
    }

    void search().catch((err: unknown) => record({
      type: 'error', message: err instanceof Error ? err.message : 'Couldn’t finish the flight search.',
    }))
    return () => controller.abort()
  }, [request, mode, attempt])

  const firstFare = options[0]
  const departure = request.departure || firstFare?.departureDate
  const returnDate = request.returnDate || (request.flightUrl ? firstFare?.returnDate : undefined)
  const origin = request.origin || firstFare?.origin
  const destination = request.destination || firstFare?.destination
  const dates = departure && (returnDate
    ? dateFormat.formatRange(new Date(departure), new Date(returnDate))
    : dateFormat.format(new Date(departure)))
  const findings = options.reduce((sum, option) => sum + option.expenses.length, 0)
  const criteria = request.flightUrl ? [legLabel, dates] : [legLabel, request.trip === 'return' ? 'Return' : 'One way', dates,
    request.flexDays ? `±${request.flexDays} days` : null, request.fareClass,
    `${request.travellers} ${request.travellers === 1 ? 'traveller' : 'travellers'}`]
  const title = status === 'complete' ? 'Your fares are ready' : status === 'error' ? 'Search paused' : 'Finding your fares'
  const agentNodes = (side: number) => agents.filter((_, index) => index % 2 === side).map((agent) => (
    <li className={styles.node} key={agent.id} data-state={agent.status}>
      <span className={styles.dot} aria-hidden="true" />
      <div>
        <strong>{agent.label}</strong>
        <p>{agent.message}</p>
      </div>
    </li>
  ))

  return (
    <section className={styles.root} aria-labelledby={id}>
      <header className={styles.toolbar}>
        <button type="button" className={styles.back} onClick={onBack}><span aria-hidden="true">←</span> Edit trip</button>
        <span className={styles.mode}><i aria-hidden="true" />{mode === 'demo' ? 'Demo replay' : 'Live search'}</span>
      </header>
      <div className={styles.stage}>
        <ul className={styles.nodes} aria-label="Search activity" aria-live="polite">{agentNodes(0)}</ul>
        <div className={styles.trip}>
          <h1 id={id} ref={heading} tabIndex={-1}>{title}</h1>
          <p className={styles.route}>{origin && destination
            ? <>{origin} <span aria-label="to">→</span> {destination}</>
            : request.flightUrl && new URL(request.flightUrl).hostname.replace(/^www\./, '')}</p>
          <p className={styles.criteria}>{criteria.filter(Boolean).join(' · ')}</p>
        </div>
        <ul className={styles.nodes} aria-label="Source activity" aria-live="polite">{agentNodes(1)}</ul>
      </div>

      <section aria-label="Sourced fare layers" className={styles.findings}>
        <div className={styles.findingsHeading}>
          <p role="status">{findings ? `${findings} sourced ${findings === 1 ? 'layer' : 'layers'}` : 'Waiting for the first fare'}</p>
          <ul className={styles.legend} aria-label="Price categories">
            <li data-tone="required">Required</li>
            <li data-tone="addon">Add-on</li>
            <li data-tone="extra">Optional extra</li>
          </ul>
        </div>
        <div className={styles.towers}>
          {(options.length ? options : [null, null, null]).map((option, index) => (
            <div className={styles.tower} key={option?.id ?? index} aria-hidden={!option || undefined}>
              <ol className={styles.stack} aria-label={option ? `${option.airline} price layers` : undefined}>
                {option?.expenses.map((expense) => (
                  <li className={styles.layer} data-tone={flightChargeTone(expense)} key={expense.id}>
                    <span className={`${styles.layerFace} ${slab.slab}`}>
                      <span>{expense.label}</span>
                      <strong>{formatFlightMoney(expense.amountMinor, option.currency)}</strong>
                    </span>
                  </li>
                ))}
                {!option && <li className={`${styles.placeholder} ${slab.slab}`} />}
              </ol>
              {option && <div className={styles.towerName}>
                <strong>{option.airline}</strong>
                <span>{mode === 'demo' ? 'Sample checkout' : option.sourceName ?? 'Fare source'}</span>
              </div>}
            </div>
          ))}
        </div>
      </section>
      <footer className={styles.toolbar}>
        <p className={styles.feedback} role={error ? 'alert' : 'status'}>
          {error || (status === 'complete' ? `${options.length} ${options.length === 1 ? 'fare' : 'fares'} ready to compare`
            : 'Prices appear as sources return them.')}
        </p>
        {status === 'error' && <button type="button" className={styles.next} onClick={() => {
          setProgress(initialFlightProgress)
          setAttempt((value) => value + 1)
        }}>Try again</button>}
        {(status !== 'error' || findings > 0 || canContinueWithoutFares) && <button type="button" className={styles.next}
          disabled={status === 'searching' || (!findings && !canContinueWithoutFares)} onClick={() => onComplete(options)}>
          {nextLabel} <span aria-hidden="true">→</span>
        </button>}
      </footer>
    </section>
  )
}

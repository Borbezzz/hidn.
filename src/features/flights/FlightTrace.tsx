'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { DepartureBoard, departureBoardDuration } from './DepartureBoard'
import { FlightSlab } from './FlightSlab'
import { liveFlightPriceLabel, maxFlightComparisonTowers } from './flight-comparison'
import { flightChargeTone, formatFlightMoney } from './flight-data'
import type { FlightOption, FlightRequest } from './flight-data'
import { flightMotionEnabled, transitionFlight } from './flight-motion'
import { initialFlightProgress, updateFlightProgress } from './flight-search'
import type { FlightHandoff, FlightSearchEvent } from './flight-search'
import { flightStackFrame, flightStackScale, flightStackTotal, layoutFlightStack } from './flight-stack'
import styles from './flight-trace.module.css'
import slab from './flight-slab.module.css'

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
})
const agentStates = { queued: 'Queued', working: 'Checking', complete: 'Done', error: 'Unavailable' }

function AgentHandoff({ boardRef, agentId, optionId, expenseId }: FlightHandoff & {
  boardRef: RefObject<HTMLElement | null>
}) {
  const beamRef = useRef<HTMLSpanElement>(null)
  const [finished, setFinished] = useState(false)

  useLayoutEffect(() => {
    if (finished || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const board = boardRef.current
    const beam = beamRef.current
    const agent = board?.querySelector(`[data-agent-id="${CSS.escape(agentId)}"]`)
    const layer = board?.querySelector<HTMLElement>(
      `[data-option-id="${CSS.escape(optionId)}"][data-expense-id="${CSS.escape(expenseId)}"]`,
    )
    if (!board || !beam || !agent || !layer) return

    const measure = () => {
      const frame = board.getBoundingClientRect()
      const start = agent.getBoundingClientRect()
      const end = (layer.firstElementChild ?? layer).getBoundingClientRect()
      const x = start.left + start.width / 2
      const dx = end.left + end.width / 2 - x
      const dy = end.top - start.bottom
      beam.style.setProperty('--beam-x', `${x - frame.left}px`)
      beam.style.setProperty('--beam-y', `${start.bottom - frame.top}px`)
      beam.style.setProperty('--beam-length', `${Math.hypot(dx, dy)}px`)
      beam.style.setProperty('--beam-angle', `${Math.atan2(dy, dx)}rad`)
      beam.dataset.tone = layer.dataset.tone
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(board)
    return () => observer.disconnect()
  }, [boardRef, agentId, optionId, expenseId, finished])

  return finished ? null : <span ref={beamRef} className={styles.beam} aria-hidden="true" data-handoff={agentId}
    onAnimationEnd={(event) => {
      if (!event.nativeEvent.pseudoElement) setFinished(true)
    }} />
}

type FlightTraceProps = {
  request: FlightRequest
  active: boolean
  legLabel?: string
  nextLabel: string
  canContinueWithoutFares: boolean
  onComplete: (options: readonly FlightOption[]) => void
  onBack: () => void
}

export function FlightTrace({ request, active, legLabel, nextLabel, canContinueWithoutFares, onComplete, onBack }: FlightTraceProps) {
  const [progress, setProgress] = useState(initialFlightProgress)
  const [attempt, setAttempt] = useState(0)
  const [showDeparture, setShowDeparture] = useState(flightMotionEnabled)
  const heading = useRef<HTMLHeadingElement>(null)
  const board = useRef<HTMLElement>(null)
  const { agents, options, status, error, handoffs } = progress
  const id = useId()

  useEffect(() => {
    if (active && (!showDeparture || status !== 'searching')) heading.current?.focus({ preventScroll: true })
  }, [active, showDeparture, status])

  useEffect(() => {
    if (!showDeparture) return
    const timer = window.setTimeout(() => transitionFlight(() => setShowDeparture(false)), departureBoardDuration)
    return () => window.clearTimeout(timer)
  }, [showDeparture])

  useEffect(() => {
    const controller = new AbortController()

    function record(event: FlightSearchEvent) {
      if (!controller.signal.aborted) setProgress((previous) => updateFlightProgress(previous, event))
    }

    async function search() {
      const response = await fetch('/api/flights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request }),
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

    // Skip a discarded mount (including Strict Mode's first pass) before opening paid browser sessions.
    const start = window.setTimeout(() => {
      void search().catch((err: unknown) => {
        const message = err instanceof TypeError ? 'Couldn’t reach the flight search. Check your connection and try again.'
          : err instanceof SyntaxError ? 'The search returned an unreadable response. Try again.'
            : err instanceof Error ? err.message : 'Couldn’t finish the flight search.'
        record({ type: 'error', message })
      })
    }, 0)
    return () => {
      window.clearTimeout(start)
      controller.abort()
    }
  }, [request, attempt])

  const firstFare = options[0]
  const departure = request.departure || firstFare?.departureDate
  const returnDate = request.returnDate || (request.flightUrl ? firstFare?.returnDate : undefined)
  const origin = request.origin || firstFare?.origin
  const destination = request.destination || firstFare?.destination
  const dates = departure && (returnDate
    ? dateFormat.formatRange(new Date(departure), new Date(returnDate))
    : dateFormat.format(new Date(departure)))
  const findings = options.reduce((sum, option) => sum + option.expenses.length, 0)
  const pricedOptions = options.filter(({ expenses }) => expenses.length > 0)
  const visibleOptions = pricedOptions.slice(0, maxFlightComparisonTowers)
  const itemised = visibleOptions.some((option) => option.expenses.length > 1)
  const multipleSources = new Set(pricedOptions.map((option) => option.sourceName)).size > 1
  const frame = flightStackFrame(Math.max(0, ...visibleOptions.map(({ expenses }) => expenses.length)))
  const criteria = request.flightUrl ? [legLabel, dates] : [legLabel, request.trip === 'return' ? 'Return' : 'One way', dates,
    request.flexDays ? `±${request.flexDays} days` : null, request.fareClass, request.departurePeriod,
    `${request.travellers} ${request.travellers === 1 ? 'traveller' : 'travellers'}`]
  const title = status === 'complete' ? 'Your fares are ready' : status === 'error' ? pricedOptions.length ? 'Search interrupted' : 'No fares to show' : 'Finding your fares'

  if (showDeparture && status === 'searching') {
    return <DepartureBoard origin={request.origin} destination={request.destination} legLabel={legLabel} />
  }

  return (
    <section className={styles.root} aria-labelledby={id} data-search-state={status}>
      <header className={styles.toolbar}>
        <button type="button" className={styles.back} onClick={onBack}><span aria-hidden="true">←</span> Edit trip</button>
      </header>
      <div className={styles.stage}>
        <div className={styles.trip}>
          <h1 id={id} ref={heading} tabIndex={-1}>{title}</h1>
          <p className={styles.route}>{origin && destination
            ? <>{origin} <span aria-label="to">→</span> {destination}</>
            : request.flightUrl && new URL(request.flightUrl).hostname.replace(/^www\./, '')}</p>
          <p className={styles.criteria}>{criteria.filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <div className={`${styles.toolbar} ${styles.actions}`}>
        <p className={styles.feedback} role={error ? 'alert' : 'status'}>
          {error || (pricedOptions.length || status === 'complete'
            ? `${pricedOptions.length} ${pricedOptions.length === 1 ? 'fare' : 'fares'} found` : 'Checking fare sources…')}
        </p>
        {status === 'error' && <button type="button" className={styles.next} onClick={() => {
          setProgress(initialFlightProgress)
          setAttempt((value) => value + 1)
        }}>Try again</button>}
        {(status !== 'error' || findings > 0 || canContinueWithoutFares) && <button type="button" className={styles.next}
          disabled={status === 'searching' || (!findings && !canContinueWithoutFares)} onClick={() => onComplete(pricedOptions)}>
          {nextLabel} <span aria-hidden="true">→</span>
        </button>}
      </div>

      <section aria-label="Agents and fare layers" className={styles.findings} ref={board}>
        {agents.length > 0 && (
          <ul className={styles.nodes} aria-label="Search agents">
            {agents.map((agent) => (
              <li className={styles.node} key={agent.id} data-agent-id={agent.id} data-state={agent.status}>
                <div className={styles.nodeHeading}>
                  <span className={styles.dot} aria-hidden="true" />
                  <strong>{agent.label}</strong>
                </div>
                <p><span className={styles.agentState}>{status === 'error' && agent.status === 'working' ? 'Paused' : agentStates[agent.status]}</span>
                  {agent.message && <> · {agent.message}</>}
                </p>
              </li>
            ))}
          </ul>
        )}
        {(status === 'searching' || pricedOptions.length > 0) && <>
          <div className={styles.findingsHeading}>
            <p>{itemised ? 'Price breakdown' : 'Listed prices before extras'}</p>
            {itemised && <ul className={styles.legend} aria-label="Price categories">
              <li data-tone="required">Required</li>
              <li data-tone="addon">Add-on</li>
              <li data-tone="extra">Optional extra</li>
            </ul>}
          </div>
          <div className={styles.towers} style={{ '--stack-frame': `${frame}px` } as CSSProperties}>
            {(visibleOptions.length ? visibleOptions : [null, null, null]).map((option, index) => (
              <div className={styles.tower} key={option?.id ?? index} aria-hidden={!option || undefined}
                data-fed={Boolean(option?.sourceAgentId)}>
                <ol className={slab.plot} aria-label={option ? `${option.airline} price layers` : undefined}>
                  {option && layoutFlightStack(option.expenses, flightStackScale(visibleOptions, option), frame)
                    .layers.map((layer, level) => (
                      <li className={`${slab.charge} ${styles.layer}`} data-tone={flightChargeTone(layer.expense)}
                        key={layer.expense.id} style={{ bottom: layer.bottom, zIndex: level + 1 }}
                        data-option-id={option.id} data-expense-id={layer.expense.id}>
                        <FlightSlab layer={layer} currency={option.currency} />
                      </li>
                    ))}
                  {!option && <li className={`${styles.placeholder} ${slab.slab}`}>
                    <span className={slab.glass} aria-hidden="true"><span className={slab.top} /></span>
                  </li>}
                </ol>
                {option && <div className={styles.towerName}>
                  <strong>{option.airline}</strong>
                  <span>{option.departureTime} · {liveFlightPriceLabel(option)}</span>
                </div>}
              </div>
            ))}
          </div>
        </>}
        {pricedOptions.length > 0 && <ol className={styles.fares} aria-label="Fares found">
          {pricedOptions.map((option) => (
            <li key={option.id}>
              <span>{option.airline}<small>{multipleSources && option.sourceName && option.sourceName !== option.airline && `${option.sourceName} · `}
                {option.routeLegs?.[0]?.origin} {option.departureTime} → {option.routeLegs?.[0]?.destination} {option.arrivalTime}
                {option.separateTickets && ' · Separate tickets'}</small></span>
              <strong>{option.startingPrice && 'From '}{formatFlightMoney(flightStackTotal(option.expenses), option.currency)}</strong>
            </li>
          ))}
        </ol>}
        {active && handoffs.filter(({ optionId }) => visibleOptions.some(({ id }) => id === optionId)).map((handoff) => (
          <AgentHandoff key={`${handoff.optionId}:${handoff.expenseId}`} boardRef={board} {...handoff} />
        ))}
      </section>
    </section>
  )
}

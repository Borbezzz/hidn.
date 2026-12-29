'use client'

import dynamic from 'next/dynamic'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { Expense, SceneView } from '../../lib/contracts'
import { visualTokens } from '../../lib/visual-tokens'
import type { SceneLayer } from '../scene/scene-layout'
import { FlightEvidence } from './FlightEvidence'
import { FlightRouteMap } from './FlightRouteMap'
import { FlightSlab } from './FlightSlab'
import type { FlightMapLeg } from './flight-route-map'
import { flightLayerKey, flightTotal, liveFlightPriceLabel, maxFlightComparisonTowers, rankFlightOptions, toggleComparedFare } from './flight-comparison'
import { flightChargeTone, formatFlightMoney, type FlightCheckoutUpdate, type FlightOption, type FlightRequest } from './flight-data'
import { transitionFlight } from './flight-motion'
import { flightStackFrame, flightStackScale, layoutFlightStack } from './flight-stack'
import styles from './flight-comparison.module.css'
import slab from './flight-slab.module.css'

const CheckoutScene = dynamic(() => import('../scene/CheckoutScene').then(({ CheckoutScene }) => CheckoutScene), {
  ssr: false,
  loading: () => <p role="status">Opening price breakdown…</p>,
})

const noRemovals: readonly string[] = []
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const percentage = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 })
const flightColors = {
  required: visualTokens['flight-required-face'],
  addon: visualTokens['flight-addon-face'],
  extra: visualTokens['flight-extra-face'],
}
type Layer = { optionId: string; expenseId: string; showScreenshot: boolean }

const narrowComparison = '(max-width: 66rem)'
function subscribeToWidth(onChange: () => void) {
  const media = window.matchMedia(narrowComparison)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
const isNarrowComparison = () => window.matchMedia(narrowComparison).matches
const isWideOnServer = () => false

function tripDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}

function FlightSchedule({ option, inbound = false }: { option: FlightOption; inbound?: boolean }) {
  const schedule = inbound ? option.inbound : option
  if (!schedule) return null
  const route = option.routeLegs?.[inbound ? 1 : 0]
  const stops = route?.stops ?? option.stops
  const date = inbound ? option.returnDate : option.departureDate
  const offset = schedule.arrivalDayOffset
  return (
    <div className={styles.schedule}>
      <p>{date && tripDay(date)}{date && ' · '}{schedule.duration}
        {stops !== undefined && (stops ? ` · ${stops} ${stops === 1 ? 'stop' : 'stops'}` : ' · Nonstop')}</p>
      <div>
        <span>{route?.origin} <strong>{schedule.departureTime}</strong></span>
        <span className={styles.arrow} aria-label="to">→</span>
        <span>{route?.destination} <strong>{schedule.arrivalTime}</strong>{offset ? <sup>{offset > 0 && '+'}{offset}</sup> : null}</span>
      </div>
    </div>
  )
}

function FlightTreemap({ layers, amount, highlightedId, onHover, onSelect }: {
  layers: SceneLayer[]
  amount: (expense: Expense) => string
  highlightedId: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
}) {
  const size = 196
  const inset = 14
  const padding = 10
  const tiles = layers.flatMap(({ tile, expense }) => {
    if (!tile) return []
    const width = tile.width * size
    const height = tile.depth * size
    const price = amount(expense)
    return [{
      expense, price, width, height,
      x: inset + (tile.x + 0.5) * size,
      y: (tile.z + 0.5) * size,
      inline: width >= Math.max(expense.label.length, price.length) * 7.4 + padding * 2 && height >= 56,
    }]
  })
  const callouts = tiles.filter(({ inline }) => !inline).sort((left, right) => left.y - right.y)
  const width = callouts.length ? 382 : size + inset * 2
  const height = Math.max(270, callouts.length * 46 + 22)
  const offset = (height - size) / 2
  return (
    <svg className={styles.treemap} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {tiles.map(({ expense, x, y, width: w, height: h }) => (
        <rect key={expense.id} x={x - w / 2 + 1} y={y + offset - h / 2 + 1}
          width={Math.max(0, w - 2)} height={Math.max(0, h - 2)} rx="2" fill={flightColors[flightChargeTone(expense)]}
          data-chip={expense.id} data-highlighted={highlightedId === expense.id}
          onPointerEnter={() => onHover(expense.id)} onPointerLeave={() => onHover(null)} onClick={() => onSelect(expense.id)} />
      ))}
      {callouts.map(({ expense, price, x, y }, index) => {
        const startY = y + offset
        const endY = (height - (callouts.length - 1) * 46) / 2 + index * 46
        return (
          <g key={expense.id} data-leader="" data-highlighted={highlightedId === expense.id}>
            <path d={`M ${x} ${startY} H 216 L 231 ${endY} H 239`} />
            <circle cx={x} cy={startY} r="2" />
            <foreignObject x="244" y={endY - 22} width="132" height="44">
              <div className={styles.chipCallout}><span>{expense.label}</span><strong>{price}</strong></div>
            </foreignObject>
          </g>
        )
      })}
      {tiles.filter(({ inline }) => inline).map(({ expense, price, x, y, width, height }) => (
        <foreignObject key={expense.id} x={x - width / 2 + padding} y={y + offset - height / 2 + padding}
          width={width - padding * 2} height={height - padding * 2}>
          <div className={styles.chipLabel}><span>{expense.label}</span><strong>{price}</strong></div>
        </foreignObject>
      ))}
    </svg>
  )
}

function Breakdown({ fare, selectedId, removeIds, onSelect, onClose }: {
  fare: FlightOption
  selectedId: string | null
  removeIds: readonly string[]
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const [view, setView] = useState<SceneView>('stack')
  const [settledView, setSettledView] = useState<SceneView | null>(null)
  const [returning, setReturning] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const positiveTotal = flightTotal(fare.expenses.filter(({ amountMinor }) => amountMinor > 0), removeIds)
  function amount(expense: Expense) {
    const money = formatFlightMoney(expense.amountMinor, fare.currency)
    return positiveTotal && expense.amountMinor > 0 ? `${money} · ${percentage.format(expense.amountMinor / positiveTotal)}` : money
  }

  useEffect(() => heading.current?.focus(), [])

  function viewSettled(next: SceneView) {
    setSettledView(next)
    if (next !== 'stack') return
    if (returning) onClose()
    else setView('treemap')
  }

  return (
    <section className={styles.breakdown} aria-label="Price breakdown">
      <div className={styles.breakdownHead}>
        <h2 ref={heading} tabIndex={-1}>{fare.airline} price breakdown</h2>
        <button type="button" className={styles.back} onClick={() => {
          if (view === 'stack') onClose()
          else {
            setReturning(true)
            setView('stack')
          }
        }}>Back to layers</button>
      </div>
      <CheckoutScene expenses={fare.expenses} selectedId={selectedId} removeIds={removeIds}
        view={view} canEdit={false} onSelect={onSelect} onRemove={() => {}} onViewSettled={viewSettled}
        presentation={{
          color: (expense) => flightColors[flightChargeTone(expense)],
          label: amount,
          treemap: (layers, highlightedId, onHover) => (
            <FlightTreemap layers={layers} amount={amount} highlightedId={highlightedId} onHover={onHover} onSelect={onSelect} />
          ),
        }} />
      {settledView === 'treemap' && <p>Tile area shows each positive charge’s share of the total.</p>}
    </section>
  )
}

export function FlightComparison({ request, options: quotes, mapLegs, legIndex, active = true, onBack }: {
  request: FlightRequest
  options: readonly FlightOption[]
  mapLegs: readonly FlightMapLeg[]
  legIndex: number
  active?: boolean
  onBack: () => void
}) {
  const [selected, setSelected] = useState<Layer | null>(null)
  const [checkouts, setCheckouts] = useState<Record<string, FlightCheckoutUpdate & { originalTotal: number }>>({})
  const [checkoutStatus, setCheckoutStatus] = useState<Record<string, string>>({})
  const [workingCheckout, setWorkingCheckout] = useState<string | null>(null)
  const checkoutRequest = useRef<AbortController | null>(null)
  useEffect(() => () => checkoutRequest.current?.abort(), [])
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [comparedIds, setComparedIds] = useState<readonly string[]>(() =>
    rankFlightOptions(quotes).slice(0, 2).map(({ option }) => option.id))
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [focusedFare, setFocusedFare] = useState<string | null>(null)
  const [breakdown, setBreakdown] = useState<string | null>(null)
  const narrow = useSyncExternalStore(subscribeToWidth, isNarrowComparison, isWideOnServer)
  const root = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const headingId = useId()

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true })
  }, [active])

  const options = quotes.map((quote): FlightOption => {
    const prepared = checkouts[quote.id]
    return prepared ? { ...quote, expenses: prepared.expenses, evidence: prepared.evidence,
      currency: prepared.currency, sourceName: prepared.evidence.fare?.sourceName ?? quote.sourceName,
      checkoutPrepared: true,
      checkoutPricing: prepared.missing?.length ? { status: 'partial', note: prepared.note } : undefined } : quote
  })
  const fare = options.find(({ id }) => id === selected?.optionId)
  const detail = options.find(({ id }) => id === breakdown)
  const activeExpense = fare?.expenses.find(({ id }) => id === selected?.expenseId)
  const activeRemoved = Boolean(fare && activeExpense && drafts[fare.id]?.includes(activeExpense.id))
  const activeKey = activeExpense ? flightLayerKey(activeExpense) : null
  const ranked = rankFlightOptions(options, drafts)
  const prices = rankFlightOptions(quotes).filter(({ option }) => comparedIds.includes(option.id))
    .map(({ option: quote }) => {
      const option = options.find(({ id }) => id === quote.id) ?? quote
      return { option, total: flightTotal(option.expenses, drafts[option.id]) }
    })
  const frame = flightStackFrame(Math.max(0, ...options.map(({ expenses }) => expenses.length)))
  const itemised = prices.some(({ option }) => option.expenses.length > 1)
  const canCompare = prices.length > 1 && new Set(prices.map(({ option }) => option.currency ?? 'GBP')).size === 1
    && prices.every(({ option }) => !option.startingPrice && option.checkoutPricing?.status !== 'partial'
      && liveFlightPriceLabel(option, drafts[option.id]) === liveFlightPriceLabel(prices[0].option, drafts[prices[0].option.id]))
  const lowestTotal = Math.min(...prices.map(({ total }) => total))
  const currencies = new Set(ranked.map(({ option }) => option.currency ?? 'GBP'))
  const origin = request.origin || options[0]?.origin
  const destination = request.destination || options[0]?.destination
  const departure = request.departure || options[0]?.departureDate
  const returnDate = request.returnDate || (request.flightUrl ? options[0]?.returnDate : undefined)

  function selectLayer(optionId: string, expenseId: string, showScreenshot = false) {
    setExpandedId(optionId)
    setSelected({ optionId, expenseId, showScreenshot })
  }

  function toggleStack(option: FlightOption) {
    if (expandedId === option.id) {
      setExpandedId(null)
      setSelected(null)
      return
    }
    const baseFare = option.expenses.find(({ id }) => id === 'fare') ?? option.expenses[0]
    if (baseFare) selectLayer(option.id, baseFare.id)
  }

  function checkFare(optionId: string) {
    setComparedIds((current) => toggleComparedFare(current, optionId))
    if (expandedId === optionId) {
      setExpandedId(null)
      setSelected(null)
    }
  }

  function focusLayer(optionId: string, expenseId: string, removed = false, scroll = false) {
    const dataAttribute = removed ? 'data-undo-layer' : 'data-layer'
    requestAnimationFrame(() => {
      root.current?.querySelector<HTMLButtonElement>(
        `[${dataAttribute}="${CSS.escape(optionId + ':' + expenseId)}"]`,
      )?.focus({ preventScroll: !scroll })
    })
  }

  function closeEvidence() {
    if (selected && !detail) {
      focusLayer(selected.optionId, selected.expenseId, activeRemoved)
      setExpandedId(null)
    }
    setSelected(null)
  }

  async function prepareCheckout(option: FlightOption, change?: { id: string; selected: boolean }) {
    const current = checkouts[option.id]
    const token = change ? current?.token : option.checkoutOffer
    if (!token || checkoutRequest.current) return
    const controller = new AbortController()
    checkoutRequest.current = controller
    setWorkingCheckout(option.id)
    setCheckoutStatus((previous) => ({ ...previous, [option.id]: change
      ? 'Updating the add-on at the airline…' : 'Preparing a guest checkout at the airline…' }))
    setCheckouts((previous) => {
      const old = previous[option.id]
      return old ? { ...previous, [option.id]: { ...old, link: undefined } } : previous
    })
    try {
      const response = await fetch('/api/flights/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ token, change }),
      })
      const result: { checkout?: FlightCheckoutUpdate; error?: string } = await response.json()
      if (!response.ok || !result.checkout) throw new Error(result.error || 'The merchant checkout could not be confirmed.')
      const updated = result.checkout
      const kept = new Set(updated.expenses.map(({ id }) => id))
      const removed = change ? option.expenses.filter(({ id }) => !kept.has(id)
        && (id === change.id || drafts[option.id]?.includes(id))) : []
      setCheckouts((previous) => ({ ...previous, [option.id]: {
        ...updated, expenses: [...updated.expenses, ...removed],
        evidence: { ...(change ? current?.evidence : {}), ...updated.evidence },
        originalTotal: change && current ? current.originalTotal : flightTotal(updated.expenses),
      } }))
      setDrafts((previous) => ({ ...previous, [option.id]: removed.map(({ id }) => id) }))
      setCheckoutStatus((previous) => ({ ...previous, [option.id]: updated.note }))
      if (change) {
        selectLayer(option.id, change.id)
        focusLayer(option.id, change.id, !change.selected, narrow)
      } else {
        setSelected(null)
      }
    } catch (error) {
      if (!controller.signal.aborted) setCheckoutStatus((previous) => ({ ...previous, [option.id]: error instanceof Error
        ? error.message : 'The merchant checkout could not be confirmed.' }))
    } finally {
      checkoutRequest.current = null
      setWorkingCheckout(null)
    }
  }

  function removeExpense(option: FlightOption, expense: Expense) {
    if (!expense.removable || expense.amountMinor <= 0) return
    if (option.checkoutPrepared) {
      void prepareCheckout(option, { id: expense.id, selected: false })
      return
    }
    setDrafts((previous) => {
      const removed = previous[option.id] ?? noRemovals
      return removed.includes(expense.id) ? previous : { ...previous, [option.id]: [...removed, expense.id] }
    })
    selectLayer(option.id, expense.id)
    focusLayer(option.id, expense.id, true, narrow)
  }

  function undoExpense(optionId: string, expenseId: string) {
    const option = options.find(({ id }) => id === optionId)
    if (option?.checkoutPrepared) {
      void prepareCheckout(option, { id: expenseId, selected: true })
      return
    }
    setDrafts((previous) => ({
      ...previous, [optionId]: (previous[optionId] ?? noRemovals).filter((id) => id !== expenseId),
    }))
    selectLayer(optionId, expenseId)
    focusLayer(optionId, expenseId, false, narrow)
  }

  function closeBreakdown(option: FlightOption) {
    transitionFlight(() => {
      setBreakdown(null)
      requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>(
        `[data-breakdown-action="${CSS.escape(option.id)}"]`,
      )?.focus())
    })
  }

  const inspection = fare && activeExpense && (
    <div className={styles.inspection}>
      <FlightEvidence fare={fare} expense={activeExpense} screenshotRequest={selected?.showScreenshot ? selected : undefined}>
        <div className={styles.inspectionActions}>
          {!detail && activeExpense.removable && activeExpense.amountMinor > 0 && !activeRemoved && (
            <button type="button" className={styles.removeButton}
              disabled={Boolean(workingCheckout && fare.checkoutPrepared)} onClick={() => removeExpense(fare, activeExpense)}
              aria-label={`Remove ${activeExpense.label.toLowerCase()} ${fare.checkoutPrepared ? 'at airline' : 'from plan'}`}>Remove</button>
          )}
          {activeRemoved && <p className={styles.removedNote} role="status">
            {fare.checkoutPrepared ? 'Removed at airline' : 'Removed from your plan'}
          </p>}
          <button type="button" className={styles.back} aria-label="Close evidence" onClick={closeEvidence}>Close</button>
        </div>
      </FlightEvidence>
    </div>
  )

  return (
    <section className={styles.comparison} ref={root} aria-labelledby={headingId} onKeyDown={(event) => {
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('dialog'))) return
      if (detail) closeBreakdown(detail)
      else if (selected) closeEvidence()
    }}>
      <header className={styles.heading}>
        <div className={styles.topline}>
          <button type="button" className={styles.back} onClick={onBack}>← <span>Back to activity</span></button>
        </div>
        <div className={styles.routeHero} data-map={!detail}>
          <div>
            <h1 id={headingId} ref={heading} tabIndex={-1}>
              {origin && destination
                ? <>{origin} <span className={styles.arrow} aria-hidden="true">→</span><span className={styles.srOnly}> to </span> {destination}</>
                : 'Linked fares'}
            </h1>
            <p className={styles.routeDetails}>
              {departure && tripDay(departure)}{returnDate && ` – ${tripDay(returnDate)}`}
              {!request.flightUrl && <> · {request.trip === 'return' ? 'Return' : 'One way'} · {request.fareClass}
                {' · '}{request.travellers} {request.travellers === 1 ? 'traveller' : 'travellers'}</>}
            </p>
          </div>
          {!detail && <FlightRouteMap legs={mapLegs} activeLeg={legIndex} activeOptionId={focusedFare ?? expandedId} />}
        </div>
      </header>

      <div className={styles.workspace} data-breakdown={Boolean(detail)}
        onFocus={(event) => setFocusedFare(event.target.matches(':focus-visible')
          ? event.target.closest<HTMLElement>('[data-route-fare]')?.dataset.routeFare ?? null
          : null)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocusedFare(null)
        }}>
        {(!detail || inspection) && (
          <aside className={`${styles.rail}${detail ? '' : ' flight-glass-panel'}`} aria-label="Fares and evidence">
            {(!narrow || detail) && inspection}
            {!detail && (
              <section className={styles.farePicker} aria-label="Available fares">
                <h2>Choose fares</h2>
                <p id={`${headingId}-choices`} role="status">
                  {comparedIds.length} of {maxFlightComparisonTowers} selected
                  {comparedIds.length === maxFlightComparisonTowers ? ' · Uncheck one to switch' : ''}
                  {currencies.size > 1 ? ' · Grouped by currency' : ''}
                </p>
                <ul className={styles.fareList}>
                  {ranked.map(({ option, total }) => {
                    const checked = comparedIds.includes(option.id)
                    return (
                      <li key={option.id} data-route-fare={option.id}>
                        <label className={styles.fareChoice}>
                          <input type="checkbox" checked={checked} onChange={() => checkFare(option.id)}
                            disabled={!checked && comparedIds.length >= maxFlightComparisonTowers}
                            aria-describedby={`${headingId}-choices`} />
                          <strong>{option.airline}</strong>
                          <span className={styles.listPrice}>{option.startingPrice && 'From '}{formatFlightMoney(total, option.currency)}</span>
                          <small>
                            {option.departureDate && request.flexDays ? `${tripDay(option.departureDate)} · ` : ''}
                            {option.routeLegs?.[0]?.origin} {option.departureTime} → {option.routeLegs?.[0]?.destination} {option.arrivalTime}
                            {option.inbound && ` · Back ${option.inbound.departureTime}`}
                          </small>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </aside>
        )}
        <div className={styles.main}>
          {detail ? (
            <Breakdown key={detail.id} fare={detail} removeIds={drafts[detail.id] ?? noRemovals}
              selectedId={selected?.optionId === detail.id ? selected.expenseId : null}
              onSelect={(id) => selectLayer(detail.id, id, true)} onClose={() => closeBreakdown(detail)} />
          ) : (
            <>
              <div className={styles.boardHead}>
                <h2>{options.length === 1 ? 'Sourced fare' : 'Compare fares'}</h2>
                {itemised && <ul className={styles.legend} aria-label="Price layer categories">
                  <li data-tone="required">Required</li>
                  <li data-tone="addon">Add-on</li>
                  <li data-tone="extra">Extra</li>
                </ul>}
              </div>
              {prices.length ? <div className={styles.chart}>
                <ul className={styles.options} aria-label="Selected fares" data-itemised={itemised}
                  style={{ '--stack-frame': `${frame}px`, '--tower-count': prices.length } as CSSProperties}>
                  {prices.map(({ option, total }) => {
                    const removed = drafts[option.id] ?? noRemovals
                    const stack = layoutFlightStack(option.expenses, flightStackScale(prices.map((price) => price.option), option), frame, removed)
                    const savings = (checkouts[option.id]?.originalTotal ?? flightTotal(option.expenses)) - total
                    const difference = total - lowestTotal
                    const expanded = expandedId === option.id
                    const detailsId = `${headingId}-${option.id}-details`
                    const totalLabel = liveFlightPriceLabel(option, removed)
                    const layoverPrice = request.timeValuePerHour && option.layoverMinutes
                      ? formatFlightMoney(Math.round(request.timeValuePerHour * 100 * option.layoverMinutes / 60))
                      : null
                    return (
                      <li key={option.id} className={styles.tower} data-expanded={expanded} data-route-fare={option.id}>
                        <header className={styles.fareHead}>
                          <h3><button type="button" className={styles.towerToggle} aria-expanded={expanded}
                            aria-controls={detailsId} onClick={() => toggleStack(option)}>{option.airline}<span aria-hidden="true">›</span></button></h3>
                          <FlightSchedule option={option} />
                          <FlightSchedule option={option} inbound />
                          {option.startingPrice ? <p className={styles.ticketNote}>Choose return at source</p>
                            : option.returnDate && !option.inbound && <p>Return on {tripDay(option.returnDate)}</p>}
                          {option.separateTickets && <p className={styles.ticketNote}>Two separate tickets</p>}
                          <p className={styles.fareTotal} aria-live="polite">
                            <strong>{option.startingPrice && <small>From </small>}{formatFlightMoney(total, option.currency)}</strong>
                          </p>
                          <p className={styles.priceContext}>
                            {totalLabel}
                            {totalLabel && canCompare && ' · '}
                            {canCompare && (difference ? `+${formatFlightMoney(difference, option.currency)} vs lowest`
                              : <strong>Lowest selected</strong>)}
                          </p>
                        </header>
                        {itemised ? <div className={`${slab.plot} ${styles.stack}`} aria-label={`${option.airline} price layers`}>
                          {stack.layers.map((layer, index) => {
                            const { expense } = layer
                            const key = flightLayerKey(expense)
                            const isSelected = selected?.optionId === option.id && selected.expenseId === expense.id
                            const tone = flightChargeTone(expense)
                            const label = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
                            return (
                              <button type="button" className={`${styles.layer} ${slab.charge}`} key={expense.id}
                                data-layer={option.id + ':' + expense.id} data-tone={tone} data-match={activeKey === key}
                                aria-label={`${option.airline}, ${expense.label}, ${formatFlightMoney(expense.amountMinor, option.currency)}, ${label}`}
                                aria-pressed={isSelected}
                                style={{ bottom: layer.bottom, '--level': index } as CSSProperties}
                                onClick={() => selectLayer(option.id, expense.id, true)}
                              >
                                <FlightSlab layer={layer} currency={option.currency} />
                              </button>
                            )
                          })}
                        </div> : <button type="button" className={styles.priceSource}
                          data-layer={option.id + ':' + option.expenses[0].id} aria-expanded={expanded}
                          aria-controls={detailsId} onClick={() => toggleStack(option)}>
                          {expanded ? 'Hide source' : 'View source'} <span aria-hidden="true">→</span>
                        </button>}
                        <div className={styles.fareFoot} id={detailsId}>
                          {expanded && <div className={styles.stackDetails}>
                            {itemised && option.sourceName && <p>{option.sourceName}</p>}
                            {option.checkoutPricing && option.checkoutPricing.status !== 'verified' && !checkoutStatus[option.id]
                              && <p>{option.checkoutPricing.note}</p>}
                            {option.expenses.length > 1 && <button type="button" className={styles.back} data-breakdown-action={option.id}
                              onClick={() => transitionFlight(() => setBreakdown(option.id))}
                              aria-label={`View price breakdown for ${option.airline}`}>Price breakdown <span aria-hidden="true">↗</span></button>}
                            {option.checkoutOffer && (
                              <>
                                {checkouts[option.id]?.link && workingCheckout !== option.id ? (
                                  <a className={`${styles.back} ${styles.checkoutAction}`} href={checkouts[option.id].link}
                                    target="_blank" rel="noopener noreferrer">Continue at airline <span aria-hidden="true">↗</span></a>
                                ) : (
                                  <button type="button" className={`${styles.back} ${styles.checkoutAction}`} disabled={Boolean(workingCheckout)}
                                    onClick={() => void prepareCheckout(option)}>
                                    {option.checkoutPrepared ? 'Prepare again' : 'Prepare live checkout'}
                                  </button>
                                )}
                                {checkoutStatus[option.id] && <p role="status">{checkoutStatus[option.id]}</p>}
                              </>
                            )}
                          </div>}
                          {savings > 0 && <p className={styles.savings}>{formatFlightMoney(-savings, option.currency)} vs original fare</p>}
                          {layoverPrice && <p className={styles.layover}>Longest stop · {layoverPrice} in travel time</p>}
                          {removed.length > 0 && (
                            <ul className={styles.removed} aria-label={`${option.airline} removed charges`}>
                              {option.expenses.filter(({ id }) => removed.includes(id)).map((expense) => (
                                <li key={expense.id}>
                                  <span>{expense.label} removed</span>
                                  <button type="button" className={styles.back} data-undo-layer={option.id + ':' + expense.id}
                                    aria-label={`Undo ${expense.label} for ${option.airline}`} disabled={Boolean(workingCheckout && option.checkoutPrepared)}
                                    onClick={() => undoExpense(option.id, expense.id)}>Undo</button>
                                </li>
                              ))}
                            </ul>
                          )}
                          {narrow && fare?.id === option.id && inspection}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div> : <p className={styles.emptyComparison}>Choose a fare to see its price and source.</p>}
            </>
          )}
        </div>

      </div>
    </section>
  )
}

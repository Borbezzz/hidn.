'use client'

import dynamic from 'next/dynamic'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import type { Expense, SceneView } from '../../lib/contracts'
import type { SceneLayer } from '../scene/scene-layout'
import { FlightEvidence } from './FlightEvidence'
import { FlightRouteMap } from './FlightRouteMap'
import { FlightSlab } from './FlightSlab'
import type { FlightMapLeg } from './flight-route-map'
import { flightLayerKey, flightTotal, maxFlightComparisonTowers, rankFlightOptions, toggleComparedFare } from './flight-comparison'
import { flightChargeTone, formatFlightMoney, type FlightCheckoutUpdate, type FlightOption, type FlightRequest } from './flight-data'
import type { FlightSearchMode } from './flight-search'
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
const flightColors = { required: '#49cba2', addon: '#f2c969', extra: '#fb8780' }
type Layer = { optionId: string; expenseId: string }
type PointerStart = Layer & { pointerId: number; x: number; y: number; target: HTMLButtonElement }
type Drag = Layer & { over: boolean }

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
    <section className={`${styles.breakdown} flight-glass-panel`} aria-label="Price breakdown">
      <div className={styles.breakdownHead}>
        <h2 ref={heading} tabIndex={-1}>{fare.airline} price breakdown</h2>
        <button type="button" className={`${styles.glassAction} flight-glass-panel`} onClick={() => {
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
      {fare.expenses.some(({ id }) => !removeIds.includes(id) && fare.evidence?.[id]?.estimated)
        && <p>Add-on prices are demo estimates.</p>}
    </section>
  )
}

export function FlightComparison({ request, options: quotes, mode, mapLegs, legIndex, active = true, onBack }: {
  request: FlightRequest
  options: readonly FlightOption[]
  mode: FlightSearchMode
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
  const [comparedIds, setComparedIds] = useState<readonly string[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [focusedFare, setFocusedFare] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [breakdown, setBreakdown] = useState<string | null>(null)
  const narrow = useSyncExternalStore(subscribeToWidth, isNarrowComparison, isWideOnServer)
  const pointer = useRef<PointerStart | null>(null)
  const skipClick = useRef(false)
  const tray = useRef<HTMLDivElement>(null)
  const dragLabel = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const headingId = useId()

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true })
  }, [active])

  const options = quotes.map((quote) => {
    const prepared = checkouts[quote.id]
    return prepared ? { ...quote, expenses: prepared.expenses, evidence: prepared.evidence,
      currency: prepared.currency, sourceName: prepared.evidence.fare?.sourceName ?? quote.sourceName,
      checkoutPrepared: true, capturedFare: false } : quote
  })
  const demo = mode === 'demo'
  const fare = options.find(({ id }) => id === selected?.optionId)
  const detail = options.find(({ id }) => id === breakdown)
  const activeExpense = fare?.expenses.find(({ id }) => id === selected?.expenseId)
  const activeRemoved = Boolean(fare && activeExpense && drafts[fare.id]?.includes(activeExpense.id))
  const activeKey = activeExpense ? flightLayerKey(activeExpense) : null
  const draggedExpense = options.find(({ id }) => id === drag?.optionId)?.expenses.find(({ id }) => id === drag?.expenseId)
  const sourceLabel = demo ? 'Sample fares' : 'Live search'
  const baseline = rankFlightOptions(options)
  const ranked = rankFlightOptions(options, drafts)
  const prices = baseline.filter(({ option }) => comparedIds.includes(option.id))
    .map(({ option }) => ({ option, total: flightTotal(option.expenses, drafts[option.id]) }))
  const removableFares = prices.filter(({ option }) => option.expenses.some(({ removable, amountMinor }) => removable && amountMinor > 0))
  const canRemove = removableFares.some(({ option }) => option.expenses
    .some(({ id, removable, amountMinor }) => removable && amountMinor > 0 && !drafts[option.id]?.includes(id)))
  const frame = flightStackFrame(Math.max(0, ...options.map(({ expenses }) => expenses.length)))
  const canCompare = prices.length > 1 && new Set(prices.map(({ option }) => option.currency ?? 'GBP')).size === 1
    && prices.every(({ option }) => Boolean(option.capturedFare) === Boolean(prices[0].option.capturedFare)
      && Boolean(option.checkoutPrepared) === Boolean(prices[0].option.checkoutPrepared))
  const lowestTotal = Math.min(...prices.map(({ total }) => total))
  const currencies = new Set(ranked.map(({ option }) => option.currency ?? 'GBP'))
  const origin = request.origin || options[0]?.origin
  const destination = request.destination || options[0]?.destination
  const departure = request.departure || options[0]?.departureDate
  const returnDate = request.returnDate || (request.flightUrl ? options[0]?.returnDate : undefined)

  function selectLayer(optionId: string, expenseId: string) {
    setExpandedId(optionId)
    setSelected({ optionId, expenseId })
  }

  function toggleStack(optionId: string) {
    setExpandedId((current) => current === optionId ? null : optionId)
    setSelected(null)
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
    if (selected && !detail) focusLayer(selected.optionId, selected.expenseId, activeRemoved)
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

  function overTray(x: number, y: number) {
    const rect = tray.current?.getBoundingClientRect()
    return rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }

  function endDrag() {
    const active = pointer.current
    pointer.current = null
    if (active?.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId)
    setDrag(null)
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, optionId: string, expense: Expense) {
    if (!event.isPrimary || event.button !== 0 || pointer.current) return
    skipClick.current = false
    if (!expense.removable || expense.amountMinor <= 0) return
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    pointer.current = { optionId, expenseId: expense.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, target }
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = pointer.current
    if (active?.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - active.x, event.clientY - active.y) < 8 && !skipClick.current) return
    skipClick.current = true
    const over = Boolean(overTray(event.clientX, event.clientY))
    const labelStyle = dragLabel.current?.style
    if (labelStyle) {
      labelStyle.left = `clamp(5rem, ${event.clientX}px, 100% - 5rem)`
      labelStyle.top = `${Math.max(55, event.clientY)}px`
    }
    setDrag((current) => current?.over === over ? current : { optionId: active.optionId, expenseId: active.expenseId, over })
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>, option: FlightOption, expense: Expense) {
    if (pointer.current?.pointerId !== event.pointerId) return
    const drop = skipClick.current && overTray(event.clientX, event.clientY)
    endDrag()
    if (drop) removeExpense(option, expense)
  }

  function cancelDrag(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current?.pointerId === event.pointerId) endDrag()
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
    <div className={`${styles.inspection}${narrow && !detail ? ' flight-glass-panel' : ''}`}>
      <FlightEvidence fare={fare} expense={activeExpense} mode={mode}>
        <div className={styles.inspectionActions}>
          {!detail && activeExpense.removable && activeExpense.amountMinor > 0 && !activeRemoved && (
            <button type="button" className={styles.removeButton} disabled={Boolean(workingCheckout && fare.checkoutPrepared)} onClick={() => removeExpense(fare, activeExpense)}>
              Remove {activeExpense.label.toLowerCase()} {fare.checkoutPrepared ? 'at airline' : 'from plan'}
            </button>
          )}
          {activeRemoved && <p className={styles.removedNote} role="status">Removed from your plan</p>}
          <button type="button" className={styles.back} onClick={closeEvidence}>Close evidence</button>
        </div>
      </FlightEvidence>
    </div>
  )

  return (
    <section className={styles.comparison} ref={root} aria-labelledby={headingId} onKeyDown={(event) => {
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('dialog'))) return
      if (pointer.current) endDrag()
      else if (detail) closeBreakdown(detail)
      else if (selected) closeEvidence()
    }}>
      <header className={styles.heading}>
        <div className={styles.topline}>
          <button type="button" className={styles.back} onClick={onBack}>← <span>Back to activity</span></button>
          <span className={styles.mode}>{sourceLabel}</span>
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
          <aside className={`${styles.rail} flight-glass-panel`} aria-label="Fares and evidence">
            {(!narrow || detail) && inspection}
            {!detail && (
              <section className={styles.farePicker} aria-label="Available fares">
                <h2>Choose fares</h2>
                <p id={`${headingId}-choices`} role="status">
                  {comparedIds.length} of {maxFlightComparisonTowers} selected
                  {currencies.size > 1 ? ' · Grouped by currency' : ''}
                </p>
                <ul className={styles.fareList}>
                  {ranked.map(({ option, total }) => {
                    const checked = comparedIds.includes(option.id)
                    const hasEstimates = option.expenses.some(({ id }) => option.evidence?.[id]?.estimated && !drafts[option.id]?.includes(id))
                    return (
                      <li key={option.id} data-route-fare={option.id}>
                        <label className={styles.fareChoice}>
                          <input type="checkbox" checked={checked} onChange={() => checkFare(option.id)}
                            disabled={!checked && comparedIds.length >= maxFlightComparisonTowers}
                            aria-describedby={`${headingId}-choices`} />
                          <strong>{option.airline}</strong>
                          <span className={styles.listPrice}>{hasEstimates && '≈'}{formatFlightMoney(total, option.currency)}</span>
                          <small>{option.checkoutPrepared ? 'Airline checkout · ' : option.capturedFare ? `${option.sourceName} ${option.evidence?.fare?.imageUrl ? 'capture' : 'quote'} · ` : demo ? 'Sample checkout · '
                            : option.sourceName && option.sourceName !== option.airline ? `${option.sourceName} · ` : ''}{option.departureTime} – {option.arrivalTime}</small>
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
              onSelect={(id) => selectLayer(detail.id, id)} onClose={() => closeBreakdown(detail)} />
          ) : (
            <>
              <div className={styles.boardHead}>
                <div>
                  <h2>{options.length === 1 ? 'Sourced fare' : 'Compare fares'}</h2>
                  {canCompare && <p className={styles.priceReadout}>Stack height shows the total. Differences use the lowest fare shown.</p>}
                </div>
                {prices.length > 0 && <ul className={styles.legend} aria-label="Price layer categories">
                  <li data-tone="required">Required</li>
                  <li data-tone="addon">Add-on</li>
                  <li data-tone="extra">Extra</li>
                </ul>}
              </div>
              {prices.length ? <div className={styles.chart}>
                <ul className={styles.options} aria-label="Fare towers"
                  style={{ '--stack-frame': `${frame}px`, '--tower-count': prices.length } as CSSProperties}>
                  {prices.map(({ option, total }) => {
                    const removed = drafts[option.id] ?? noRemovals
                    const layers = option.expenses.filter(({ id }) => !removed.includes(id))
                    const stack = layoutFlightStack(option.expenses, flightStackScale(options, option), frame, removed)
                    const savings = (checkouts[option.id]?.originalTotal ?? flightTotal(option.expenses)) - total
                    const difference = total - lowestTotal
                    const expanded = expandedId === option.id
                    const detailsId = `${headingId}-${option.id}-details`
                    const hasEstimates = layers.some(({ id }) => option.evidence?.[id]?.estimated)
                    const totalLabel = option.checkoutPrepared ? 'Airline checkout total' : hasEstimates ? 'Est. with add-ons'
                      : option.capturedFare ? 'Recorded fare' : savings ? 'Projected' : demo ? 'Sample per traveller'
                      : layers.some((expense) => expense.removable) ? 'Fare + observed add-ons'
                        : 'Shown total'
                    const layoverPrice = request.timeValuePerHour && option.layoverMinutes
                      ? formatFlightMoney(Math.round(request.timeValuePerHour * 100 * option.layoverMinutes / 60))
                      : null
                    return (
                      <li key={option.id} className={styles.tower} data-expanded={expanded} data-route-fare={option.id}>
                        <header className={styles.fareHead}>
                          <h3><button type="button" className={styles.towerToggle} aria-expanded={expanded}
                            aria-controls={detailsId} onClick={() => toggleStack(option.id)}>{option.airline}<span aria-hidden="true">›</span></button></h3>
                          {option.departureDate && <p>{tripDay(option.departureDate)}
                            {option.returnDate && ` – ${tripDay(option.returnDate)}`}</p>}
                          <p>{option.departureTime} – {option.arrivalTime} · {option.duration}</p>
                          <p className={styles.fareTotal} aria-live="polite">
                            <strong>{formatFlightMoney(total, option.currency)}</strong>
                            <span>{totalLabel}</span>
                          </p>
                          {canCompare && <p className={styles.priceDifference} data-lowest={difference === 0}>
                            {difference ? `+${formatFlightMoney(difference, option.currency)} vs lowest` : 'Lowest shown total'}
                          </p>}
                        </header>
                        <div className={`${slab.plot} ${styles.stack}`} aria-label={`${option.airline} price layers`}>
                          {stack.layers.map((layer, index) => {
                            const { expense } = layer
                            const key = flightLayerKey(expense)
                            const isSelected = selected?.optionId === option.id && selected.expenseId === expense.id
                            const moving = drag?.optionId === option.id && drag.expenseId === expense.id ? drag : null
                            const tone = flightChargeTone(expense)
                            const label = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
                            return (
                              <button type="button" className={`${styles.layer} ${slab.charge}`} key={expense.id}
                                data-layer={option.id + ':' + expense.id} data-tone={tone} data-match={activeKey === key}
                                data-movable={expense.removable && expense.amountMinor > 0} data-dragging={Boolean(moving)}
                                aria-label={`${option.airline}, ${expense.label}, ${formatFlightMoney(expense.amountMinor, option.currency)}, ${label}`}
                                aria-pressed={isSelected}
                                style={{ bottom: layer.bottom, '--level': index } as CSSProperties}
                                onPointerDown={(event) => startDrag(event, option.id, expense)} onPointerMove={moveDrag}
                                onPointerUp={(event) => finishDrag(event, option, expense)}
                                onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
                                onClick={(event) => {
                                  if (event.detail && skipClick.current) {
                                    skipClick.current = false
                                    return
                                  }
                                  if (!isSelected) selectLayer(option.id, expense.id)
                                }}
                              >
                                <FlightSlab layer={layer} currency={option.currency} />
                              </button>
                            )
                          })}
                        </div>
                        <div className={styles.fareFoot} id={detailsId}>
                          {expanded && <div className={styles.stackDetails}>
                            {(!demo || option.capturedFare) && option.sourceName && <p>{option.sourceName}</p>}
                            {option.stops !== undefined && <p>{option.stops === 0 ? 'Direct' : `Up to ${option.stops} ${option.stops === 1 ? 'stop' : 'stops'} each way`}</p>}
                            <button type="button" className={`${styles.glassAction} flight-glass-panel`} data-breakdown-action={option.id}
                              onClick={() => transitionFlight(() => setBreakdown(option.id))}
                              aria-label={`View price breakdown for ${option.airline}`}>Price breakdown <span aria-hidden="true">↗</span></button>
                            {option.checkoutOffer && (
                              <>
                                {checkouts[option.id]?.link && workingCheckout !== option.id ? (
                                  <a className={`${styles.glassAction} flight-glass-panel`} href={checkouts[option.id].link}
                                    target="_blank" rel="noopener noreferrer">Continue at airline <span aria-hidden="true">↗</span></a>
                                ) : (
                                  <button type="button" className={`${styles.glassAction} flight-glass-panel`} disabled={Boolean(workingCheckout)}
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
                {removableFares.length > 0 && (
                  <div ref={tray} className={styles.tray} data-dragging={Boolean(drag)} data-over={Boolean(drag?.over)}
                    data-available={canRemove} role="img" aria-label={canRemove ? 'Trash drop target for optional layers' : 'All optional layers removed'}>
                    <span className={styles.trayHint} aria-hidden="true">{drag?.over ? 'Release to delete' : 'Drag here to delete'}</span>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M4 7h16m-14 0 1 13h10l1-13m-9 0V4h6v3m-5 4v5m4-5v5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                )}
              </div> : <p className={styles.emptyComparison}>Check a fare to see its stack.</p>}
            </>
          )}
        </div>

      </div>
      <div ref={dragLabel} className={styles.dragLabel} hidden={!draggedExpense} aria-hidden="true">{draggedExpense?.label}</div>
    </section>
  )
}

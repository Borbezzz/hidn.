'use client'

import dynamic from 'next/dynamic'
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { Expense, SceneView } from '../../lib/contracts'
import type { SceneLayer } from '../scene/scene-layout'
import { FlightCapture, FlightEvidence } from './FlightEvidence'
import { FlightRouteMap } from './FlightRouteMap'
import type { FlightMapLeg } from './flight-route-map'
import { flightLayerKey, flightTotal, maxFlightComparisonTowers, rankFlightOptions, rememberComparedFare } from './flight-comparison'
import { flightChargeTone, formatFlightMoney, type FlightOption, type FlightRequest } from './flight-data'
import type { FlightSearchMode } from './flight-search'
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
type Drag = Layer & { x: number; y: number; over: boolean }

function tripDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}

function FlightTreemap({ layers, span, amount }: {
  layers: SceneLayer[]
  span: number
  amount: (expense: Expense) => string
}) {
  const tiles = layers.flatMap(({ tile, expense }) => tile ? [{ tile, expense }] : [])
  const callouts = tiles.filter(({ tile }) => tile.width < 0.37 || tile.depth < 0.17)
    .sort((left, right) => left.tile.z - right.tile.z)
  return (
    <svg className={styles.treemap} viewBox={`${-span / 2} ${-span / 2} ${span} ${span}`} aria-hidden="true">
      {tiles.map(({ tile, expense }) => (
        <rect key={expense.id} x={tile.x - tile.width / 2} y={tile.z - tile.depth / 2}
          width={tile.width} height={tile.depth} fill={flightColors[flightChargeTone(expense)]} />
      ))}
      {tiles.filter((entry) => !callouts.includes(entry)).map(({ tile, expense }) => (
        <text key={expense.id} x={tile.x} y={tile.z} textAnchor="middle" className={styles.tileText}>
          <tspan x={tile.x} dy="-0.025">{expense.label}</tspan>
          <tspan x={tile.x} dy="0.07">{amount(expense)}</tspan>
        </text>
      ))}
      {callouts.map(({ tile, expense }, index) => {
        const y = (index - (callouts.length - 1) / 2) * 0.155
        return (
          <g key={expense.id} data-leader="">
            <path d={`M ${tile.x} ${tile.z} L .52 ${tile.z} L .59 ${y} H .63`} />
            <circle cx={tile.x} cy={tile.z} r=".012" />
            <text x=".66" y={y} className={styles.calloutText}>
              <tspan x=".66" dy="-.025">{expense.label}</tspan>
              <tspan x=".66" dy=".063">{amount(expense)}</tspan>
            </text>
          </g>
        )
      })}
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
        <button type="button" className={styles.secondary} onClick={() => {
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
          treemap: (layers, span) => <FlightTreemap layers={layers} span={span} amount={amount} />,
        }} />
      {settledView === 'treemap' && <p>Tile area shows each positive charge’s share of the total.</p>}
    </section>
  )
}

export function FlightComparison({ request, options, mode, mapLegs, legIndex, active = true, onBack }: {
  request: FlightRequest
  options: readonly FlightOption[]
  mode: FlightSearchMode
  mapLegs: readonly FlightMapLeg[]
  legIndex: number
  active?: boolean
  onBack: () => void
}) {
  const [selected, setSelected] = useState<Layer | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [compared, setCompared] = useState<readonly string[] | null>(null)
  const [primaryId, setPrimaryId] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [breakdown, setBreakdown] = useState<string | null>(null)
  const [hoveredTotal, setHoveredTotal] = useState<string | null>(null)
  const [focusedTotal, setFocusedTotal] = useState<string | null>(null)
  const [pinnedTotal, setPinnedTotal] = useState<string | null>(null)
  const pointer = useRef<PointerStart | null>(null)
  const skipClick = useRef(false)
  const tray = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const headingId = useId()

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true })
  }, [active])

  const demo = mode === 'demo'
  const fare = options.find(({ id }) => id === selected?.optionId)
  const detail = options.find(({ id }) => id === breakdown)
  const activeExpense = fare?.expenses.find(({ id }) => id === selected?.expenseId)
  const activeRemoved = Boolean(fare && activeExpense && drafts[fare.id]?.includes(activeExpense.id))
  const activeKey = hovered ?? focused ?? (activeExpense ? flightLayerKey(activeExpense) : null)
  const sourceLabel = demo ? 'Sample fares' : 'Live search'
  const ranked = rankFlightOptions(options, drafts)
  const defaults = demo ? ranked.filter(({ option }) => !option.capturedFare) : ranked
  const comparedIds = compared ?? defaults.slice(0, maxFlightComparisonTowers).map(({ option }) => option.id)
  const prices = comparedIds.flatMap((id) => ranked.find(({ option }) => option.id === id) ?? [])
  const primaryIndex = prices.findIndex(({ option }) => option.id === primaryId)
  if (prices.length === maxFlightComparisonTowers && primaryIndex >= 0 && primaryIndex !== 1) {
    const [primary] = prices.splice(primaryIndex, 1)
    prices.splice(1, 0, primary)
  }
  const maxLayers = Math.max(1, ...prices.map(({ option }) => option.expenses.length))
  const comparisonPrice = prices.find(({ option }) => option.id === (hoveredTotal ?? focusedTotal ?? pinnedTotal))
  const canCompare = prices.length > 1 && new Set(prices.map(({ option }) => option.currency ?? 'GBP')).size === 1
    && (!demo || prices.every(({ option }) => Boolean(option.capturedFare) === Boolean(prices[0].option.capturedFare)))
  const lowestTotal = Math.min(...prices.map(({ total }) => total))
  const currencies = new Set(ranked.map(({ option }) => option.currency ?? 'GBP'))
  const origin = request.origin || options[0]?.origin
  const destination = request.destination || options[0]?.destination
  const departure = request.departure || options[0]?.departureDate
  const returnDate = request.returnDate || (request.flightUrl ? options[0]?.returnDate : undefined)

  function selectLayer(optionId: string, expenseId: string) {
    setCompared(rememberComparedFare(comparedIds, optionId))
    setPrimaryId(optionId)
    setSelected({ optionId, expenseId })
  }

  function selectFare(option: FlightOption) {
    setCompared(rememberComparedFare(comparedIds, option.id))
    setPrimaryId(option.id)
    setBreakdown(null)
    const expense = option.expenses.find(({ id }) => !drafts[option.id]?.includes(id))
    setSelected(expense ? { optionId: option.id, expenseId: expense.id } : null)
  }

  function focusLayer(optionId: string, expenseId: string, removed = false) {
    const dataAttribute = removed ? 'data-undo-layer' : 'data-layer'
    requestAnimationFrame(() => {
      root.current?.querySelector<HTMLButtonElement>(
        `[${dataAttribute}="${CSS.escape(optionId + ':' + expenseId)}"]`,
      )?.focus({ preventScroll: true })
    })
  }

  function removeExpense(option: FlightOption, expense: Expense) {
    if (!expense.removable || expense.amountMinor <= 0) return
    setDrafts((previous) => {
      const removed = previous[option.id] ?? noRemovals
      return removed.includes(expense.id) ? previous : { ...previous, [option.id]: [...removed, expense.id] }
    })
    selectLayer(option.id, expense.id)
    setHovered(null)
    setFocused(null)
    focusLayer(option.id, expense.id, true)
  }

  function undoExpense(optionId: string, expenseId: string) {
    setDrafts((previous) => ({
      ...previous, [optionId]: (previous[optionId] ?? noRemovals).filter((id) => id !== expenseId),
    }))
    selectLayer(optionId, expenseId)
    focusLayer(optionId, expenseId)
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
    if (event.button !== 0 || pointer.current) return
    skipClick.current = false
    if (!expense.removable || expense.amountMinor <= 0) return
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    pointer.current = { optionId, expenseId: expense.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, target }
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = pointer.current
    if (active?.pointerId !== event.pointerId) return
    const x = event.clientX - active.x
    const y = event.clientY - active.y
    if (Math.hypot(x, y) < 8 && !skipClick.current) return
    skipClick.current = true
    setDrag({ optionId: active.optionId, expenseId: active.expenseId, x, y, over: Boolean(overTray(event.clientX, event.clientY)) })
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>, option: FlightOption, expense: Expense) {
    if (pointer.current?.pointerId !== event.pointerId) return
    const drop = skipClick.current && overTray(event.clientX, event.clientY)
    endDrag()
    if (drop) removeExpense(option, expense)
  }

  function closeBreakdown(option: FlightOption) {
    setBreakdown(null)
    const expense = option.expenses.find(({ id }) => id === selected?.expenseId) ?? option.expenses[0]
    if (expense) focusLayer(option.id, expense.id, Boolean(drafts[option.id]?.includes(expense.id)))
  }

  return (
    <section className={styles.comparison} ref={root} aria-labelledby={headingId} onKeyDown={(event) => {
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('dialog'))) return
      if (pointer.current) endDrag()
      else if (detail) closeBreakdown(detail)
      else setSelected(null)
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
          {!detail && <FlightRouteMap legs={mapLegs} activeLeg={legIndex}
            activeOptionId={hoveredTotal ?? focusedTotal ?? primaryId ?? pinnedTotal} />}
        </div>
      </header>

      <div className={styles.workspace}>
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
                  {canCompare && <p className={styles.priceReadout} aria-live="polite">
                    {comparisonPrice
                      ? `Compared with ${comparisonPrice.option.airline} · ${formatFlightMoney(comparisonPrice.total, comparisonPrice.option.currency)}`
                      : `Lowest shown total · ${formatFlightMoney(lowestTotal, options[0].currency)}`}
                  </p>}
                </div>
                <ul className={styles.legend} aria-label="Price layer categories">
                  <li data-tone="required">Required</li>
                  <li data-tone="addon">Add-on</li>
                  <li data-tone="extra">Extra</li>
                </ul>
              </div>
              <ul className={styles.options} aria-label="Fare towers"
                style={{
                  '--layer-count': maxLayers,
                  '--tower-columns': prices.map(({ option }) => `minmax(0, ${option.id === primaryId ? 1.6 : 1}fr)`).join(' '),
                } as CSSProperties}>
                {prices.map(({ option, total }) => {
                  const removed = drafts[option.id] ?? noRemovals
                  const layers = option.expenses.filter(({ id }) => !removed.includes(id))
                  const savings = flightTotal(option.expenses) - total
                  const difference = comparisonPrice && total - comparisonPrice.total
                  const totalLabel = savings ? 'Projected' : option.capturedFare ? 'Captured fare' : demo ? 'Sample per traveller'
                    : layers.some((expense) => expense.removable) ? 'Fare + observed add-ons'
                      : 'Shown total'
                  const layoverPrice = request.timeValuePerHour && option.layoverMinutes
                    ? formatFlightMoney(Math.round(request.timeValuePerHour * 100 * option.layoverMinutes / 60))
                    : null
                  return (
                    <li key={option.id} className={styles.tower} data-primary={option.id === primaryId} data-dragging={drag?.optionId === option.id}>
                      <header className={styles.fareHead}>
                        <h3>{option.airline}</h3>
                        {(!demo || option.capturedFare) && option.sourceName && <p>{option.sourceName}</p>}
                        {option.departureDate && <p>{tripDay(option.departureDate)}
                          {option.returnDate && ` – ${tripDay(option.returnDate)}`}</p>}
                        <p>{option.departureTime} – {option.arrivalTime} · {option.duration}</p>
                        {option.stops !== undefined && <p>{option.stops === 0 ? 'Direct' : `Up to ${option.stops} ${option.stops === 1 ? 'stop' : 'stops'} each way`}</p>}
                        {canCompare ? (
                          <button type="button" className={`${styles.fareTotal} ${styles.totalCompare}`}
                            aria-pressed={pinnedTotal === option.id} aria-label={`Compare with ${option.airline} at ${formatFlightMoney(total, option.currency)}`}
                            data-reference={comparisonPrice?.option.id === option.id}
                            onPointerEnter={() => setHoveredTotal(option.id)} onPointerLeave={() => setHoveredTotal(null)}
                            onFocus={() => setFocusedTotal(option.id)} onBlur={() => setFocusedTotal(null)}
                            onClick={() => setPinnedTotal((previous) => previous === option.id ? null : option.id)}>
                            <strong>{formatFlightMoney(total, option.currency)}</strong>
                            <span>{totalLabel}</span>
                          </button>
                        ) : (
                          <p className={styles.fareTotal} aria-live="polite">
                            <strong>{formatFlightMoney(total, option.currency)}</strong>
                            <span>{totalLabel}</span>
                          </p>
                        )}
                        {canCompare && <p className={styles.priceDifference} data-direction={difference ? (difference < 0 ? 'lower' : 'higher') : undefined}>
                          {comparisonPrice?.option.id === option.id ? 'Reference fare'
                            : difference === undefined ? (total === lowestTotal ? 'Lowest shown total' : '')
                              : difference === 0 ? 'Same total'
                                : difference < 0 ? `Save ${formatFlightMoney(-difference, option.currency)}`
                                  : `+${formatFlightMoney(difference, option.currency)} more`}
                        </p>}
                        {savings > 0 && <p className={styles.savings}>{formatFlightMoney(savings, option.currency)} projected savings</p>}
                      </header>
                      <div className={styles.stack} data-single={layers.length === 1} aria-label={`${option.airline} price layers`}>
                        {layers.map((expense, index) => {
                          const key = flightLayerKey(expense)
                          const isSelected = selected?.optionId === option.id && selected.expenseId === expense.id
                          const moving = drag?.optionId === option.id && drag.expenseId === expense.id ? drag : null
                          const tone = flightChargeTone(expense)
                          const label = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
                          return (
                            <button type="button" className={`${styles.layer} ${slab.slab}`} key={expense.id}
                              data-layer={option.id + ':' + expense.id} data-tone={tone} data-match={activeKey === key}
                              data-movable={expense.removable} data-dragging={Boolean(moving)}
                              aria-label={`${option.airline}, ${expense.label}, ${formatFlightMoney(expense.amountMinor, option.currency)}, ${label}`}
                              aria-pressed={isSelected}
                              style={{ '--level': index, '--drag-x': `${moving?.x ?? 0}px`, '--drag-y': `${moving?.y ?? 0}px` } as CSSProperties}
                              onPointerEnter={() => setHovered(key)} onPointerLeave={() => setHovered(null)}
                              onFocus={() => setFocused(key)} onBlur={() => setFocused(null)}
                              onPointerDown={(event) => startDrag(event, option.id, expense)} onPointerMove={moveDrag}
                              onPointerUp={(event) => finishDrag(event, option, expense)}
                              onPointerCancel={endDrag} onLostPointerCapture={(event) => {
                                if (pointer.current?.pointerId === event.pointerId) endDrag()
                              }}
                              onClick={(event) => {
                                if (event.detail && skipClick.current) {
                                  skipClick.current = false
                                  return
                                }
                                if (isSelected) setSelected(null)
                                else selectLayer(option.id, expense.id)
                              }}
                            >
                              <span className={slab.glass} aria-hidden="true">
                                <span className={slab.top}>
                                  {isSelected && <FlightCapture fare={option} expense={expense} mode={mode} className={styles.layerCapture} />}
                                </span>
                              </span>
                              <span className={slab.label}>
                                <span className={styles.layerLabel}>{expense.label}</span>
                                <span className={styles.layerAmount}>{formatFlightMoney(expense.amountMinor, option.currency)}</span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <div className={styles.fareFoot}>
                        {layoverPrice && <p className={styles.layover}>Longest stop · {layoverPrice} in travel time</p>}
                        {removed.length > 0 && (
                          <ul className={styles.removed} aria-label={`${option.airline} removed charges`}>
                            {option.expenses.filter(({ id }) => removed.includes(id)).map((expense) => (
                              <li key={expense.id}>
                                <span>{expense.label} removed</span>
                                <button type="button" className={styles.back} data-undo-layer={option.id + ':' + expense.id}
                                  aria-label={`Undo ${expense.label} for ${option.airline}`}
                                  onClick={() => undoExpense(option.id, expense.id)}>Undo</button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <button type="button" className={styles.secondary} onClick={() => setBreakdown(option.id)}
                          aria-label={`View price breakdown for ${option.airline}`}>Price breakdown <span aria-hidden="true">↗</span></button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {prices.some(({ option }) => option.expenses.some((expense) => expense.removable && !drafts[option.id]?.includes(expense.id))) && (
                <div className={styles.tray} data-dragging={Boolean(drag)} data-over={Boolean(drag?.over)} ref={tray}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M4 7h16m-14 0 1 13h10l1-13m-9 0V4h6v3m-5 4v5m4-5v5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {drag?.over ? 'Release to remove' : 'Drag an optional layer here to remove it'}
                </div>
              )}
            </>
          )}
        </div>

        <aside className={styles.rail} aria-label="Fares and evidence">
          <section className={styles.farePicker} aria-label="Available fares">
            <h2>Available fares <span>{ranked.length}</span></h2>
            <p>{currencies.size > 1 ? 'Cheapest first within each currency' : 'Cheapest first'}</p>
            <ul className={styles.fareList}>
              {ranked.map(({ option, total }) => (
                <li key={option.id}>
                  <button type="button" onClick={() => selectFare(option)} aria-pressed={primaryId === option.id}>
                    <strong>{option.airline}</strong>
                    <span className={styles.listPrice}>{formatFlightMoney(total, option.currency)}</span>
                    <small>{option.capturedFare ? `${option.sourceName} capture · ` : demo ? 'Sample checkout · '
                      : option.sourceName && option.sourceName !== option.airline ? `${option.sourceName} · ` : ''}{option.departureTime} – {option.arrivalTime}</small>
                    {comparedIds.includes(option.id) && <small>{primaryId === option.id ? 'In focus' : 'In comparison'}</small>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {fare && activeExpense ? (
            <>
              <FlightEvidence fare={fare} expense={activeExpense} mode={mode} />
              {!detail && activeExpense.removable && !activeRemoved && (
                <button type="button" className={styles.removeButton} onClick={() => removeExpense(fare, activeExpense)}>
                  Remove {activeExpense.label.toLowerCase()} from plan
                </button>
              )}
              {activeRemoved && <p className={styles.removedNote}>Removed from your plan</p>}
            </>
          ) : (
            <p className={styles.findingsIntro}>Select a layer to see its source and how much it adds to the fare.</p>
          )}
        </aside>
      </div>
    </section>
  )
}

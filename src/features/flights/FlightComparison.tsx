'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Expense, SceneView } from '../../lib/contracts'
import { visualTokens } from '../../lib/visual-tokens'
import { CheckoutScene } from '../scene/CheckoutScene'
import { FlightEvidence } from './FlightEvidence'
import { flightOptions, formatFlightMoney, type FlightOption, type FlightRequest } from './flight-data'
import styles from './flight-comparison.module.css'

const noRemovals: readonly string[] = []
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function tripDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}

function amountOf(expenses: readonly Expense[], removeIds: readonly string[] = noRemovals) {
  return expenses.reduce((total, expense) => removeIds.includes(expense.id) ? total : total + expense.amountMinor, 0)
}

function FareStack({ expenses, removeIds }: { expenses: readonly Expense[]; removeIds: readonly string[] }) {
  const layers = expenses.filter(({ amountMinor, id }) => amountMinor > 0 && !removeIds.includes(id))

  return (
    <span className={styles.miniStage} aria-hidden="true">
      {layers.map((layer, index) => {
        const tint = layer.removable ? visualTokens.addOn : layer.kind === 'tax' ? visualTokens.tax : visualTokens.item
        return <span key={layer.id} className={styles.pane} style={{ '--pane-level': index - (layers.length - 1) / 2, '--pane-tint': tint } as CSSProperties} />
      })}
    </span>
  )
}

export function FlightComparison({ request, onBack }: { request: FlightRequest; onBack: () => void }) {
  const [fareId, setFareId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [view, setView] = useState<SceneView>('stack')
  const [settledView, setSettledView] = useState<SceneView>('stack')
  const fareButtons = useRef(new Map<string, HTMLButtonElement>())
  const previousFareId = useRef<string | null>(null)
  const selectedHeading = useRef<HTMLHeadingElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const fare: FlightOption | undefined = flightOptions.find((option) => option.id === fareId)
  const alternatives = flightOptions.filter((option) => option.id !== fareId)
  const selectedExpense = fare?.expenses.find((expense) => expense.id === selectedId) ?? null
  const removeIds = fare ? drafts[fare.id] ?? noRemovals : noRemovals
  const transitioning = view !== settledView
  const canEdit = view === 'stack' && !transitioning
  const current = fare ? amountOf(fare.expenses) : 0
  const projected = fare ? amountOf(fare.expenses, removeIds) : 0
  const savings = current - projected

  useEffect(() => {
    if (fareId) selectedHeading.current?.focus()
    else if (previousFareId.current) fareButtons.current.get(previousFareId.current)?.focus()
  }, [fareId])

  function chooseFare(id: string | null) {
    previousFareId.current = fareId
    setFareId(id)
    setSelectedId(null)
    setView('stack')
    setSettledView('stack')
  }

  function removeExpense(id: string) {
    if (!fare || !canEdit || !fare.expenses.some((expense) => expense.id === id && expense.removable && expense.amountMinor > 0)) return
    setDrafts((previous) => {
      const ids = previous[fare.id] ?? noRemovals
      return ids.includes(id) ? previous : { ...previous, [fare.id]: [...ids, id] }
    })
    setSelectedId(id)
  }

  function undoExpense(id: string) {
    if (!fare || !canEdit) return
    setDrafts((previous) => ({ ...previous, [fare.id]: (previous[fare.id] ?? noRemovals).filter((removed) => removed !== id) }))
    setSelectedId(id)
    stage.current?.querySelector<HTMLButtonElement>(`[data-layer-id="${CSS.escape(id)}"]`)?.focus()
  }

  return (
    <section className={styles.comparison} aria-labelledby="flight-comparison-title">
      <header className={styles.heading}>
        <button type="button" className={styles.back} onClick={onBack}>
          <span aria-hidden="true">←</span> Back to activity
        </button>
        <h1 id="flight-comparison-title">Compare sample fares</h1>
        <p className={styles.route}>{request.origin} <span aria-hidden="true">→</span><span className={styles.srOnly}> to </span> {request.destination}</p>
        <ul className={styles.request} aria-label="Flight request">
          <li>{tripDay(request.departure)}{request.trip === 'return' && request.returnDate && ` – ${tripDay(request.returnDate)}`}</li>
          <li>{request.trip === 'return' ? 'Return' : 'One way'}</li>
          <li>{request.fareClass}</li>
          <li>{request.travellers} {request.travellers === 1 ? 'traveller' : 'travellers'}</li>
          <li>{request.baggage}</li>
          {request.seat !== 'Any seat' && <li>{request.seat} seat</li>}
        </ul>
      </header>

      <div className={styles.workspace} data-focused={Boolean(fare)}>
        {fare && (
          <section className={styles.inspection} aria-labelledby="inspected-fare">
            <div className={styles.inspectionHead}>
              <div>
                <h2 id="inspected-fare" ref={selectedHeading} tabIndex={-1}>{fare.airline}</h2>
                <p>{request.trip === 'return' && 'Outbound · '}{fare.departureTime} – {fare.arrivalTime} · {fare.duration}</p>
              </div>
              <button type="button" className={styles.back} onClick={() => chooseFare(null)}>Compare all fares</button>
            </div>
            <div className={styles.stage} ref={stage}>
              <CheckoutScene
                key={fare.id}
                expenses={fare.expenses}
                selectedId={selectedId}
                removeIds={removeIds}
                view={view}
                canEdit={canEdit}
                onSelect={setSelectedId}
                onRemove={removeExpense}
                onViewSettled={setSettledView}
              />
            </div>
            {view === 'treemap' && <p className={styles.breakdownNote}>Tile area shows each charge’s share of the total.</p>}
            <div className={styles.summary}>
              {removeIds.length > 0 && (
                <ul className={styles.removed} aria-label="Charges removed from the plan">
                  {fare.expenses.filter(({ id }) => removeIds.includes(id)).map((expense) => (
                    <li key={expense.id}>
                      <span>{expense.label} removed</span>
                      <button type="button" className={styles.back} disabled={!canEdit} onClick={() => undoExpense(expense.id)}>
                        Undo <span className={styles.srOnly}>{expense.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className={styles.summaryRow}>
                <dl className={styles.totals}>
                  <div>
                    <dt>{savings ? 'Projected total' : 'Sample fare'} per traveller</dt>
                    <dd>{formatFlightMoney(projected)}</dd>
                  </div>
                  {savings > 0 && <div className={styles.savings}><dt>Projected savings</dt><dd>{formatFlightMoney(savings)}</dd></div>}
                </dl>
                <button
                  type="button"
                  className={styles.primary}
                  aria-disabled={transitioning}
                  onClick={() => {
                    if (!transitioning) setView(view === 'stack' ? 'treemap' : 'stack')
                  }}
                >
                  {view === 'stack' ? 'View price breakdown' : 'Back to layers'}
                </button>
              </div>
              <span className={styles.srOnly} role="status">
                {savings ? `Projected total ${formatFlightMoney(projected)} and projected savings ${formatFlightMoney(savings)} per traveller` : `Sample fare ${formatFlightMoney(current)} per traveller`}
              </span>
            </div>
          </section>
        )}

        <ul className={styles.options} aria-label={fare ? 'Other sample fares' : 'Sample fares'}>
          {alternatives.map((option) => {
            const optionRemovals = drafts[option.id] ?? noRemovals
            return (
              <li key={option.id}>
                <button
                  type="button"
                  className={styles.fare}
                  ref={(button) => {
                    if (button) fareButtons.current.set(option.id, button)
                    else fareButtons.current.delete(option.id)
                  }}
                  onClick={() => chooseFare(option.id)}
                >
                  <FareStack expenses={option.expenses} removeIds={optionRemovals} />
                  <span className={styles.fareInfo}>
                    <strong>{option.airline}</strong>
                    <span className={styles.timing}>{option.departureTime} – {option.arrivalTime}<span> · {option.duration}</span></span>
                    <span className={styles.fareTotal}>
                      <strong>{formatFlightMoney(amountOf(option.expenses, optionRemovals))}</strong>
                      <span>{optionRemovals.length ? 'Projected per traveller' : 'Per traveller'}</span>
                    </span>
                    <span className={styles.inspect}>Inspect fare <span aria-hidden="true">↗</span></span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <aside className={styles.rail} aria-label="Agent findings and evidence">
          {fare && <FlightEvidence fare={fare} expense={selectedExpense} />}
          <section className={styles.findings} aria-labelledby="flight-findings-title">
            <h2 id="flight-findings-title">Agent findings</h2>
            <p>Demo replay</p>
            <ul>
              {(fare ? [fare] : flightOptions).map((option) => (
                <li key={option.id}><strong>{option.airline}</strong><span>{option.agentNote}</span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </section>
  )
}

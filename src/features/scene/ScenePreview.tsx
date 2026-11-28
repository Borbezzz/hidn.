'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { SceneView, SessionEnvelope, Snapshot } from '../../lib/contracts'
import { RibbonGlow } from '../checkout-activity/RibbonGlow'
import { displayMoney } from '../checkout-activity/studio-data'
import { CheckoutScene } from './CheckoutScene'
import styles from './scene-preview.module.css'

export function ScenePreview({ baseline, merchant, replay, session, onApply, submitting, error }: {
  baseline: Snapshot
  merchant: string
  replay?: SessionEnvelope
  session?: SessionEnvelope
  onApply?: (removeIds: string[]) => void
  submitting?: boolean
  error?: string | null
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setRemoveIds] = useState<string[]>([])
  const [view, setView] = useState<SceneView>(session?.session.approved ? 'treemap' : 'stack')
  const [settledView, setSettledView] = useState<SceneView>('stack')
  const [played, setPlayed] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const source = session?.session.source
  const details = session?.session ?? replay?.session
  const approved = details?.approved
  const removeIds = session && approved ? approved.removeIds : draft
  const pending = submitting || session?.session.stage === 'applying' || session?.session.stage === 'verifying'
  const transitioning = view !== settledView
  const canEdit = view === 'stack' && !transitioning && !pending && (!session || session.session.stage === 'ready')
  const hasChanges = removeIds.length > 0
  const savings = baseline.lines.reduce((sum, line) => (
    removeIds.includes(line.id) ? sum + line.amountMinor : sum
  ), 0)
  const money = (minor: number, currency = baseline.currency) => displayMoney(minor, currency)
  const current = money(baseline.totalMinor)
  const projected = money(approved && session ? approved.projectedTotalMinor : baseline.totalMinor - savings)
  const result = details?.result
  const evidence = details?.evidence
  const canReplay = view === 'treemap' && !transitioning && result && approved
    && removeIds.length === approved.removeIds.length && approved.removeIds.every((id) => removeIds.includes(id))
  const canApply = session?.session.stage === 'ready' && view === 'treemap' && !transitioning && hasChanges && !pending
  const outcome = played || session ? result : null
  const observed = outcome?.observed
  const changedLine = observed?.lines.find((line) => baseline.lines.some(
    (before) => before.id === line.id && before.amountMinor !== line.amountMinor,
  ))
  const read = evidence?.find((entry) => entry.id === (changedLine?.evidenceIds[0] ?? observed?.totalEvidenceId))
    ?? evidence?.find((entry) => entry.id === observed?.totalEvidenceId)
  const difference = observed?.currency === baseline.currency && approved ? observed.totalMinor - approved.projectedTotalMinor : null
  const selected = baseline.lines.find((line) => line.id === selectedId)
  const selectedEvidence = evidence?.find((entry) => entry.id === selected?.evidenceIds[0])
  const latest = session?.events.at(-1)

  useEffect(() => {
    if (outcome) resultHeading.current?.focus()
  }, [outcome])

  function remove(id: string) {
    const line = baseline.lines.find((expense) => expense.id === id)
    if (!canEdit || !line?.removable || line.amountMinor <= 0) return

    setRemoveIds((ids) => ids.includes(id) ? ids : [...ids, id])
  }

  function undo(id: string) {
    setRemoveIds((ids) => ids.filter((removed) => removed !== id))
    setSelectedId(id)
    stage.current?.querySelector<HTMLButtonElement>(`[data-layer-id="${CSS.escape(id)}"]`)?.focus()
  }

  function changeView() {
    if (transitioning) return
    if (played) {
      setPlayed(false)
      setSelectedId(null)
      setRemoveIds([])
    }
    setView(view === 'stack' ? 'treemap' : 'stack')
  }

  return (
    <main className={`${styles.page} hidn-shell`}>
      <RibbonGlow variant="comparison" />
      <div className={styles.shell}>
        <header className={styles.header}>
          <p className={styles.wordmark}>hidn<span>.</span></p>
          <Link href="/studio" className={styles.backLink}>
            <span aria-hidden="true">←</span> Back to Studio
          </Link>
        </header>
        <div className={styles.intro}>
          <h1>{source === 'sandbox' ? 'Sandbox checkout' : source === 'live' ? 'Checkout review' : 'Sample checkout'}</h1>
          <p>{session ? 'Review the charge layers before applying a change.' : 'Try removing the optional charge.'}</p>
        </div>

        <div className={styles.workspace}>
          <div className={styles.stage} ref={stage}>
            <CheckoutScene
              expenses={baseline.lines}
              selectedId={selectedId}
              removeIds={removeIds}
              view={view}
              canEdit={canEdit}
              onSelect={setSelectedId}
              onRemove={remove}
              onViewSettled={setSettledView}
            />
          </div>

          <section className={styles.receipt} aria-labelledby="preview-receipt">
            <div className={styles.receiptHeader}>
              <h2 id="preview-receipt">{merchant}</h2>
              <span>{source === 'sandbox' ? 'H browser agent' : source === 'live' ? 'Live checkout' : 'Demo replay'}</span>
            </div>
            {outcome ? (
              <>
                <h3 ref={resultHeading} tabIndex={-1} className={styles.outcomeHeading} data-status={outcome.status}>
                  {outcome.status === 'verified' ? 'Price matched' : 'Couldn’t verify this price'}
                </h3>
                <dl className={styles.totals}>
                  <div><dt>Projected total</dt><dd>{projected}</dd></div>
                  <div className={styles.price}><dt>Observed total</dt><dd>{observed ? money(observed.totalMinor, observed.currency) : 'Unavailable'}</dd></div>
                  {outcome.status === 'verified' && outcome.verifiedSavingsMinor !== null && (
                    <div><dt>Verified savings</dt><dd>{money(outcome.verifiedSavingsMinor)}</dd></div>
                  )}
                  {outcome.status === 'unverified' && difference !== null && (
                    <div><dt>Difference</dt><dd>{difference > 0 ? '+' : ''}{money(difference)}</dd></div>
                  )}
                </dl>
                {read && (
                  <p className={styles.evidence}>
                    <strong>{read.excerpt}</strong>
                    <span>{session ? 'Fresh checkout evidence' : 'Sample evidence'} · <time dateTime={read.capturedAt}>{read.capturedAt.slice(11, 19)} UTC</time></span>
                  </p>
                )}
              </>
            ) : (
              <>
                <ul className={styles.lines} aria-label="Receipt line items">
                  {baseline.lines.map((line) => {
                    const removed = removeIds.includes(line.id)
                    return (
                      <li key={line.id} className={styles.line} data-selected={selectedId === line.id} data-removed={removed}>
                        <span>{line.label}</span>
                        <span>{money(line.amountMinor)}</span>
                        {removed && (
                          <div className={styles.undoRow}>
                            <span>Removed from plan</span>
                            {canEdit && (
                              <button type="button" onClick={() => undo(line.id)}>
                                Undo <span className={styles.srOnly}>{line.label}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {selected && selectedEvidence && (
                  <div className={styles.evidence}>
                    <strong>{selected.removable ? 'Optional' : 'Required'} · {selected.label}</strong>
                    <span>{selectedEvidence.excerpt}</span>
                    <time dateTime={selectedEvidence.capturedAt}>{selectedEvidence.capturedAt.slice(11, 19)} UTC</time>
                  </div>
                )}
                <dl className={styles.totals}>
                  {hasChanges && (
                    <>
                      <div><dt>Current total</dt><dd>{current}</dd></div>
                      <div><dt>Projected savings</dt><dd>{money(savings)}</dd></div>
                    </>
                  )}
                  <div className={styles.price}><dt>{hasChanges ? 'Projected total' : 'Current total'}</dt><dd>{projected}</dd></div>
                </dl>
              </>
            )}
            <p role="status" className={pending ? styles.note : styles.srOnly}>
              {pending ? latest?.message ?? 'Opening the browser agent…'
                : !outcome && `${hasChanges ? 'Projected' : 'Current'} checkout total ${projected}`}
            </p>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            {outcome?.status === 'unverified' && session?.session.error && (
              <p className={styles.error}>{session.session.error.message}</p>
            )}

            <div className={styles.actions}>
              {canApply && onApply && (
                <button type="button" className={styles.primary} onClick={() => onApply(removeIds)}>
                  Apply to checkout
                </button>
              )}
              {!outcome && !session && canReplay && (
                <button type="button" className={styles.primary} onClick={() => setPlayed(true)}>
                  Replay checkout change
                </button>
              )}
              {(!session || !outcome) && <button
                type="button"
                className={!outcome && (canReplay || canApply) ? styles.secondary : styles.primary}
                aria-disabled={transitioning || pending}
                disabled={pending}
                onClick={changeView}
              >
                {outcome ? 'Restart demo' : view === 'stack' ? (hasChanges ? 'Review changes' : 'View price breakdown') : 'Back to layers'}
              </button>}
              {outcome && !session && (
                <Link className={styles.secondary} href={outcome.status === 'verified' ? '/scene-preview?scenario=mismatch' : '/scene-preview'}>
                  {outcome.status === 'verified' ? 'Try a price mismatch' : 'Try a matching price'}
                </Link>
              )}
              {outcome && session && <Link className={styles.secondary} href="/studio">Start another checkout</Link>}
            </div>
            {!outcome && <p className={styles.note}>{session
              ? 'Your checkout changes after you apply the plan.' : 'Changes stay in this demo preview.'}</p>}
          </section>
        </div>
      </div>
    </main>
  )
}

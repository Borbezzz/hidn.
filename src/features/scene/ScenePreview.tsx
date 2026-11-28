'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { SceneView, SessionEnvelope, Snapshot } from '../../lib/contracts'
import { CheckoutScene } from './CheckoutScene'
import styles from './scene-preview.module.css'

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
const money = (minor: number) => gbp.format(minor / 100)

export function ScenePreview({ baseline, merchant, replay }: {
  baseline: Snapshot
  merchant: string
  replay: SessionEnvelope
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [removeIds, setRemoveIds] = useState<string[]>([])
  const [view, setView] = useState<SceneView>('stack')
  const [settledView, setSettledView] = useState<SceneView>('stack')
  const [played, setPlayed] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const transitioning = view !== settledView
  const canEdit = view === 'stack' && !transitioning
  const hasChanges = removeIds.length > 0
  const savings = baseline.lines.reduce((sum, line) => (
    removeIds.includes(line.id) ? sum + line.amountMinor : sum
  ), 0)
  const current = money(baseline.totalMinor)
  const projected = money(baseline.totalMinor - savings)
  const { approved, result, evidence } = replay.session
  const canReplay = view === 'treemap' && !transitioning && result && approved
    && removeIds.length === approved.removeIds.length && approved.removeIds.every((id) => removeIds.includes(id))
  const outcome = played ? result : null
  const observed = outcome?.observed
  const changedLine = observed?.lines.find((line) => baseline.lines.some(
    (before) => before.id === line.id && before.amountMinor !== line.amountMinor,
  ))
  const read = evidence.find((entry) => entry.id === (changedLine?.evidenceIds[0] ?? observed?.totalEvidenceId))
  const difference = observed && approved ? observed.totalMinor - approved.projectedTotalMinor : null

  useEffect(() => {
    if (played) resultHeading.current?.focus()
  }, [played])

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
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <p className={styles.wordmark}>hidn<span>.</span></p>
          <Link href="/studio" className={styles.backLink}>
            <span aria-hidden="true">←</span> Back to Studio
          </Link>
        </header>
        <div className={styles.intro}>
          <h1>Sample checkout</h1>
          <p>Try removing the optional charge.</p>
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
              <span>Demo replay</span>
            </div>
            {outcome ? (
              <>
                <h3 ref={resultHeading} tabIndex={-1} className={styles.outcomeHeading} data-status={outcome.status}>
                  {outcome.status === 'verified' ? 'Price matched' : 'Couldn’t verify this price'}
                </h3>
                <dl className={styles.totals}>
                  <div><dt>Projected total</dt><dd>{projected}</dd></div>
                  <div className={styles.price}><dt>Observed total</dt><dd>{observed ? money(observed.totalMinor) : 'Unavailable'}</dd></div>
                  {outcome.status === 'verified' && outcome.verifiedSavingsMinor !== null && (
                    <div><dt>Verified savings</dt><dd>{money(outcome.verifiedSavingsMinor)}</dd></div>
                  )}
                  {outcome.status === 'unverified' && difference !== null && (
                    <div><dt>Difference</dt><dd>{difference > 0 ? '+' : ''}{money(difference)}</dd></div>
                  )}
                </dl>
                {read && (
                  <p className={styles.evidence}>
                    {changedLine && <strong>{read.excerpt}</strong>}
                    <span>Sample evidence · <time dateTime={read.capturedAt}>{read.capturedAt.slice(11, 19)} UTC</time></span>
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
            <p role="status" className={styles.srOnly}>
              {!played && `${hasChanges ? 'Projected' : 'Current'} checkout total ${projected}`}
            </p>

            <div className={styles.actions}>
              {!outcome && canReplay && (
                <button type="button" className={styles.primary} onClick={() => setPlayed(true)}>
                  Replay checkout change
                </button>
              )}
              <button
                type="button"
                className={!outcome && canReplay ? styles.secondary : styles.primary}
                aria-disabled={transitioning}
                onClick={changeView}
              >
                {outcome ? 'Restart demo' : view === 'stack' ? (hasChanges ? 'Review changes' : 'View price breakdown') : 'Back to layers'}
              </button>
              {outcome && (
                <Link className={styles.secondary} href={outcome.status === 'verified' ? '/scene-preview?scenario=mismatch' : '/scene-preview'}>
                  {outcome.status === 'verified' ? 'Try a price mismatch' : 'Try a matching price'}
                </Link>
              )}
            </div>
            <p className={styles.note}>Changes stay in this demo preview.</p>
          </section>
        </div>
      </div>
    </main>
  )
}

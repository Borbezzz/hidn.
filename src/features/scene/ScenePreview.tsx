'use client'

import { useRef, useState } from 'react'
import type { SceneView, Snapshot } from '../../lib/contracts'
import { CheckoutScene } from './CheckoutScene'
import styles from './scene-preview.module.css'

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function ScenePreview({ baseline, merchant }: { baseline: Snapshot; merchant: string }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [removeIds, setRemoveIds] = useState<string[]>([])
  const [view, setView] = useState<SceneView>('stack')
  const [settledView, setSettledView] = useState<SceneView>('stack')
  const reviewButton = useRef<HTMLButtonElement>(null)
  const canEdit = view === 'stack' && settledView === 'stack'
  const savings = baseline.lines.reduce((sum, line) => (
    removeIds.includes(line.id) ? sum + line.amountMinor : sum
  ), 0)
  const current = gbp.format(baseline.totalMinor / 100)
  const projected = gbp.format((baseline.totalMinor - savings) / 100)

  function remove(id: string) {
    const line = baseline.lines.find((expense) => expense.id === id)
    if (!canEdit || !line?.removable || line.amountMinor <= 0) return

    setRemoveIds((ids) => ids.includes(id) ? ids : [...ids, id])
  }

  function undo(id: string) {
    setRemoveIds((ids) => ids.filter((removed) => removed !== id))
    setSelectedId(id)
    reviewButton.current?.focus()
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.wordmark}>hidn<span>.</span></p>
        <p>Scene preview</p>
      </header>
      <div className={styles.intro}>
        <h1>Every price has layers.</h1>
        <p>Explore a sample checkout. Remove an optional charge to see how your plan changes.</p>
      </div>

      <div className={styles.workspace}>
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

        <section className={styles.receipt} aria-labelledby="preview-receipt">
          <h2 id="preview-receipt">{merchant}</h2>
          <ul className={styles.lines} aria-label="Receipt line items">
            {baseline.lines.map((line) => {
              const removed = removeIds.includes(line.id)
              return (
                <li key={line.id} className={styles.line} data-selected={selectedId === line.id}>
                  <span className={removed ? styles.removed : undefined}>{line.label}</span>
                  <span className={removed ? styles.removed : undefined}>{gbp.format(line.amountMinor / 100)}</span>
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
            <div><dt>Current total</dt><dd>{current}</dd></div>
            <div className={styles.projected}><dt>Projected total</dt><dd>{projected}</dd></div>
            <div><dt>Projected savings</dt><dd>{gbp.format(savings / 100)}</dd></div>
          </dl>
          <p role="status" className={styles.srOnly}>Projected checkout total {projected}</p>

          <button
            type="button"
            ref={reviewButton}
            className={styles.primary}
            aria-disabled={view !== settledView}
            onClick={() => {
              if (view === settledView) setView(view === 'stack' ? 'treemap' : 'stack')
            }}
          >
            {view === 'stack' ? 'Review changes' : 'Back to layers'}
          </button>
          <p className={styles.note}>Sample prices. Changes only affect this preview.</p>
        </section>
      </div>
    </main>
  )
}

import type { CSSProperties } from 'react'
import { formatFlightMoney } from './flight-data'
import type { FlightStackLayer } from './flight-stack'
import styles from './flight-slab.module.css'

export function FlightSlab({ layer, currency }: {
  layer: FlightStackLayer
  currency?: string
}) {
  const { expense, bottom, height, callout } = layer
  const amount = formatFlightMoney(expense.amountMinor, currency)
  const span = callout ? Math.abs(callout.position - callout.anchor) + 2 : 0

  return (
    <>
      {height > 0 && (
        <span className={`${styles.slab} ${styles.shape}`} style={{ '--slab-thickness': `${height}px` } as CSSProperties}>
          <span className={styles.glass} aria-hidden="true"><span className={styles.top} /></span>
          {callout === null && <span className={styles.faceText}><span>{expense.label}</span><strong>{amount}</strong></span>}
        </span>
      )}
      {callout && (
        <>
          <svg className={styles.leader} data-side={callout.side}
            style={{ bottom: Math.min(callout.anchor, callout.position) - bottom - 1, height: span }}
            viewBox={`0 0 14 ${span}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={`M 0 ${callout.anchor > callout.position ? 1 : span - 1} L 14 ${callout.anchor > callout.position ? span - 1 : 1}`} />
          </svg>
          <span className={styles.callout} data-stack-callout={callout.side} style={{ bottom: callout.position - bottom }}>
            <span data-callout-text="">{expense.label}</span><strong data-callout-text="">{amount}</strong>
          </span>
        </>
      )}
    </>
  )
}

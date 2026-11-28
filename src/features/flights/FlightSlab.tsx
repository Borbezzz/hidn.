import type { CSSProperties } from 'react'
import { formatFlightMoney } from './flight-data'
import type { FlightStackLayer } from './flight-stack'
import styles from './flight-slab.module.css'

export function FlightSlab({ layer, currency }: {
  layer: FlightStackLayer
  currency?: string
}) {
  const { expense, bottom, height, anchor, callout } = layer
  const amount = formatFlightMoney(expense.amountMinor, currency)
  const span = callout === null ? 0 : Math.abs(callout - anchor)

  return (
    <>
      {height > 0 && (
        <span className={`${styles.slab} ${styles.shape}`} style={{ '--slab-thickness': `${height}px` } as CSSProperties}>
          <span className={styles.glass} aria-hidden="true"><span className={styles.top} /></span>
          {callout === null && <span className={styles.faceText}><span>{expense.label}</span><strong>{amount}</strong></span>}
        </span>
      )}
      {callout !== null && (
        <>
          <svg className={styles.leader} style={{ bottom: Math.min(anchor, callout) - bottom - 1, height: span + 2 }}
            viewBox={`0 0 24 ${span + 2}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={`M 0 ${anchor > callout ? 1 : span + 1} L 24 ${anchor > callout ? span + 1 : 1}`} />
          </svg>
          <span className={styles.callout} style={{ bottom: callout - bottom }}>
            <span>{expense.label}</span><strong>{amount}</strong>
          </span>
        </>
      )}
    </>
  )
}

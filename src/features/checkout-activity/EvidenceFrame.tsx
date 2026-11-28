import Image from 'next/image'
import type { SessionEnvelope } from '../../lib/contracts'
import { checkoutFrame, displayMoney } from './studio-data'
import type { Step } from './studio-data'
import styles from './checkout-evidence.module.css'

type EvidenceFrameProps = {
  run: { mode: 'sample' | 'merchant'; envelope: SessionEnvelope | null; pending: boolean }
  step: Step
  done: boolean
}

export function EvidenceFrame({ run, step, done }: EvidenceFrameProps) {
  const { snapshot, lines, evidence, event } = checkoutFrame(run.envelope, step)
  const merchant = run.envelope?.session.merchant ?? 'Merchant checkout'
  const sample = run.mode === 'sample' || run.envelope?.session.source === 'replay'
  const capturedAt = evidence?.capturedAt ?? event?.at

  return (
    <section className={styles.evidence} id="checkout-node-evidence" aria-labelledby="node-heading">
      <div className={styles.heading}>
        <h2 id="node-heading">{step.label}</h2>
        {done && capturedAt && <time dateTime={capturedAt}>{capturedAt.slice(11, 19)} UTC</time>}
      </div>
      <div className={styles.viewport}>
        <div className={styles.chrome}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
            <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
            <path d="M2 6h12" />
          </svg>
          <span>{sample ? 'Sample checkout frame' : 'Checkout evidence'}</span>
        </div>
        {done && evidence?.imagePath ? (
          <Image className={styles.capture} src={evidence.imagePath} alt={evidence.excerpt}
            width={900} height={560} unoptimized />
        ) : (
          <div className={styles.receipt}>
            <h3>{merchant}</h3>
            {done ? (
              <p className={styles.subtitle}>{step.id === 'open' ? 'Checkout' : step.note}</p>
            ) : (
              <p className={styles.subtitle} role="status">
                {run.pending ? 'Waiting for this step' : 'Evidence unavailable'}
              </p>
            )}
            {done && step.id === 'open' && <p className={styles.note}>{event?.message ?? 'Checkout opened'}</p>}
            {done && snapshot && (lines.length > 0 || step.id === 'total') && (
              <dl className={styles.lines}>
                {lines.map((line, index) => (
                  <div key={line.id} className={index === 0 && step.id !== 'total' ? styles.highlight : undefined}>
                    <dt>{line.label}</dt>
                    <dd>{displayMoney(line.amountMinor, snapshot.currency)}</dd>
                  </div>
                ))}
                {step.id === 'total' && (
                  <div className={styles.highlight}>
                    <dt>Order total</dt>
                    <dd>{displayMoney(snapshot.totalMinor, snapshot.currency)}</dd>
                  </div>
                )}
              </dl>
            )}
            {done && step.id === 'options' && lines.length === 0 && <p className={styles.note}>No optional charges found.</p>}
          </div>
        )}
      </div>
      {done && evidence && !sample && <p className={styles.excerpt}>{evidence.excerpt}</p>}
    </section>
  )
}

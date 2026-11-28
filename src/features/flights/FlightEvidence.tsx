import Image from 'next/image'
import type { Expense } from '../../lib/contracts'
import { formatFlightMoney, type FlightOption } from './flight-data'
import styles from './flight-evidence.module.css'

const captureWidth = 520
const captureHeight = 352
// The captures share a fixed order summary layout so the highlight scales with the image.
const firstChargeTop = 138
const chargeHeight = 36

export function FlightEvidence({ fare, expense }: { fare: FlightOption; expense: Expense | null }) {
  const row = fare.expenses.findIndex(({ id }) => id === expense?.id)
  const charge = fare.expenses[row]
  const total = fare.expenses.reduce((sum, { amountMinor }) => sum + amountMinor, 0)
  const summary = fare.expenses.map(({ label, amountMinor }) => `${label} ${formatFlightMoney(amountMinor)}`).join(', ')

  return (
    <section className={styles.evidence} aria-label="Checkout evidence">
      <div className={styles.heading}>
        <h2>Checkout evidence</h2>
        <span>Sample capture</span>
      </div>
      <figure className={styles.figure}>
        <div className={styles.frame}>
          <Image
            className={styles.capture}
            src={`/flight-evidence/${fare.id}.webp`}
            alt={`${fare.airline} demo order summary. ${summary}. Total ${formatFlightMoney(total)} per traveller.`}
            width={captureWidth}
            height={captureHeight}
            unoptimized
          />
          {charge && (
            <span
              className={styles.highlight}
              style={{
                insetBlockStart: `${(firstChargeTop + row * chargeHeight) / captureHeight * 100}%`,
                blockSize: `${chargeHeight / captureHeight * 100}%`,
              }}
              aria-hidden="true"
            />
          )}
        </div>
        <figcaption className={styles.caption} aria-live="polite">
          {charge ? (
            <>
              <div className={styles.charge}>
                <strong>{charge.label}</strong>
                <span>{formatFlightMoney(charge.amountMinor)}</span>
              </div>
              <p>{charge.removable ? 'Optional charge' : 'Required charge'} in the order summary</p>
            </>
          ) : (
            <p>Select a price layer to see where the charge appears.</p>
          )}
        </figcaption>
      </figure>
    </section>
  )
}

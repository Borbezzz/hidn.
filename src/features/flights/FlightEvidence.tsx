import Image from 'next/image'
import { useRef, useState, type ReactNode } from 'react'
import type { Expense } from '../../lib/contracts'
import { flightChargeTone, formatFlightMoney, type FlightOption } from './flight-data'
import type { FlightSearchMode } from './flight-search'
import styles from './flight-evidence.module.css'

const captureWidth = 520
const captureHeight = 352
// The sample order summaries share a fixed row layout so the annotation scales with the capture.
const firstChargeTop = 138
const chargeHeight = 36
const capturedAtFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })

function publicUrl(value?: string) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
}

function imageSource(value?: string) {
  if (value?.startsWith('/api/flights/') || value?.startsWith('/flight-evidence/')
    || /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value ?? '')) return value
  return publicUrl(value)
}

function evidenceFor(fare: FlightOption, expense: Expense) {
  return fare.evidence?.[expense.id] ?? expense.evidenceIds.map((id) => fare.evidence?.[id]).find(Boolean)
}

function captureFor(fare: FlightOption, expense: Expense, demo: boolean) {
  const evidence = evidenceFor(fare, expense)
  return demo && !evidence ? `/flight-evidence/${fare.id}.webp` : imageSource(evidence?.imageUrl)
}

export function FlightEvidence({ fare, expense, mode, children }: {
  fare: FlightOption
  expense: Expense
  mode: FlightSearchMode
  children: ReactNode
}) {
  const [failedImage, setFailedImage] = useState<string>()
  const viewer = useRef<HTMLDialogElement>(null)
  const demo = mode === 'demo' && !fare.capturedFare && !fare.checkoutPrepared
  const row = fare.expenses.findIndex(({ id }) => id === expense.id)
  const evidence = evidenceFor(fare, expense)
  const estimated = Boolean(evidence?.estimated)
  const source = fare.checkoutPrepared || estimated ? undefined : publicUrl(evidence?.sourceUrl ?? (expense.removable ? undefined : fare.sourceUrl))
  const sourceName = evidence?.sourceName ?? fare.sourceName ?? fare.airline
  const capture = captureFor(fare, expense, demo)
  const image = capture !== failedImage ? capture : undefined
  const capturedAt = evidence?.capturedAt ? new Date(evidence.capturedAt) : null
  const amount = formatFlightMoney(expense.amountMinor, fare.currency)
  const tone = flightChargeTone(expense)
  const category = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
  const excerpt = demo ? null : evidence?.excerpt ?? (!evidence ? 'No separate capture was available for this charge.' : null)
  const summary = demo ? fare.expenses.map(({ label, amountMinor }) => `${label} ${formatFlightMoney(amountMinor, fare.currency)}`).join(', ') : null
  const description = demo ? `${fare.airline} sample order summary. ${summary}.` : `${sourceName} fare capture for ${fare.airline}`

  return (
    <section className={styles.evidence} aria-label="Fare evidence" aria-live="polite">
      <div className={styles.heading}>
        <span>{estimated && !image ? 'Demo estimate' : <>{sourceName} · {demo ? 'Sample checkout' : image
          ? (fare.capturedFare && !expense.removable ? 'Captured fare' : 'Source capture') : fare.capturedFare ? 'Recorded quote' : 'Fare evidence'}</>}</span>
        <h2>{expense.label}</h2>
        <p>{amount}<span data-tone={tone}>{category}</span></p>
      </div>
      {children}
      <figure className={styles.figure}>
        {image && (
          <button type="button" className={styles.frame} data-demo={demo} aria-label={`Enlarge ${sourceName} screenshot`}
            onClick={() => viewer.current?.showModal()}>
            <Image
              className={styles.capture}
              src={image}
              alt={description}
              width={captureWidth}
              height={captureHeight}
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => setFailedImage(image)}
            />
            {demo && row >= 0 && (
              <span
                className={styles.highlight}
                style={{
                  insetBlockStart: `${(firstChargeTop + row * chargeHeight) / captureHeight * 100}%`,
                  blockSize: `${chargeHeight / captureHeight * 100}%`,
                }}
                aria-hidden="true"
              />
            )}
          </button>
        )}
        {(demo || estimated) && !image && (
          <dl className={styles.sampleReceipt} aria-label={estimated ? 'Demo estimate summary' : 'Sample order summary'}>
            {fare.expenses.map(({ id, label, amountMinor }) => (
              <div key={id} data-selected={id === expense.id}>
                <dt>{label}{estimated && id !== 'fare' && ' (est.)'}</dt><dd>{formatFlightMoney(amountMinor, fare.currency)}</dd>
              </div>
            ))}
          </dl>
        )}
        {(excerpt || evidence?.annotation) && <figcaption className={styles.caption}>
          {excerpt && <p>{excerpt}</p>}
          {evidence?.annotation && <p>{evidence.annotation}</p>}
        </figcaption>}
      </figure>
      {capturedAt && !Number.isNaN(capturedAt.getTime()) && (
        <time className={styles.captureTime} dateTime={capturedAt.toISOString()}>Read {capturedAtFormat.format(capturedAt)} London time</time>
      )}
      {source && <a className={styles.source} href={source} target="_blank" rel="noopener noreferrer">Open source <span aria-hidden="true">↗</span></a>}
      {image && <dialog ref={viewer} aria-label={description} className={`${styles.viewer} flight-glass-panel`}>
        <form method="dialog"><button type="submit">Close screenshot</button></form>
        <Image src={image} alt={description} width={captureWidth} height={captureHeight}
          unoptimized referrerPolicy="no-referrer" />
      </dialog>}
    </section>
  )
}

import Image from 'next/image'
import { useRef, useState } from 'react'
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

export function FlightCapture({ fare, expense, mode, className }: {
  fare: FlightOption
  expense: Expense
  mode: FlightSearchMode
  className: string
}) {
  const capture = captureFor(fare, expense, mode === 'demo' && !fare.capturedFare)
  const [failedImage, setFailedImage] = useState<string>()
  return capture && capture !== failedImage && (
    <Image className={className} src={capture} alt="" width={captureWidth} height={captureHeight}
      loading="eager" unoptimized referrerPolicy="no-referrer" onError={() => setFailedImage(capture)} />
  )
}

export function FlightEvidence({ fare, expense, mode }: { fare: FlightOption; expense: Expense; mode: FlightSearchMode }) {
  const [failedImage, setFailedImage] = useState<string>()
  const viewer = useRef<HTMLDialogElement>(null)
  const demo = mode === 'demo' && !fare.capturedFare
  const row = fare.expenses.findIndex(({ id }) => id === expense.id)
  const evidence = evidenceFor(fare, expense)
  const source = publicUrl(evidence?.sourceUrl ?? fare.sourceUrl)
  const sourceName = evidence?.sourceName ?? fare.sourceName ?? fare.airline
  const capture = captureFor(fare, expense, demo)
  const image = capture !== failedImage ? capture : undefined
  const capturedAt = evidence?.capturedAt ? new Date(evidence.capturedAt) : null
  const amount = formatFlightMoney(expense.amountMinor, fare.currency)
  const tone = flightChargeTone(expense)
  const category = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
  const summary = demo ? fare.expenses.map(({ label, amountMinor }) => `${label} ${formatFlightMoney(amountMinor, fare.currency)}`).join(', ') : null
  const description = demo ? `${fare.airline} sample order summary. ${summary}.` : `${sourceName} fare capture for ${fare.airline}`

  return (
    <section className={styles.evidence} aria-label="Fare evidence" aria-live="polite">
      <div className={styles.heading}>
        <span>{sourceName} · {demo ? 'Sample checkout' : fare.capturedFare ? 'Captured fare' : image ? 'Source capture' : 'Fare evidence'}</span>
        <h2>{expense.label}</h2>
        <p>{amount}<span data-tone={tone}>{category}</span></p>
      </div>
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
        {demo && !image && (
          <dl className={styles.sampleReceipt}>
            {fare.expenses.map(({ id, label, amountMinor }) => (
              <div key={id} data-selected={id === expense.id}>
                <dt>{label}</dt><dd>{formatFlightMoney(amountMinor, fare.currency)}</dd>
              </div>
            ))}
          </dl>
        )}
        <figcaption className={styles.caption}>
          {evidence?.excerpt && <p>{evidence.excerpt}</p>}
          {evidence?.annotation && <p>{evidence.annotation}</p>}
          {demo && <p>{category} charge in the sample order summary.</p>}
          {!demo && !evidence && <p>No separate capture was available for this charge.</p>}
        </figcaption>
      </figure>
      {capturedAt && !Number.isNaN(capturedAt.getTime()) && (
        <time className={styles.captureTime} dateTime={capturedAt.toISOString()}>Read {capturedAtFormat.format(capturedAt)} London time</time>
      )}
      {source && <a className={styles.source} href={source} target="_blank" rel="noopener noreferrer">Open source <span aria-hidden="true">↗</span></a>}
      {image && <dialog ref={viewer} aria-label={description} className={styles.viewer}>
        <form method="dialog"><button type="submit">Close screenshot</button></form>
        <Image src={image} alt={description} width={captureWidth} height={captureHeight}
          unoptimized referrerPolicy="no-referrer" />
      </dialog>}
    </section>
  )
}

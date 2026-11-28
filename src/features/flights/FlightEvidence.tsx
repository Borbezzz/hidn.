import Image from 'next/image'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Expense } from '../../lib/contracts'
import { flightChargeTone, formatFlightMoney, type FlightOption } from './flight-data'
import styles from './flight-evidence.module.css'

const captureWidth = 520
const captureHeight = 352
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

export function FlightEvidence({ fare, expense, screenshotRequest, children }: {
  fare: FlightOption
  expense: Expense
  screenshotRequest?: object
  children: ReactNode
}) {
  const [failedImage, setFailedImage] = useState<string>()
  const viewer = useRef<HTMLDialogElement>(null)
  const evidence = evidenceFor(fare, expense)
  const airlineCheckout = fare.checkoutPrepared || fare.checkoutPricing?.status === 'partial' || fare.checkoutPricing?.status === 'verified'
  const source = airlineCheckout || evidence?.illustrative ? undefined : publicUrl(evidence?.sourceUrl ?? (expense.removable ? undefined : fare.sourceUrl))
  const sourceName = evidence?.sourceName ?? fare.sourceName ?? fare.airline
  const capture = evidence?.illustrative ? undefined : imageSource(evidence?.imageUrl)
  const image = capture !== failedImage ? capture : undefined

  useEffect(() => {
    if (screenshotRequest && image && viewer.current && !viewer.current.open) viewer.current.showModal()
  }, [image, screenshotRequest])

  const capturedAt = evidence?.capturedAt ? new Date(evidence.capturedAt) : null
  const amount = formatFlightMoney(expense.amountMinor, fare.currency)
  const tone = flightChargeTone(expense)
  const category = tone === 'required' ? 'Required' : tone === 'addon' ? 'Add-on' : 'Extra'
  const description = `${sourceName} screenshot for ${fare.airline}: ${expense.label}`

  return (
    <section className={styles.evidence} aria-label="Fare evidence" aria-live="polite">
      <div className={styles.heading}>
        <span>{evidence?.illustrative ? 'Illustrative price' : <>{sourceName} · {image
          ? 'Source screenshot' : fare.capturedFare && !airlineCheckout ? 'Recorded quote' : 'Fare evidence'}</>}</span>
        <h2>{expense.label}</h2>
        <p>{amount}<span data-tone={tone}>{category}</span></p>
      </div>
      {children}
      <figure className={styles.figure}>
        {image && (
          <button type="button" className={styles.frame} aria-label={`Enlarge ${sourceName} screenshot`}
            onClick={() => viewer.current?.showModal()}>
            <Image
              className={styles.capture}
              src={image}
              alt={description}
              width={captureWidth}
              height={captureHeight}
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => {
                viewer.current?.close()
                setFailedImage(image)
              }}
            />
          </button>
        )}
        <figcaption className={styles.caption}>
          {!image && !evidence?.illustrative && <p>Screenshot unavailable for this charge.</p>}
          {evidence?.excerpt && <p>{evidence.excerpt}</p>}
          {evidence?.annotation && <p>{evidence.annotation}</p>}
        </figcaption>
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

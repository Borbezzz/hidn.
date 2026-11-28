'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { sampleFlightRequest, type FlightRequest } from './flight-data'
import { emptyFlightRequest, readFlightRequest } from './flight-request'
import styles from './flight-intake.module.css'

const fareClasses = ['Economy', 'Premium economy', 'Business', 'First'] satisfies FlightRequest['fareClass'][]
const seats = ['Any seat', 'Window', 'Aisle'] satisfies FlightRequest['seat'][]
const bags = ['Personal item', 'Cabin bag', 'Checked bag'] satisfies FlightRequest['baggage'][]
const { origin, destination, departure, returnDate } = sampleFlightRequest

const starters = [
  {
    label: 'Weekend return',
    route: `${origin} to ${destination}`,
    prompt: `${origin} to ${destination}, ${departure} to ${returnDate}, return with a cabin bag`,
  },
  {
    label: 'One-way with a bag',
    route: 'London to Amsterdam',
    prompt: `London to Amsterdam, one-way on ${departure}, checked bag`,
  },
  {
    label: 'Business class',
    route: 'London to New York',
    prompt: `London to New York, ${departure} to ${returnDate}, business class, aisle seat`,
  },
]

export function FlightIntake({ initialRequest, onSearch }: {
  initialRequest: FlightRequest | null
  onSearch: (request: FlightRequest) => void
}) {
  const [prompt, setPrompt] = useState(initialRequest ? `${initialRequest.origin} to ${initialRequest.destination}` : '')
  const [draft, setDraft] = useState(initialRequest)
  const [error, setError] = useState('')
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const arrival = useRef<HTMLInputElement>(null)
  const isReviewing = draft !== null

  useEffect(() => {
    if (isReviewing) detailHeading.current?.focus()
  }, [isReviewing])

  function review(text: string) {
    setPrompt(text)
    setDraft(text.trim() ? readFlightRequest(text) : emptyFlightRequest)
    setError('')
    detailHeading.current?.focus()
  }

  function edit<Key extends keyof FlightRequest>(key: Key, value: FlightRequest[Key]) {
    setDraft((current) => current && { ...current, [key]: value })
    setError('')
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const origin = draft.origin.trim()
    const destination = draft.destination.trim()
    if (!origin || !destination) {
      setError('Enter both a departure city and a destination.')
      return
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      setError('Pick a destination different from your departure city.')
      arrival.current?.focus()
      return
    }
    onSearch({
      ...draft, origin, destination,
      returnDate: draft.trip === 'return' ? draft.returnDate : '',
    })
  }

  return (
    <section className={styles.intake} aria-labelledby="flight-intake-heading" data-review={isReviewing || undefined}>
      <div className={styles.composer}>
        <h1 id="flight-intake-heading">Where are you flying?</h1>
        <form className={styles.prompt} onSubmit={(event) => { event.preventDefault(); review(prompt) }}>
          <label htmlFor="flight-prompt" className={styles.srOnly}>Describe your flight</label>
          <input id="flight-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)}
            placeholder="London to Lisbon, 12–16 December, cabin bag" autoComplete="off" required />
          <button type="submit" className={styles.primary}>Review trip <span aria-hidden="true">↗</span></button>
        </form>
        {!draft && (
          <>
            <ul className={styles.starters} aria-label="Flight request examples">
              {starters.map((starter) => (
                <li key={starter.label}>
                  <button type="button" onClick={() => review(starter.prompt)}>
                    <span>{starter.label}</span>
                    <small>{starter.route}</small>
                  </button>
                </li>
              ))}
            </ul>
            <div className={styles.alternatives}>
              <button type="button" onClick={() => onSearch(sampleFlightRequest)}>Try the sample trip <span aria-hidden="true">→</span></button>
              <button type="button" onClick={() => review('')}>Enter trip details</button>
            </div>
          </>
        )}
      </div>

      {draft && (
        <form className={styles.details} onSubmit={confirm} aria-labelledby="flight-details-heading">
          <h2 id="flight-details-heading" ref={detailHeading} tabIndex={-1}>Trip details</h2>
          <div className={styles.fields}>
            <label>From
              <input value={draft.origin} onChange={(event) => edit('origin', event.target.value)}
                placeholder="City or airport" autoComplete="off" required />
            </label>
            <label>To
              <input value={draft.destination} ref={arrival} onChange={(event) => edit('destination', event.target.value)}
                placeholder="City or airport" autoComplete="off" required />
            </label>
            <div>
              <label htmlFor="flight-trip">Trip type</label>
              <select id="flight-trip" value={draft.trip} onChange={(event) => edit('trip', event.target.value as FlightRequest['trip'])}>
                <option value="return">Return</option>
                <option value="one-way">One-way</option>
              </select>
            </div>
            <label>Departure
              <input type="date" value={draft.departure} onChange={(event) => edit('departure', event.target.value)} required />
            </label>
            {draft.trip === 'return' && (
              <label>Return
                <input type="date" value={draft.returnDate} min={draft.departure || undefined}
                  onChange={(event) => edit('returnDate', event.target.value)} required />
              </label>
            )}
            <label>Travellers
              <input type="number" min={1} max={Number.MAX_SAFE_INTEGER} value={draft.travellers || ''}
                onChange={(event) => edit('travellers', Number(event.target.value))} required />
            </label>
            <div>
              <label htmlFor="flight-class">Cabin class</label>
              <select id="flight-class" value={draft.fareClass} onChange={(event) => edit('fareClass', event.target.value as FlightRequest['fareClass'])}>
                {fareClasses.map((fareClass) => <option key={fareClass}>{fareClass}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="flight-seat">Seat preference</label>
              <select id="flight-seat" value={draft.seat} onChange={(event) => edit('seat', event.target.value as FlightRequest['seat'])}>
                {seats.map((seat) => <option key={seat}>{seat}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="flight-baggage">Luggage</label>
              <select id="flight-baggage" value={draft.baggage} onChange={(event) => edit('baggage', event.target.value as FlightRequest['baggage'])}>
                {bags.map((bag) => <option key={bag}>{bag}</option>)}
              </select>
            </div>
          </div>
          <div className={styles.confirm}>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <button type="submit" className={styles.primary}>Compare demo fares <span aria-hidden="true">→</span></button>
          </div>
        </form>
      )}
    </section>
  )
}

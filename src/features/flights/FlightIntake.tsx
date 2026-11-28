'use client'

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { maxFlightFlexDays, sampleFlightItinerary, type FlightItinerary, type FlightRequest } from './flight-data'
import { emptyFlightRequest, flightRequestErrors, localDate, publicFlightUrl, readFlightItinerary } from './flight-request'
import type { FlightSearchMode } from './flight-search'
import styles from './flight-intake.module.css'

const fareClasses = ['Economy', 'Premium economy', 'Business', 'First'] satisfies FlightRequest['fareClass'][]
const seats = ['Any seat', 'Window', 'Aisle'] satisfies FlightRequest['seat'][]
const bags = ['Personal item', 'Cabin bag', 'Checked bag'] satisfies FlightRequest['baggage'][]
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const routeFields = { origin: 'From', destination: 'To', departure: 'Departure', returnDate: 'Return date' }
const dateFields = ['departure', 'returnDate'] as const
const routeKeys = ['origin', 'destination', ...dateFields] as const
type RouteKey = typeof routeKeys[number]

function errorsByLeg(requests: FlightRequest[], today: string) {
  const first = requests[0]
  return requests.map((request, index) => {
    const previous = requests[index - 1]?.departure
    return flightRequestErrors({
      ...request, travellers: first.travellers, maxStops: first.maxStops,
      maxLayoverHours: first.maxLayoverHours, timeValuePerHour: first.timeValuePerHour,
    }, previous > today ? previous : today)
  })
}

export function FlightIntake({ initialItinerary, initialMode, onSearch }: {
  initialItinerary: FlightItinerary | null
  initialMode: FlightSearchMode
  onSearch: (itinerary: FlightItinerary, mode: FlightSearchMode) => void
}) {
  const [prompt, setPrompt] = useState(initialItinerary?.prompt ?? '')
  const [reviewedPrompt, setReviewedPrompt] = useState(prompt)
  const [requests, setRequests] = useState(initialItinerary?.requests ?? [])
  const [demo, setDemo] = useState(initialMode === 'demo')
  const [editingLeg, setEditingLeg] = useState<number | null>(null)
  const [manualFields, setManualFields] = useState<RouteKey[][]>([])
  const [showPreferences, setShowPreferences] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const details = useRef<HTMLFormElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const reviewing = requests.length > 0
  const promptChanged = reviewing && prompt !== reviewedPrompt
  const first = requests[0]
  const today = localDate()
  const replay = demo && requests.length === sampleFlightItinerary.requests.length && requests.every((request, index) => {
    const sample = sampleFlightItinerary.requests[index]
    return request.origin.trim() === sample.origin && request.destination.trim() === sample.destination
      && request.departure === sample.departure && request.trip === sample.trip && !request.flexDays
      && request.fareClass === sample.fareClass && request.travellers === sample.travellers
      && request.seat === sample.seat && request.baggage === sample.baggage
      && !request.maxStops && !request.maxLayoverHours && !request.timeValuePerHour && !request.flightUrl
  })
  const earliest = replay ? sampleFlightItinerary.requests[0].departure : today
  const errors = errorsByLeg(requests, earliest)
  const preferences = errors[0] ?? {}
  const preferenceIssues = preferences.travellers || preferences.maxLayoverHours || preferences.timeValuePerHour || preferences.flightUrl
  const routeReady = errors.every(({ origin, destination }) => !origin && !destination)
  const datesReady = errors.every(({ departure, returnDate, flexDays }) => !departure && !returnDate && !flexDays)
  const hasErrors = errors.some((error) => Object.keys(error).length > 0)

  function focusDetails() {
    const target = details.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? detailHeading.current
    target?.focus()
  }

  useEffect(() => {
    if (reviewing) focusDetails()
  }, [reviewing])

  function review(text: string, source: 'prompt' | 'manual' | 'demo') {
    const next = source === 'demo' ? sampleFlightItinerary.requests : text.trim() ? readFlightItinerary(text, today) : [emptyFlightRequest]
    setPrompt(text)
    setReviewedPrompt(text)
    setRequests(next)
    setManualFields(source === 'demo' ? [] : errorsByLeg(next, today).map((error) => routeKeys.filter((key) => error[key])))
    setDemo(source === 'demo')
    setEditingLeg(null)
    setShowPreferences(false)
    setAttempted(source === 'prompt')
    if (reviewing) requestAnimationFrame(focusDetails)
  }

  function edit<Key extends keyof FlightRequest>(index: number, key: Key, value: FlightRequest[Key]) {
    setRequests((current) => current.map((request, position) => position === index ? { ...request, [key]: value } : request))
    const routeKey = routeKeys.find((field) => field === key)
    if (editingLeg !== index && routeKey && !manualFields[index]?.includes(routeKey)) {
      setManualFields((current) => requests.map((_, position) => position === index
        ? [...(current[position] ?? []), routeKey] : current[position] ?? []))
    }
  }

  function addLeg() {
    const index = requests.length
    setRequests([...requests.map((request): FlightRequest => ({ ...request, trip: 'one-way', returnDate: '' })),
      { ...emptyFlightRequest, trip: 'one-way', origin: requests[index - 1].destination }])
    setManualFields((current) => Array.from({ length: index + 1 }, (_, position) => position === index
      ? ['destination', 'departure'] : current[position] ?? []))
    requestAnimationFrame(() => document.getElementById(`flight-${index}-destination`)?.focus())
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (promptChanged) {
      review(prompt, 'prompt')
      return
    }
    setAttempted(true)
    if (hasErrors) {
      requestAnimationFrame(focusDetails)
      return
    }
    const { fareClass, travellers, seat, baggage, maxStops, maxLayoverHours, timeValuePerHour } = first
    onSearch({ prompt, requests: requests.map((request) => ({
      ...request, fareClass, travellers, seat, baggage, maxStops,
      origin: request.origin.trim(), destination: request.destination.trim(),
      returnDate: request.trip === 'return' ? request.returnDate : '',
      maxLayoverHours: maxStops === '0' ? undefined : maxLayoverHours,
      timeValuePerHour: maxStops === '0' ? undefined : timeValuePerHour,
      flightUrl: request.flightUrl?.trim() || undefined,
    })) }, replay ? 'demo' : 'live')
  }

  function field(key: keyof FlightRequest, index = 0, hint?: string) {
    const invalid = attempted && Boolean(errors[index]?.[key])
    const id = `flight-${index}-${key}`
    return { id, 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? `${id}-error` : hint }
  }

  function fieldError(key: keyof FlightRequest, index = 0) {
    return attempted && errors[index]?.[key] && <span className={styles.error} id={`flight-${index}-${key}-error`}>{errors[index][key]}</span>
  }

  function stepState(ready: boolean) {
    return ready ? 'ready' : attempted ? 'missing' : undefined
  }

  return (
    <section className={styles.intake} aria-labelledby="flight-intake-heading" data-review={reviewing || undefined}>
      <div className={styles.composer}>
        <h1 id="flight-intake-heading">Where are you flying?</h1>
        {!reviewing && (
          <button type="button" className={styles.example} onClick={() => review(sampleFlightItinerary.prompt, 'demo')}>
            <strong>Try the demo</strong>
            <span>London → San Francisco → Sydney · One week in San Francisco</span>
          </button>
        )}
        <form className={styles.prompt} onSubmit={(event) => {
          event.preventDefault()
          review(prompt, 'prompt')
        }}>
          <label className={styles.srOnly} htmlFor="flight-prompt">Describe your flight</label>
          <textarea id="flight-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)}
            rows={reviewing ? 2 : 1} placeholder="Describe your flights or paste a flight link" autoComplete="off"
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }} />
          <button type="submit" className={styles.primary}>Review trip <span aria-hidden="true">↗</span></button>
        </form>
        {!reviewing && (
          <div className={styles.alternatives}>
            <button type="button" onClick={() => review(prompt, 'manual')}>Enter trip details</button>
          </div>
        )}
      </div>

      {reviewing && (
        <form className={styles.details} onSubmit={confirm} ref={details} aria-labelledby="flight-details-heading" noValidate>
          <ol className={styles.progress} aria-label="Trip search progress">
            <li data-state={stepState(routeReady)}>Route <span>{routeReady ? 'Ready' : 'Cities'}</span></li>
            <li data-state={stepState(datesReady)}>Dates <span>{datesReady ? 'Ready' : 'Travel days'}</span></li>
            <li data-state={hasErrors ? undefined : 'current'} aria-current={hasErrors ? undefined : 'step'}>
              Search <span>{hasErrors ? 'Next' : 'Ready'}</span>
            </li>
          </ol>
          <div className={styles.detailsHeading}>
            <h2 id="flight-details-heading" ref={detailHeading} tabIndex={-1}>{requests.length > 1 ? 'Multi-city trip' : 'Trip details'}</h2>
            {requests.length === 1 && !first.flightUrl && (
              <fieldset className={styles.trip}>
                <legend className={styles.srOnly}>Trip type</legend>
                <label>
                  <input type="radio" name="flight-trip" checked={first.trip === 'return'} onChange={() => edit(0, 'trip', 'return')} />
                  <span>Return</span>
                </label>
                <label>
                  <input type="radio" name="flight-trip" checked={first.trip === 'one-way'} onChange={() => edit(0, 'trip', 'one-way')} />
                  <span>One-way</span>
                </label>
              </fieldset>
            )}
          </div>

          {requests.map((request, index) => {
            const fields = routeKeys
              .filter((key) => key !== 'returnDate' || request.trip === 'return')
            const isEditing = editingLeg === index
            const linked = request.flightUrl && publicFlightUrl(request.flightUrl)
            const manual = fields.filter((key) => errors[index][key] || manualFields[index]?.includes(key))
            const confirmed = fields.filter((key) => !manual.includes(key) && request[key])
            const previous = requests[index - 1]?.departure
            const minDate = previous > earliest ? previous : earliest
            const flex = request.flexDays ?? 0

            return (
              <section key={index} className={styles.leg} aria-labelledby={`flight-leg-${index}`}>
                <div className={styles.legHeading}>
                  <h3 id={`flight-leg-${index}`}>Leg {index + 1}{requests.length > 1 && ' · One-way'}</h3>
                  <div>
                    {(confirmed.length > 0 || linked) && (
                      <button type="button" className={styles.linkButton} aria-expanded={isEditing}
                        onClick={() => setEditingLeg(isEditing ? null : index)}>{isEditing ? 'Done editing' : 'Edit details'}</button>
                    )}
                    {index > 0 && (
                      <button type="button" className={styles.linkButton} aria-label={`Remove leg ${index + 1}`} onClick={() => {
                        setRequests(requests.filter((_, position) => position !== index))
                        setManualFields(manualFields.filter((_, position) => position !== index))
                        setEditingLeg(null)
                        requestAnimationFrame(() => document.getElementById('add-flight-leg')?.focus())
                      }}>Remove</button>
                    )}
                  </div>
                </div>
                {linked && <p className={styles.linkedSource}>Results from {linked.hostname.replace(/^www\./, '')}</p>}
                {!isEditing && confirmed.length > 0 && (
                  <dl className={styles.summary}>
                    {confirmed.map((key) => (
                      <div key={key}>
                        <dt>{routeFields[key]}</dt>
                        <dd>{key === 'departure' || key === 'returnDate' ? dateFormat.format(new Date(request[key])) : request[key]}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {(isEditing || manual.length > 0) && (
                  <div className={styles.fields}>
                    {(isEditing ? fields : manual).map((key) => {
                      const date = key === 'departure' || key === 'returnDate'
                      const min = key === 'returnDate' && request.departure > minDate ? request.departure : minDate
                      return (
                        <div key={key}>
                          <label htmlFor={field(key, index).id}>{routeFields[key]}</label>
                          <input {...field(key, index)} type={date ? 'date' : 'text'} min={date ? min : undefined}
                            value={request[key]} onChange={(event) => edit(index, key, event.target.value)}
                            placeholder={date ? undefined : 'City or airport'} autoComplete="off" required={!linked} />
                          {fieldError(key, index)}
                        </div>
                      )
                    })}
                  </div>
                )}
                {index > 0 && request.flightUrl !== undefined && (
                  <div className={`${styles.fields} ${styles.linkField}`}>
                    <div>
                      <label htmlFor={field('flightUrl', index).id}>Flight results link</label>
                      <input {...field('flightUrl', index)} type="url" value={request.flightUrl}
                        onChange={(event) => edit(index, 'flightUrl', event.target.value)} />
                      {fieldError('flightUrl', index)}
                    </div>
                  </div>
                )}
                {!linked && <div className={styles.flex}>
                  <label htmlFor={field('flexDays', index).id}>Date flexibility</label>
                  <span>{flex === 0 ? 'Exact dates' : `±${flex} ${flex === 1 ? 'day' : 'days'}`}</span>
                  <input {...field('flexDays', index, `flight-flex-hint-${index}`)} type="range" min={0} max={maxFlightFlexDays}
                    value={flex} aria-valuetext={flex === 0 ? 'Exact dates' : `Plus or minus ${flex} ${flex === 1 ? 'day' : 'days'}`}
                    style={{ '--flex-fill': `${flex / maxFlightFlexDays * 100}%` } as CSSProperties}
                    onChange={(event) => edit(index, 'flexDays', Number(event.target.value))} />
                  {fieldError('flexDays', index)}
                  <small id={`flight-flex-hint-${index}`} hidden={flex === 0}>
                    Checks up to five dates across the window.{request.trip === 'return' && ' Both dates shift together.'}
                  </small>
                </div>}
              </section>
            )
          })}
          <div className={styles.legActions}>
            <button id="add-flight-leg" type="button" className={styles.addLeg} onClick={addLeg}>
              <span aria-hidden="true">+</span> Add next flight
            </button>
            <button className={styles.linkButton} type="button" aria-expanded={showPreferences || Boolean(preferenceIssues)}
              onClick={() => setShowPreferences(!showPreferences)}>Travel preferences</button>
          </div>
          {(showPreferences || preferenceIssues) && (
            <div className={styles.preferences}>
              <div className={styles.fields}>
                <div>
                  <label htmlFor="flight-0-travellers">Travellers</label>
                  <input {...field('travellers')} type="number" min={1} max={9} value={first.travellers || ''}
                    onChange={(event) => edit(0, 'travellers', Number(event.target.value))} required />
                  {fieldError('travellers')}
                </div>
                <div>
                  <label htmlFor="flight-class">Cabin class</label>
                  <select id="flight-class" value={first.fareClass} onChange={(event) => edit(0, 'fareClass', event.target.value as FlightRequest['fareClass'])}>
                    {fareClasses.map((fareClass) => <option key={fareClass}>{fareClass}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="flight-seat">Seat preference</label>
                  <select id="flight-seat" value={first.seat} onChange={(event) => edit(0, 'seat', event.target.value as FlightRequest['seat'])}>
                    {seats.map((seat) => <option key={seat}>{seat}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="flight-baggage">Luggage</label>
                  <select id="flight-baggage" value={first.baggage} onChange={(event) => edit(0, 'baggage', event.target.value as FlightRequest['baggage'])}>
                    {bags.map((bag) => <option key={bag}>{bag}</option>)}
                  </select>
                </div>
              </div>
              <div className={`${styles.fields} ${styles.connections}`}>
                <div>
                  <label htmlFor="flight-stops">Stops</label>
                  <select id="flight-stops" value={first.maxStops ?? 'any'} onChange={(event) => edit(0, 'maxStops', event.target.value as FlightRequest['maxStops'])}>
                    <option value="any">Any stops</option>
                    <option value="0">Nonstop only</option>
                    <option value="1">At most one stop</option>
                  </select>
                </div>
                {first.maxStops !== '0' && (
                  <>
                    <div>
                      <label htmlFor="flight-0-maxLayoverHours">Maximum layover</label>
                      <input {...field('maxLayoverHours', 0, 'flight-layover-description')} type="number" min={0} max={24} step="any"
                        value={first.maxLayoverHours ?? ''} placeholder="Any length"
                        onChange={(event) => edit(0, 'maxLayoverHours', event.target.value ? Number(event.target.value) : undefined)} />
                      {fieldError('maxLayoverHours') || <small id="flight-layover-description">Hours per stop</small>}
                    </div>
                    <div>
                      <label htmlFor="flight-0-timeValuePerHour">Your time is worth</label>
                      <input {...field('timeValuePerHour', 0, 'flight-time-value-description')} type="number" min={0} max={9999} step="any"
                        value={first.timeValuePerHour ?? ''} placeholder="Optional"
                        onChange={(event) => edit(0, 'timeValuePerHour', event.target.value ? Number(event.target.value) : undefined)} />
                      {fieldError('timeValuePerHour') || <small id="flight-time-value-description">£ per hour of waiting</small>}
                    </div>
                  </>
                )}
              </div>
              <div className={`${styles.fields} ${styles.linkField}`}>
                <div>
                  <label htmlFor="flight-0-flightUrl">Flight results link{requests.length > 1 ? ' for leg 1' : ''}</label>
                  <input {...field('flightUrl')} type="url" value={first.flightUrl ?? ''}
                    placeholder="https://…" autoComplete="off"
                    onChange={(event) => edit(0, 'flightUrl', event.target.value)} />
                  {fieldError('flightUrl')}
                </div>
              </div>
            </div>
          )}
          <div className={styles.confirm}>
            <button type="submit" className={styles.primary}>{promptChanged ? 'Review updated trip' : replay ? 'Run demo' : requests.length === 1 && first.flightUrl
              ? 'Read linked fares' : 'Search live fares'} <span aria-hidden="true">→</span></button>
          </div>
        </form>
      )}
    </section>
  )
}

'use client'

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { flightDeparturePeriods, maxFlightFlexDays, type FlightItinerary, type FlightRequest } from './flight-data'
import { emptyFlightRequest, flightRequestErrors, localDate, publicFlightUrl, readFlightItinerary } from './flight-request'
import { transitionFlight } from './flight-motion'
import styles from './flight-intake.module.css'

const fareClasses = ['Economy', 'Premium economy', 'Business', 'First'] satisfies FlightRequest['fareClass'][]
const seats = ['Any seat', 'Window', 'Aisle'] satisfies FlightRequest['seat'][]
const bags = ['Personal item', 'Cabin bag'] satisfies FlightRequest['baggage'][]
const optionalItems = [['bike', 'Bicycle'], ['stroller', 'Baby stroller'], ['insurance', 'Travel insurance']] as const
const routeFields = { origin: 'From', destination: 'To', departure: 'Departure', returnDate: 'Return date' }
const routeKeys = ['origin', 'destination', 'departure', 'returnDate'] as const

function reviewRequest(request: FlightRequest): FlightRequest {
  if (request.baggage !== 'Checked bag') return request
  return { ...request, baggage: 'Personal item', extras: { ...request.extras, checkedBags: request.extras?.checkedBags ?? 1 } }
}

function errorsByLeg(requests: FlightRequest[], today: string) {
  return requests.map((request, index) => {
    const previous = requests[index - 1]?.departure
    const errors = flightRequestErrors({
      ...request, travellers: requests[0].travellers,
    }, today)
    if (!errors.departure && request.departure && previous > request.departure) {
      errors.departure = 'Choose a date on or after the previous flight.'
    }
    return errors
  })
}

export function FlightIntake({ initialItinerary, browserEnabled, onSearch }: {
  initialItinerary: FlightItinerary | null
  browserEnabled: boolean
  onSearch: (itinerary: FlightItinerary) => void
}) {
  const [prompt, setPrompt] = useState(initialItinerary?.prompt ?? '')
  const [reviewedPrompt, setReviewedPrompt] = useState(prompt)
  const [requests, setRequests] = useState(() => initialItinerary?.requests.map(reviewRequest) ?? [])
  const [reviewing, setReviewing] = useState(Boolean(initialItinerary))
  const promptPlaceholder = browserEnabled ? 'Describe your trip or paste a public flight link' : 'Enter a route, dates and number of travellers'
  const [attempted, setAttempted] = useState(false)
  const details = useRef<HTMLFormElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const first = requests[0]
  const today = localDate()
  const errors = errorsByLeg(requests, today)
  const linkedPrompt = !browserEnabled && /https?:\/\//i.test(reviewedPrompt)
  const hasErrors = errors.some((error) => Object.keys(error).length > 0)

  function focusDetails() {
    const target = details.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? detailHeading.current
    const advanced = target?.closest('details')
    if (advanced) advanced.open = true
    target?.focus()
  }

  useEffect(() => {
    if (reviewing) focusDetails()
  }, [reviewing])

  function review(text: string) {
    transitionFlight(() => {
      if (!requests.length || text !== reviewedPrompt) {
        const next = text.trim() ? readFlightItinerary(text, today).map(reviewRequest) : [emptyFlightRequest]
        setRequests(next.map((request) => browserEnabled ? request : {
          ...request, flightUrl: undefined, seat: 'Any seat', baggage: 'Personal item', extras: undefined, timeValuePerHour: undefined,
        }))
        setPrompt(text)
        setReviewedPrompt(text)
        setAttempted(false)
      }
      setReviewing(true)
    })
  }

  function edit<Key extends keyof FlightRequest>(index: number, key: Key, value: FlightRequest[Key]) {
    setRequests((current) => current.map((request, position) => position === index ? { ...request, [key]: value } : request))
  }

  function addLeg() {
    const index = requests.length
    setRequests([...requests.map((request): FlightRequest => ({ ...request, trip: 'one-way', returnDate: '' })),
      { ...emptyFlightRequest, trip: 'one-way', origin: requests[index - 1].destination,
        fareClass: requests[index - 1].fareClass, travellers: first.travellers }])
    requestAnimationFrame(() => document.getElementById(`flight-${index}-destination`)?.focus())
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAttempted(true)
    if (hasErrors) {
      requestAnimationFrame(focusDetails)
      return
    }
    onSearch({ prompt, requests: requests.map((request) => ({
      ...request, travellers: first.travellers,
      origin: request.origin.trim(), destination: request.destination.trim(),
      returnDate: request.trip === 'return' ? request.returnDate : '',
      maxLayoverHours: request.maxStops === '0' ? undefined : request.maxLayoverHours,
      timeValuePerHour: request.maxStops === '0' ? undefined : request.timeValuePerHour,
      flightUrl: request.flightUrl?.trim() || undefined,
    })) })
  }

  function field(key: keyof FlightRequest, index = 0, hint?: string) {
    const invalid = attempted && Boolean(errors[index]?.[key])
    const id = `flight-${index}-${key}`
    return { id, 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? `${id}-error` : hint }
  }

  function fieldError(key: keyof FlightRequest, index = 0) {
    return attempted && errors[index]?.[key] && <span className={styles.error} id={`flight-${index}-${key}-error`}>{errors[index][key]}</span>
  }

  return (
    <section className={styles.intake} aria-labelledby="flight-intake-heading" data-review={reviewing || undefined}>
      <div className={styles.composer}>
        {reviewing && <button className={styles.linkButton} type="button" onClick={() => {
          transitionFlight(() => setReviewing(false))
          requestAnimationFrame(() => document.getElementById('flight-prompt')?.focus())
        }}>← Back to trip description</button>}
        <h1 id="flight-intake-heading">{reviewing ? 'Review your trip' : 'Where are you flying?'}</h1>
        {!reviewing && <>
          <p className={styles.intro}>Compare live fares and see where each price comes from.</p>
          <form className={`${styles.prompt} flight-glass-panel`} onSubmit={(event) => {
            event.preventDefault()
            review(prompt)
          }}>
            <label className={styles.srOnly} htmlFor="flight-prompt">Describe your flight</label>
            <div className={styles.promptField} data-value={prompt || promptPlaceholder} data-line-break={prompt.includes('\n') || undefined}>
              <textarea id="flight-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)}
                rows={1} maxLength={2400} placeholder={promptPlaceholder} autoComplete="off"
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }} />
            </div>
            <button type="submit" className={styles.primary}>Review trip <span aria-hidden="true">↗</span></button>
          </form>
          <button type="button" className={styles.manual} onClick={() => review(prompt)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18m-14 5h4" />
            </svg>
            Choose cities and dates
          </button>
        </>}
      </div>

      {reviewing && (
        <form className={styles.details} onSubmit={confirm} ref={details} aria-labelledby="flight-details-heading" noValidate>
          {linkedPrompt && <p className={styles.notice} role="status">
            This installation can’t read flight links. Check the route and dates below to run a fresh search.
          </p>}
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
            const linked = request.flightUrl && publicFlightUrl(request.flightUrl)
            const previous = requests[index - 1]?.departure
            const minDate = previous > today ? previous : today
            const flex = request.flexDays ?? 0

            return (
              <section key={index} className={styles.leg} aria-labelledby={requests.length > 1 ? `flight-leg-${index}` : undefined}>
                {requests.length > 1 && <div className={styles.legHeading}>
                  <h3 id={`flight-leg-${index}`}>Flight {index + 1}</h3>
                  {index > 0 && (
                    <button type="button" className={styles.removeLeg} aria-label={`Remove leg ${index + 1}`} onClick={() => {
                      setRequests(requests.filter((_, position) => position !== index))
                      requestAnimationFrame(() => document.getElementById('add-flight-leg')?.focus())
                    }}><span aria-hidden="true">×</span></button>
                  )}
                </div>}
                {linked && <p className={styles.linkedSource}>Results from {linked.hostname.replace(/^www\./, '')}</p>}
                <div className={styles.fields} data-route="">
                  {fields.map((key) => {
                    const date = key === 'departure' || key === 'returnDate'
                    const min = key === 'returnDate' && request.departure > minDate ? request.departure : minDate
                    return (
                      <div key={key} data-date={date || undefined}>
                        <label htmlFor={field(key, index).id}>{routeFields[key]}</label>
                        <input {...field(key, index)} type={date ? 'date' : 'text'} min={date ? min : undefined}
                          value={request[key]} onChange={(event) => edit(index, key, event.target.value)}
                          maxLength={date ? undefined : 80} placeholder={date ? undefined : 'City or airport'} autoComplete="off" required={!linked} />
                        {fieldError(key, index)}
                      </div>
                    )
                  })}
                </div>
                <div className={styles.fields}>
                  {index === 0 && <div>
                    <label htmlFor={field('travellers').id}>Travellers</label>
                    <input {...field('travellers')} type="number" min={1} max={9} value={first.travellers || ''}
                      onChange={(event) => edit(0, 'travellers', Number(event.target.value))} required />
                    {fieldError('travellers')}
                  </div>}
                  {!linked && <>
                    <div>
                      <label htmlFor={field('fareClass', index).id}>Cabin class</label>
                      <select {...field('fareClass', index)} value={request.fareClass}
                        onChange={(event) => edit(index, 'fareClass', event.target.value as FlightRequest['fareClass'])}>
                        {fareClasses.map((fareClass) => <option key={fareClass}>{fareClass}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={field('departurePeriod', index).id}>{request.trip === 'return' ? 'Outbound time' : 'Departure time'}</label>
                      <select {...field('departurePeriod', index)} value={request.departurePeriod ?? ''}
                        onChange={(event) => edit(index, 'departurePeriod', flightDeparturePeriods.find((period) => period === event.target.value))}>
                        <option value="">Any time</option>
                        {flightDeparturePeriods.map((period) => <option key={period}>{period}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={field('maxStops', index).id}>Stops</label>
                      <select {...field('maxStops', index)} value={request.maxStops ?? 'any'}
                        onChange={(event) => edit(index, 'maxStops', event.target.value === 'any' ? undefined : event.target.value as FlightRequest['maxStops'])}>
                        <option value="any">Any stops</option>
                        <option value="0">Nonstop only</option>
                        <option value="1">At most one stop</option>
                      </select>
                    </div>
                  </>}
                </div>
                <details className={styles.advanced}>
                  <summary><span>Advanced options<span className={styles.srOnly}> for flight {index + 1}</span></span></summary>
                  {!linked && <div className={styles.flex}>
                    <label htmlFor={field('flexDays', index).id}>Date flexibility</label>
                    <span>{flex === 0 ? 'Exact dates' : `±${flex} ${flex === 1 ? 'day' : 'days'}`}</span>
                    <input {...field('flexDays', index, flex ? `flight-flex-hint-${index}` : undefined)} type="range" min={0} max={maxFlightFlexDays}
                      value={flex} aria-valuetext={flex === 0 ? 'Exact dates' : `Plus or minus ${flex} ${flex === 1 ? 'day' : 'days'}`}
                      style={{ '--flex-fill': `${flex / maxFlightFlexDays * 100}%` } as CSSProperties}
                      onChange={(event) => edit(index, 'flexDays', Number(event.target.value))} />
                    {fieldError('flexDays', index)}
                    <small id={`flight-flex-hint-${index}`} hidden={flex === 0}>
                      Checks up to five dates across the window.{request.trip === 'return' && ' Both dates shift together.'}
                    </small>
                  </div>}
                  {browserEnabled && <>
                    <div className={styles.fields}>
                      <div>
                        <label htmlFor={field('baggage', index).id}>Cabin luggage</label>
                        <select {...field('baggage', index)} value={request.baggage}
                          onChange={(event) => edit(index, 'baggage', event.target.value as FlightRequest['baggage'])}>
                          {bags.map((bag) => <option key={bag}>{bag}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`flight-${index}-checked-bags`}>Checked suitcases</label>
                        <select id={`flight-${index}-checked-bags`} value={request.extras?.checkedBags ?? 0}
                          onChange={(event) => edit(index, 'extras', { ...request.extras, checkedBags: Number(event.target.value) || undefined })}>
                          <option value={0}>None</option>
                          {[1, 2, 3, 4].map((count) => <option key={count}>{count}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={field('seat', index).id}>Seat preference</label>
                        <select {...field('seat', index)} value={request.seat}
                          onChange={(event) => edit(index, 'seat', event.target.value as FlightRequest['seat'])}>
                          {seats.map((seat) => <option key={seat}>{seat}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className={styles.extras}>
                      {optionalItems.map(([key, label]) => <label key={key}>
                        <input type="checkbox" checked={Boolean(request.extras?.[key])}
                          onChange={(event) => edit(index, 'extras', { ...request.extras, [key]: event.target.checked })} />
                        {label}
                      </label>)}
                    </div>
                  </>}
                  {!linked && request.maxStops !== '0' && <div className={`${styles.fields} ${styles.connections}`}>
                    <div>
                      <label htmlFor={field('maxLayoverHours', index).id}>Maximum layover</label>
                      <input {...field('maxLayoverHours', index, `flight-layover-description-${index}`)} type="number" min={0} max={24} step="any"
                        value={request.maxLayoverHours ?? ''} placeholder="Any length"
                        onChange={(event) => edit(index, 'maxLayoverHours', event.target.value ? Number(event.target.value) : undefined)} />
                      {fieldError('maxLayoverHours', index) || <small id={`flight-layover-description-${index}`}>Hours per outbound stop</small>}
                    </div>
                    {browserEnabled && <div>
                      <label htmlFor={field('timeValuePerHour', index).id}>Your time is worth</label>
                      <input {...field('timeValuePerHour', index, `flight-time-value-description-${index}`)} type="number" min={0} max={9999} step="any"
                        value={request.timeValuePerHour ?? ''} placeholder="Optional"
                        onChange={(event) => edit(index, 'timeValuePerHour', event.target.value ? Number(event.target.value) : undefined)} />
                      {fieldError('timeValuePerHour', index) || <small id={`flight-time-value-description-${index}`}>£ per hour of waiting</small>}
                    </div>}
                  </div>}
                  {browserEnabled && <div className={`${styles.fields} ${styles.linkField}`}>
                    <div>
                      <label htmlFor={field('flightUrl', index).id}>Flight results link</label>
                      <input {...field('flightUrl', index)} type="url" value={request.flightUrl ?? ''}
                        placeholder="https://…" autoComplete="off"
                        onChange={(event) => edit(index, 'flightUrl', event.target.value)} />
                      {fieldError('flightUrl', index)}
                    </div>
                  </div>}
                </details>
              </section>
            )
          })}
          <div className={styles.confirm}>
            <button id="add-flight-leg" type="button" className={styles.addLeg} onClick={addLeg}>
              <span aria-hidden="true">+</span> Add next flight
            </button>
            <button type="submit" className={styles.primary}>{requests.length === 1 && first.flightUrl
              ? 'Read linked fares' : 'Search fares'} <span aria-hidden="true">→</span></button>
          </div>
          <p className={styles.hint}>
            {browserEnabled ? 'We’ll check requested extras when the airline shows a price.' :
              'Prices are estimates in GBP. Check baggage, seats and other extras with the airline.'}
          </p>
        </form>
      )}
    </section>
  )
}

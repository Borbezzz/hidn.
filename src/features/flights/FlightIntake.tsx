'use client'

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { flightDeparturePeriods, maxFlightFlexDays, sampleFlightItinerary, type FlightItinerary, type FlightRequest } from './flight-data'
import { emptyFlightRequest, flightRequestErrors, localDate, publicFlightUrl, readFlightItinerary } from './flight-request'
import { transitionFlight } from './flight-motion'
import type { FlightSearchMode } from './flight-search'
import styles from './flight-intake.module.css'

const fareClasses = ['Economy', 'Premium economy', 'Business', 'First'] satisfies FlightRequest['fareClass'][]
const seats = ['Any seat', 'Window', 'Aisle'] satisfies FlightRequest['seat'][]
const bags = ['Personal item', 'Cabin bag'] satisfies FlightRequest['baggage'][]
const optionalItems = [['bike', 'Bicycle'], ['stroller', 'Baby stroller'], ['insurance', 'Travel insurance']] as const
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const promptPlaceholder = 'Describe your flights or paste a flight link'
const routeFields = { origin: 'From', destination: 'To', departure: 'Departure', returnDate: 'Return date' }
const dateFields = ['departure', 'returnDate'] as const
const routeKeys = ['origin', 'destination', ...dateFields] as const
type RouteKey = typeof routeKeys[number]

function reviewRequest(request: FlightRequest): FlightRequest {
  if (request.baggage !== 'Checked bag') return request
  return { ...request, baggage: 'Personal item', extras: { ...request.extras, checkedBags: request.extras?.checkedBags ?? 1 } }
}

function errorsByLeg(requests: FlightRequest[], today: string) {
  return requests.map((request, index) => {
    const previous = requests[index - 1]?.departure
    return flightRequestErrors({
      ...request, travellers: requests[0].travellers,
    }, previous > today ? previous : today)
  })
}

export function FlightIntake({ initialItinerary, onSearch }: {
  initialItinerary: FlightItinerary | null
  onSearch: (itinerary: FlightItinerary, mode: FlightSearchMode) => void
}) {
  const [prompt, setPrompt] = useState(initialItinerary?.prompt ?? sampleFlightItinerary.prompt)
  const [reviewedPrompt, setReviewedPrompt] = useState(prompt)
  const [requests, setRequests] = useState(() => initialItinerary?.requests.map(reviewRequest) ?? [])
  const [editingLeg, setEditingLeg] = useState<number | null>(null)
  const [manualFields, setManualFields] = useState<RouteKey[][]>([])
  const [attempted, setAttempted] = useState(false)
  const details = useRef<HTMLFormElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const reviewing = requests.length > 0
  const promptChanged = reviewing && prompt !== reviewedPrompt
  const first = requests[0]
  const today = localDate()
  const replay = reviewedPrompt.trim() === sampleFlightItinerary.prompt
    && requests.length === sampleFlightItinerary.requests.length && requests.every((request, index) => {
    const sample = sampleFlightItinerary.requests[index]
    return request.origin.trim() === sample.origin && request.destination.trim() === sample.destination
      && request.departure === sample.departure && request.trip === sample.trip && !request.flexDays && !request.departurePeriod
      && request.fareClass === sample.fareClass && request.travellers === sample.travellers
      && request.seat === sample.seat && request.baggage === sample.baggage
      && request.extras?.checkedBags === sample.extras?.checkedBags
      && optionalItems.every(([key]) => Boolean(request.extras?.[key]) === Boolean(sample.extras?.[key]))
      && !request.maxStops && !request.maxLayoverHours && !request.timeValuePerHour && !request.flightUrl
  })
  const earliest = replay ? sampleFlightItinerary.requests[0].departure : today
  const errors = errorsByLeg(requests, earliest)
  const routeReady = errors.every(({ origin, destination }) => !origin && !destination)
  const datesReady = errors.every(({ departure, returnDate, flexDays }) => !departure && !returnDate && !flexDays)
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
    const sample = text.trim() === sampleFlightItinerary.prompt
    const next = sample ? sampleFlightItinerary.requests : text.trim() ? readFlightItinerary(text, today).map(reviewRequest) : [emptyFlightRequest]
    transitionFlight(() => {
      setPrompt(text)
      setReviewedPrompt(text)
      setRequests(next)
      setManualFields(sample ? [] : errorsByLeg(next, today).map((error) => routeKeys.filter((key) => error[key])))
      setEditingLeg(null)
      setAttempted(Boolean(text.trim()) && !sample)
      if (reviewing) requestAnimationFrame(focusDetails)
    }, 'review')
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
      { ...emptyFlightRequest, trip: 'one-way', origin: requests[index - 1].destination,
        fareClass: requests[index - 1].fareClass, travellers: first.travellers }])
    setManualFields((current) => Array.from({ length: index + 1 }, (_, position) => position === index
      ? ['destination', 'departure'] : current[position] ?? []))
    requestAnimationFrame(() => document.getElementById(`flight-${index}-destination`)?.focus())
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (promptChanged) {
      review(prompt)
      return
    }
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
        <form className={`${styles.prompt} flight-glass-panel`} data-flight-composer="" onSubmit={(event) => {
          event.preventDefault()
          review(prompt)
        }}>
          <label className={styles.srOnly} htmlFor="flight-prompt">Describe your flight</label>
          <div className={styles.promptField} data-value={prompt || promptPlaceholder} data-line-break={prompt.includes('\n') || undefined}>
            <textarea id="flight-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)}
              rows={1} placeholder={promptPlaceholder} autoComplete="off"
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }} />
          </div>
          {!reviewing && <button type="submit" className={styles.primary}>Review trip <span aria-hidden="true">↗</span></button>}
        </form>
      </div>

      {reviewing && (
        <form className={`${styles.details} flight-glass-panel`} data-flight-review="" onSubmit={confirm} ref={details} aria-labelledby="flight-details-heading" noValidate>
          <ol className={styles.progress} aria-label="Trip search progress">
            <li data-state={stepState(routeReady)}>Route{routeReady ? <span className={styles.srOnly}> complete</span> : <span>Cities</span>}</li>
            <li data-state={stepState(datesReady)}>Dates{datesReady ? <span className={styles.srOnly}> complete</span> : <span>Travel days</span>}</li>
            <li data-state={hasErrors ? undefined : 'current'} aria-current={hasErrors ? undefined : 'step'}>
              Search{hasErrors && <span>Next</span>}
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
                    {(isEditing || confirmed.length > 0 || linked) && (
                      <button type="button" className={styles.linkButton} aria-expanded={isEditing}
                        onClick={() => setEditingLeg(isEditing ? null : index)}>{isEditing ? 'Done' : 'Edit'}</button>
                    )}
                    {index > 0 && (
                      <button type="button" className={styles.removeLeg} aria-label={`Remove leg ${index + 1}`} onClick={() => {
                        setRequests(requests.filter((_, position) => position !== index))
                        setManualFields(manualFields.filter((_, position) => position !== index))
                        setEditingLeg(null)
                        requestAnimationFrame(() => document.getElementById('add-flight-leg')?.focus())
                      }}><span aria-hidden="true">×</span></button>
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
                {!linked && <div className={`${styles.fields} ${styles.basics}`}>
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
                </div>}
                <details className={styles.advanced} key={reviewedPrompt}>
                  <summary><span>Advanced options<span className={styles.srOnly}> for leg {index + 1}</span></span></summary>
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
                  <div className={styles.fields}>
                    {index === 0 && <div>
                      <label htmlFor={field('travellers').id}>Travellers</label>
                      <input {...field('travellers')} type="number" min={1} max={9} value={first.travellers || ''}
                        onChange={(event) => edit(0, 'travellers', Number(event.target.value))} required />
                      {fieldError('travellers')}
                    </div>}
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
                  {!linked && <div className={`${styles.fields} ${styles.connections}`}>
                    <div>
                      <label htmlFor={field('maxStops', index).id}>Stops</label>
                      <select {...field('maxStops', index)} value={request.maxStops ?? 'any'}
                        onChange={(event) => edit(index, 'maxStops', event.target.value === 'any' ? undefined : event.target.value as FlightRequest['maxStops'])}>
                        <option value="any">Any stops</option>
                        <option value="0">Nonstop only</option>
                        <option value="1">At most one stop</option>
                      </select>
                    </div>
                    {request.maxStops !== '0' && <>
                      <div>
                        <label htmlFor={field('maxLayoverHours', index).id}>Maximum layover</label>
                        <input {...field('maxLayoverHours', index, `flight-layover-description-${index}`)} type="number" min={0} max={24} step="any"
                          value={request.maxLayoverHours ?? ''} placeholder="Any length"
                          onChange={(event) => edit(index, 'maxLayoverHours', event.target.value ? Number(event.target.value) : undefined)} />
                        {fieldError('maxLayoverHours', index) || <small id={`flight-layover-description-${index}`}>Hours per stop</small>}
                      </div>
                      <div>
                        <label htmlFor={field('timeValuePerHour', index).id}>Your time is worth</label>
                        <input {...field('timeValuePerHour', index, `flight-time-value-description-${index}`)} type="number" min={0} max={9999} step="any"
                          value={request.timeValuePerHour ?? ''} placeholder="Optional"
                          onChange={(event) => edit(index, 'timeValuePerHour', event.target.value ? Number(event.target.value) : undefined)} />
                        {fieldError('timeValuePerHour', index) || <small id={`flight-time-value-description-${index}`}>£ per hour of waiting</small>}
                      </div>
                    </>}
                  </div>}
                  <div className={`${styles.fields} ${styles.linkField}`}>
                    <div>
                      <label htmlFor={field('flightUrl', index).id}>Flight results link</label>
                      <input {...field('flightUrl', index)} type="url" value={request.flightUrl ?? ''}
                        placeholder="https://…" autoComplete="off"
                        onChange={(event) => edit(index, 'flightUrl', event.target.value)} />
                      {fieldError('flightUrl', index)}
                    </div>
                  </div>
                </details>
              </section>
            )
          })}
          <div className={styles.legActions}>
            <button id="add-flight-leg" type="button" className={styles.addLeg} onClick={addLeg}>
              <span aria-hidden="true">+</span> Add next flight
            </button>
          </div>
          <div className={styles.confirm}>
            <button type="submit" className={styles.primary}>{promptChanged ? 'Review updated trip' : requests.length === 1 && first.flightUrl
              ? 'Read linked fares' : 'Search fares'} <span aria-hidden="true">→</span></button>
          </div>
        </form>
      )}
    </section>
  )
}

'use client'

import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { RibbonGlow } from '../checkout-activity/RibbonGlow'
import { FlightIntake } from './FlightIntake'
import { FlightTrace } from './FlightTrace'
import type { FlightItinerary, FlightOption } from './flight-data'
import { transitionFlight } from './flight-motion'
import styles from './flight-workspace.module.css'

const stages = { intake: 'Your trip', trace: 'Search', comparison: 'Compare' } as const

const FlightComparison = dynamic(() => import('./FlightComparison').then((module) => module.FlightComparison), {
  loading: () => <p className={styles.loading} role="status">Opening fare comparison…</p>,
})

type Journey =
  | { step: 'intake'; itinerary: FlightItinerary | null }
  | { step: 'trace' | 'comparison'; itinerary: FlightItinerary
      activeLeg: number; results: (readonly FlightOption[])[] }

export function FlightWorkspace({ browserEnabled }: { browserEnabled: boolean }) {
  const [journey, setJourney] = useState<Journey>({ step: 'intake', itinerary: null })
  const [homeVersion, setHomeVersion] = useState(0)
  const main = useRef<HTMLElement>(null)
  const { step, itinerary } = journey
  const activeLeg = journey.step === 'intake' ? 0 : journey.activeLeg
  const mapLegs = journey.step === 'comparison'
    ? journey.itinerary.requests.map((request, index) => ({ request, options: journey.results[index] ?? [] }))
    : []

  useEffect(() => {
    if (!itinerary) return
    window.scrollTo(0, 0)
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true })
  }, [step, itinerary, activeLeg])

  function editTrip() {
    transitionFlight(() => setJourney({ step: 'intake', itinerary }))
  }

  function finishLeg(index: number, options: readonly FlightOption[]) {
    transitionFlight(() => setJourney((current) => {
      if (current.step !== 'trace' || index !== current.activeLeg) return current
      const results = [...current.results]
      results[index] = options
      if (results.length === current.itinerary.requests.length) {
        const firstWithFares = results.findIndex((fares) => fares.length > 0)
        return { ...current, step: 'comparison', results, activeLeg: options.length && current.results[index] ? index : Math.max(0, firstWithFares) }
      }
      return { ...current, results, activeLeg: index + 1 }
    }))
  }

  return (
    <div className={`${styles.page} hidn-shell`} data-step={step}>
      <RibbonGlow variant={step} />
      <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
        <filter id="flight-glass-refraction" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency=".012 .027" numOctaves="1" seed="8" result="lens" />
          <feDisplacementMap in="SourceGraphic" in2="lens" scale="23" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <header className={styles.header}>
        <Link className={styles.home} href="/" aria-label="hidn. home" onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          transitionFlight(() => {
            setHomeVersion((version) => version + 1)
            setJourney({ step: 'intake', itinerary: null })
          })
          window.scrollTo(0, 0)
          main.current?.focus({ preventScroll: true })
        }}>
          <Image className={styles.wordmark} src="/wordmark.svg" alt="" width={87} height={30} unoptimized loading="eager" />
        </Link>
        <ol className={styles.steps} aria-label="Flight comparison progress">
          {Object.entries(stages).map(([current, label]) => (
            <li key={current} aria-current={current === step ? 'step' : undefined}>{label}</li>
          ))}
        </ol>
      </header>
      <main className={styles.main} ref={main} tabIndex={-1} data-flight-stage="">
        {journey.step === 'intake' ? (
          <FlightIntake key={homeVersion} initialItinerary={journey.itinerary} browserEnabled={browserEnabled} onSearch={(itinerary) => {
            transitionFlight(() => setJourney({ step: 'trace', itinerary, activeLeg: 0, results: [] }))
          }} />
        ) : (
          <>
            {journey.itinerary.requests.slice(0, journey.results.length + 1).map((request, index) => {
              const nextLeg = index + 1 < journey.itinerary.requests.length && journey.results.length < journey.itinerary.requests.length
              return (
                <div key={index} hidden={step !== 'trace' || index !== activeLeg}>
                  <FlightTrace request={request} active={step === 'trace' && index === activeLeg}
                    legLabel={journey.itinerary.requests.length > 1 ? `Leg ${index + 1} of ${journey.itinerary.requests.length}` : undefined}
                    nextLabel={nextLeg ? 'Next leg' : 'Compare fares'}
                    canContinueWithoutFares={nextLeg || journey.results.some((fares, leg) => leg !== index && fares.length > 0)}
                    onBack={editTrip} onComplete={(options) => finishLeg(index, options)} />
                </div>
              )
            })}
            {journey.results.length === journey.itinerary.requests.length && (
              <div hidden={step !== 'comparison'}>
                {journey.results.length > 1 && (
                  <nav aria-label="Itinerary legs" className={styles.legs}>
                    <div className={styles.legTrack} style={{
                      '--leg-count': journey.itinerary.requests.length,
                      '--active-leg': activeLeg,
                    } as CSSProperties}>
                      {journey.itinerary.requests.map((request, index) => (
                        <button type="button" key={index} aria-pressed={index === activeLeg}
                          onClick={() => {
                            if (index !== activeLeg) setJourney({ ...journey, activeLeg: index })
                          }}>
                          <span>
                            <span className={styles.legNumber}>Leg {index + 1}</span>{' '}
                            {request.destination || 'Linked flight'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </nav>
                )}
                {journey.results.map((options, index) => (
                  <div key={index} hidden={index !== activeLeg}>
                    {options.length ? (
                      <FlightComparison request={journey.itinerary.requests[index]} options={options}
                        mapLegs={mapLegs} legIndex={index}
                        active={step === 'comparison' && index === activeLeg}
                        onBack={() => transitionFlight(() => setJourney({ ...journey, step: 'trace' }))} />
                    ) : (
                      <div className={styles.loading}>
                        <p>No fares found for this leg.</p>
                        <button type="button" onClick={() => transitionFlight(() => setJourney({ ...journey, step: 'trace' }))}>Back to activity</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

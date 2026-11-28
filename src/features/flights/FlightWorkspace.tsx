'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { RibbonGlow } from '../checkout-activity/RibbonGlow'
import { FlightIntake } from './FlightIntake'
import { FlightTrace } from './FlightTrace'
import type { FlightRequest } from './flight-data'
import styles from './flight-workspace.module.css'

const FlightComparison = dynamic(() => import('./FlightComparison').then((module) => module.FlightComparison), {
  loading: () => <p className={styles.loading} role="status">Opening fare comparison…</p>,
})

type Journey =
  | { step: 'intake'; request: FlightRequest | null }
  | { step: 'trace' | 'comparison'; request: FlightRequest }

export function FlightWorkspace() {
  const [journey, setJourney] = useState<Journey>({ step: 'intake', request: null })
  const main = useRef<HTMLElement>(null)
  const { step, request } = journey

  useEffect(() => {
    if (!request) return
    window.scrollTo(0, 0)
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true })
  }, [step, request])

  function editTrip() {
    setJourney({ step: 'intake', request })
  }

  return (
    <div className={styles.page} data-step={step}>
      {step === 'intake' && <RibbonGlow />}
      <header className={styles.header}>
        <Link href="/" aria-label="hidn. home" className={styles.wordmark} onClick={editTrip}>hidn<span>.</span></Link>
        <Link href="/studio" className={styles.checkout} prefetch={false}>Checkout Studio</Link>
      </header>
      <main className={styles.main} ref={main} tabIndex={-1}>
        {step === 'intake' ? (
          <FlightIntake initialRequest={request} onSearch={(request) => setJourney({ step: 'trace', request })} />
        ) : (
          <>
            <div hidden={step === 'comparison'}>
              <FlightTrace request={request} onBack={editTrip}
                onComplete={() => setJourney({ step: 'comparison', request })} />
            </div>
            {step === 'comparison' && (
              <FlightComparison request={request} onBack={() => setJourney({ step: 'trace', request })} />
            )}
          </>
        )}
      </main>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { checkoutApi, finishCheckout } from '../../lib/checkout-api'
import type { CreateSessionRequest, SessionEnvelope } from '../../lib/contracts'
import { ActivityGraph } from './ActivityGraph'
import { EvidenceFrame } from './EvidenceFrame'
import { RibbonGlow } from './RibbonGlow'
import { checkoutInput, observedSteps, steps } from './studio-data'
import type { Step } from './studio-data'
import styles from './checkout-studio.module.css'

type Run = {
  mode: 'sample' | 'merchant'
  envelope: SessionEnvelope | null
  completed: number
  pending: boolean
}

const samplePrompt = 'What’s in the sample checkout?'

function Activity({ run, selected, onSelect }: { run: Run; selected: Step; onSelect: (id: Step['id']) => void }) {
  const selectedIndex = steps.findIndex((step) => step.id === selected.id)
  const source = run.mode === 'sample' ? 'replay' : run.envelope?.session.source
  const sourceLabel = source === 'replay' ? 'Demo replay'
    : source === 'sandbox' ? 'Sandbox checkout' : source === 'live' ? 'Live checkout' : 'Checkout request'
  const hint = run.envelope?.events.find((event) => event.type === 'merchant_hint')

  return (
    <section className={styles.activity} aria-labelledby="activity-heading">
      <header className={styles.activityHeader}>
        <h2 id="activity-heading">Checkout activity</h2>
        <p role="status" className={styles.runStatus}>
          <span aria-hidden="true" data-running={run.pending} />
          {sourceLabel} <span className={styles.statusDivider} aria-hidden="true">/</span> {run.completed} of {steps.length} steps
        </p>
      </header>
      {hint && <p className={styles.runStatus}>{hint.message}</p>}
      <div className={styles.activityBody}>
        <ActivityGraph completed={run.completed} pending={run.pending} selected={selected.id} onSelect={onSelect} />
        <EvidenceFrame run={run} step={selected} done={selectedIndex < run.completed} />
      </div>
      {source === 'replay' && run.completed === steps.length && (
        <Link className={styles.reviewLink} href="/scene-preview">Review the sample in 3D<span className={styles.arrow} aria-hidden="true" /></Link>
      )}
      {run.mode === 'merchant' && run.envelope?.session.baseline && (
        <Link className={styles.reviewLink} href={`/scene-preview?session=${encodeURIComponent(run.envelope.session.id)}`}>
          Review checkout in 3D<span className={styles.arrow} aria-hidden="true" />
        </Link>
      )}
    </section>
  )
}

export function CheckoutStudio({ sample }: { sample: SessionEnvelope }) {
  const [value, setValue] = useState('')
  const [run, setRun] = useState<Run | null>(null)
  const [selection, setSelection] = useState<Step['id'] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController>(null)

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('session')
    if (id) {
      const controller = new AbortController()
      request.current = controller
      const path = '/api/sessions/' + encodeURIComponent(id)
      void checkoutApi(path, controller.signal, undefined, 'GET').then((envelope) => (
        finishCheckout(envelope, controller.signal, (next) => {
          setRun({ mode: 'merchant', envelope: next, completed: observedSteps(next), pending: next.session.stage === 'observing' })
          if (next.session.stage === 'failed') setError(next.session.error?.message ?? 'The checkout could not be read.')
        })
      )).catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message)
      })
    }
    return () => request.current?.abort()
  }, [])

  useEffect(() => {
    if (run?.mode !== 'sample' || !run.pending) return
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 90 : 430
    const timer = window.setTimeout(() => {
      const completed = run.completed + 1
      setRun({ ...run, completed, pending: completed < steps.length })
    }, delay)
    return () => window.clearTimeout(timer)
  }, [run])

  function startSample(keepComposerFocus = false) {
    request.current?.abort()
    window.history.replaceState(null, '', '/studio')
    if (keepComposerFocus) input.current?.focus({ preventScroll: true })
    setValue(samplePrompt)
    setSelection(null)
    setError(null)
    setRun({ mode: 'sample', envelope: sample, completed: 0, pending: true })
  }

  function reset() {
    request.current?.abort()
    window.history.replaceState(null, '', '/studio')
    setRun(null)
    setSelection(null)
    setValue('')
    setError(null)
    input.current?.focus()
  }

  async function startCheckout(body: CreateSessionRequest) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError(null)
    setSelection(null)
    setRun({ mode: 'merchant', envelope: null, completed: 0, pending: true })

    try {
      const envelope = await checkoutApi('/api/sessions', controller.signal, body)
      window.history.replaceState(null, '', `/studio?session=${encodeURIComponent(envelope.session.id)}`)
      await finishCheckout(envelope, controller.signal, (next) => {
        setRun({ mode: 'merchant', envelope: next, completed: observedSteps(next), pending: next.session.stage === 'observing' })
        if (next.session.stage === 'failed') setError(next.session.error?.message ?? 'The checkout could not be read.')
      })
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err instanceof Error ? err.message : 'The checkout could not be read. Try the sample checkout.')
      setRun((previous) => previous?.envelope ? { ...previous, pending: false } : null)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (run?.pending) return
    const target = checkoutInput(value)
    if (target.kind === 'sample') startSample()
    else if (target.kind === 'merchant') void startCheckout({ checkoutUrl: target.url })
    else setError('Paste an HTTPS checkout link or try the sample checkout.')
  }

  const latest = Math.max(0, (run?.completed ?? 0) - 1)
  const selected = steps.find((step) => step.id === selection) ?? steps[latest]
  return (
    <div className={`${styles.studio} hidn-shell`} data-running={Boolean(run)}>
      <RibbonGlow variant={run ? 'trace' : 'comparison'} />
      <header className={styles.header}>
        <Link href="/" className={styles.wordmark} aria-label="hidn. home">hidn<span>.</span></Link>
        <div className={styles.headerActions}>
          {run
            ? <button type="button" onClick={reset}>New checkout</button>
            : <Link href="/scene-preview">3D checkout <span className={styles.arrow} aria-hidden="true" /></Link>}
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.inputStage}>
          <form className={styles.composer} onSubmit={submit}>
            <h1 className={run ? styles.srOnly : undefined}>What’s in this checkout?</h1>
            <div className={styles.inputRow}>
              <input ref={input} aria-label="Checkout link or sample request"
                aria-describedby={error ? 'checkout-input-error' : undefined}
                aria-invalid={Boolean(error)}
                placeholder="Paste a checkout link…" value={value} spellCheck={false} autoComplete="off"
                onChange={(event) => { setValue(event.currentTarget.value); setError(null) }} />
              <button type="submit" className={styles.send} aria-label="Inspect checkout"
                disabled={!value.trim()} aria-disabled={run?.pending || undefined}>
                <span className={styles.arrow} aria-hidden="true" />
              </button>
            </div>
            {(run?.mode !== 'sample' || error) && (
              <div className={styles.composerFooter}>
                {run?.mode !== 'sample' && <button type="button" onClick={(event) => startSample(event.detail === 0)}>Try the sample checkout<span className={styles.arrow} aria-hidden="true" /></button>}
                {!run?.pending && run?.mode !== 'sample' && (
                  <button type="button" onClick={() => void startCheckout({ demo: 'sandbox' })}>Open agent sandbox</button>
                )}
                {error && <p id="checkout-input-error" role="alert">{error}</p>}
              </div>
            )}
          </form>
        </div>
        {run && <Activity run={run} selected={selected} onSelect={setSelection} />}
      </main>
    </div>
  )
}

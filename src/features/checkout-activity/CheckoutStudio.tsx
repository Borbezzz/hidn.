'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import type { SessionEnvelope } from '../../lib/contracts'
import { FlowLines } from './FlowLines'
import { checkoutFrame, checkoutInput, displayMoney, observedSteps, steps } from './studio-data'
import type { Step } from './studio-data'
import styles from './checkout-studio.module.css'

type Run = {
  mode: 'sample' | 'merchant'
  envelope: SessionEnvelope | null
  completed: number
  pending: boolean
}

const samplePrompt = 'What’s in the sample checkout?'

async function postSession(path: string, signal: AbortSignal, body?: { checkoutUrl: string }) {
  const response = await fetch(path, {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => {
    signal.throwIfAborted()
    throw new Error('Couldn’t reach the checkout service. Try the sample checkout.')
  })
  if (response.status === 404) throw new Error('Live checkout is unavailable on this build. Try the sample checkout.')
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(payload?.error?.code === 'unsupported_checkout'
      ? 'This merchant is outside the supported checkout list. Try the sample checkout.'
      : 'The checkout service couldn’t start or continue the run. Try the sample checkout.')
  }
  const { sessionEnvelopeSchema } = await import('../../lib/contracts')
  const parsed = sessionEnvelopeSchema.safeParse(payload)
  if (!parsed.success) throw new Error('The checkout service returned an incomplete trace. Try the sample checkout.')
  return parsed.data
}

function EvidenceFrame({ run, step, done }: { run: Run; step: Step; done: boolean }) {
  const { snapshot, lines, evidence, event } = checkoutFrame(run.envelope, step)
  const merchant = run.envelope?.session.merchant ?? 'Merchant checkout'
  const sample = run.mode === 'sample' || run.envelope?.session.source === 'replay'
  const capturedAt = evidence?.capturedAt ?? event?.at
  const waiting = run.pending ? 'Waiting for this step' : 'Evidence unavailable'

  return (
    <section className={styles.inspector} id="checkout-node-evidence" aria-labelledby="node-heading">
      <div className={styles.inspectorHeading}>
        <h2 id="node-heading">{step.label}</h2>
        {done && capturedAt && <time dateTime={capturedAt}>{capturedAt.slice(11, 19)} UTC</time>}
      </div>
      <div className={styles.browser}>
        <div className={styles.browserBar}>
          <span className={styles.windowGlyph} aria-hidden="true" />
          <span>{sample ? 'Sample checkout frame' : 'Checkout evidence'}</span>
        </div>
        {done && evidence?.imagePath ? (
          <Image className={styles.capture} src={evidence.imagePath} alt={evidence.excerpt}
            width={900} height={560} unoptimized />
        ) : (
          <div className={styles.receipt}>
            <p className={styles.merchant}>{merchant}</p>
            <p className={styles.receiptTitle}>
              {done ? (step.id === 'open' ? 'Checkout' : step.note) : waiting}
            </p>
            {!done && <div className={styles.skeleton} aria-hidden="true"><span /><span /><span /></div>}
            {done && step.id === 'open' && <p className={styles.receiptNote}>{event?.message ?? 'Checkout opened'}</p>}
            {done && snapshot && step.id !== 'open' && (
              <dl className={styles.receiptLines}>
                {lines.map((line) => (
                  <div key={line.id} data-extra={line.removable}>
                    <dt>{line.label}</dt>
                    <dd>{displayMoney(line.amountMinor, snapshot.currency)}</dd>
                  </div>
                ))}
                {step.id === 'total' && (
                  <div className={styles.receiptTotal}>
                    <dt>Order total</dt>
                    <dd>{displayMoney(snapshot.totalMinor, snapshot.currency)}</dd>
                  </div>
                )}
              </dl>
            )}
            {done && step.id === 'options' && lines.length === 0 && <p className={styles.receiptNote}>No optional charges found.</p>}
          </div>
        )}
      </div>
      {done && evidence && !sample && <p className={styles.excerpt}>{evidence.excerpt}</p>}
    </section>
  )
}

function Activity({ run, selected, onSelect }: { run: Run; selected: Step; onSelect: (id: Step['id']) => void }) {
  const selectedIndex = steps.findIndex((step) => step.id === selected.id)
  const source = run.mode === 'sample' ? 'replay' : run.envelope?.session.source
  const sourceLabel = source === 'replay' ? 'Demo replay'
    : source === 'sandbox' ? 'Sandbox checkout' : source === 'live' ? 'Live checkout' : 'Checkout request'

  return (
    <section className={styles.activity} aria-labelledby="activity-heading">
      <header className={styles.activityHeader}>
        <h2 id="activity-heading">Checkout activity</h2>
        <p role="status" className={styles.runStatus}>
          <span aria-hidden="true" data-running={run.pending} />
          {sourceLabel} <span className={styles.statusDivider} aria-hidden="true">/</span> {run.completed} of {steps.length} steps
        </p>
      </header>
      <div className={styles.activityBody}>
        <div className={styles.graph}>
          <FlowLines selected={selected.id} completed={run.completed} />
          <ol className={styles.nodes} aria-label="Checkout steps">
            {steps.map((step, index) => {
              const state = index < run.completed ? 'Complete'
                : run.pending && index === run.completed ? 'In progress' : run.pending ? 'Queued' : 'Unavailable'
              return (
                <li key={step.id} style={{ '--x': step.x + '%', '--y': step.y + '%' } as CSSProperties}>
                  <button type="button" className={styles.node} onClick={() => onSelect(step.id)}
                    aria-pressed={selected.id === step.id} aria-controls="checkout-node-evidence" data-state={state}>
                    <span className={styles.nodeDot} aria-hidden="true" />
                    <span><strong>{step.label}</strong><small>{state}</small></span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
        <EvidenceFrame run={run} step={selected} done={selectedIndex < run.completed} />
      </div>
      {source === 'replay' && run.completed === steps.length && (
        <Link className={styles.reviewLink} href="/scene-preview">Review the sample in 3D<span className={styles.arrow} aria-hidden="true" /></Link>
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

  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    if (run?.mode !== 'sample' || !run.pending) return
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 90 : 430
    const timer = window.setTimeout(() => {
      const completed = run.completed + 1
      setRun({ ...run, completed, pending: completed < steps.length })
    }, delay)
    return () => window.clearTimeout(timer)
  }, [run])

  function startSample() {
    request.current?.abort()
    setValue(samplePrompt)
    setSelection(null)
    setError(null)
    setRun({ mode: 'sample', envelope: sample, completed: 0, pending: true })
  }

  function reset() {
    request.current?.abort()
    setRun(null)
    setSelection(null)
    setValue('')
    setError(null)
    input.current?.focus()
  }

  async function startCheckout(url: string) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError(null)
    setSelection(null)
    setRun({ mode: 'merchant', envelope: null, completed: 0, pending: true })

    try {
      let envelope = await postSession('/api/sessions', controller.signal, { checkoutUrl: url })
      for (let poll = 0; ; poll += 1) {
        controller.signal.throwIfAborted()
        const pending = envelope.session.stage === 'observing'
        setRun({ mode: 'merchant', envelope, completed: observedSteps(envelope), pending })
        if (!pending) {
          if (envelope.session.stage === 'failed') setError('The checkout could not be read. Try the sample checkout.')
          return
        }
        if (poll >= 65) throw new Error('The checkout is taking longer than expected. Try the sample checkout.')
        await new Promise((resolve) => window.setTimeout(resolve, 1800))
        controller.signal.throwIfAborted()
        const path = '/api/sessions/' + encodeURIComponent(envelope.session.id) + '/sync?after=' + envelope.cursor
        const next = await postSession(path, controller.signal)
        envelope = { ...next, events: [...envelope.events, ...next.events] }
      }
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
    else if (target.kind === 'merchant') void startCheckout(target.url)
    else setError('Paste an HTTPS checkout link or try the sample checkout.')
  }

  const latest = Math.max(0, (run?.completed ?? 0) - 1)
  const selected = steps.find((step) => step.id === selection) ?? steps[latest]

  return (
    <div className={styles.studio} data-running={Boolean(run)}>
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
          {!run && <FlowLines />}
          <form className={styles.composer} onSubmit={submit}>
            <h1 className={run ? styles.srOnly : undefined}>What’s in this checkout?</h1>
            <div className={styles.inputRow}>
              <input ref={input} aria-label="Checkout link or sample request"
                aria-describedby={error ? 'checkout-input-error' : undefined}
                aria-invalid={Boolean(error)}
                placeholder="Paste a checkout link…" value={value} spellCheck={false} autoComplete="off"
                onChange={(event) => { setValue(event.currentTarget.value); setError(null) }} />
              <button type="submit" className={styles.send} aria-label="Inspect checkout" disabled={Boolean(run?.pending) || !value.trim()}>
                <span className={styles.arrow} aria-hidden="true" />
              </button>
            </div>
            {(run?.mode !== 'sample' || error) && (
              <div className={styles.composerFooter}>
                {run?.mode !== 'sample' && <button type="button" onClick={startSample}>Try the sample checkout<span className={styles.arrow} aria-hidden="true" /></button>}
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

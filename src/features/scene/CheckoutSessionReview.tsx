'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { checkoutApi, finishCheckout } from '../../lib/checkout-api'
import type { ApplyRequest, SessionEnvelope } from '../../lib/contracts'
import { RibbonGlow } from '../checkout-activity/RibbonGlow'
import { ScenePreview } from './ScenePreview'
import styles from './scene-preview.module.css'

export function CheckoutSessionReview({ id }: { id: string }) {
  const [envelope, setEnvelope] = useState<SessionEnvelope | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController>(null)
  const approval = useRef<ApplyRequest>(null)
  const path = '/api/sessions/' + encodeURIComponent(id)

  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    void checkoutApi(path, controller.signal, undefined, 'GET')
      .then((current) => finishCheckout(current, controller.signal, setEnvelope))
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message)
      })
    return () => request.current?.abort()
  }, [path])

  async function apply(removeIds: string[]) {
    if (!envelope || submitting || envelope.session.stage !== 'ready') return
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setError(null)
    setSubmitting(true)
    const previous = approval.current
    const operation = previous && previous.revision === envelope.session.revision
      && previous.removeIds.length === removeIds.length && removeIds.every((id) => previous.removeIds.includes(id))
      ? previous : { revision: envelope.session.revision, removeIds, operationId: crypto.randomUUID() }
    approval.current = operation

    try {
      const accepted = await checkoutApi(path + '/apply', controller.signal, operation)
      await finishCheckout(accepted, controller.signal, setEnvelope)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Couldn’t apply the checkout changes.')
    } finally {
      if (!controller.signal.aborted) setSubmitting(false)
    }
  }

  const session = envelope?.session
  if (envelope && session?.baseline) {
    return <ScenePreview baseline={session.baseline} merchant={session.merchant} session={envelope}
      submitting={submitting} onApply={apply} error={error} />
  }
  return (
    <main className={`${styles.page} hidn-shell`}>
      <RibbonGlow variant="trace" />
      <div className={styles.shell}>
        <header className={styles.header}>
          <p className={styles.wordmark}>hidn<span>.</span></p>
          <Link href="/studio" className={styles.backLink}><span aria-hidden="true">←</span> Back to Studio</Link>
        </header>
        <div className={styles.intro}>
          <h1>Checkout review</h1>
          {error || session?.error ? <p role="alert">{error || session?.error?.message}</p>
            : <p role="status">{envelope?.events.at(-1)?.message ?? 'Opening checkout…'}</p>}
        </div>
      </div>
    </main>
  )
}

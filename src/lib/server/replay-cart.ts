// Cart reads for replay and tests, derived from the shared fixture so IDs and amounts stay canonical.
import type { CartRead, Evidence } from '../contracts.ts'
import { checkoutFixtures } from '../fixtures.ts'

type Options = { phase: Evidence['phase']; at: string; cover?: boolean; deliveryMinor?: number }

const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function cartRead({ phase, at, cover = true, deliveryMinor = 800 }: Options): CartRead {
  const baseline = checkoutFixtures.ready.session.baseline!
  const lines = baseline.lines
    .filter((l) => cover || l.id !== 'cover')
    .map((l) => ({
      ...l,
      amountMinor: l.id === 'delivery' ? deliveryMinor : l.amountMinor,
      evidenceIds: [`${phase}-${l.id}`],
    }))
  const totalMinor = lines.reduce((sum, l) => sum + l.amountMinor, 0)
  const totalEvidenceId = `${phase}-total`
  const evidence = (id: string, label: string, amountMinor: number): Evidence =>
    ({ id, phase, capturedAt: at, excerpt: `${label} ${money.format(amountMinor / 100)}` })
  return {
    cartKey: 'demo-cart',
    requiredItems: [{ itemKey: 'item-headphones', quantity: 1 }],
    snapshot: { currency: baseline.currency, totalMinor, lines, capturedAt: at, totalEvidenceId },
    evidence: [
      ...lines.map((l) => evidence(l.evidenceIds[0]!, l.label, l.amountMinor)),
      evidence(totalEvidenceId, 'Order total', totalMinor),
    ],
  }
}

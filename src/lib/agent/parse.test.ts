import assert from 'node:assert/strict'
import test from 'node:test'
import {
  baselineRefFor, cartReadFromAnswer, decodeCartRef, decodeHandle, encodeCartRef, encodeHandle,
} from './parse.ts'

const at = '2026-11-28T10:00:00Z'

const answer = {
  turn: 'turn-1',
  cartKey: 'cart_test',
  currency: 'GBP',
  total: '£140.00',
  lines: [
    { id: 'item-headphones', label: 'Headphones', kind: 'item', amount: '£100.00', removable: false, evidence: 'Headphones £100.00' },
    { id: 'tax', label: 'Tax', kind: 'tax', amount: '£20.00', removable: false, evidence: 'Tax £20.00' },
    { id: 'delivery', label: 'Delivery', kind: 'shipping', amount: '£8.00', removable: false, evidence: 'Delivery £8.00' },
    { id: 'cover', label: 'Protection cover', kind: 'Protection cover', amount: '£12.00', removable: true, evidence: 'Protection cover £12.00' },
  ],
  totalEvidence: 'Order total £140.00',
  requiredItems: [{ itemKey: 'item-headphones', quantity: 1 }],
  pageUrl: 'https://sandbox.example/sandbox?cart=cart_test',
}

test('maps the typed answer to a reconciled CartRead', () => {
  const result = cartReadFromAnswer(answer, 'observe', at)
  assert.equal(result.ok, true)
  if (!result.ok) return
  const { cart } = result
  assert.equal(cart.cartKey, 'cart_test')
  assert.equal(cart.snapshot.currency, 'GBP')
  assert.equal(cart.snapshot.totalMinor, 14_000)
  assert.deepEqual(cart.snapshot.lines.map(({ id }) => id), ['item-headphones', 'tax', 'delivery', 'cover'])
  assert.equal(cart.snapshot.lines.find(({ id }) => id === 'cover')?.removable, true)
  assert.equal(cart.snapshot.lines.find(({ id }) => id === 'delivery')?.kind, 'delivery')
  assert.equal(cart.snapshot.lines.find(({ id }) => id === 'cover')?.kind, 'add_on')
  assert.equal(cart.evidence.length, 5)
  assert.ok(cart.evidence.every(({ phase }) => phase === 'observe'))
  assert.deepEqual(cart.requiredItems, [{ itemKey: 'item-headphones', quantity: 1 }])
})

test('normalizes a positive discount to a signed amount', () => {
  const result = cartReadFromAnswer({
    ...answer,
    total: '£135.00',
    lines: [
      ...answer.lines.slice(0, 3),
      { id: 'promo', label: 'Promo', kind: 'discount', amount: '£5.00', removable: false, evidence: 'Promo -£5.00' },
      answer.lines[3],
    ],
  }, 'observe', at)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.cart.snapshot.lines.find(({ id }) => id === 'promo')?.amountMinor, -500)
  assert.equal(result.cart.snapshot.totalMinor, 13_500)
})

test('rejects an answer whose lines do not reconcile with the total', () => {
  const result = cartReadFromAnswer({ ...answer, total: '£141.00' }, 'observe', at)
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.match(result.message, /reconcile/i)
})

test('rejects an unknown kind or unreadable amount', () => {
  const badKind = cartReadFromAnswer({
    ...answer,
    lines: [{ ...answer.lines[0], kind: 'mystery' }],
    total: '£100.00',
  }, 'observe', at)
  assert.equal(badKind.ok, false)

  const badAmount = cartReadFromAnswer({
    ...answer,
    lines: [{ ...answer.lines[0], amount: 'lots' }],
  }, 'observe', at)
  assert.equal(badAmount.ok, false)
})

test('makes duplicate line IDs unique', () => {
  const result = cartReadFromAnswer({
    ...answer,
    total: '£40.00',
    lines: [answer.lines[1], answer.lines[1]],
  }, 'observe', at)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.cart.snapshot.lines.map(({ id }) => id), ['tax', 'tax-2'])
})

test('round-trips the opaque cart reference and run handle', () => {
  const cartRef = encodeCartRef({
    cartKey: 'cart_test',
    verifyUrl: 'https://sandbox.example/sandbox?cart=cart_test&readonly=1',
    sessionId: 'h-session',
    answerHash: 'abc',
  })
  const decodedCart = decodeCartRef(cartRef)
  assert.equal(decodedCart?.cartKey, 'cart_test')
  assert.equal(decodedCart?.sessionId, 'h-session')

  const handle = encodeHandle({
    phase: 'apply', sessionId: 'h-session', cartRef, baselineRef: 'baseline.1',
    removeIds: ['cover'], startedAt: at, turn: 'turn-2', previousAnswerHash: 'abc',
  })
  const decodedHandle = decodeHandle(handle)
  assert.equal(decodedHandle?.phase, 'apply')
  assert.deepEqual(decodedHandle?.phase === 'apply' ? decodedHandle.removeIds : [], ['cover'])
  assert.equal(decodeHandle('h.not-base64'), null)
  assert.equal(decodeCartRef('cartref.not-base64'), null)
})

test('baseline reference is stable when line order changes', () => {
  const first = cartReadFromAnswer(answer, 'observe', at)
  const second = cartReadFromAnswer({ ...answer, lines: [...answer.lines].reverse() }, 'observe', at)
  assert.equal(first.ok && second.ok, true)
  if (!first.ok || !second.ok) return
  assert.equal(baselineRefFor(first.cart), baselineRefFor(second.cart))
})

test('rejects an answer without the turn marker', () => {
  const withoutTurn: Record<string, unknown> = { ...answer }
  delete withoutTurn.turn
  const result = cartReadFromAnswer(withoutTurn, 'observe', at)
  assert.equal(result.ok, false)
})

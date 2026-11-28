import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutFixtures } from '../../lib/fixtures.ts'
import { checkoutFrame, checkoutInput, displayMoney, observedSteps, steps } from './studio-data.ts'

test('only the sample or a credential-free HTTPS checkout goes into a run', () => {
  assert.deepEqual(checkoutInput('What is in the sample checkout?'), { kind: 'sample' })
  assert.deepEqual(checkoutInput('Look at (https://shop.example/cart).'), {
    kind: 'merchant',
    url: 'https://shop.example/cart',
  })
  for (const value of ['hello', 'http://shop.example/cart', 'https://a:b@shop.example/cart']) {
    assert.deepEqual(checkoutInput(value), { kind: 'invalid' })
  }
})

test('a pasted checkout URL preserves trailing punctuation in its session token', () => {
  for (const token of ['ref!', 'ref.', 'ref)', 'ref,']) {
    const url = `https://shop.example/checkout?session=${token}`
    assert.deepEqual(checkoutInput(` ${url} `), { kind: 'merchant', url })
  }
})

test('each finished node is based on the sample cart and its evidence', () => {
  const sample = checkoutFixtures.ready
  assert.equal(observedSteps(sample), steps.length)
  assert.equal(checkoutFrame(sample, steps[0]).event?.type, 'cart_opened')
  assert.deepEqual(checkoutFrame(sample, steps[1]).lines.map((line) => line.id), ['item-headphones', 'tax', 'delivery'])
  assert.equal(checkoutFrame(sample, steps[2]).evidence?.excerpt, 'Protection cover £12.00')
  assert.equal(checkoutFrame(sample, steps[3]).evidence?.excerpt, 'Order total £140.00')
  assert.equal(displayMoney(14000, 'GBP'), '£140.00')
  assert.equal(displayMoney(140, 'JPY'), 'JP¥140')
})

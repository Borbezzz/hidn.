import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeKind, parseMoneyToMinor, redactExcerpt } from './money.ts'

test('parses displayed GBP amounts into minor units', () => {
  assert.equal(parseMoneyToMinor('£140.00', 'GBP'), 14_000)
  assert.equal(parseMoneyToMinor('1,234.56', 'GBP'), 123_456)
  assert.equal(parseMoneyToMinor('140,00', 'GBP'), 14_000)
  assert.equal(parseMoneyToMinor('GBP 12', 'GBP'), 1_200)
  assert.equal(parseMoneyToMinor('12.3', 'GBP'), 1_230)
})

test('keeps signed discounts and parentheses negative', () => {
  assert.equal(parseMoneyToMinor('-£5.00', 'GBP'), -500)
  assert.equal(parseMoneyToMinor('(£5.00)', 'GBP'), -500)
  assert.equal(parseMoneyToMinor('5.00-', 'GBP'), -500)
})

test('supports a zero-decimal currency and rejects junk', () => {
  assert.equal(parseMoneyToMinor('¥1,200', 'JPY'), 1_200)
  assert.equal(parseMoneyToMinor('not a price', 'GBP'), null)
  assert.equal(parseMoneyToMinor('', 'GBP'), null)
})

test('normalizes merchant line kinds', () => {
  assert.equal(normalizeKind('Shipping'), 'delivery')
  assert.equal(normalizeKind('VAT'), 'tax')
  assert.equal(normalizeKind('Protection cover'), 'add_on')
  assert.equal(normalizeKind('Service fee'), 'fee')
  assert.equal(normalizeKind('Discount'), 'discount')
  assert.equal(normalizeKind('mystery'), null)
})

test('redacts contact details, links, and long numbers from evidence', () => {
  const text = redactExcerpt('Email quotes@example.com or visit https://example.com/cart, card 4111 1111 1111 1111, total £140.00')
  assert.match(text, /\[redacted email\]/)
  assert.match(text, /\[redacted link\]/)
  assert.match(text, /\[redacted number\]/)
  assert.match(text, /£140\.00/)
  assert.ok(text.length <= 240)
})

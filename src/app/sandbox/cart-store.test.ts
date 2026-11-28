import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cartTotalMinor, createSandboxCart, getSandboxCart, removeSandboxExpense, resetSandboxCart,
} from './cart-store.ts'

test('sandbox cart starts at £140.00 with one removable cover', async () => {
  const cart = await createSandboxCart()
  assert.equal(cart.currency, 'GBP')
  assert.equal(cartTotalMinor(cart), 14_000)
  assert.deepEqual(cart.lines.map(({ id }) => id), ['item-headphones', 'tax', 'delivery', 'cover'])
  assert.equal(cart.lines.find(({ id }) => id === 'cover')?.removable, true)
  assert.equal(cart.removedIds.length, 0)
})

test('removing cover leaves £128.00 and is idempotent', async () => {
  const cart = await createSandboxCart()
  const first = await removeSandboxExpense(cart.cartRef, 'cover')
  assert.equal(first.ok, true)
  if (!first.ok) return
  assert.equal(cartTotalMinor(first.cart), 12_800)
  assert.deepEqual(first.cart.removedIds, ['cover'])
  assert.equal(first.cart.revision, cart.revision + 1)

  const second = await removeSandboxExpense(cart.cartRef, 'cover')
  assert.equal(second.ok, true)
  if (!second.ok) return
  assert.equal(second.cart.revision, first.cart.revision)
  assert.equal(cartTotalMinor(second.cart), 12_800)
})

test('required lines cannot be removed', async () => {
  const cart = await createSandboxCart()
  const result = await removeSandboxExpense(cart.cartRef, 'tax')
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.code, 'expense_locked')
  assert.equal(cartTotalMinor((await getSandboxCart(cart.cartRef))!), 14_000)
})

test('reset restores the demo cart', async () => {
  const cart = await createSandboxCart()
  await removeSandboxExpense(cart.cartRef, 'cover')
  const reset = await resetSandboxCart(cart.cartRef)
  assert.equal(reset.ok, true)
  if (!reset.ok) return
  assert.equal(cartTotalMinor(reset.cart), 14_000)
  assert.deepEqual(reset.cart.removedIds, [])
})

test('an unknown or expired cart is not returned', async () => {
  const start = Date.parse('2026-11-28T10:00:00Z')
  const cart = await createSandboxCart(() => new Date(start))
  assert.equal(await getSandboxCart('cart_missing'), null)
  assert.equal(await getSandboxCart(cart.cartRef, () => new Date(start + 25 * 60 * 60 * 1000)), null)
})

test('a stale cart revision cannot remove the optional cover', async () => {
  const cart = await createSandboxCart()
  const result = await removeSandboxExpense(cart.cartRef, 'cover', undefined, cart.revision + 1)
  assert.equal(result.ok, false)
  assert.equal(cartTotalMinor((await getSandboxCart(cart.cartRef))!), 14_000)
})

test('a cart revision can be used for only one concurrent removal', async () => {
  const cart = await createSandboxCart()
  const changes = await Promise.all([
    removeSandboxExpense(cart.cartRef, 'cover', undefined, cart.revision),
    removeSandboxExpense(cart.cartRef, 'cover', undefined, cart.revision),
  ])
  assert.equal(changes.filter(({ ok }) => ok).length, 1)
  assert.equal((await getSandboxCart(cart.cartRef))?.revision, cart.revision + 1)
})

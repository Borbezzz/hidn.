// Server-only cart for the controlled sandbox checkout.
// The demo is a guest cart: no account, no payment details, and one optional add-on.
import { randomUUID } from 'node:crypto'
import { database } from '../../lib/server/database.ts'

export type SandboxExpenseKind = 'item' | 'tax' | 'delivery' | 'add_on'

export type SandboxLine = {
  id: string
  label: string
  kind: SandboxExpenseKind
  amountMinor: number
  removable: boolean
  quantity?: number
}

export type SandboxCart = {
  cartRef: string
  currency: 'GBP'
  lines: SandboxLine[]
  revision: number
  createdAt: string
  updatedAt: string
  removedIds: string[]
}

export type CartMutation =
  | { ok: true; cart: SandboxCart }
  | { ok: false; code: 'cart_not_found' | 'expense_not_found' | 'expense_locked' | 'cart_changed'; message: string }

const TTL_MS = 24 * 60 * 60 * 1000

const seedLines: SandboxLine[] = [
  { id: 'item-headphones', label: 'Headphones', kind: 'item', amountMinor: 10_000, removable: false, quantity: 1 },
  { id: 'tax', label: 'Tax', kind: 'tax', amountMinor: 2_000, removable: false },
  { id: 'delivery', label: 'Delivery', kind: 'delivery', amountMinor: 800, removable: false },
  { id: 'cover', label: 'Protection cover', kind: 'add_on', amountMinor: 1_200, removable: true },
]

type Store = Map<string, SandboxCart>

const globals = globalThis as typeof globalThis & { hidnSandboxCarts?: Store }
const carts = (globals.hidnSandboxCarts ??= new Map<string, SandboxCart>())

function nowIso(now: () => Date) {
  return now().toISOString()
}

function expired(cart: SandboxCart, now: () => Date) {
  return now().getTime() - Date.parse(cart.createdAt) > TTL_MS
}

function prune(now: () => Date) {
  for (const [ref, cart] of carts) if (expired(cart, now)) carts.delete(ref)
}

function clone(cart: SandboxCart): SandboxCart {
  return structuredClone(cart)
}

export function cartTotalMinor(cart: SandboxCart) {
  return cart.lines.reduce((total, line) => total + line.amountMinor, 0)
}

export async function createSandboxCart(now: () => Date = () => new Date()): Promise<SandboxCart> {
  const at = nowIso(now)
  const cart: SandboxCart = {
    cartRef: `cart_${randomUUID()}`,
    currency: 'GBP',
    lines: structuredClone(seedLines),
    revision: 1,
    createdAt: at,
    updatedAt: at,
    removedIds: [],
  }
  const db = database()
  if (db) {
    await db.query(
      `with cleanup as (delete from sandbox_carts where created_at < $4)
       insert into sandbox_carts (cart_ref, revision, created_at, cart) values ($1, 1, $2, $3)`,
      [cart.cartRef, cart.createdAt, cart, new Date(now().getTime() - TTL_MS)],
    )
  } else {
    prune(now)
    carts.set(cart.cartRef, cart)
  }
  return clone(cart)
}

export async function getSandboxCart(cartRef: string, now: () => Date = () => new Date()): Promise<SandboxCart | null> {
  const db = database()
  if (db) {
    const result = await db.query<{ cart: SandboxCart }>(
      'select cart from sandbox_carts where cart_ref = $1 and created_at >= $2',
      [cartRef, new Date(now().getTime() - TTL_MS)],
    )
    return result.rows[0]?.cart ?? null
  }
  prune(now)
  const cart = carts.get(cartRef)
  return cart ? clone(cart) : null
}

async function saveCart(cart: SandboxCart): Promise<boolean> {
  const db = database()
  const previous = cart.revision - 1
  if (db) {
    const result = await db.query(
      'update sandbox_carts set revision = $3, cart = $4 where cart_ref = $1 and revision = $2',
      [cart.cartRef, previous, cart.revision, cart],
    )
    return result.rowCount === 1
  }
  if (carts.get(cart.cartRef)?.revision !== previous) return false
  carts.set(cart.cartRef, cart)
  return true
}

const changed: CartMutation = {
  ok: false, code: 'cart_changed', message: 'The cart changed. Review the current price before trying again.',
}

/** Removing an already-removed expense is a no-op, so a repeated click cannot change the cart twice. */
export async function removeSandboxExpense(
  cartRef: string,
  expenseId: string,
  now: () => Date = () => new Date(),
  expectedRevision?: number,
): Promise<CartMutation> {
  const cart = await getSandboxCart(cartRef, now)
  if (!cart) return { ok: false, code: 'cart_not_found', message: 'This sandbox cart has expired.' }
  if (expectedRevision !== undefined && expectedRevision !== cart.revision) return changed
  if (cart.removedIds.includes(expenseId)) return { ok: true, cart }

  const line = cart.lines.find(({ id }) => id === expenseId)
  if (!line) return { ok: false, code: 'expense_not_found', message: 'That expense is not in this cart.' }
  if (!line.removable || line.amountMinor <= 0) {
    return { ok: false, code: 'expense_locked', message: 'That expense is required and cannot be removed.' }
  }

  const at = nowIso(now)
  cart.lines = cart.lines.filter(({ id }) => id !== expenseId)
  cart.removedIds = [...cart.removedIds, expenseId]
  cart.revision += 1
  cart.updatedAt = at
  return await saveCart(cart) ? { ok: true, cart: clone(cart) } : changed
}

export async function resetSandboxCart(cartRef: string, now: () => Date = () => new Date()): Promise<CartMutation> {
  const cart = await getSandboxCart(cartRef, now)
  if (!cart) return { ok: false, code: 'cart_not_found', message: 'This sandbox cart has expired.' }
  const at = nowIso(now)
  cart.lines = structuredClone(seedLines)
  cart.removedIds = []
  cart.revision += 1
  cart.updatedAt = at
  return await saveCart(cart) ? { ok: true, cart: clone(cart) } : changed
}

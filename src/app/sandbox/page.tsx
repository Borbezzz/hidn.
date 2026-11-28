import { redirect } from 'next/navigation'
import { createSandboxCart, getSandboxCart } from './cart-store.ts'
import { SandboxCartView } from './SandboxCart.tsx'
import styles from './sandbox.module.css'

export const dynamic = 'force-dynamic'

type Props = {
  searchParams: Promise<{ cart?: string | string[]; readonly?: string | string[]; error?: string | string[] }>
}

export default async function SandboxPage({ searchParams }: Props) {
  const params = await searchParams
  const requested = typeof params.cart === 'string' ? params.cart : null

  if (!requested) {
    const created = await createSandboxCart()
    redirect(`/sandbox?cart=${encodeURIComponent(created.cartRef)}`)
  }

  const cart = await getSandboxCart(requested)
  if (!cart) {
    return (
      <main className={styles.page}>
        <section className={styles.expired} role="alert">
          <p className={styles.eyebrow}>Demo Shop</p>
          <h1>This sandbox cart has expired</h1>
          <p>Sandbox carts last 24 hours. Open a fresh cart to try the checkout again.</p>
          <a className={styles.primary} href="/sandbox">Start a fresh cart</a>
        </section>
      </main>
    )
  }

  return (
    <SandboxCartView
      cart={cart}
      readOnly={params.readonly === '1'}
      error={typeof params.error === 'string' ? params.error : null}
    />
  )
}

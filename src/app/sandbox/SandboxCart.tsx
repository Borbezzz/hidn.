import type { SandboxCart } from './cart-store.ts'
import styles from './sandbox.module.css'

const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

function formatMoney(minor: number) {
  return money.format(minor / 100)
}

function totalOf(cart: SandboxCart) {
  return cart.lines.reduce((total, line) => total + line.amountMinor, 0)
}

type Props = { cart: SandboxCart; readOnly: boolean; error?: string | null }

export function SandboxCartView({ cart, readOnly, error = null }: Props) {
  const totalMinor = totalOf(cart)
  const removedCover = cart.removedIds.includes('cover')
  const items = cart.lines.filter(({ kind }) => kind === 'item')
  const charges = cart.lines.filter(({ kind }) => kind !== 'item')
  const summaryLines = [...items, ...charges]
  const action = `/sandbox/api/cart/${encodeURIComponent(cart.cartRef)}`

  return (
    <main className={styles.page}>
      <div className={styles.shell} data-cart-key={cart.cartRef} data-cart-currency={cart.currency}>
        <header className={styles.header}>
          <div className={styles.brandRow}>
            <span className={styles.brand}>Demo Shop</span>
            <span className={styles.badge}>Sandbox checkout</span>
          </div>
          <p className={styles.cartRef}>
            Cart ref <code>{cart.cartRef}</code>
          </p>
        </header>

        {readOnly ? (
          <p className={styles.notice} role="status">
            Read-only review. The merchant cart is shown exactly as it stands after the approved change.
          </p>
        ) : null}

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.grid}>
          <section className={styles.panel} aria-labelledby="cart-heading">
            <div className={styles.panelHead}>
              <h1 id="cart-heading">Your cart</h1>
              <span className={styles.count}>{items.reduce((count, item) => count + (item.quantity ?? 1), 0)} item</span>
            </div>

            {items.map((item) => (
              <article className={styles.product} key={item.id}>
                <div className={styles.thumb} aria-hidden="true">
                  <span className={styles.headband} />
                  <span className={styles.earcupLeft} />
                  <span className={styles.earcupRight} />
                </div>
                <div className={styles.productText}>
                  <h2>{item.label}</h2>
                  <p>Matte black · Over-ear · Qty {item.quantity ?? 1}</p>
                  <p className={styles.sku}>SKU {item.id}</p>
                  <p className={styles.stock}>In stock · Ships tomorrow</p>
                </div>
                <p className={styles.productPrice}>{formatMoney(item.amountMinor)}</p>
              </article>
            ))}

            <div className={styles.assurance}>
              <span>Guest checkout</span>
              <span>Free returns for 30 days</span>
              <span>No account needed</span>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="summary-heading">
            <div className={styles.panelHead}>
              <h2 id="summary-heading">Order summary</h2>
              <span className={styles.count}>Revision {cart.revision}</span>
            </div>

            <ul className={styles.lines}>
              {summaryLines.map((line) => (
                <li
                  className={styles.line}
                  key={line.id}
                  data-expense-id={line.id}
                  data-expense-kind={line.kind}
                  data-amount-minor={line.amountMinor}
                  data-removable={line.removable ? 'true' : 'false'}
                  {...(line.kind === 'item'
                    ? { 'data-item-key': line.id, 'data-quantity': line.quantity ?? 1 }
                    : {})}
                >
                  <div className={styles.lineText}>
                    <span className={styles.lineLabel}>{line.label}</span>
                    {line.kind === 'item' ? (
                      <span className={styles.skuInline}>SKU {line.id}</span>
                    ) : line.removable ? (
                      <span className={styles.optional}>Optional</span>
                    ) : null}
                  </div>
                  <span className={styles.amount}>{formatMoney(line.amountMinor)}</span>
                  {line.removable ? (
                    readOnly ? (
                      <span className={styles.locked} aria-label={`${line.label} is read-only`}>
                        Read-only
                      </span>
                    ) : (
                      <form className={styles.removeForm} method="post" action={action}>
                        <input type="hidden" name="action" value="remove" />
                        <input type="hidden" name="id" value={line.id} />
                        <input type="hidden" name="revision" value={cart.revision} />
                        <button
                          type="submit"
                          className={styles.remove}
                          data-remove-control={line.id}
                          aria-label={`Remove ${line.label}`}
                        >
                          Remove
                        </button>
                      </form>
                    )
                  ) : (
                    <span className={styles.required} aria-label="Required">
                      Required
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <div
              className={styles.totalRow}
              data-order-total={formatMoney(totalMinor)}
              data-order-total-minor={totalMinor}
              data-order-currency={cart.currency}
            >
              <span>Total</span>
              <strong>{formatMoney(totalMinor)}</strong>
            </div>
            <p className={styles.totalNote}>Includes tax. One currency: {cart.currency}.</p>

            {cart.removedIds.length > 0 ? (
              <p className={styles.changed} role="status" data-cart-change="applied">
                {removedCover ? 'Protection cover removed. ' : `${cart.removedIds.length} optional extra removed. `}
                The merchant cart is at order review.
              </p>
            ) : null}
          </section>
        </div>

        <footer className={styles.footer}>
          <div>
            <p className={styles.footerTitle}>Review before payment</p>
            <p className={styles.footerText}>
              This sandbox stops at the merchant&apos;s order review. Payment fields are never shown and no purchase is made.
            </p>
          </div>
          <div className={styles.footerActions}>
            {!readOnly && cart.removedIds.length > 0 ? (
              <form method="post" action={action}>
                <input type="hidden" name="action" value="reset" />
                <button type="submit" className={styles.secondary}>
                  Restore demo cart
                </button>
              </form>
            ) : null}
            <button type="button" className={styles.primary} disabled>
              Continue to payment
            </button>
          </div>
        </footer>
      </div>
    </main>
  )
}

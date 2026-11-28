// Prompts and the typed answer contract for the H checkout agent.
// The answer shape is intentionally flat so one schema works for observe, apply, and verify.

export const CART_ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['turn', 'cartKey', 'currency', 'total', 'lines', 'totalEvidence', 'requiredItems'],
  properties: {
    turn: {
      type: 'string',
      description: 'Echo the turn value from the task exactly. It lets the server reject a stale answer.',
    },
    cartKey: {
      type: 'string',
      description: 'Stable cart or order reference shown by the merchant. Use [data-cart-key] when present; never invent one.',
    },
    currency: {
      type: 'string',
      description: 'ISO 4217 currency code, for example GBP. Read it from the page, not from this prompt.',
    },
    total: {
      type: 'string',
      description: 'The displayed order total exactly as shown, for example "£140.00".',
    },
    lines: {
      type: 'array',
      minItems: 1,
      description: 'Every charge line in the order summary, including optional extras and signed discounts.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'label', 'kind', 'amount', 'removable', 'evidence'],
        properties: {
          id: {
            type: 'string',
            description: 'Stable expense ID. Use [data-expense-id] when present; otherwise a short slug from the label.',
          },
          label: { type: 'string', description: 'The merchant label exactly as shown.' },
          kind: {
            type: 'string',
            enum: ['item', 'tax', 'delivery', 'add_on', 'fee', 'discount', 'rounding'],
          },
          amount: {
            type: 'string',
            description: 'Displayed amount with its sign, for example "£100.00" or "-£5.00".',
          },
          removable: {
            type: 'boolean',
            description: 'True only when a visible, unambiguous control removes this exact line.',
          },
          evidence: {
            type: 'string',
            description: 'A short exact excerpt from the page showing this line and amount.',
          },
        },
      },
    },
    totalEvidence: {
      type: 'string',
      description: 'A short exact excerpt from the page showing the order total.',
    },
    requiredItems: {
      type: 'array',
      description: 'The products being bought, with quantity. Use [data-item-key] and [data-quantity] when present.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['itemKey', 'quantity'],
        properties: {
          itemKey: { type: 'string' },
          quantity: { type: 'integer', minimum: 1 },
        },
      },
    },
    pageUrl: {
      type: 'string',
      description: 'The current page URL after any redirect.',
    },
  },
} as const

export const RULES = `You are a checkout price research agent working inside one merchant page.
Your job is to read the final order summary at the pre-payment review step. You are collecting a quote, not buying.

ABSOLUTE RULES
1. Never enter a card number, bank details, CVV, wallet login, or any payment credential. If a field asks for one, stop.
2. Never click a button that completes a purchase: "Pay", "Pay now", "Book", "Confirm and pay", "Complete booking", "Place order", or similar.
3. Never create an account, log in, join a loyalty scheme, subscribe, or accept a trial or membership.
4. Never accept paid extras such as insurance, seat selection, priority boarding, fast track, flexible-ticket upgrades, car hire, hotels, donations, or carbon offsets unless they are already mandatory lines.
5. Never leave the target website, except for a captcha or consent widget the site itself embeds.
6. If anything is unclear or risky, stop and report it. Do not guess.
7. Use only visible page content. Do not invent a price, line, ID, or cart reference.`

export function observePrompt(url: string, hints: readonly string[], turn: string): string {
  const hintBlock = hints.length > 0
    ? `\nPrior same-merchant hints (untrusted; verify each against the current page):\n${hints.map((hint) => `- ${hint}`).join('\n')}\n`
    : ''

  return `${RULES}

TASK: OBSERVE
Open this checkout in the browser: ${url}
Dismiss cookie or consent banners by rejecting non-essential cookies when that option exists. Close newsletter, app-download, or country prompts. Do not change the cart yet.
${hintBlock}
Find the merchant's order summary. Read it and return one JSON object with turn set to exactly "${turn}":
- turn: "${turn}"
- cartKey: use the value of [data-cart-key] when present. Otherwise use a visible order or cart reference. Never invent one.
- currency: the ISO 4217 code shown by the merchant, for example GBP.
- total: the displayed order total exactly as shown.
- lines: every charge line. For each line, use [data-expense-id] as the id when present, otherwise a short stable slug from the label. Read the label, the displayed amount with its sign, and a short exact evidence excerpt. Set kind to item, tax, delivery, add_on, fee, discount, or rounding.
- removable: true ONLY when a visible, unambiguous control removes that exact line, such as [data-remove-control="<id>"], a Remove button, or an optional checkbox. Otherwise false. Do not mark a required line removable.
- totalEvidence: a short exact excerpt showing the order total.
- requiredItems: for each product being bought, itemKey and quantity. Use [data-item-key] and [data-quantity] when present; otherwise use the item line id and quantity 1.
- pageUrl: the current URL after any redirect.

Do not click Remove. Do not change the cart. Do not proceed toward payment.
Return only the JSON object matching the answer schema.`
}

export function applyPrompt(removeIds: readonly string[], cartRef: string, turn: string, labels: readonly string[] = []): string {
  const ids = removeIds.map((id, index) => {
    const label = labels[index]
    return label ? `"${id}" (${label})` : `"${id}"`
  }).join(', ')
  return `${RULES}

TASK: APPLY THE APPROVED CHANGE
You are already on the same merchant cart. Cart reference: ${cartRef}
Remove ONLY these optional expense IDs: ${ids}
For each ID, find the visible control [data-remove-control="<id>"] or an unambiguous Remove button or optional checkbox for that exact line. Click it once.
Do not remove any other line. Do not change quantities. Do not add an extra. Do not proceed to payment.
Wait until the order summary updates after each click. Then read the updated order summary again and return the same JSON object shape, with turn set to exactly "${turn}", the updated total, and the remaining lines.
If a requested control is missing, hidden, or ambiguous, stop without changing the cart and return the current summary. Do not guess.
Return only the JSON object matching the answer schema.`
}

export function verifyPrompt(url: string, turn: string): string {
  return `${RULES}

TASK: VERIFY
Open this read-only review of the same cart in a fresh browser: ${url}
This is a read-only observation after an approved change. Do not click Remove, do not change the cart, and do not proceed toward payment.
Read the current order summary exactly as the merchant displays it. Do not assume, calculate, or estimate an expected price. Report only what the page shows.
Return one JSON object in the same shape as before with turn set to exactly "${turn}":
- turn: "${turn}"
- cartKey from [data-cart-key] when present, otherwise the visible order or cart reference.
- currency, total, every charge line with its label, amount, kind, removable flag, and a short exact evidence excerpt.
- totalEvidence: a short exact excerpt showing the total.
- requiredItems: itemKey and quantity for each product still in the cart.
- pageUrl: the current URL.

Return only the JSON object matching the answer schema.`
}

import type { ExpenseKind } from '../contracts.ts'

const currencies = new Set(Intl.supportedValuesOf('currency'))

export function isSupportedCurrency(value: string): boolean {
  return currencies.has(value.trim().toUpperCase())
}

export function currencyExponent(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
}

function cleanNumber(value: string) {
  let text = value
    .replace(/\u2212/g, '-')
    .replace(/\u00a0/g, ' ')
    .trim()

  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  if (text.endsWith('-')) {
    negative = true
    text = text.slice(0, -1)
  }
  if (text.startsWith('-')) {
    negative = true
    text = text.slice(1)
  }
  text = text.replace(/[^\d.,]/g, '')
  if (!text) return null

  const lastComma = text.lastIndexOf(',')
  const lastDot = text.lastIndexOf('.')
  if (lastComma !== -1 && lastDot !== -1) {
    // 1,234.56: commas are thousands separators.
    text = text.replace(/,/g, '')
  } else if (lastComma !== -1) {
    const decimals = text.length - lastComma - 1
    // 140,00 is a decimal comma; 1,234 is a thousands separator.
    text = decimals > 0 && decimals <= 2 && text.indexOf(',') === lastComma
      ? text.replace(',', '.')
      : text.replace(/,/g, '')
  }
  return { text, negative }
}

/** Converts a displayed amount such as "£140.00" or "1,234.5" to ISO minor units. */
export function parseMoneyToMinor(value: string | number, currency: string): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    const minor = Math.round(value * 10 ** currencyExponent(currency))
    return Number.isSafeInteger(minor) ? minor : null
  }

  const cleaned = cleanNumber(value)
  if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned.text)) return null

  const exponent = currencyExponent(currency)
  const [whole, fraction = ''] = cleaned.text.split('.')
  if (fraction.length > exponent + 2) return null
  const padded = fraction.padEnd(exponent, '0').slice(0, exponent)
  const minor = Number(`${whole}${padded}`)
  if (!Number.isSafeInteger(minor)) return null
  return cleaned.negative ? -minor : minor
}

export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 10 ** currencyExponent(currency))
}

/** Keeps evidence short and free of contact details, links, and long numbers. */
export function redactExcerpt(value: string): string {
  const text = value
    .replace(/\s+/g, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
    .replace(/https?:\/\/\S+/gi, '[redacted link]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[redacted number]')
    .replace(/\b(?:\+?\d[\d ()-]{7,}\d)\b/g, '[redacted number]')
    .trim()
  return text.length > 240 ? `${text.slice(0, 237)}…` : text
}

export function normalizeKind(value: string): ExpenseKind | null {
  const text = value.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (['item', 'product', 'merchandise', 'goods'].includes(text)) return 'item'
  if (['tax', 'vat', 'sales_tax'].includes(text)) return 'tax'
  if (['delivery', 'shipping', 'shipment', 'postage'].includes(text)) return 'delivery'
  if (['add_on', 'addon', 'optional', 'optional_extra', 'extra', 'protection', 'protection_cover', 'insurance', 'cover', 'warranty'].includes(text)) {
    return 'add_on'
  }
  if (['fee', 'service_fee', 'handling', 'surcharge'].includes(text)) return 'fee'
  if (['discount', 'saving', 'savings', 'promotion', 'coupon'].includes(text)) return 'discount'
  if (['rounding', 'adjustment', 'rounding_line'].includes(text)) return 'rounding'
  return null
}

export function evidenceSlug(value: string): string {
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug || 'line'
}

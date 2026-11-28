import type { FlightRequest } from './flight-data.ts'

export const emptyFlightRequest: FlightRequest = {
  origin: '',
  destination: '',
  departure: '',
  returnDate: '',
  trip: 'return',
  fareClass: 'Economy',
  travellers: 1,
  seat: 'Any seat',
  baggage: 'Personal item',
}

const monthNames = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?'
const monthCodes = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const dateRange = new RegExp(`\\b(\\d{1,2})\\s*[–—-]\\s*(\\d{1,2})\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'gi')
const explicitDates = new RegExp(`\\b(\\d{4}-\\d{2}-\\d{2})\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'gi')
const travellerWords = 'one two three four five six seven eight nine ten'.split(' ')
const travellerCount = new RegExp(`\\b(\\d+|${travellerWords.join('|')})\\s+(?:adults?|passengers?|travell?ers?|people|pax)\\b`, 'i')

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value)
}

function flightDates(text: string, today: string) {
  const expanded = text.replace(dateRange, (_, start, end, month, year) => {
    const suffix = year ? ` ${month} ${year}` : ` ${month}`
    return `${start}${suffix}, ${end}${suffix}`
  })
  let earliest = today
  return Array.from(expanded.matchAll(explicitDates), ([, iso, day, month, year]) => {
    const monthNumber = monthCodes.indexOf(month?.slice(0, 3).toLowerCase()) + 1
    const suffix = month ? `-${String(monthNumber).padStart(2, '0')}-${day.padStart(2, '0')}` : ''
    const nearestYear = Number(earliest.slice(0, 4))
    let date = iso ?? `${year ?? nearestYear}${suffix}`
    if (!iso && !year && date < earliest) date = `${nearestYear + 1}${suffix}`
    if (!validDate(date)) return ''
    earliest = date
    return date
  })
}

// shortcut: Handles explicit routes and dates. Broader requests can be completed in the form.
export function readFlightRequest(text: string, today = new Date().toISOString().slice(0, 10)): FlightRequest {
  const request = text.trim().replace(/\s+/g, ' ')
  const direct = request
    .replace(/^(?:please\s+)?(?:find|show|search|book)\s+(?:me\s+)?(?:an?\s+)?/i, '')
    .replace(/^(?:return|round[- ]trip|one[- ]way)\s+/i, '')
    .replace(/^(?:flights?|fly)\s+/i, '')
  const route = /\bfrom\s+([^,;]+?)\s*(?:\s+to\s+|→)\s*(.+)/i.exec(request)
    ?? /^([^,;]+?)\s*(?:\s+to\s+|→)\s*(.+)/i.exec(direct)
  const destination = route?.[2].split(/[,;!?]|\s+(?=\d|(?:on|in|for|with|depart(?:ing)?|return(?:ing)?|one[- ]way|round[- ]trip|next|economy|business|premium|first|window|aisle|cabin|checked)\b)/i)[0]
  const origin = route?.[1].trim()
  const trip = /\bone[- ]way\b/i.test(request) ? 'one-way' : 'return'
  const [departure = '', returnDate = ''] = flightDates(request, today)
  const count = travellerCount.exec(request)?.[1].toLowerCase()
  const travellers = travellerWords.indexOf(count ?? '') + 1 || Number(count)

  return {
    origin: origin && !/^(i|we|my|any|it|the)\b/i.test(origin) ? origin : '',
    destination: destination?.trim().replace(/\.$/, '') ?? '',
    departure,
    returnDate: trip === 'return' ? returnDate : '',
    trip,
    fareClass: /\bpremium economy\b/i.test(request) ? 'Premium economy'
      : /\bbusiness(?: class)?\b/i.test(request) ? 'Business'
        : /\bfirst class\b/i.test(request) ? 'First' : 'Economy',
    travellers: Number.isSafeInteger(travellers) && travellers > 0 ? travellers : 1,
    seat: /\bwindow(?: seat)?\b/i.test(request) ? 'Window'
      : /\baisle(?: seat)?\b/i.test(request) ? 'Aisle' : 'Any seat',
    baggage: /\b(?:checked|hold)[- ](?:bag|luggage)\b/i.test(request) ? 'Checked bag'
      : /\b(?:cabin[- ]bag|carry[- ]on)\b/i.test(request) ? 'Cabin bag' : 'Personal item',
  }
}

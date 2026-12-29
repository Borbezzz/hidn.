import { flightDeparturePeriods, maxFlightFlexDays, type FlightRequest } from './flight-data.ts'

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
const monthFirst = new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[–—-]\\s*(\\d{1,2}))?(?:,?\\s+(\\d{4}))?\\b`, 'gi')
const dateRange = new RegExp(`\\b(\\d{1,2})\\s*[–—-]\\s*(\\d{1,2})\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'gi')
const explicitDates = new RegExp(`\\b(\\d{4}-\\d{2}-\\d{2})\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'gi')
const travellerWords = 'one two three four five six seven eight nine ten'.split(' ')
const travellerCount = new RegExp(`\\b(\\d+|${travellerWords.join('|')})\\s+(?:adults?|passengers?|travell?ers?|people|pax)\\b`, 'i')
const urlPattern = /https?:\/\/[^\s<>"']+/gi

export function publicFlightUrl(value: string) {
  try {
    const url = new URL(value)
    const host = url.hostname
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && value.length <= 1800
      && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/.test(host)
      && !/\.(?:localhost|local|internal|test|example|invalid|onion|lan|home|arpa)$/.test(host)) return url
  } catch {
    return undefined
  }
}

export function isGoogleFlightsUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && /^(www\.)?google\.com$/.test(url.hostname)
      && /^\/(?:travel\/)?flights(?:\/|$)/.test(url.pathname)
  } catch {
    return false
  }
}

export function localDate() {
  const date = new Date()
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-')
}

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value)
}

export function shiftFlightDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function matchesFlightDeparture(time: string, period: FlightRequest['departurePeriod']) {
  return !period || flightDeparturePeriods[Math.floor(Number(time.slice(0, 2)) / 6)] === period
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

// Keep uncertain fields editable. The traveller confirms the parsed trip before a search.
export function readFlightRequest(text: string, today = localDate()): FlightRequest {
  const links = (text.match(urlPattern) ?? []).map((link) => link.replace(/[),.!?]+$/, ''))
  const flightUrl = links[0]
  const url = flightUrl ? publicFlightUrl(flightUrl) : undefined
  const description = text.replace(urlPattern, '').trim().replace(/\s+/g, ' ')
    || (url && isGoogleFlightsUrl(url.href) ? url.searchParams.get('q') ?? '' : '')
  const request = description.replace(monthFirst, (_, month, day, end, year) =>
    `${day}${end ? `–${end}` : ''} ${month}${year ? ` ${year}` : ''}`)
  const direct = request
    .replace(/^(?:please\s+)?(?:find|show|search|book)\s+(?:me\s+)?(?:an?\s+)?/i, '')
    .replace(/^(?:return|round[- ]trip|one[- ]way)\s+/i, '')
    .replace(/^(?:flights?|fly)\s+/i, '')
  const route = /\bfrom\s+([^,;]+?)\s*(?:\s+to\s+|→)\s*(.+)/i.exec(request)
    ?? /^([^,;]+?)\s*(?:\s+to\s+|→)\s*(.+)/i.exec(direct)
  const destination = route?.[2].split(/[,;!?]|\s+(?=\d|±|\+\/\-|(?:on|in|for|with|depart(?:ing)?|return(?:ing)?|one[- ]way|round[- ]trip|next|economy|business|premium|first|window|aisle|cabin|checked|non[- ]?stop|direct|at most|no stops?|staying|stay|a week|flexible)\b)/i)[0]
  const origin = route?.[1].trim()
  const encoded = url?.pathname.match(/\/flights\/(?:([a-z]{3})-([a-z]{3})\/(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?|([a-z]{3,4})\/([a-z]{3,4})\/(\d{6})(?:\/(\d{6}))?)(?:\/|$)/i)
  const linkOrigin = url?.searchParams.get('origin') || encoded?.[1] || encoded?.[5] || ''
  const linkDestination = url?.searchParams.get('destination') || encoded?.[2] || encoded?.[6] || ''
  const friendlyDate = (value?: string) => value ? `20${value.slice(0, 2)}-${value.slice(2, 4)}-${value.slice(4)}` : ''
  const linkDeparture = url?.searchParams.get('departureDate') || encoded?.[3] || friendlyDate(encoded?.[7])
  const linkReturn = url?.searchParams.get('returnDate') || encoded?.[4] || friendlyDate(encoded?.[8])
  const trip = /\bone[- ]way\b/i.test(request) || (encoded && !linkReturn)
    || /^(?:one-?way|ow)$/i.test(url?.searchParams.get('trip') ?? '') ? 'one-way' : 'return'
  const [departure = '', returnDate = ''] = flightDates(request, today)
  const count = travellerCount.exec(request)?.[1].toLowerCase()
  const travellers = travellerWords.indexOf(count ?? '') + 1 || Number(count)
  const maxStops = /\b(?:one|1|single)[- ]stop(?:over)?s?\b/i.test(request) ? '1'
    : /\b(?:non[- ]?stop|direct|(?:no|zero|0) stops?)\b/i.test(request) ? '0' : undefined
  const hours = /\b(?:layovers?|stopovers?)\s+(?:(?:under|up to|max(?:imum)?(?: of)?|less than)\s+)?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i.exec(request)?.[1]
    ?? /\b(\d+(?:\.\d+)?)\s*[- ]?\s*(?:hours?|hrs?|h)\s+(?:layovers?|stopovers?)\b/i.exec(request)?.[1]
  const departurePeriod = flightDeparturePeriods.find((period) =>
    new RegExp(`\\b(?:${period} (?:flights?|departures?)|(?:in the|depart(?:ing)?(?: in the)?) ${period})\\b`, 'i').test(request))
  const timeValue = /£\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(?:hours?|hrs?|h)|(?:an|per)\s+hour)\b/i.exec(request)?.[1]
  const flex = /(?:±|\+\s*\/\s*-|\bplus or minus)\s*(\d+)\s*days?\b/i.exec(request)?.[1]

  const bagCount = /\b(one|two|three|four|[1-4])\s+(?:large\s+)?(?:checked|hold)[- ](?:bags?|suitcases?|luggage)\b/i.exec(request)?.[1].toLowerCase()
  const checkedBags = bagCount && (['one', 'two', 'three', 'four'].indexOf(bagCount) + 1 || Number(bagCount))
  const bike = /\b(?:bike|bicycle)(?:[- ]check[- ]in)?\b/i.test(request) && !/\b(?:no|without) (?:a )?(?:bike|bicycle)\b/i.test(request)
  const stroller = /\b(?:stroller|pushchair|pram)\b/i.test(request) && !/\b(?:no|without) (?:a )?(?:baby )?(?:stroller|pushchair|pram)\b/i.test(request)
  const insurance = /\btravel insurance\b/i.test(request) && !/\b(?:no|without) travel insurance\b/i.test(request)

  return {
    origin: origin && !/^(i|we|my|any|it|the)\b/i.test(origin) ? origin : linkOrigin.toUpperCase(),
    destination: destination?.trim().replace(/\.$/, '') || linkDestination.toUpperCase(),
    departure: departure || (validDate(linkDeparture) ? linkDeparture : ''),
    returnDate: trip === 'return' ? returnDate || (validDate(linkReturn) ? linkReturn : '') : '',
    trip,
    ...(flex && { flexDays: Number(flex) }),
    ...(departurePeriod && { departurePeriod }),
    fareClass: /\bpremium economy\b/i.test(request) ? 'Premium economy'
      : /\bbusiness(?: class)?\b/i.test(request) ? 'Business'
        : /\bfirst class\b/i.test(request) ? 'First' : 'Economy',
    travellers: Number.isSafeInteger(travellers) && travellers > 0 ? travellers : 1,
    seat: /\bwindow(?: seat)?\b/i.test(request) ? 'Window'
      : /\baisle(?: seat)?\b/i.test(request) ? 'Aisle' : 'Any seat',
    baggage: /\b(?:checked|hold)[- ](?:bag|luggage)\b/i.test(request) ? 'Checked bag'
      : /\b(?:cabin[- ]bag|carry[- ]on)\b/i.test(request) ? 'Cabin bag' : 'Personal item',
    ...((checkedBags || bike || stroller || insurance) && {
      extras: { checkedBags: checkedBags || undefined, bike, ...(stroller && { stroller }), insurance },
    }),
    ...(maxStops && { maxStops }),
    ...(hours && maxStops !== '0' && { maxLayoverHours: Number(hours) }),
    ...(timeValue && maxStops !== '0' && { timeValuePerHour: Number(timeValue) }),
    ...(flightUrl && { flightUrl }),
  }
}

const stayLength = `(a|\\d{1,3}|${travellerWords.join('|')})\\s+(days?|nights?|weeks?)`
const stay = new RegExp(`\\bstay(?:ing)? (?:there )?for ${stayLength}\\b`, 'i')
const later = new RegExp(`\\b${stayLength} later\\b`, 'i')

function stayDays(previous: string, onward: string) {
  const match = later.exec(onward) ?? stay.exec(previous)
  if (!match) return
  const count = match[1].toLowerCase()
  const length = count === 'a' ? 1 : travellerWords.indexOf(count) + 1 || Number(count)
  return length * (/^week/i.test(match[2]) ? 7 : 1)
}

export function readFlightItinerary(text: string, today = localDate()): FlightRequest[] {
  const chain = text.includes('://') ? [] : text.split(/\s*→\s*/)
  const parts = chain.length > 2 ? [`${chain[0]} → ${chain[1]}`, ...chain.slice(2).map((stop) => `to ${stop}`)]
    : text.split(/\s*[,;.]?\s*\b(?:and\s+)?then\s+/i)
  const first = readFlightRequest(parts[0], today)
  const requests = [first]
  for (let index = 1; index < parts.length; index++) {
    const previous = requests[requests.length - 1]
    const part = parts[index].replace(/^(?:fly|flights?)\s+/i, '')
    const route = part.replace(later, '').trim()
    const onward = readFlightRequest(/^to\s/i.test(route) ? `${previous.destination} ${route}` : route,
      previous.departure || today)
    if (!onward.destination) continue
    const days = stayDays(parts[index - 1], part)
    if (!onward.departure && previous.departure && days) onward.departure = shiftFlightDate(previous.departure, days)
    requests.push({ ...onward, origin: onward.origin || previous.destination })
  }
  if (requests.length === 1) return [readFlightRequest(text, today)]

  const { fareClass, travellers, seat, baggage, extras, maxStops, maxLayoverHours, timeValuePerHour } = readFlightRequest(text, today)
  return requests.map((request) => ({
    ...request, trip: 'one-way', returnDate: '', fareClass, travellers, seat, baggage, extras,
    maxStops, maxLayoverHours, timeValuePerHour,
  }))
}

export function flightRequestErrors(request: FlightRequest, today = localDate()) {
  const errors: Partial<Record<keyof FlightRequest, string>> = {}
  const origin = request.origin.trim()
  const destination = request.destination.trim()
  const link = request.flightUrl?.trim()
  const linked = Boolean(link && publicFlightUrl(link))
  if (!origin && !linked) errors.origin = 'Enter your departure city or airport.'
  if (!destination && !linked) errors.destination = 'Enter your destination.'
  else if (origin && origin.toLowerCase() === destination.toLowerCase()) {
    errors.destination = 'Pick a different destination.'
  }
  if (request.departure || !linked) {
    if (!validDate(request.departure)) errors.departure = 'Enter a departure date.'
    else if (request.departure < today) errors.departure = 'Choose today or a later date.'
  }
  if (request.trip === 'return') {
    if (request.returnDate || !linked) {
      if (!validDate(request.returnDate)) errors.returnDate = 'Enter a return date.'
      else if (request.returnDate < request.departure) errors.returnDate = 'Choose a date on or after departure.'
    }
  }
  if (request.flexDays !== undefined
    && (!Number.isInteger(request.flexDays) || request.flexDays < 0 || request.flexDays > maxFlightFlexDays)) {
    errors.flexDays = `Choose 0 to ${maxFlightFlexDays} days.`
  }
  if (!Number.isInteger(request.travellers) || request.travellers < 1 || request.travellers > 9) {
    errors.travellers = 'Enter 1 to 9 travellers.'
  }
  if (request.maxStops !== '0') {
    const { maxLayoverHours, timeValuePerHour } = request
    if (maxLayoverHours !== undefined && (!Number.isFinite(maxLayoverHours) || maxLayoverHours < 0 || maxLayoverHours > 24)) {
      errors.maxLayoverHours = 'Enter 0 to 24 hours.'
    }
    if (timeValuePerHour !== undefined && (!Number.isFinite(timeValuePerHour) || timeValuePerHour < 0 || timeValuePerHour > 9999)) {
      errors.timeValuePerHour = 'Enter £0 to £9,999 per hour.'
    }
  }
  if (link && !linked) {
    errors.flightUrl = 'Enter a public HTTPS flight results link.'
  }
  return errors
}

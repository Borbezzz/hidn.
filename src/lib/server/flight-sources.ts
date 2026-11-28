import { lookup } from 'node:dns/promises'
import { BlockList } from 'node:net'
import type { FlightRequest } from '../../features/flights/flight-data.ts'
import { isGoogleFlightsUrl, publicFlightUrl, shiftFlightDate } from '../../features/flights/flight-request.ts'

export type FlightSource = { id: string; label: string; url: string }
const source = (id: string, label: string, url: string): FlightSource => ({ id, label, url })
const globalSources = [
  source('google', 'Google Flights', 'https://www.google.com/travel/flights'),
  source('skyscanner', 'Skyscanner', 'https://www.skyscanner.com/flights'),
  source('kayak', 'KAYAK', 'https://www.kayak.com/flights'),
  source('expedia', 'Expedia', 'https://www.expedia.com/Flights'),
  source('momondo', 'momondo', 'https://www.momondo.com/flights'),
  source('kiwi', 'Kiwi.com', 'https://www.kiwi.com/en/'),
  source('trip', 'Trip.com', 'https://www.trip.com/flights/'),
]
const regionalSources = {
  uk: [
    source('cheapflights', 'Cheapflights UK', 'https://www.cheapflights.co.uk/'),
    source('travelsupermarket', 'TravelSupermarket', 'https://www.travelsupermarket.com/en-gb/flights/'),
  ],
  us: [
    source('priceline', 'Priceline', 'https://www.priceline.com/flights'),
    source('orbitz', 'Orbitz', 'https://www.orbitz.com/Flights'),
  ],
  au: [
    source('webjet', 'Webjet', 'https://www.webjet.com.au/flights/'),
    source('flightcentre', 'Flight Centre', 'https://www.flightcentre.com.au/flights'),
  ],
}

const london = /^(?:london|lhr|lon)(?:\b|$)/i
const sanFrancisco = /^(?:san francisco|sfo)(?:\b|$)/i
const sydney = /^(?:sydney|syd)(?:\b|$)/i
const united = source('united', 'United', 'https://www.united.com/en-us/flights-from-san-francisco-to-sydney')
const directSources = [
  { origin: london, destination: sanFrancisco, airports: ['LHR', 'SFO'], entries: [
    source('british-airways', 'British Airways', 'https://www.britishairways.com/content/flights/usa/california/san-francisco'),
    source('virgin-atlantic', 'Virgin Atlantic', 'https://flights.virginatlantic.com/en/flights-from-london-to-san-francisco'),
    { ...united, url: 'https://www.united.com/en-us/flights-from-london-to-san-francisco' },
  ] },
  { origin: sanFrancisco, destination: sydney, airports: ['SFO', 'SYD'], entries: [united,
    source('qantas', 'Qantas', 'https://www.qantas.com/en-us/book/flight-deals/from-san-francisco-to-sydney'),
  ] },
]

export function datedGoogleFlightsUrl(origin: string, destination: string, day: string, currency = 'GBP') {
  // shortcut: The dated Google Flights link uses an undocumented format; switch to the public form if it changes.
  const airport = (tag: number, code: string) => [tag, 7, 8, 1, 18, 3, ...Buffer.from(code)]
  const leg = [18, 10, ...Buffer.from(day), ...airport(106, origin), ...airport(114, destination)]
  const tfs = Buffer.from([8, 28, 16, 2, 26, leg.length, ...leg, 64, 1, 72, 1, 112, 1,
    130, 1, 11, 8, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1, 152, 1, 2]).toString('base64url')
  return `https://www.google.com/travel/flights/search?${new URLSearchParams({ tfs, hl: 'en-GB', gl: 'GB', curr: currency })}`
}

export function googleFlightStartUrl(request: FlightRequest) {
  const route = directSources.find(({ origin, destination }) => origin.test(request.origin) && destination.test(request.destination))
  const codes = route?.airports ?? [request.origin, request.destination].map((value) => value.trim().toUpperCase())
  if (codes.every((code) => /^[A-Z]{3}$/.test(code)) && request.trip === 'one-way'
    && request.fareClass === 'Economy' && request.travellers === 1) {
    return datedGoogleFlightsUrl(codes[0], codes[1], request.departure)
  }
}

export function flightSources(origin: string, destination = '') {
  // shortcut: Market selection recognises common departure airports and cities; expand via an airport directory when coverage matters.
  const market = /\b(london|manchester|edinburgh|birmingham|bristol|glasgow|belfast|lon|lhr|lgw|ltn|stn|lcy|man|edi|bhx|brs|gla|bfs|uk)\b/i.test(origin) ? 'uk'
    : /\b(san francisco|new york|los angeles|chicago|seattle|boston|miami|sfo|jfk|lga|ewr|lax|ord|sea|bos|mia|us|usa)\b/i.test(origin) ? 'us'
      : /\b(sydney|melbourne|brisbane|perth|adelaide|syd|mel|bne|per|adl|australia)\b/i.test(origin) ? 'au' : undefined
  if (!market) return globalSources

  const urls = market === 'uk' ? {
    skyscanner: 'https://www.skyscanner.net/flights', kayak: 'https://www.kayak.co.uk/flights',
    expedia: 'https://www.expedia.co.uk/Flights',
  } : market === 'au' ? {
    skyscanner: 'https://www.skyscanner.com.au/flights', kayak: 'https://www.kayak.com.au/flights',
    expedia: 'https://www.expedia.com.au/Flights',
  } : {}
  const localUrls: Record<string, string | undefined> = urls
  const [google, ...general] = globalSources.map((entry) => ({ ...entry, url: localUrls[entry.id] ?? entry.url }))
  const carriers = directSources.find((route) => route.origin.test(origin) && route.destination.test(destination))?.entries ?? []
  return [google, ...carriers, ...general, ...regionalSources[market]]
}

const blockedAddresses = new BlockList()
for (const [ip, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blockedAddresses.addSubnet(ip, prefix)
for (const [ip, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  blockedAddresses.addSubnet(ip, prefix, 'ipv6')
}
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')

export async function linkedFlightSource(value: string): Promise<FlightSource | undefined> {
  const url = publicFlightUrl(value)
  if (!url) return
  if (isGoogleFlightsUrl(url.href)) return source('google', 'Google Flights', url.href)
  const addresses = await lookup(url.hostname, { all: true }).catch(() => [])
  if (!addresses.length || !addresses.every(({ address, family }) => family === 4
    ? !blockedAddresses.check(address) : globalV6.check(address, 'ipv6') && !blockedAddresses.check(address, 'ipv6'))) return
  return source('linked', url.hostname.replace(/^www\./, ''), url.href)
}

export function isFlightSourcePage(entry: FlightSource, value: string) {
  if (entry.id === 'google') return isGoogleFlightsUrl(value)
  return publicFlightUrl(value)?.hostname.replace(/^www\./, '') === new URL(entry.url).hostname.replace(/^www\./, '')
}

const londonDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/London' })

export function flightDateSamples(request: FlightRequest, today = londonDate.format(new Date())) {
  const flex = request.flexDays ?? 0
  // shortcut: Sample up to five dates from the window; search every day if a bulk date API is available.
  const halfway = Math.round(flex / 2)
  const offsets = [...new Set([0, -flex, -halfway, halfway, flex])]
  return offsets.map((offset) => ({
    departure: shiftFlightDate(request.departure, offset),
    returnDate: request.trip === 'return' ? shiftFlightDate(request.returnDate, offset) : '',
  })).filter(({ departure }) => departure >= today)
}

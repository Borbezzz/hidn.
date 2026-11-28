// Reusable merchant knowledge across visits. Hints only: they never set prices or permit actions.
export type MerchantObservation = {
  environment: string
  host: string
  flow: string
  locale: string
  label: string
  observedAt: string
}

/** The storage boundary. A Cognee adapter implements this; the local one backs replay and tests. */
export type MerchantMemory = {
  recall: (host: string) => Promise<MerchantObservation[]>
  remember: (observation: MerchantObservation) => Promise<void>
}

export function createLocalMemory(): MerchantMemory {
  const records = new Map<string, MerchantObservation>()
  return {
    async recall(host) {
      return [...records.values()].filter((r) => r.host === host)
    },
    async remember(o) {
      const day = o.observedAt.slice(0, 10)
      records.set(JSON.stringify([o.environment, o.host, o.flow, o.locale, o.label, day]), { ...o })
    },
  }
}

const FLOW = 'guest-checkout'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

const sanitize = (label: string) =>
  label.replace(/\S+@\S+/g, '[removed]').replace(/\d[\d -]{5,}\d/g, '[removed]').slice(0, 80)

type Options = {
  memory: MerchantMemory
  environment: string
  locale: string
  now?: () => Date
  timeoutMs?: number
}

export function createMerchantHints({ memory, environment, locale, now = () => new Date(), timeoutMs = 1500 }: Options) {
  /** Resolves with the fallback if memory is slow or broken. */
  function bounded<T>(work: () => Promise<T>, fallback: T): Promise<T> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(fallback), timeoutMs)
      Promise.resolve()
        .then(work)
        .then(resolve, () => resolve(fallback))
        .finally(() => clearTimeout(timer))
    })
  }

  return {
    async lookup(host: string): Promise<string[]> {
      const records = await bounded(() => memory.recall(host), [])
      return records
        .filter((r) =>
          r.host === host && r.environment === environment && r.locale === locale && r.flow === FLOW &&
          now().getTime() - Date.parse(r.observedAt) <= MAX_AGE_MS,
        )
        .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
        .slice(0, 3)
        .map((r) => `Seen before on ${r.observedAt.slice(0, 10)}: optional "${r.label}"`)
    },
    async record(host: string, labels: string[], observedAt: string): Promise<void> {
      await bounded(async () => {
        for (const label of labels) {
          await memory.remember({ environment, host, flow: FLOW, locale, label: sanitize(label), observedAt })
        }
      }, undefined)
    },
  }
}

export type MerchantHints = ReturnType<typeof createMerchantHints>

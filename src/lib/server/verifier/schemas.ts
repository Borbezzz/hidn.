// Data rules for checking a flight the user picked. Shapes only: nothing runs a verification yet.
import { z } from 'zod'

const Flight = z.object({
  flight_number: z.string().min(2),
  from: z.string().length(3),
  to: z.string().length(3),
  departs: z.string(), // ISO 8601
})

export const BookableUnit = z.object({
  unit_id: z.string(),
  site: z.string(), // the SELLER, never "google flights"
  total: z.number().positive(),
  currency: z.string().length(3),
  flights: z.array(Flight).min(1),
})

const runMode = z.enum(['dry_run', 'live'])

export const VerifierInput = z.object({
  task_id: z.string(),
  run_mode: runMode,
  chosen_by_user: z.literal(true), // refuse unless a human picked it
  unit: BookableUnit,
  allowed_domains: z.array(z.string()).min(1),
  price_tolerance_pct: z.number().min(0).max(20),
  handoff_preference: z.array(z.enum(['live_session', 'deep_link', 'none'])).min(1),
  user_currency: z.string().length(3),
  passengers: z.number().int().min(1),
  cabin: z.string(),
  checked_bags: z.number().int().min(0),
  limits: z.object({ max_steps: z.number(), max_minutes: z.number() }),
})

/** Where a price came from and which sites can sell it. */
export const UnitSource = z.object({
  itinerary_type: z.enum(['single_booking', 'separate_tickets', 'multi_city_single_booking']),
  source_kind: z.enum(['seller', 'metasearch']),
  bookable_on: z.array(z.object({ // sites that can actually sell it
    site: z.string(),
    covers: z.array(z.string()), // flight numbers on that booking
    total: z.number().nullable(),
  })),
  price_basis: z.enum(['live_final_price', 'live_headline', 'typical_or_estimate']),
})

export const VerifierOutput = z.object({
  status: z.enum([
    'ready_for_payment', 'price_changed', 'price_changed_at_checkout',
    'mismatch', 'flight_unavailable', 'domain_mismatch',
    'redirect_unrelated', 'blocked', 'missing_traveller_data',
    'invalid_input', 'not_bookable', 'needs_user_choice', 'error',
  ]),
  preflight: z.object({
    missing_fields: z.array(z.string()),
    not_bookable_reason: z.enum(['metasearch_source', 'separate_tickets', 'none']),
  }),
  run_mode: runMode,
})

export type VerifierInput = z.infer<typeof VerifierInput>
export type BookableUnit = z.infer<typeof BookableUnit>
export type UnitSource = z.infer<typeof UnitSource>
export type VerifierOutput = z.infer<typeof VerifierOutput>

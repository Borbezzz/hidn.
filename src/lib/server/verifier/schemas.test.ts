import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BookableUnit, UnitSource, VerifierInput, VerifierOutput } from './schemas.ts'

const unit = {
  unit_id: 'u1', site: 'ba.com', total: 580.4, currency: 'GBP',
  flights: [{ flight_number: 'BA285', from: 'LHR', to: 'SFO', departs: '2027-08-11T10:25:00' }],
}
const input = {
  task_id: 't1', run_mode: 'dry_run', chosen_by_user: true, unit, allowed_domains: ['ba.com'],
  price_tolerance_pct: 2, handoff_preference: ['deep_link'], user_currency: 'GBP', passengers: 1,
  cabin: 'Economy', checked_bags: 1, limits: { max_steps: 30, max_minutes: 5 },
}
const accepts = (changes: object) => VerifierInput.safeParse({ ...input, ...changes }).success

test('accepts a complete request chosen by a person', () => {
  assert.ok(accepts({}))
  assert.ok(accepts({ run_mode: 'live', price_tolerance_pct: 0, checked_bags: 0 }))
})

test('refuses a request the user did not choose', () => {
  assert.ok(!accepts({ chosen_by_user: false }))
  assert.ok(!accepts({ chosen_by_user: undefined }))
})

test('refuses out-of-range or incomplete requests', () => {
  for (const changes of [
    { run_mode: 'test' }, { allowed_domains: [] }, { price_tolerance_pct: 21 }, { price_tolerance_pct: -1 },
    { handoff_preference: [] }, { handoff_preference: ['email'] }, { user_currency: 'POUND' },
    { passengers: 0 }, { passengers: 1.5 }, { checked_bags: -1 }, { limits: {} }, { unit: undefined },
  ]) assert.ok(!accepts(changes), JSON.stringify(changes))
})

test('a bookable unit needs a positive price and identified flights', () => {
  for (const changes of [
    { total: 0 }, { currency: 'GB' }, { flights: [] },
    { flights: [{ ...unit.flights[0], flight_number: 'B' }] },
    { flights: [{ ...unit.flights[0], from: 'London' }] },
  ]) assert.ok(!BookableUnit.safeParse({ ...unit, ...changes }).success, JSON.stringify(changes))
})

test('describes where a price came from', () => {
  const source = {
    itinerary_type: 'separate_tickets', source_kind: 'metasearch', price_basis: 'live_headline',
    bookable_on: [{ site: 'ba.com', covers: ['BA285'], total: null }],
  }
  assert.ok(UnitSource.safeParse(source).success)
  assert.ok(!UnitSource.safeParse({ ...source, price_basis: 'guess' }).success)
})

test('accepts only the listed verifier outcomes', () => {
  const output = {
    status: 'not_bookable', run_mode: 'dry_run',
    preflight: { missing_fields: [], not_bookable_reason: 'metasearch_source' },
  }
  assert.ok(VerifierOutput.safeParse(output).success)
  assert.ok(!VerifierOutput.safeParse({ ...output, status: 'paid' }).success)
  assert.ok(!VerifierOutput.safeParse({ ...output, preflight: { missing_fields: [] } }).success)
})

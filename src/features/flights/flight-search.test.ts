import assert from 'node:assert/strict'
import test from 'node:test'
import { flightOptions } from './flight-data.ts'
import { initialFlightProgress, updateFlightProgress } from './flight-search.ts'

test('streams each layer once and keeps the stack when new evidence arrives', () => {
  const [option] = flightOptions
  const [fare] = option.expenses
  let run = updateFlightProgress(initialFlightProgress, { type: 'option', option: { ...option, expenses: [] } })
  const finding = { type: 'expense', optionId: option.id, expense: fare } as const
  run = updateFlightProgress(updateFlightProgress(run, finding), finding)
  const evidence = { [fare.id]: { excerpt: 'Example ticket evidence' } }
  run = updateFlightProgress(run, { type: 'option', option: { ...option, expenses: [], evidence } })
  run = updateFlightProgress(run, { type: 'complete' })
  assert.equal(run.status, 'complete')
  assert.deepEqual(run.options[0].expenses, [fare])
  assert.deepEqual(run.options[0].evidence, evidence)
})

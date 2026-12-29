import assert from 'node:assert/strict'
import test from 'node:test'
import { flightOptions } from './flight-fixtures.test-data.ts'
import { initialFlightProgress, updateFlightProgress } from './flight-search.ts'

test('streams each layer once and keeps the stack when new evidence arrives', () => {
  const [option] = flightOptions
  const [fare] = option.expenses
  let run = updateFlightProgress(initialFlightProgress, { type: 'option', option: { ...option, expenses: [] } })
  const finding = { type: 'expense', optionId: option.id, expense: fare, agentId: 'fare' } as const
  run = updateFlightProgress(run, finding)
  assert.deepEqual(run.handoffs, [{ agentId: 'fare', optionId: option.id, expenseId: fare.id }])
  assert.equal(updateFlightProgress(run, finding), run)
  const evidence = { [fare.id]: { excerpt: 'Example ticket evidence' } }
  run = updateFlightProgress(run, { type: 'option', option: { ...option, expenses: [], evidence } })
  run = updateFlightProgress(run, { type: 'complete' })
  assert.equal(run.status, 'complete')
  assert.deepEqual(run.options[0].expenses, [fare])
  assert.deepEqual(run.options[0].evidence, evidence)
  assert.deepEqual(run.handoffs, [])
})

test('a shortlist links only new layers to their source agents', () => {
  const [first, second] = flightOptions.map((option) => ({ ...option, sourceAgentId: option.id, expenses: option.expenses.slice(0, 1) }))
  const firstResult = updateFlightProgress(initialFlightProgress, { type: 'shortlist', options: [first] })
  const secondResult = updateFlightProgress(firstResult, { type: 'shortlist', options: [second, first] })
  assert.deepEqual(secondResult.handoffs, [
    { agentId: first.id, optionId: first.id, expenseId: 'fare' },
    { agentId: second.id, optionId: second.id, expenseId: 'fare' },
  ])
  const replacement = updateFlightProgress(secondResult, { type: 'shortlist', options: [second] })
  assert.deepEqual(replacement.handoffs, [{ agentId: second.id, optionId: second.id, expenseId: 'fare' }])
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { getAssessmentResults, getOptions, getPresentation, parseOsd, type Answers } from '../app/lib/osd.ts'

const directory = new URL('../../../data/scales/', import.meta.url)
const catalog = JSON.parse(readFileSync(new URL('openscales.json', directory), 'utf8')) as { id: string; itemCount: number }[]
const registrations = JSON.parse(readFileSync(new URL('openscales-assessments.json', directory), 'utf8')) as Record<string, {
  assessmentFile: string
  assessmentLocale: string
  versionId: string
  itemCount?: number
}>

function bundleFor(id: string) {
  return parseOsd(readFileSync(new URL(registrations[id]!.assessmentFile, directory), 'utf8'))
}

function answersFor(prefix: string, values: number[]): Answers {
  return Object.fromEntries(values.map((value, index) => [prefix + (index + 1), value]))
}

test('each published upstream instrument has a complete language, score range and registration', () => {
  assert.ok(Object.keys(registrations).length)
  for (const [id, registration] of Object.entries(registrations)) {
    const record = catalog.find(entry => entry.id === id)
    assert.ok(record, id)
    const bundle = bundleFor(id)
    const metadata = bundle['x-psychoscale']
    const questions = getPresentation(bundle, {}).questions
    assert.equal(metadata.scaleId, id)
    assert.equal(metadata.locale.toLowerCase(), registration.assessmentLocale, id)
    assert.equal(metadata.versionId, registration.versionId, id)
    assert.equal(questions.length, registration.itemCount ?? record.itemCount, id)

    const answers: Answers = Object.fromEntries(questions.map((item, index) => {
      const options = getOptions(bundle, item)
      assert.ok(options.length > 1 && options.every(option => option.label.trim()), id)
      return [item.id, options[index % options.length]!.value]
    }))
    const scores = getAssessmentResults(bundle, answers)
    assert.ok(scores, id)
    assert.equal(scores.length, Object.keys(bundle.definition.scoring).length, id)
    for (const { score, outcome } of scores) {
      assert.ok(score.value >= outcome.minimum! - 1e-9 && score.value <= outcome.maximum + 1e-9, id)
      assert.equal(score.band, undefined, id)
    }
    delete answers[questions[questions.length - 1]!.id]
    assert.equal(getAssessmentResults(bundle, answers), null, id)
  }
})

test('PHQ-9 counts the ninth item and always requires nine responses', () => {
  const bundle = bundleFor('phq9')
  assert.equal(bundle['x-psychoscale'].supportItem, 'phq9')
  assert.equal(getAssessmentResults(bundle, answersFor('phq', Array(8).fill(0))), null)
  assert.equal(getAssessmentResults(bundle, answersFor('phq', [...Array(8).fill(0), 1]))?.[0]?.score.value, 1)
  assert.equal(getAssessmentResults(bundle, answersFor('phq', Array(9).fill(3)))?.[0]?.score.value, 27)
})

test('BPS scores its two sections independently and reverses the three bedtime items', () => {
  const bundle = bundleFor('bps')
  const answers = Object.fromEntries(getPresentation(bundle, {}).questions.map(item => [item.id, 1]))
  assert.deepEqual(getAssessmentResults(bundle, answers)?.map(row => row.score.value), [20, 7])
})

test('ERQ shows all seven response values and uses different items for the two means', () => {
  const bundle = bundleFor('erq')
  const [first] = getPresentation(bundle, {}).questions
  const options = getOptions(bundle, first!)
  assert.deepEqual(options.map(option => option.value), [1, 2, 3, 4, 5, 6, 7])
  assert.equal(options[1]?.label, '2')
  const answers = answersFor('erq', [7, 1, 7, 1, 7, 1, 7, 7, 1, 7])
  assert.deepEqual(getAssessmentResults(bundle, answers)?.map(row => row.score.value), [7, 1])
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { exportOsd, getAssessmentResults, getOptions, getPresentation, getResult, parseOsd, type Answers } from '../app/lib/osd.ts'

function fixture(name: string) {
  return parseOsd(readFileSync(new URL('../../../data/scales/' + name + '.osd', import.meta.url), 'utf8'))
}

function answersFor(prefix: string, values: number[]): Answers {
  return Object.fromEntries(values.map((value, index) => [prefix + (index + 1), value]))
}

test('WHO-5 preserves the original option order and calculates raw and converted scores', () => {
  const scale = fixture('WHO5')
  const [first] = getPresentation(scale, {}).questions
  assert.deepEqual(getOptions(scale, first!).map(option => option.value), [5, 4, 3, 2, 1, 0])
  assert.deepEqual([0, 12, 13, 25].map((raw, index) => {
    const values = [[0, 0, 0, 0, 0], [2, 2, 2, 3, 3], [2, 2, 3, 3, 3], [5, 5, 5, 5, 5]][index]!
    const result = getResult(scale, answersFor('who', values))!
    assert.equal(result.raw, raw)
    return [result.value, result.band]
  }), [
    [0, '近期幸福感偏低'],
    [48, '近期幸福感偏低'],
    [52, '达到量表参考分界'],
    [100, '达到量表参考分界']
  ])
  assert.equal(getResult(scale, answersFor('who', [1, 2, 3, 4])), null)
})

test('GAD-7 uses the manual ranges and requires every answer', () => {
  const scale = fixture('GAD7')
  const examples: [number[], number, string][] = [
    [[0, 0, 0, 0, 0, 0, 0], 0, '焦虑症状较少'],
    [[2, 2, 0, 0, 0, 0, 0], 4, '焦虑症状较少'],
    [[3, 2, 0, 0, 0, 0, 0], 5, '轻度焦虑症状'],
    [[3, 3, 3, 0, 0, 0, 0], 9, '轻度焦虑症状'],
    [[3, 3, 3, 1, 0, 0, 0], 10, '中度焦虑症状'],
    [[3, 3, 3, 3, 2, 0, 0], 14, '中度焦虑症状'],
    [[3, 3, 3, 3, 3, 0, 0], 15, '重度焦虑症状'],
    [[3, 3, 3, 3, 3, 3, 3], 21, '重度焦虑症状']
  ]
  for (const [values, score, band] of examples) {
    const result = getResult(scale, answersFor('gad', values))
    assert.equal(result?.value, score)
    assert.equal(result?.band, band)
  }
  assert.equal(getResult(scale, answersFor('gad', [3, 3, 3, 3, 3, 3])), null)
  assert.equal(getResult(scale, answersFor('gad', [3, 3, 3, 3, 3, 3, 4])), null)
})

test('English editions preserve question order, response values, and scoring', () => {
  const examples = [
    { primary: 'WHO5', english: 'WHO5.en', values: [2, 2, 2, 3, 3], score: 48 },
    { primary: 'GAD7', english: 'GAD7.en', values: [3, 3, 3, 1, 0, 0, 0], score: 10 },
    { primary: 'openscales/phq9', english: 'openscales/phq9.en', values: [0, 0, 0, 0, 0, 0, 0, 0, 1], score: 1 }
  ]

  for (const { primary, english, values, score } of examples) {
    const original = fixture(primary)
    const alternate = fixture(english)
    const questions = getPresentation(alternate, {}).questions
    const originalQuestions = getPresentation(original, {}).questions
    assert.deepEqual(questions.map(question => question.id), originalQuestions.map(question => question.id), english)
    for (const [index, question] of questions.entries()) {
      assert.deepEqual(getOptions(alternate, question).map(option => option.value),
        getOptions(original, originalQuestions[index]!).map(option => option.value), question.id)
    }
    const answers = Object.fromEntries(questions.map((question, index) => [question.id, values[index]!]))
    assert.equal(getResult(alternate, answers)?.value, score, english)
    assert.equal(alternate['x-psychoscale'].supportItem, original['x-psychoscale'].supportItem, english)
  }
})

test('IPIP-50 gives five separate scores using the published reverse keys in both languages', () => {
  for (const file of ['IPIP-50', 'IPIP-50.en']) {
    const bundle = fixture(file)
    assert.equal(getPresentation(bundle, {}).questions.length, 50)
    assert.deepEqual(getAssessmentResults(bundle, answersFor('ipip', Array(50).fill(5)))?.map(({ score }) => score.value),
      [30, 34, 34, 18, 38])
    assert.equal(getAssessmentResults(bundle, answersFor('ipip', Array(49).fill(5))), null)
  }
})

test('IPIP-NEO-120 scores 30 facets and sums their scores into five domains in both languages', () => {
  for (const file of ['IPIP-NEO-120', 'IPIP-NEO-120.en']) {
    const bundle = fixture(file)
    assert.equal(getPresentation(bundle, {}).questions.length, 120)
    const answers = answersFor('neo', Array(120).fill(5))
    const results = getAssessmentResults(bundle, answers)!
    const domains = results.filter(({ outcome }) => !outcome.parentDimension)
    assert.equal(results.length, 35)
    assert.equal(domains.length, 5)
    for (const { outcome, score } of domains) {
      const facets = results.filter(result => result.outcome.parentDimension === outcome.dimension)
      assert.equal(facets.length, 6)
      assert.equal(score.value, facets.reduce((sum, facet) => sum + facet.score.value, 0))
    }
    const scores = Object.fromEntries(results.map(({ outcome, score }) => [outcome.dimension, score.value]))
    assert.deepEqual([scores.n1, scores.n2, scores.o6, scores.c6], [20, 16, 12, 4])
    delete answers.neo120
    assert.equal(getAssessmentResults(bundle, answers), null)
  }
})

test('PHQ-2 scores both questions and applies the reference threshold at 3', () => {
  const scale = fixture('PHQ2')
  assert.equal(getResult(scale, answersFor('phq', [2])), null)
  assert.equal(getResult(scale, answersFor('phq', [1, 1]))?.band, '低于常用筛查参考线')
  assert.equal(getResult(scale, answersFor('phq', [1, 2]))?.band, '达到进一步评估参考线')
  assert.equal(getResult(scale, answersFor('phq', [0, 0]))?.value, 0)
  assert.equal(getResult(scale, answersFor('phq', [3, 3]))?.value, 6)
})

test('K6 displays the Mandarin response order and grades frequency from zero to four', () => {
  const scale = fixture('K6')
  const [first] = getPresentation(scale, {}).questions
  assert.deepEqual(getOptions(scale, first!).map(option => option.value), [4, 3, 2, 1, 0])
  assert.equal(getResult(scale, answersFor('k6_', [0, 0, 0, 0, 0, 0]))?.value, 0)
  assert.equal(getResult(scale, answersFor('k6_', [4, 4, 4, 4, 4, 4]))?.value, 24)
  const result = getResult(scale, answersFor('k6_', [4, 3, 2, 1, 1, 0]))!
  assert.equal(result.value, 11)
  assert.equal(result.band, undefined)
  assert.ok(result.interpretation?.description)
})

test('GSE scores each response from one to four with a total from ten to forty', () => {
  const scale = fixture('GSE')
  const [first] = getPresentation(scale, {}).questions
  assert.deepEqual(getOptions(scale, first!).map(option => option.value), [1, 2, 3, 4])
  assert.equal(scale['x-psychoscale'].outcome.minimum, 10)
  assert.equal(getResult(scale, answersFor('gse', Array(10).fill(1)))?.value, 10)
  const result = getResult(scale, answersFor('gse', Array(10).fill(4)))!
  assert.equal(result.value, 40)
  assert.equal(result.band, undefined)
  assert.ok(result.interpretation?.description)
})

test('changing an earlier answer removes stale answers and cascades through conditional sections', () => {
  const scale = fixture('GAD7')
  const items = scale.definition.items
  items[2]!.visible_when = { all: [{ item: 'gad1', operator: 'greater_than', value: 0 }] }
  items.splice(3, 0, {
    id: 'followup',
    type: 'section',
    visible_when: { any: [
      { item: 'gad2', operator: 'greater_than', value: 0 },
      { item: 'gad1', operator: 'equals', value: 3 }
    ] }
  })
  const verified = parseOsd(JSON.stringify(scale))
  const previous = answersFor('gad', [1, 3, 3, 3, 3, 3, 3])
  assert.equal(getResult(verified, previous)?.value, 19)
  const revised = { ...previous, gad1: 0 }
  assert.deepEqual(getPresentation(verified, revised).activeAnswers, { gad1: 0 })
  assert.equal(getResult(verified, revised)?.value, 0)
})

test('standard export preserves the entire OSD definition and all translated strings', () => {
  for (const name of ['WHO5', 'GAD7', 'PHQ2', 'K6', 'GSE']) {
    const source = fixture(name)
    const exported = JSON.parse(exportOsd(source))
    assert.deepEqual(exported.definition, source.definition)
    assert.deepEqual(exported.translations, source.translations)
    assert.equal(exported['x-psychoscale'], undefined)
    const imported = parseOsd(JSON.stringify({ ...exported, 'x-psychoscale': source['x-psychoscale'] }))
    const values = Object.fromEntries(getPresentation(source, {}).questions.map(item => [item.id, 2]))
    assert.deepEqual(getResult(imported, values), getResult(source, values))
  }
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { getAssessmentResults, getOptions, getPresentation, parseOsd, translate, type Answers } from '../app/lib/osd.ts'

const directory = new URL('../../../data/scales/', import.meta.url)
const catalog = JSON.parse(readFileSync(new URL('openscales.json', directory), 'utf8')) as { id: string; itemCount: number }[]
type Registration = {
  assessmentFile: string
  assessmentLocale: string
  versionId: string
  translationStatus?: 'unvalidated'
}
const registrations = JSON.parse(readFileSync(new URL('openscales-assessments.json', directory), 'utf8')) as Record<string, Registration & {
  itemCount?: number
  assessmentQuestionCount?: number
}>
const curated = JSON.parse(readFileSync(new URL('catalog.json', directory), 'utf8')) as (Registration & { id: string })[]
const additionalVersions = JSON.parse(readFileSync(new URL('assessment-versions.json', directory), 'utf8')) as Record<string, Registration[]>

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
    const questions = bundle.definition.items.filter(item => !['inst', 'section'].includes(item.type))
    assert.equal(metadata.scaleId, id)
    assert.equal(metadata.locale.toLowerCase(), registration.assessmentLocale, id)
    assert.equal(metadata.versionId, registration.versionId, id)
    assert.equal(questions.length, registration.assessmentQuestionCount ?? registration.itemCount ?? record.itemCount, id)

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
    const visible = getPresentation(bundle, answers).questions
    const required = visible.findLast(item => item.required !== false)
    if (required) {
      delete answers[required.id]
      assert.equal(getAssessmentResults(bundle, answers), null, id)
    }
  }
})

test('AUDIT uses question-specific anchors and applies both WHO skip rules', () => {
  const bundle = bundleFor('audit')
  const values = answersFor('audit', Array(10).fill(4))
  assert.equal(getAssessmentResults(bundle, values)?.[0]?.score.value, 40)
  const never = { ...values, audit1: 0 }
  assert.deepEqual(Object.keys(getPresentation(bundle, never).activeAnswers), ['audit1', 'audit9', 'audit10'])
  assert.equal(getAssessmentResults(bundle, never)?.[0]?.score.value, 8)
  const light = { ...values, audit1: 1, audit2: 0, audit3: 0 }
  const { questions, activeAnswers } = getPresentation(bundle, light)
  assert.deepEqual(Object.keys(activeAnswers), ['audit1', 'audit2', 'audit3', 'audit9', 'audit10'])
  assert.equal(getOptions(bundle, questions[1]!)[0]?.label, '1 or 2')
  assert.equal(getOptions(bundle, questions[2]!)[1]?.label, 'Less than monthly')
  assert.equal(getAssessmentResults(bundle, light)?.[0]?.score.value, 9)
})

test('Chinese editions preserve response values, scoring and version-specific feedback', () => {
  for (const [id, versions] of Object.entries(additionalVersions)) {
    for (const version of versions.filter(entry => entry.assessmentLocale.startsWith('zh'))) {
      const original = registrations[id] ?? curated.find(entry => entry.id === id)
      assert.ok(original, id)
      const source = parseOsd(readFileSync(new URL(original.assessmentFile, directory), 'utf8'))
      const translated = parseOsd(readFileSync(new URL(version.assessmentFile, directory), 'utf8'))
      const metadata = translated['x-psychoscale']
      assert.equal(metadata.versionId, version.versionId, id)
      assert.notEqual(metadata.versionId, source['x-psychoscale'].versionId, id)
      assert.equal(metadata.locale, version.assessmentLocale, id)
      assert.equal(metadata.translationStatus, version.translationStatus, id)
      assert.ok(Object.values(translated.translations[metadata.locale]!).every(label => /\p{Script=Han}/u.test(label)), id)

      const questions = translated.definition.items.filter(item => !['inst', 'section'].includes(item.type))
      const sourceQuestions = source.definition.items.filter(item => !['inst', 'section'].includes(item.type))
      assert.deepEqual(questions.map(item => item.id), sourceQuestions.map(item => item.id), id)
      function scoringRules(bundle: typeof source) {
        return Object.entries(bundle.definition.scoring).map(([dimension, { method, items, transform }]) =>
          [dimension, method, items, transform])
      }
      assert.deepEqual(scoringRules(translated), scoringRules(source), id)
      const answers = Object.fromEntries(questions.map((item, index) => {
        const originalItem = sourceQuestions[index]!
        assert.equal(item.required, originalItem.required, item.id)
        if (id !== 'audit') assert.deepEqual(item.visible_when, originalItem.visible_when, item.id)
        const options = getOptions(translated, item).map(option => option.value)
        assert.deepEqual(options, getOptions(source, originalItem).map(option => option.value), item.id)
        return [item.id, options[id === 'audit' ? options.length - 1 : index % options.length]!]
      }))
      const scores = getAssessmentResults(translated, answers)
      const expected = getAssessmentResults(source, answers)
      assert.ok(scores && expected, id)
      assert.deepEqual(scores.map(({ score }) => score.value), expected.map(({ score }) => score.value), id)
      if (metadata.translationStatus === 'unvalidated') {
        for (const outcome of [metadata.outcome, ...(metadata.additionalOutcomes ?? [])]) {
          assert.equal(outcome.showBands, false, id)
          assert.deepEqual(outcome.interpretations, {}, id)
          assert.equal(outcome.defaultInterpretation, undefined, id)
          assert.equal(translated.definition.scoring[outcome.dimension]!.norms, undefined, id)
        }
      }
    }
  }
})

test('the Chinese AUDIT paper edition displays ten items and scores the final two on 0, 2 and 4', () => {
  const version = additionalVersions.audit!.find(entry => entry.assessmentLocale === 'zh-cn')!
  const bundle = parseOsd(readFileSync(new URL(version.assessmentFile, directory), 'utf8'))
  const { questions } = getPresentation(bundle, { audit1: 0 })
  assert.equal(questions.length, 10)
  assert.deepEqual(getOptions(bundle, questions[9]!).map(option => option.value), [0, 2, 4])
  assert.equal(getAssessmentResults(bundle, answersFor('audit', [...Array(8).fill(0), 2, 4]))?.[0]?.score.value, 6)
})

test('CDI-SF counts only ratings whose experience was endorsed and can score all No as zero', () => {
  const bundle = bundleFor('cdisf')
  const answers = Object.fromEntries(getPresentation(bundle, {}).questions.map(item => [item.id, 0]))
  assert.equal(getAssessmentResults(bundle, answers)?.[0]?.score.value, 0)
  assert.equal(getAssessmentResults(bundle, { ...answers, cdisf1_yn: 1 }), null)
  assert.equal(getAssessmentResults(bundle, { ...answers, cdisf1_yn: 1, cdisf1_d: 3 })?.[0]?.score.value, 3)
  assert.equal(getAssessmentResults(bundle, { ...answers, cdisf1_d: 3 })?.[0]?.score.value, 0)
})

test('FAST stops at the first question when indicated and can score the full second stage', () => {
  const bundle = bundleFor('fast')
  const followUp = bundle.definition.items.find(item => item.id === 'q4')!
  assert.deepEqual(getOptions(bundle, followUp), [
    { label: 'No', value: 0 },
    { label: 'Yes, but not in the last year', value: 2 },
    { label: 'Yes, during the last year', value: 4 }
  ])
  assert.equal(getAssessmentResults(bundle, { q1: 3, q2: 4 })?.[0]?.score.value, 3)
  assert.equal(getAssessmentResults(bundle, { q1: 1 }), null)
  assert.equal(getAssessmentResults(bundle, { q1: 2, q2: 4, q3: 4, q4: 4 })?.[0]?.score.value, 14)
})

test('standalone PHQ-15 allows the inapplicable item to be skipped', () => {
  const bundle = bundleFor('phq15')
  const answers = answersFor('phq15_', Array(15).fill(2))
  assert.equal(getAssessmentResults(bundle, answers)?.[0]?.score.value, 30)
  delete answers.phq15_4
  assert.equal(getAssessmentResults(bundle, answers)?.[0]?.score.value, 28)
  delete answers.phq15_5
  assert.equal(getAssessmentResults(bundle, answers), null)
})

test('AppRoVE computes available subscales and omits entirely unanswered subscales', () => {
  for (const variant of ['social', 'voices']) {
    const bundle = bundleFor('approve-' + variant)
    const prefix = 'approve_' + variant
    assert.deepEqual(getAssessmentResults(bundle, {}), [])
    const answers = { [prefix + '04']: 6, [prefix + '05']: 2, [prefix + '01']: 0 }
    const scores = getAssessmentResults(bundle, answers)
    assert.deepEqual(scores?.map(({ outcome, score }) => [outcome.dimension, score.value]), [['assertive', 4], ['aggressive', 0]])
  }
})

test('MHI-5 uses the validated reverse keys and RAND recodes mixed-range items before averaging', () => {
  const mhi = bundleFor('mhi5')
  assert.equal(getAssessmentResults(mhi, answersFor('mhi', [6, 6, 1, 6, 1]))?.[0]?.score.value, 100)
  assert.equal(getAssessmentResults(mhi, answersFor('mhi', [1, 1, 6, 1, 6]))?.[0]?.score.value, 0)

  const survey = bundleFor('mos-sf-36')
  const answers = Object.fromEntries(getPresentation(survey, {}).questions.map(item => [item.id, getOptions(survey, item)[0]!.value]))
  // RAND example: item 20 response 2 gives 75 and item 32 response 4 also gives 75.
  const results = getAssessmentResults(survey, { ...answers, sf36_q6: 75, sf36_q10: 75, sf36_q7: 20, sf36_q8: 75 })
  assert.equal(results?.length, 8)
  assert.equal(results?.find(result => result.outcome.dimension === 'sf')?.score.value, 75)
  assert.equal(results?.find(result => result.outcome.dimension === 'pain')?.score.value, 47.5)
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

test('canonical DAI-10 preserves the source score without publishing the duplicate', () => {
  assert.equal(registrations.adai10, undefined)
  assert.equal(additionalVersions.adai10, undefined)
  const chineseVersion = additionalVersions.dai10?.find(version => version.assessmentLocale === 'zh-cn')
  assert.ok(chineseVersion)
  const canonical = parseOsd(readFileSync(new URL(chineseVersion.assessmentFile, directory), 'utf8'))
  const legacy = parseOsd(readFileSync(new URL('archive/adai10.zh-cn.osd', directory), 'utf8'))
  const canonicalQuestions = getPresentation(canonical, {}).questions
  const legacyQuestions = getPresentation(legacy, {}).questions
  assert.equal(canonicalQuestions.length, 10)
  assert.equal(legacyQuestions.length, 10)
  const metadata = canonical['x-psychoscale']
  assert.equal(metadata.translationStatus, 'unvalidated')
  assert.equal(metadata.outcome.showBands, false)
  assert.deepEqual(metadata.outcome.interpretations, {})
  assert.equal(metadata.outcome.minimum, -10)
  assert.equal(metadata.outcome.maximum, 10)
  assert.deepEqual(
    canonicalQuestions.map(item => translate(canonical, item.text_key)),
    legacyQuestions.map(item => translate(legacy, item.text_key)),
  )
  const scoresByResponse = new Set<number>()
  for (let bits = 0; bits < 2 ** 10; bits++) {
    const form = (bundle: typeof canonical, questions: typeof canonicalQuestions): Answers => Object.fromEntries(
      questions.map((item, i) => [item.id, getOptions(bundle, item).find(option => option.label === ((bits >> i) & 1 ? '是' : '否'))!.value]),
    )
    const score = getAssessmentResults(canonical, form(canonical, canonicalQuestions))?.[0]?.score.value
    const oldScore = getAssessmentResults(legacy, form(legacy, legacyQuestions))?.[0]?.score.value
    assert.notEqual(score, undefined)
    assert.notEqual(oldScore, undefined)
    assert.equal(score, 2 * oldScore! - 10)
    if (bits === 0) assert.equal(score, -2)
    if (bits === 1023) assert.equal(score, 2)
    scoresByResponse.add(score!)
  }
  assert.deepEqual([...scoresByResponse].sort((a, b) => a - b), [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10])
})

test('ADAK-22 is reference-only until the source form and key are verified', () => {
  assert.equal(registrations.adak22, undefined)
  assert.equal(additionalVersions.adak22, undefined)
  assert.ok(catalog.some(record => record.id === 'adak22'))
})

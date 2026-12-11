export type Answer = string | number | boolean
export type Answers = Record<string, Answer>

type Operator = 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'in' | 'not_in' | 'is_answered' | 'is_not_answered'

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { item?: string; parameter?: string; operator: Operator; value?: Answer | Answer[] }

interface ResponseScale {
  points: number
  min: number
  max?: number
  labels: (string | null)[]
  question_head?: string
  order?: 'ascending' | 'descending'
}

interface Item {
  id: string
  type: 'likert' | 'multi' | 'number' | 'short' | 'long' | 'inst' | 'section'
  text_key?: string
  required?: boolean
  title_key?: string
  question_head?: string
  visible_when?: Condition
  response_scale?: string
  options?: { text_key: string; value: Answer }[]
  min?: number
  max?: number
  step?: number
  likert_reverse?: boolean
  revisable?: boolean
  label?: string
}

type Threshold = { min: number; max: number; label: string }
type Interpretation = { description: string; nextStep: string }

export interface Outcome {
  dimension: string
  label?: string
  minimum?: number
  maximum: number
  rawMaximum?: number
  method: string
  direction?: string
  interpretations: Record<string, Interpretation>
  defaultInterpretation?: Interpretation
  showBands?: boolean
  parentDimension?: string
  scoreEmptyAsZero?: boolean
  omitIfUnanswered?: boolean
}

interface Rule {
  method: 'sum_coded' | 'mean_coded'
  items: string[] | Record<string, -1 | 0 | 1>
  transform?: { op: 'multiply' | 'add' | 'subtract' | 'divide'; value: number }[]
  norms?: { thresholds: Threshold[] } | null
}

export interface OsdBundle {
  osd_version: string
  definition: {
    scale_info: { name: string; code: string; citation: string; license: string; version: string; url: string }
    likert_options: ResponseScale | null
    response_scales?: Record<string, ResponseScale>
    dimensions: { id: string; name: string }[]
    items: Item[]
    scoring: Record<string, Rule>
    parameters?: Record<string, { default: Answer }>
  }
  translations: Record<string, Record<string, string>>
  'x-psychoscale': {
    scaleId: string
    versionId: string
    locale: string
    translationStatus?: 'unvalidated'
    edition: string
    rights: string
    allowRedistribution?: boolean
    sources: { label: string; url: string }[]
    outcome: Outcome
    additionalOutcomes?: Outcome[]
    supportItem?: string
  }
}

const comparisons = new Set([
  'equals', 'not_equals', 'greater_than', 'less_than', 'in', 'not_in', 'is_answered', 'is_not_answered'
])

function validateCondition(condition: Condition, seen: Set<string>, parameters: Record<string, unknown>) {
  if ('all' in condition || 'any' in condition) {
    const conditions = 'all' in condition ? condition.all : condition.any
    if (!conditions.length) throw new Error('条件组不能为空')
    for (const child of conditions) validateCondition(child, seen, parameters)
    return
  }

  const knownSource = condition.item
    ? !condition.parameter && seen.has(condition.item)
    : condition.parameter && Object.hasOwn(parameters, condition.parameter)
  if (!knownSource || !comparisons.has(condition.operator)) throw new Error('无法执行跳题条件')
}

function responseScale(definition: OsdBundle['definition'], item: Item) {
  const scale = item.response_scale
    ? definition.response_scales?.[item.response_scale]
    : definition.likert_options ?? definition.response_scales?.default
  return scale && { ...scale, max: scale.max ?? scale.min + scale.points - 1 }
}

export function parseOsd(raw: string): OsdBundle {
  const bundle = JSON.parse(raw) as OsdBundle
  const { definition, translations, 'x-psychoscale': meta } = bundle
  if (bundle.osd_version !== '1.0' || !meta?.versionId || !translations?.[meta.locale] || !definition?.items) {
    throw new Error('缺少受支持的 OSD 版本、译本或施测定义')
  }
  const unsupportedDefinition = ['variants', 'computed_variables', 'shuffle_questions', 'shuffle_sections', 'consent']
  if (unsupportedDefinition.some(key => Object.hasOwn(definition, key))) {
    throw new Error('此施测定义包含当前版本尚未支持的流程规则')
  }

  const labels = translations[meta.locale]!
  const seen = new Set<string>()
  for (const item of definition.items) {
    if (!item.id || seen.has(item.id)) throw new Error('题目 ID 重复或缺失')
    if (!['likert', 'multi', 'number', 'short', 'long', 'inst', 'section'].includes(item.type)) {
      throw new Error('尚未支持题型 ' + item.type)
    }
    const unsupportedItem = ['variant_when', 'validation', 'randomize', 'randomize_options', 'option_set', 'likert_labels', 'likert_points']
    if (unsupportedItem.some(key => Object.hasOwn(item, key)) || item.revisable === false) {
      throw new Error('此题包含当前版本尚未支持的规则：' + item.id)
    }
    if (item.visible_when) validateCondition(item.visible_when, seen, definition.parameters ?? {})
    for (const key of [item.text_key, item.title_key, item.question_head]) {
      if (key && !labels[key]) throw new Error('缺少译文：' + key)
    }
    if (item.type !== 'section' && !item.text_key) throw new Error('缺少题目文本：' + item.id)
    if (item.type === 'likert') {
      const scale = responseScale(definition, item)
      if (!scale || !Number.isInteger(scale.points) || scale.points < 2 ||
        scale.max - scale.min + 1 !== scale.points || scale.labels.length !== scale.points ||
          scale.labels.some(key => key !== null && !labels[key]) || (scale.question_head && !labels[scale.question_head])) {
        throw new Error('选项或译文不完整：' + item.id)
      }
    }
    if (item.type === 'multi' && (!item.options?.length || item.options.some(option => !labels[option.text_key]))) {
      throw new Error('选项或译文不完整：' + item.id)
    }
    seen.add(item.id)
  }

  const scored = new Map(definition.items.map(item => [item.id, item]))
  const outcomes = [meta.outcome, ...(meta.additionalOutcomes ?? [])]
  const primaryDimensions = new Set(outcomes.filter(outcome => !outcome.parentDimension).map(outcome => outcome.dimension))
  if (outcomes.some(outcome => {
    const rule = definition.scoring[outcome.dimension]
    return !rule || (outcome.scoreEmptyAsZero && rule.method !== 'sum_coded') ||
      (outcome.omitIfUnanswered && rule.method !== 'mean_coded') ||
      (outcome.parentDimension && !primaryDimensions.has(outcome.parentDimension))
  })) {
    throw new Error('结果页引用的计分维度不存在')
  }
  for (const rule of Object.values(definition.scoring)) {
    if (!['sum_coded', 'mean_coded'].includes(rule.method) || !rule.items ||
        ['scores', 'value_map', 'item_coding', 'variants'].some(key => Object.hasOwn(rule, key))) {
      throw new Error('此量表包含当前版本尚未支持的计分方法')
    }
    if (rule.transform?.some(step =>
      !['multiply', 'add', 'subtract', 'divide'].includes(step.op) ||
      !Number.isFinite(step.value) || (step.op === 'divide' && step.value === 0))) {
      throw new Error('无法执行分数转换')
    }
    const items = Array.isArray(rule.items) ? rule.items.map(id => [id, 1] as const) : Object.entries(rule.items)
    for (const [id, coding] of items) {
      const item = scored.get(id)
      if (!item || !['likert', 'multi', 'number'].includes(item.type) ||
          ![-1, 0, 1].includes(coding) || (coding === -1 && item.type !== 'likert')) {
        throw new Error('无法计分的题目：' + id)
      }
    }
  }
  return bundle
}

export function translate(bundle: OsdBundle, key?: string): string {
  return key ? bundle.translations[bundle['x-psychoscale'].locale]![key] ?? '' : ''
}

export function getQuestionHead(bundle: OsdBundle, item: Item) {
  return translate(bundle, item.question_head ?? (item.type === 'likert' ? responseScale(bundle.definition, item)?.question_head : undefined))
}

export function getOptions(bundle: OsdBundle, item: Item) {
  if (item.type === 'multi') {
    return item.options!.map(option => ({ label: translate(bundle, option.text_key), value: option.value }))
  }
  if (item.type !== 'likert') return []

  const scale = responseScale(bundle.definition, item)!
  const options = scale.labels.map((key, offset) => ({
    label: key === null ? String(scale.min + offset) : translate(bundle, key),
    value: scale.min + offset
  }))
  if (item.likert_reverse ?? scale.order === 'descending') options.reverse()
  return options
}

function matches(condition: Condition | undefined, answers: Answers, params: Record<string, Answer>): boolean {
  if (!condition) return true
  if ('all' in condition) return condition.all.every(child => matches(child, answers, params))
  if ('any' in condition) return condition.any.some(child => matches(child, answers, params))

  const answer = condition.item ? answers[condition.item] : params[condition.parameter!]
  if (condition.operator === 'is_answered') return answer !== undefined
  if (condition.operator === 'is_not_answered') return answer === undefined
  if (answer === undefined) return false
  switch (condition.operator) {
    case 'equals': return answer === condition.value
    case 'not_equals': return answer !== condition.value
    case 'greater_than': return typeof answer === 'number' && typeof condition.value === 'number' && answer > condition.value
    case 'less_than': return typeof answer === 'number' && typeof condition.value === 'number' && answer < condition.value
    case 'in': return Array.isArray(condition.value) && condition.value.includes(answer)
    case 'not_in': return Array.isArray(condition.value) && !condition.value.includes(answer)
  }
}

export function getPresentation(bundle: OsdBundle, answers: Answers) {
  const visible: Item[] = []
  const activeAnswers: Answers = {}
  const params = Object.fromEntries(Object.entries(bundle.definition.parameters ?? {}).map(([id, spec]) => [id, spec.default]))
  let sectionVisible = true
  for (const item of bundle.definition.items) {
    if (item.type === 'section') sectionVisible = matches(item.visible_when, activeAnswers, params)
    if (!sectionVisible || !matches(item.visible_when, activeAnswers, params)) continue

    visible.push(item)
    const answer = answers[item.id]
    const options = getOptions(bundle, item)
    if (options.some(option => option.value === answer) ||
        (item.type === 'number' && typeof answer === 'number' && Number.isFinite(answer) &&
          answer >= (item.min ?? -Infinity) && answer <= (item.max ?? Infinity)) ||
        (['short', 'long'].includes(item.type) && typeof answer === 'string' && answer.trim().length > 0)) {
      activeAnswers[item.id] = answer!
    }
  }
  const questions = visible.filter(item => item.type !== 'section' && item.type !== 'inst')
  return { visible, questions, activeAnswers, missing: questions.filter(item =>
    item.required !== false && !Object.hasOwn(activeAnswers, item.id)) }
}

function scoreOutcome(bundle: OsdBundle, activeAnswers: Answers, outcome: Outcome) {
  const rule = bundle.definition.scoring[outcome.dimension]!
  const included = Array.isArray(rule.items) ? rule.items.map(id => [id, 1] as const) : Object.entries(rule.items)
  const scores: number[] = []
  for (const [id, direction] of included) {
    if (direction === 0 || !Object.hasOwn(activeAnswers, id)) continue
    const value = activeAnswers[id]
    if (typeof value !== 'number') return null
    if (direction === -1) {
      const scale = responseScale(bundle.definition, bundle.definition.items.find(item => item.id === id)!)!
      scores.push(scale.min + scale.max - value)
    } else {
      scores.push(value)
    }
  }
  if (!scores.length && !outcome.scoreEmptyAsZero) return null

  const sum = scores.reduce((total, value) => total + value, 0)
  const raw = rule.method === 'mean_coded' ? sum / scores.length : sum
  const value = (rule.transform ?? []).reduce((score, step) => {
    if (step.op === 'multiply') return score * step.value
    if (step.op === 'divide') return score / step.value
    if (step.op === 'subtract') return score - step.value
    return score + step.value
  }, raw)
  const band = outcome.showBands === false ? undefined : rule.norms?.thresholds?.find(range => value >= range.min && value <= range.max)
  const interpretation = (band ? outcome.interpretations[band.label] : undefined) ?? outcome.defaultInterpretation

  return { raw, value, band: band?.label, interpretation }
}

export function getAssessmentResults(bundle: OsdBundle, answers: Answers) {
  const { missing, activeAnswers } = getPresentation(bundle, answers)
  if (missing.length) return null

  const { outcome, additionalOutcomes = [] } = bundle['x-psychoscale']
  const results = []
  for (const entry of [outcome, ...additionalOutcomes]) {
    const score = scoreOutcome(bundle, activeAnswers, entry)
    if (!score && entry.omitIfUnanswered) continue
    if (!score) return null
    results.push({ outcome: entry, score })
  }
  return results
}

export function getResult(bundle: OsdBundle, answers: Answers) {
  return getAssessmentResults(bundle, answers)?.[0]?.score ?? null
}

export function exportOsd(bundle: OsdBundle) {
  const { 'x-psychoscale': metadata, ...standard } = bundle
  // The per-language attribution remains in the standard definition.
  void metadata
  return JSON.stringify(standard, null, 2) + '\n'
}

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { getAssessmentResults, getOptions, parseOsd } from '../apps/web/app/lib/osd.ts'
import { reviewedEditions } from './openscales-editions.mjs'

const dataDir = new URL('../data/scales/', import.meta.url)
const outputDir = new URL('openscales/', dataDir)
const recordsPath = new URL('openscales-assessments.json', dataDir)
const phqManual = 'https://www.hss.gov.nt.ca/professionals/sites/professionals/files/resources/instruction-manual-phq-scoring.pdf'
const assessmentHolds = JSON.parse(readFileSync(new URL('assessment-holds.json', dataDir), 'utf8'))
const held = new Map([
  ...Object.entries(assessmentHolds).map(([id, hold]) => [id, hold.reason]),
  ...['dass21', 'dass42', 'dassy'].map(id => [id, 'DASS 官方 FAQ 第 9、21 条限制公众网站施测及提供分数']),
  ['swls', '现行作者页面的许可限非商业研究用途，需核对公开自评与再分发'],
  ['wemwbs', 'Warwick 要求按使用场景获得许可'],
  ['pedsql-23', 'PedsQL 官方授权与上游公版标签不一致'],
  ['scssf', '短版独立许可及分量表反馈需核对'],
  ['core10', 'CORE 系列电子施测的原作者条件需核对'],
  ['pcl5', '美国退伍军人事务部说明供合格专业人员和研究人员使用'],
  ['pcptsd5', '美国退伍军人事务部说明供合格专业人员和研究人员使用'],
  ['mhi38', '包含直接询问自杀想法的题项，需核对该题及全量表的施测与反馈'],
  ['ace', '量表权利方要求使用者取得授权协议'],
  ['zaq', '上游标明现有计分键仅供参考，需核对正式版'],
  ...['mos-sf-12', 'mos-sf-20', 'vfq-25', 'phqpanic'].map(id => [id, '需逐项核对正式计分、跳题或不适用选项'])
])
const phqSources = [
  { label: 'PHQ 原版手册与计分', url: phqManual },
  { label: 'PHQ-9 第九项的随访说明', url: 'https://recursos.opas.org.br/en/tools/phq-9' }
]

function text(value) {
  return value.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(?:b|strong|em|i|u)>/gi, '')
    .replace(/(?:&nbsp;|&#160;)/gi, ' ').replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
}

function chooseLocale(translations) {
  const keys = Object.keys(translations)
  return ['zh-cn', 'zh-hans', 'zh', 'zh-tw', 'zh-hant', 'en'].map(tag =>
    keys.find(key => key.toLowerCase() === tag)).find(Boolean)
}

function transform(score, steps = []) {
  for (const { op, value } of steps) {
    switch (op) {
      case 'multiply': score *= value; break
      case 'divide': score /= value; break
      case 'add': score += value; break
      case 'subtract': score -= value; break
      default: throw new Error('不支持的分数转换：' + op)
    }
  }
  if (!Number.isFinite(score)) throw new Error('分数量程异常')
  return score
}

function fixDefaultForm(id, definition) {
  const defaults = new Map(Object.entries(definition.parameters ?? {}).map(([key, spec]) => [key, spec.default]))
  if ([true, 1].includes(defaults.get('show_header'))) defaults.delete('show_header')
  if ([false, 0].includes(defaults.get('shuffle_questions'))) defaults.delete('shuffle_questions')
  if (['erq', 'ffmq'].includes(id) && [false, 0].includes(defaults.get('use_short_form'))) {
    for (const item of definition.items) {
      const condition = item.visible_when
      if (condition?.parameter === 'use_short_form' && condition.operator === 'equals' && String(condition.value) === '0') {
        delete item.visible_when
      }
    }
    defaults.delete('use_short_form')
  }
  if (id === 'bps') {
    for (const key of ['show_bedtime', 'show_while_in_bed']) {
      const section = definition.items.find(item => item.type === 'section' && item.visible_when === key)
      if (section && [true, 1].includes(defaults.get(key))) {
        delete section.visible_when
        defaults.delete(key)
      }
    }
  }
  if (defaults.size) throw new Error('包含需要单独适配的参数或作答设置')
  delete definition.parameters
}

function prepare(record, source) {
  const { definition } = source
  const reviewed = reviewedEditions[record.id]
  const info = definition.scale_info
  if (info.code.toLowerCase() !== record.code.toLowerCase() || !info.version || !info.citation) {
    throw new Error('来源标识、版本或引用不完整')
  }
  const phq = record.id === 'phq9'
  if (!phq && !reviewed?.rights && (!/^(public domain|cc0(?: 1\.0)?|cc by(?: 2\.0| 3\.0(?: au)?| 4\.0)?|cc by-sa 4\.0)$/i.test(info.license ?? '') ||
      /(?:believed|available for research use|non.commercial|cc by.nc|all rights reserved)/i.test(info.license_explanation ?? ''))) {
    throw new Error('公开施测与再分发许可需要单独核对')
  }

  const locale = chooseLocale(source.translations)
  if (!locale) throw new Error('缺少适合本站显示的完整语言版本')
  if (reviewed && locale !== 'en') throw new Error('该题本的调整按已核对的英文版定义')
  const changes = reviewed?.adapt(definition, source.translations)
  if (reviewed?.license) info.license = reviewed.license
  if (reviewed?.licenseUrl) info.license_url = reviewed.licenseUrl
  if (phq) {
    const final = definition.items.find(item => item.id === 'phq9')
    if (locale.toLowerCase() !== 'zh-cn' || final?.visible_when?.parameter !== 'include_q9' || definition.parameters?.include_q9?.default !== true) {
      throw new Error('PHQ-9 的第九项或简体译本发生变化')
    }
    delete final.visible_when
    delete definition.parameters.include_q9
  }
  fixDefaultForm(record.id, definition)
  if (definition.computed || definition.variants || definition.default_required === false) {
    throw new Error('包含需要单独适配的派生分或变体')
  }
  const translations = Object.fromEntries(Object.entries(source.translations[locale]).map(([key, value]) => [key, typeof value === 'string' ? text(value) : value]))
  const itemKeys = new Set(['id', 'type', 'dimension', 'text_key', 'title_key', 'question_head', 'response_scale', 'options', 'visible_when', 'required'])
  const visibleKeys = new Set()
  for (const item of definition.items) {
    const responseScale = item.response_scale ? definition.response_scales?.[item.response_scale] : definition.likert_options
    if (item.likert_points === responseScale?.points) delete item.likert_points
    delete item.random_group
    if (!['inst', 'section', 'likert', 'multi'].includes(item.type) ||
        (item.visible_when && !reviewed?.hasSkipLogic) ||
        (item.required === false && !reviewed?.allOptional && !reviewed?.optional?.includes(item.id)) ||
        Object.keys(item).some(key => !itemKeys.has(key))) {
      throw new Error('存在尚需适配的题型或作答规则：' + item.id)
    }
    for (const key of [item.text_key, item.title_key, item.question_head]) if (key) visibleKeys.add(key)
    if (item.type === 'multi') {
      if (!item.options?.length || item.options.some(option => !Number.isFinite(option.value)) ||
          new Set(item.options.map(option => option.value)).size !== item.options.length) {
        throw new Error('选项值缺失、重复或无法计分：' + item.id)
      }
      for (const option of item.options) visibleKeys.add(option.text_key)
    }
  }
  for (const scale of [definition.likert_options, ...Object.values(definition.response_scales ?? {})]) {
    if (!scale) continue
    if (!Number.isInteger(scale.min) || scale.response_footer) throw new Error('存在尚需适配的答题范围或尾注')
    if (record.id === 'erq') scale.labels = scale.labels.map(key => translations[key] === '' ? null : key)
    if (scale.question_head) visibleKeys.add(scale.question_head)
    for (const key of scale.labels) if (key !== null) visibleKeys.add(key)
  }
  for (const key of visibleKeys) {
    if (typeof translations[key] !== 'string' || !translations[key].trim() || /<[a-z/]|\$\{|\{\{/i.test(translations[key])) {
      throw new Error('作答文本缺失或包含未适配的标记：' + key)
    }
  }

  const versionId = `${record.versionId}-${info.version}-${locale.toLowerCase()}`
  const assessmentFile = `openscales/${record.id}.osd`
  const outcomes = Object.entries(definition.scoring).map(([dimension, rule]) => ({
    dimension, label: phq ? '总分' : definition.dimensions?.find(row => row.id === dimension)?.name ?? rule.name ?? dimension,
    maximum: 1, method: rule.method === 'mean_coded' ? '按原规则编码后取平均。' : '按原规则编码后相加。',
    showBands: false, interpretations: {},
    ...(reviewed?.scoreEmptyAsZero && { scoreEmptyAsZero: true }),
    ...(reviewed?.omitIfUnanswered && { omitIfUnanswered: true })
  }))
  if (!outcomes.length) throw new Error('来源未定义分数')

  const meta = {
    scaleId: record.id, versionId, locale,
    edition: phq ? 'OpenScales 大陆简体中文版 · PHQ-9 九项版' : `OpenScales 版 ${info.version}`,
    rights: reviewed?.rights ?? (phq ? 'PHQ 手册允许复制、翻译、展示和分发。中文题项及 OSD 编码来自 OpenScales。'
      : `题项许可为 ${info.license}。${changes ? '以 OpenScales 题本为基础' : '沿用 OpenScales 的题项及计分编码'}，保留作者与来源署名。`),
    allowRedistribution: true,
    sources: [...new Map([...record.sources, ...(phq ? phqSources : []), ...(reviewed?.sources ?? []),
      ...(/^https:\/\//i.test(info.license_url ?? '') ? [{ label: '量表许可出处', url: info.license_url }] : [])
    ].map(entry => [entry.url, entry])).values()],
    outcome: outcomes[0], additionalOutcomes: outcomes.slice(1),
    ...(phq && { supportItem: 'phq9' })
  }
  definition.implementation = { ...definition.implementation,
    notes: [definition.implementation?.notes, 'PsychoScale publishes the fixed default form, selects one supplied translation, and renders basic formatting as text.',
      phq && 'PsychoScale administers the fixed nine-item PHQ-9.', changes].filter(Boolean).join(' ')
  }
  const bundle = parseOsd(JSON.stringify({ ...source, translations: { [locale]: translations }, 'x-psychoscale': meta }))
  const questions = bundle.definition.items.filter(item => !['inst', 'section'].includes(item.type))
  const confirmedCount = reviewed?.itemCount ?? (record.id === 'bps' ? 15 : record.itemCount)
  const questionCount = reviewed?.questionCount ?? confirmedCount
  if (questions.length !== questionCount) throw new Error(`实际作答字段数 ${questions.length} 与核对值 ${questionCount} 不一致`)
  const options = new Map(questions.map(item => [item.id, getOptions(bundle, item).map(option => option.value)]))
  const base = Object.fromEntries(questions.map(item => [item.id, options.get(item.id)[0]]))
  const scoredIds = new Set()
  const publishedOutcomes = [bundle['x-psychoscale'].outcome, ...bundle['x-psychoscale'].additionalOutcomes]
  for (const [i, outcome] of publishedOutcomes.entries()) {
    const rule = definition.scoring[outcome.dimension]
    if (!['sum_coded', 'mean_coded'].includes(rule.method) ||
        Object.keys(rule).some(key => !['name', 'description', 'method', 'items', 'norms', 'transform'].includes(key))) {
      throw new Error('尚需适配计分规则：' + outcome.dimension)
    }
    const items = (Array.isArray(rule.items) ? rule.items.map(id => [id, 1]) : Object.entries(rule.items)).filter(([, code]) => code !== 0)
    if (!items.length || new Set(items.map(([id]) => id)).size !== items.length) throw new Error('计分项为空或重复')
    const minCase = { ...base }
    const maxCase = { ...base }
    let minRaw = 0
    let maxRaw = 0
    let reversals = 0
    for (const [id, code] of items) {
      const values = options.get(id)
      if (!values?.length) throw new Error('缺少计分题：' + id)
      scoredIds.add(id)
      const lower = Math.min(...values)
      const upper = Math.max(...values)
      minRaw += lower
      maxRaw += upper
      minCase[id] = code === -1 ? upper : lower
      maxCase[id] = code === -1 ? lower : upper
      if (code === -1) reversals++
    }
    if (rule.method === 'mean_coded') { minRaw /= items.length; maxRaw /= items.length }
    const rangeCases = reviewed?.rangeCases?.[outcome.dimension]
    const range = rangeCases?.map(({ score }) => score) ?? [transform(minRaw, rule.transform), transform(maxRaw, rule.transform)]
    outcome.minimum = Math.min(...range)
    outcome.maximum = Math.max(...range)
    const actual = (rangeCases ?? [minCase, maxCase]).map(answers => getAssessmentResults(bundle, answers)?.[i]?.score.value)
    if (outcome.maximum <= outcome.minimum || actual.some((score, k) => Math.abs((score ?? Infinity) - range[k]) > 1e-9)) {
      throw new Error('实际计分与预期量程不同：' + outcome.dimension)
    }
    const calculation = rule.method === 'mean_coded' ? '取平均' : '相加'
    outcome.method = `取 ${items.length} 题${reversals ? `，其中 ${reversals} 题反向计分，随后` : ''}${calculation}${rule.transform?.length ? '，再按原规则换算' : ''}。`
    if (phq) outcome.direction = '分数范围为 0–27。分数越高，表示过去两周报告的抑郁相关症状越频繁。'
  }
  if (questions.some(item => !scoredIds.has(item.id) && !reviewed?.unscored?.includes(item.id))) throw new Error('有作答题未进入已核对的计分规则')
  const registration = { versionId, assessmentFile, assessmentLocale: locale.toLowerCase(),
    ...(confirmedCount !== record.itemCount && { itemCount: confirmedCount }),
    ...(questionCount !== confirmedCount && { assessmentQuestionCount: questionCount }),
    ...(reviewed?.instrumentTitle && { instrumentTitle: reviewed.instrumentTitle }),
    ...(record.id === 'bps' && { itemCount: confirmedCount, population: '青少年' }),
    ...(record.id === 'gds15' && { population: '老年人', recall: '过去一周' }),
    ...(phq && { instrumentTitle: 'PHQ-9 抑郁症状自评', population: '成人', recall: '过去两周' }) }
  return { bundle, registration }
}

const { values } = parseArgs({ options: { from: { type: 'string' }, only: { type: 'string', multiple: true }, apply: { type: 'boolean' } } })
if (!values.from) throw new Error('请使用 --from 指定上游 .osd 或 JSON 文件所在目录')
const records = JSON.parse(readFileSync(new URL('openscales.json', dataDir), 'utf8'))
const selected = values.only ? records.filter(record => values.only.includes(record.id)) : records
const unknown = values.only?.filter(id => !selected.some(record => record.id === id)) ?? []
if (unknown.length) throw new Error('未找到目录 ID：' + unknown.join(', '))
const registrations = JSON.parse(readFileSync(recordsPath, 'utf8'))
const enabled = []
const skipped = []
const staged = []
for (const record of selected) {
  try {
    if (held.has(record.id)) throw new Error(held.get(record.id))
    const path = join(values.from, `${record.id}.json`)
    const input = existsSync(path) ? path : join(values.from, `${record.id}.osd`)
    const { bundle, registration } = prepare(record, JSON.parse(readFileSync(input, 'utf8')))
    staged.push([new URL(registration.assessmentFile, dataDir), bundle])
    registrations[record.id] = registration
    enabled.push({ id: record.id, locale: registration.assessmentLocale })
  } catch (error) {
    skipped.push({ id: record.id, reason: error.code === 'ENOENT' ? '上游文件尚未下载' : error.message })
  }
}
if (values.apply && enabled.length) {
  mkdirSync(outputDir, { recursive: true })
  for (const [path, bundle] of staged) writeFileSync(path, JSON.stringify(bundle, null, 2) + '\n')
  writeFileSync(recordsPath, JSON.stringify(registrations, null, 2) + '\n')
}
console.log(JSON.stringify({ enabled, skipped }, null, 2))

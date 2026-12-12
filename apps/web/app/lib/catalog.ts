import records from '../../../../data/scales/catalog.json'
import imported from '../../../../data/scales/openscales.json'
import importedAssessments from '../../../../data/scales/openscales-assessments.json'
import extraVersions from '../../../../data/scales/assessment-versions.json'
import english from '../../../../data/scales/catalog.en.json'
import assessmentHolds from '../../../../data/scales/assessment-holds.json'
import chineseNames from '../../../../data/scales/openscales.zh.json'

export interface Source {
  label: string
  url: string
}

export interface ScaleRecord {
  id: string
  code: string
  versionId: string
  name: string
  assessmentFile?: string
  assessmentLocale?: string
  instrumentTitle?: string
  description?: string
  topic: string
  population?: string
  recall?: string
  itemCount: number
  assessmentQuestionCount?: number
  status: 'available' | 'reference'
  edition?: string
  access?: { label: string; description: string }
  aliases: string[]
  sources: Source[]
  external?: { languages: string[]; version?: string; license?: string }
  evidence?: { title: string; citation: string; description: string; url: string }[]
}

export type AssessmentVersion = {
  assessmentLocale: string
  versionId: string
  assessmentFile: string
  translationStatus?: 'unvalidated'
}

const additionalVersions = extraVersions as Record<string, AssessmentVersion[]>

export function assessmentVersions(scale: ScaleRecord): AssessmentVersion[] {
  if (scale.status !== 'available' || !scale.assessmentFile || !scale.assessmentLocale) return []
  return [{ assessmentLocale: scale.assessmentLocale, versionId: scale.versionId, assessmentFile: scale.assessmentFile },
    ...(additionalVersions[scale.id] ?? [])]
}

export function assessmentPath(scale: ScaleRecord, version?: AssessmentVersion) {
  return '/assess/' + scale.id + '/' + (version && version.versionId !== scale.versionId ? version.assessmentLocale + '/' : '')
}

export function preferredAssessmentPath(scale: ScaleRecord, locale: string) {
  return assessmentPath(scale, orderedAssessmentVersions(scale, locale)[0])
}

export function orderedAssessmentVersions(scale: ScaleRecord, locale: string) {
  const preference = ({ assessmentLocale }: AssessmentVersion) => {
    if (locale === 'zh' && /^zh-(cn|hans)(-|$)/.test(assessmentLocale)) return 2
    return Number(assessmentLocale.split('-')[0] === locale)
  }
  return assessmentVersions(scale).sort((first, second) => preference(second) - preference(first))
}

type EnglishEntry = Partial<Pick<ScaleRecord, 'name' | 'topic' | 'instrumentTitle' | 'description' | 'edition' | 'access' | 'aliases'>> & {
  evidence?: Omit<NonNullable<ScaleRecord['evidence']>[number], 'url'>[]
}
const englishEntries = english as Record<string, EnglishEntry>
const chineseTitles = chineseNames as Record<string, string>
const englishLabels: Record<string, string> = {
  心理健康: 'Mental health', 身体健康: 'Physical health', 幸福感: 'Well-being', 自我与应对: 'Self and coping', 临床心理: 'Clinical psychology',
  社会心理: 'Social psychology', 物质使用: 'Substance use', 情绪: 'Emotion', 人际关系: 'Relationships',
  成人: 'Adults', 青少年: 'Adolescents', 老年人: 'Older adults', 成年家庭照护者: 'Adult family caregivers',
  成年癌症患者及康复者: 'Adults living with or recovering from cancer', '18 岁及以上的癌症患者': 'Adults with cancer (18+)',
  过去两周: 'Past two weeks', '过去 30 天': 'Past 30 days', 过去一个月: 'Past month', 过去一周: 'Past week', '过去 7 天': 'Past 7 days',
  按正式表单说明: 'See the original questionnaire', 一般情况: 'In general'
}

export function localizeScale(scale: ScaleRecord, locale: string): ScaleRecord {
  if (locale !== 'en') {
    const name = chineseTitles[scale.id]
    return name ? { ...scale, name } : scale
  }
  const entry = englishEntries[scale.id]
  return {
    ...scale, ...entry,
    topic: entry?.topic ?? englishLabels[scale.topic] ?? scale.topic,
    population: scale.population && (englishLabels[scale.population] ?? scale.population),
    recall: scale.recall && (englishLabels[scale.recall] ?? scale.recall),
    evidence: scale.evidence?.map((study, index) => ({ ...study, ...entry?.evidence?.[index] }))
  }
}

const curated = records as ScaleRecord[]
const curatedIds = new Set(curated.map(scale => scale.id))
const curatedCodes = new Set(curated.map(scale => normalize(scale.code)))
type ImportedAssessment = Pick<ScaleRecord, 'versionId' | 'assessmentFile' | 'assessmentLocale' | 'instrumentTitle' |
  'population' | 'recall' | 'assessmentQuestionCount'> & { itemCount?: number }
const assessments = importedAssessments as Record<string, ImportedAssessment>
const holds: Record<string, { canonicalId?: string; reason: string; source?: Source }> = assessmentHolds
const aliasesById = Object.entries(holds).reduce<Record<string, string[]>>((aliases, [legacy, hold]) => {
  if (hold.canonicalId) (aliases[hold.canonicalId] ??= []).push(legacy, chineseTitles[legacy] ?? legacy)
  return aliases
}, {})
const upstream = (imported as ScaleRecord[]).filter(scale =>
  !curatedIds.has(scale.id) && !curatedCodes.has(normalize(scale.code)) && !holds[scale.id]?.canonicalId
).map((scale): ScaleRecord => {
  if (aliasesById[scale.id]) scale = { ...scale, aliases: [...scale.aliases, ...aliasesById[scale.id]!] }
  const hold = holds[scale.id]
  if (hold) return { ...scale, status: 'reference', access: {
    label: '查看原研究', description: hold.reason
  }, sources: hold.source ? [hold.source, ...scale.sources] : scale.sources }
  const assessment = assessments[scale.id]
  return assessment ? { ...scale, ...assessment, status: 'available' } : scale
})

export const scaleCatalog = [...curated.filter(scale => scale.status === 'available'), ...upstream.filter(scale => /^zh(?:-|$)/.test(scale.assessmentLocale ?? '')),
  ...upstream.filter(scale => scale.status === 'available' && !/^zh(?:-|$)/.test(scale.assessmentLocale ?? '')),
  ...curated.filter(scale => scale.status === 'reference'), ...upstream.filter(scale => scale.status === 'reference')]

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '')
}

export function searchScales(query: string) {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  if (!terms.length) return scaleCatalog

  return scaleCatalog.map(scale => {
    const localized = localizeScale(scale, 'en')
    const titles = [scale.id, scale.code, scale.name, localized.name, chineseTitles[scale.id] ?? ''].map(normalize)
    const aliases = [...scale.aliases, ...localized.aliases].map(normalize)
    const detail = normalize([scale.topic, scale.description, scale.population, localized.topic, localized.description, localized.population].filter(Boolean).join(' '))
    const scores = terms.map(term => {
      if (titles.includes(term)) return 9
      if (titles.some(title => title.includes(term))) return 6
      if (aliases.includes(term)) return 5
      if (aliases.some(alias => alias.includes(term) || (alias.length >= 2 && term.includes(alias)))) return 3
      return detail.includes(term) ? 1 : 0
    })
    return {
      scale,
      score: scores.every(score => score > 0) ? scores.reduce<number>((total, score) => total + score, 0) : 0
    }
  }).filter(entry => entry.score > 0)
    .sort((first, second) => second.score - first.score)
    .map(entry => entry.scale)
}

export function searchLocation(query: string, status = 'all', page = 1) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (status !== 'all') params.set('status', status)
  if (page > 1) params.set('page', String(page))
  return { path: '/search/', hash: params.size ? '#' + params.toString() : '' }
}

const languageNames = {
  zh: new Intl.DisplayNames('zh-CN', { type: 'language', languageDisplay: 'standard', fallback: 'code' }),
  en: new Intl.DisplayNames('en', { type: 'language', languageDisplay: 'standard', fallback: 'code' })
}

export function languageLabel(tag: string, locale = 'zh') {
  const english = locale === 'en'
  if (tag === 'zh-cn' || tag === 'zh-hans') return english ? 'Simplified Chinese' : '简体中文'
  if (tag === 'zh-tw' || tag === 'zh-hant') return english ? 'Traditional Chinese' : '繁体中文'
  if (tag === 'zh') return english ? 'Chinese (script unspecified)' : '中文（未区分简繁）'
  return languageNames[english ? 'en' : 'zh'].of(tag) ?? tag
}

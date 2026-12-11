import records from '../../../../data/scales/catalog.json'
import imported from '../../../../data/scales/openscales.json'
import importedAssessments from '../../../../data/scales/openscales-assessments.json'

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
  status: 'available' | 'reference'
  edition?: string
  access?: { label: string; description: string }
  aliases: string[]
  sources: Source[]
  external?: { languages: string[]; version?: string; license?: string }
  evidence?: { title: string; citation: string; description: string; url: string }[]
}

const curated = records as ScaleRecord[]
const curatedIds = new Set(curated.map(scale => scale.id))
const curatedCodes = new Set(curated.map(scale => normalize(scale.code)))
type ImportedAssessment = Pick<ScaleRecord, 'versionId' | 'assessmentFile' | 'assessmentLocale' | 'instrumentTitle' | 'population' | 'recall'> & { itemCount?: number }
const assessments = importedAssessments as Record<string, ImportedAssessment>
const upstream = (imported as ScaleRecord[]).filter(scale =>
  !curatedIds.has(scale.id) && !curatedCodes.has(normalize(scale.code))
).map((scale): ScaleRecord => {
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
    const titles = [scale.id, scale.code, scale.name].map(normalize)
    const aliases = scale.aliases.map(normalize)
    const detail = normalize([scale.topic, scale.description, scale.population].filter(Boolean).join(' '))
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

const languageNames = new Intl.DisplayNames('zh-CN', { type: 'language', languageDisplay: 'standard', fallback: 'code' })

export function languageLabel(tag: string) {
  if (tag === 'zh-cn' || tag === 'zh-hans') return '简体中文'
  if (tag === 'zh-tw' || tag === 'zh-hant') return '繁体中文'
  if (tag === 'zh') return '中文（未区分简繁）'
  return languageNames.of(tag) ?? tag
}

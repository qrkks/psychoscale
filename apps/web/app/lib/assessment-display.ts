import english from './assessment-en.json'
import type { OsdBundle } from './osd'

type Interpretation = { description: string; nextStep: string }
type BandCopy = { label?: string; interpretation?: Interpretation }
type EnglishDisplay = { edition: string; direction?: string; bands?: (Interpretation & { label: string })[]; defaultInterpretation?: Interpretation }

export const englishAssessments = english as Record<string, EnglishDisplay>

const chineseBands: Record<string, string[]> = {
  'who-5': ['近期幸福感偏低', '达到量表参考分界'],
  'gad-7': ['焦虑症状较少', '轻度焦虑症状', '中度焦虑症状', '重度焦虑症状']
}

export function bandCopy(bundle: OsdBundle, dimension: string, band?: string, locale = 'zh'): BandCopy {
  const thresholds = bundle.definition.scoring[dimension]?.norms?.thresholds ?? []
  const index = thresholds.findIndex(entry => entry.label === band)
  const scaleId = bundle['x-psychoscale'].scaleId
  if (locale === 'zh') return { label: chineseBands[scaleId]?.[index] ?? band }
  const copy = englishAssessments[scaleId]?.bands?.[index]
  return { label: copy?.label ?? band, interpretation: copy }
}

export function sourceLabel(label: string, url: string, locale: string) {
  if (locale !== 'en' || !/\p{Script=Han}/u.test(label)) return label
  const host = new URL(url).hostname.replace(/^www\./, '')
  if (host === 'openscales.net') return 'OpenScales record'
  if (host === 'doi.org' || host === 'pubmed.ncbi.nlm.nih.gov') return 'Publication · ' + host
  return host
}

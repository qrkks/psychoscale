import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const manifestUrl = 'https://openscales.net/manifest.json'
const curatedFile = new URL('../data/scales/catalog.json', import.meta.url)
const importedFile = new URL('../data/scales/openscales.json', import.meta.url)
const domains = new Map([
  ['Mental Health', '心理健康'], ['Health', '身体健康'], ['Well-being', '幸福感'],
  ['Self & Coping', '自我与应对'], ['Clinical', '临床心理'], ['Social', '社会心理'],
  ['Substance Use', '物质使用'], ['Emotion', '情绪'], ['Relationships', '人际关系']
])

const searchTerms = [
  [/sleep|bedtime/i, ['睡眠', '睡眠质量']],
  [/bedtime procrastination/i, ['睡前拖延']],
  [/depression|depressive/i, ['抑郁', '抑郁症状']],
  [/anxiety|worry|fear of negative evaluation/i, ['焦虑', '焦虑症状']],
  [/stress/i, ['压力', '压力感受']],
  [/coping/i, ['心理应对', '应对压力']],
  [/emotion.*(dysregulation|regulation|strategies)/i, ['情绪调节']],
  [/social support|support seeking|need for support/i, ['社会支持']],
  [/loneliness/i, ['孤独感']],
  [/mindfulness/i, ['正念']],
  [/self-esteem/i, ['自尊', '自尊量表']],
  [/self-compassion/i, ['自我关怀', '自我同情']],
  [/satisfaction with life/i, ['生活满意度', '生活满意度量表']],
  [/well.being|vitality/i, ['心理幸福感', '幸福感']],
  [/quality of life/i, ['生活质量', '生命质量']],
  [/post.traumatic|PTSD/i, ['创伤后应激', '创伤后应激障碍']],
  [/autis|RAADS/i, ['孤独症', '自闭症']],
  [/alcohol|^CAGE Questionnaire/i, ['饮酒', '酒精使用']],
  [/epilepsy/i, ['癫痫']],
  [/kidney disease/i, ['肾病']],
  [/diabetes/i, ['糖尿病']],
  [/asthma/i, ['哮喘']],
  [/hearing loss/i, ['听力损失']],
  [/panic disorder/i, ['惊恐障碍']],
  [/procrastination/i, ['拖延']],
  [/somatic|health questionnaire-15/i, ['躯体症状']],
  [/PHQ-?9|health questionnaire-9/i, ['患者健康问卷', '抑郁症状']],
  [/attachment/i, ['依恋']],
  [/impostor phenomenon/i, ['冒名顶替感']],
  [/stigma/i, ['污名']],
  [/grief|bereavement/i, ['哀伤']],
  [/eating disorder|compulsive exercise/i, ['进食障碍']],
  [/pain/i, ['疼痛']],
  [/physical activity/i, ['体力活动']],
  [/interoceptive/i, ['内感受']],
  [/anhedonia/i, ['快感缺失']],
  [/agoraphobic/i, ['广场恐惧']],
  [/hoarding/i, ['囤积']],
  [/misophonia/i, ['厌声']],
  [/antidepressant/i, ['抗抑郁药']]
]

const normalizeCode = code => code.toLowerCase().replace(/[^a-z0-9]/g, '')
const newId = code => code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function makeRecord(entry) {
  const languages = [...new Set(entry.languages.map(tag => tag.toLowerCase()))].sort()
  const aliases = [...new Set(searchTerms.flatMap(([pattern, terms]) => pattern.test(entry.name) ? terms : []))]
  if (/^DASS(?:21|42|Y)$/i.test(entry.code)) aliases.push('抑郁焦虑压力量表')

  const source = new URL('https://openscales.net/scale.php')
  source.searchParams.set('code', entry.code)
  source.searchParams.set('repo', 'open')
  return {
    id: newId(entry.code),
    code: entry.code,
    versionId: 'openscales-' + newId(entry.code),
    name: entry.name,
    topic: domains.get(entry.domain),
    itemCount: entry.items_count,
    status: 'reference',
    aliases,
    sources: [{ label: 'OpenScales 量表原页', url: source.href }],
    external: {
      languages,
      ...(entry.version?.trim() && { version: entry.version.trim() }),
      ...(entry.license?.trim() && { license: entry.license.trim() })
    }
  }
}

function priority(record) {
  const domain = [...domains.values()].indexOf(record.topic)
  const chinese = record.external.languages.some(tag => /^zh(?:-|$)/.test(tag))
  return (chinese ? 20 : 0) + Math.min(record.aliases.length, 3) * 3 - domain
}

function syncRecords(manifest, curated, previous, limit) {
  if (!Array.isArray(manifest) || manifest.length === 0 || !manifest.every(entry =>
    entry && typeof entry.domain === 'string' && typeof entry.code === 'string' &&
    typeof entry.name === 'string' && Number.isSafeInteger(entry.items_count) &&
    Array.isArray(entry.languages) && entry.languages.every(tag => typeof tag === 'string') &&
    (entry.version == null || typeof entry.version === 'string') &&
    (entry.license == null || typeof entry.license === 'string')
  )) throw new Error('OpenScales 清单为空或格式不符')

  const curatedKeys = new Set(curated.flatMap(record => [normalizeCode(record.code), normalizeCode(record.id)]))
  const current = new Map()
  for (const entry of manifest) {
    if (!domains.has(entry.domain) || !entry.name.trim() || entry.items_count < 1) continue
    const key = normalizeCode(entry.code)
    if (!key || curatedKeys.has(key)) continue
    if (current.has(key)) throw new Error('OpenScales 清单中缩写重复：' + entry.code)
    current.set(key, makeRecord(entry))
  }

  const records = []
  const added = []
  const updated = []
  const replacedByCurated = []
  const missingAtSource = []
  for (const record of previous) {
    const key = normalizeCode(record.code)
    if (curatedKeys.has(key) || curatedKeys.has(normalizeCode(record.id))) {
      replacedByCurated.push(record.code)
      continue
    }
    const next = current.get(key)
    current.delete(key)
    if (next) {
      const refreshed = { ...next, id: record.id, versionId: record.versionId }
      const fields = Object.keys(refreshed).filter(field => JSON.stringify(refreshed[field]) !== JSON.stringify(record[field]))
      if (fields.length) updated.push({ code: refreshed.code, fields })
      records.push(refreshed)
    } else {
      missingAtSource.push(record.code)
      records.push(record)
    }
  }

  const candidates = [...current.values()].sort((a, b) => priority(b) - priority(a) || a.id.localeCompare(b.id, 'en'))
  const usedIds = new Set([...curated, ...records].map(record => record.id))
  for (const candidate of candidates) {
    if (records.length >= limit) break
    if (usedIds.has(candidate.id)) throw new Error('目录 ID 冲突：' + candidate.id)
    usedIds.add(candidate.id)
    records.push(candidate)
    added.push(candidate.code)
  }
  return { records, added, updated, replacedByCurated, missingAtSource }
}

try {
  const { values } = parseArgs({ options: {
    from: { type: 'string' }, limit: { type: 'string', default: '100' }, apply: { type: 'boolean' }
  } })
  const limit = Number(values.limit)
  if (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit)) throw new Error('--limit 需要非负整数')
  const raw = values.from ? readFileSync(values.from, 'utf8') : execFileSync('curl', [
    '--fail', '--silent', '--show-error', '--location', '--max-time', '30', '--', manifestUrl
  ], { encoding: 'utf8' })
  const curated = JSON.parse(readFileSync(curatedFile, 'utf8'))
  const before = readFileSync(importedFile, 'utf8')
  const manifest = JSON.parse(raw.replace(/^\uFEFF/, ''))
  const { records, ...report } = syncRecords(manifest, curated, JSON.parse(before), limit)
  const after = JSON.stringify(records, null, 2) + '\n'
  if (values.apply && before.replace(/\r\n/g, '\n') !== after) {
    const staged = new URL(`openscales.${randomUUID()}.tmp`, importedFile)
    try {
      writeFileSync(staged, after, { flag: 'wx' })
      renameSync(staged, importedFile)
    } finally {
      rmSync(staged, { force: true })
    }
  }
  console.log(JSON.stringify({ mode: values.apply ? 'apply' : 'preview', source: values.from ?? manifestUrl,
    upstream: manifest.length, total: records.length, ...report }, null, 2))
} catch (error) {
  console.error('同步失败：' + error.message)
  process.exitCode = 1
}

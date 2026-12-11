import { assessmentVersions, type AssessmentVersion, type ScaleRecord } from './catalog'
import { parseOsd } from './osd'

const assets = import.meta.glob<string>(['../../../../data/scales/*.osd', '../../../../data/scales/openscales/*.osd'], { query: '?raw', import: 'default' })

export async function loadAssessment(scale: ScaleRecord, version: AssessmentVersion | undefined = assessmentVersions(scale)[0]) {
  if (!version) throw new Error('量表缺少施测版本：' + scale.id)
  const read = assets['../../../../data/scales/' + version.assessmentFile]
  if (!read) throw new Error('量表缺少施测文件：' + scale.id)
  const bundle = parseOsd(await read())
  if (bundle['x-psychoscale'].scaleId !== scale.id || bundle['x-psychoscale'].versionId !== version.versionId ||
      bundle['x-psychoscale'].translationStatus !== version.translationStatus ||
      bundle.definition.items.filter(item => !['inst', 'section'].includes(item.type)).length !== (scale.assessmentQuestionCount ?? scale.itemCount)) {
    throw new Error('量表目录与施测文件不一致：' + scale.id)
  }
  return bundle
}

import type { ScaleRecord } from './catalog'
import { parseOsd } from './osd'

const assets = import.meta.glob<string>(['../../../../data/scales/*.osd', '../../../../data/scales/openscales/*.osd'], { query: '?raw', import: 'default' })

export async function loadAssessment(scale: ScaleRecord) {
  const read = assets['../../../../data/scales/' + scale.assessmentFile]
  if (!read) throw new Error('量表缺少施测文件：' + scale.id)
  const bundle = parseOsd(await read())
  if (bundle['x-psychoscale'].scaleId !== scale.id || bundle['x-psychoscale'].versionId !== scale.versionId ||
      bundle.definition.items.filter(item => !['inst', 'section'].includes(item.type)).length !== scale.itemCount) {
    throw new Error('量表目录与施测文件不一致：' + scale.id)
  }
  return bundle
}

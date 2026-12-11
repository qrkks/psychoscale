const randMos = 'https://www.rand.org/health/surveys/mos/'
const rand36Terms = randMos + '36-item-short-form/terms.html'
const rand36Scoring = randMos + '36-item-short-form/scoring.html'
const psqScoring = 'https://www.rand.org/content/dam/rand/www/external/health/surveys_tools/psq/psq3_scoring.pdf'
const phqManual = 'https://www.hss.gov.nt.ca/professionals/sites/professionals/files/resources/instruction-manual-phq-scoring.pdf'

const source = (label, url) => ({ label, url })

function scoreByOptionOrder(item, labels, points) {
  if (labels.length !== points.length) throw new Error('选项数与正式计分键不同：' + item.id)
  const { response_scale, ...question } = item
  return { ...question, type: 'multi', options: labels.map((text_key, index) => ({ text_key, value: points[index] })) }
}

const approve = {
  allOptional: true,
  omitIfUnanswered: true,
  sources: [
    source('AppRoVE 正式题本与 CC BY-SA 4.0 许可', 'https://doi.org/10.23668/psycharchives.22178'),
    source('AppRoVE 验证论文和缺失题计分', 'https://doi.org/10.1016/j.schres.2020.03.003')
  ],
  adapt(definition) {
    if (definition.default_required !== false) throw new Error('AppRoVE 作答规则发生变化')
    delete definition.default_required
    for (const item of definition.items) item.required = false
    definition.implementation.license = 'CC BY-SA 4.0'
    definition.implementation.license_url = 'https://creativecommons.org/licenses/by-sa/4.0/'
    return 'The online form treats a skipped item as not applicable. Subscale means use available answers; an entirely skipped subscale has no score.'
  }
}

export const reviewedEditions = {
  aaqh: {
    sources: [
      source('AAQH 原始论文', 'https://doi.org/10.1016/j.jcbs.2018.08.003'),
      source('作者团队提供的题本与分量表键', 'https://www.utahact.com/measures-we-developed.html')
    ],
    adapt(definition) {
      const info = definition.scale_info
      info.citation = 'Krafft, J., Ong, C. W., Twohig, M. P., & Levin, M. E. (2019). Assessing psychological inflexibility in hoarding: The Acceptance and Action Questionnaire for Hoarding (AAQH). Journal of Contextual Behavioral Science, 12, 234–242. https://doi.org/10.1016/j.jcbs.2018.08.003'
      const { aaqh_saving, aaqh_acquisition, total } = definition.scoring
      if (total.subscales?.join(',') !== 'aaqh_saving,aaqh_acquisition') throw new Error('AAQH 总分构成发生变化')
      definition.scoring.total = { method: 'sum_coded', items: [...aaqh_saving.items, ...aaqh_acquisition.items] }
      return 'Replaced the upstream citation with the validation study. The total is the sum of both subscales.'
    }
  },
  'approve-social': approve,
  'approve-voices': approve,
  audit: {
    itemCount: 10,
    license: 'WHO reproduction terms for non-commercial use',
    licenseUrl: 'https://www.afro.who.int/sites/default/files/2017-06/english_0.pdf',
    sources: [
      source('WHO AUDIT 手册', 'https://www.who.int/publications/i/item/WHO-MSD-MSB-01.6a'),
      source('AUDIT 复制说明', 'https://auditscreen.org/about/faqs')
    ],
    hasSkipLogic: true,
    adapt(definition, translations) {
      const english = translations.en
      const amount = ['1 or 2', '3 or 4', '5 or 6', '7, 8, or 9', '10 or more']
      const frequency = ['Never', 'Less than monthly', 'Monthly', 'Weekly', 'Daily or almost daily']
      const scales = definition.response_scales ??= {}
      for (const [id, labels] of Object.entries({ amount, frequency })) {
        const keys = labels.map((label, index) => {
          const key = `${id}_${index}`
          english[key] = label
          return key
        })
        scales[id] = { points: 5, min: 0, labels: keys }
      }
      for (const item of definition.items.filter(item => /^audit[2-8]$/.test(item.id))) {
        item.response_scale = item.id === 'audit2' ? 'amount' : 'frequency'
        if (/^audit[4-8]$/.test(item.id)) {
          item.visible_when = { any: ['audit2', 'audit3'].map(id => ({ item: id, operator: 'greater_than', value: 0 })) }
        }
      }
      definition.scoring.alcohol_use = { name: 'AUDIT total', method: 'sum_coded', items: definition.scoring.alcohol_use.items }
      return 'Restored the WHO response anchors and skip instructions. The form has ten scored questions.'
    }
  },
  cage: {
    sources: [source('Iowa HHS 许可说明', 'https://hhs.iowa.gov/media/14859/download?inline=#page=20')],
    rights: 'Iowa HHS 将 CAGE 列为公版量表。保留原作者与资料来源。',
    adapt() { return 'Licence verified against Iowa HHS screening resources.' }
  },
  cdisf: {
    itemCount: 12,
    questionCount: 24,
    hasSkipLogic: true,
    unscored: Array.from({ length: 12 }, (_, index) => `cdisf${index + 1}_yn`),
    scoreEmptyAsZero: true,
    sources: [
      source('CDI-SF 论文及正式表单', 'https://doi.org/10.1186/s12872-023-03439-w'),
      source('澳大利亚心脏健康中心的施测版', 'https://www.australianhearthealth.org.au/cdi-sf'),
      source('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
    ],
    rights: '© Australian Centre for Heart Health。依据开放获取论文附录的 CC BY 4.0 条款使用，并保留题本署名。',
    adapt(definition) {
      for (const item of definition.items.filter(item => item.id.endsWith('_d'))) item.visible_when.value = 1
      definition.scoring.cardiac_distress = {
        name: 'Cardiac distress', method: 'sum_coded', items: definition.scoring.cardiac_distress.items
      }
      return 'The instrument has 12 paired items. A rating is requested only if the issue was experienced. Otherwise it contributes zero.'
    }
  },
  fast: {
    license: 'Open Government Licence v3.0',
    licenseUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    sources: [source('英国公共卫生部门 FAST 题本与跳题计分', 'https://www.gov.uk/government/publications/alcohol-use-screening-tests')],
    rights: 'Adapted from the UK Office for Health Improvement and Disparities FAST form, under the Open Government Licence v3.0.',
    hasSkipLogic: true,
    rangeCases: { total: [{ q1: 0, score: 0 }, { q1: 2, q2: 4, q3: 4, q4: 4, score: 14 }] },
    adapt(definition, translations) {
      const english = translations.en
      english.q1 = 'In the last year, how often did you have at least 6 UK units (if female) or 8 UK units (if male) on one occasion?'
      english.q4 = english.q4.replace(/^In the last year has /, 'Has ')
      english.q4_opt2 = 'Yes, but not in the last year'
      english.q4_opt4 = 'Yes, during the last year'
      english.fast_inst = 'Use UK alcohol units. One UK unit is 10 mL of pure alcohol.'
      const [instructions, first, memory, responsibilities, concern] = definition.items
      definition.items = [instructions, first, responsibilities, memory, concern]
      for (const item of [responsibilities, memory, concern]) {
        item.visible_when = { item: first.id, operator: 'in', value: [1, 2] }
      }
      definition.scoring = { total: { name: 'FAST score', method: 'sum_coded', items: [first, responsibilities, memory, concern].map(item => item.id) } }
      return 'Updated to the published UK two-stage form and its achievable score range (0–14).'
    }
  },
  'hasmid-10': {
    sources: [source('HASMID-10 论文及表 5', 'https://doi.org/10.1186/s12955-020-01305-3')],
    adapt(definition) {
      for (const scale of [definition.likert_options, ...Object.values(definition.response_scales)]) {
        scale.min = 0
        scale.max = 3
      }
      const rule = definition.scoring.hasmid_total
      if (rule.method !== 'sum' || rule.value_map?.default?.join(',') !== '3,2,1,0') throw new Error('HASMID-10 计分键发生变化')
      definition.scoring = {
        hasmid_total: { name: 'HASMID-10 total', method: 'sum_coded', items: Object.fromEntries(Object.keys(rule.items).map(id => [id, -1])) }
      }
      definition.dimensions = definition.dimensions.filter(dimension => dimension.id === 'hasmid_total')
      for (const item of definition.items) item.dimension = 'hasmid_total'
      return 'Encoded the Table 5 response order as 0–3 with reverse scoring (first anchor scores 3).'
    }
  },
  mhi5: {
    license: 'RAND terms for non-commercial use',
    licenseUrl: rand36Terms,
    rights: '使用 RAND 医疗结局研究题项，按 RAND 条件供免费非商业施测，保留出处。',
    sources: [
      source('MHI-5 计分验证研究', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11219508/'),
      source('RAND 施测条款', rand36Terms)
    ],
    adapt(definition) {
      definition.scoring.mental_health = {
        name: 'Mental health',
        method: 'mean_coded',
        items: { mhi1: 1, mhi2: 1, mhi3: -1, mhi4: 1, mhi5: -1 },
        transform: [{ op: 'subtract', value: 1 }, { op: 'multiply', value: 20 }]
      }
      return 'Corrected the reverse keys (items 3 and 5) and applied the 0–100 rescaling.'
    }
  },
  'mos-sf-36': {
    license: 'RAND 36-Item Short Form Health Survey terms of use',
    licenseUrl: rand36Terms,
    instrumentTitle: 'RAND 36-Item Health Survey 1.0',
    rights: 'Developed at RAND as part of the Medical Outcomes Study. 按 RAND 条款提供免费施测。',
    sources: [
      source('RAND 官方施测条款', rand36Terms),
      source('RAND 36 项正式题本', randMos + '36-item-short-form/survey-instrument.html'),
      source('RAND 官方计分表', rand36Scoring)
    ],
    unscored: ['sf36_q2'],
    adapt(definition) {
      const ascending = [0, 25, 50, 75, 100]
      const ascendingSix = [0, 20, 40, 60, 80, 100]
      const descending = ascending.toReversed()
      const descendingSix = ascendingSix.toReversed()
      // RAND Table 1 uses the printed response order, independent of upstream option values.
      const coding = [
        descending, descending, ...Array(10).fill([0, 50, 100]), ...Array(7).fill([0, 100]),
        descending, descendingSix, descending, descendingSix, ascendingSix, ascendingSix,
        descendingSix, descendingSix, ascendingSix, ascendingSix, descendingSix, ascendingSix,
        ascending, ascending, descending, ascending, descending
      ]
      let index = 0
      definition.items = definition.items.map(item => {
        if (item.type === 'inst') return item
        const scale = item.id.startsWith('sf36_q3')
          ? { labels: ['sf36_pf1', 'sf36_pf2', 'sf36_pf3'] }
          : definition.likert_options
        const head = item.type === 'likert' ? scale.question_head : undefined
        const labels = item.type === 'likert' ? scale.labels : item.options.map(option => option.text_key)
        return scoreByOptionOrder({ ...item, ...(head && { question_head: head }) }, labels, coding[index++])
      })
      definition.likert_options = null
      for (const [dimension, rule] of Object.entries(definition.scoring)) {
        const items = Array.isArray(rule.items) ? rule.items : Object.keys(rule.items)
        definition.scoring[dimension] = { method: 'mean_coded', items }
      }
      return 'Developed at RAND as part of the Medical Outcomes Study. PsychoScale adapted the digital layout and encoded responses using RAND Tables 1 and 2. The health-change item is not used in the eight scale scores.'
    }
  },
  phq15: {
    sources: [
      source('PHQ 手册与计分', phqManual),
      source('独立版 PHQ-15 表单', 'https://www.rcpsych.ac.uk/docs/default-source/improving-care/nccmh/iapt/the-iapt-manual-v6.pdf#page=143')
    ],
    rights: 'PHQ 手册允许复制、翻译、展示和分发。本站采用回顾过去四周的独立 PHQ-15。',
    optional: ['phq15_4'],
    adapt(definition, translations) {
      translations.en.phq15_optional = 'Skip this item if it does not apply to you.'
      definition.items.find(item => item.id === 'phq15_4').question_head = 'phq15_optional'
      return 'The standalone four-week form is used. Item 4 may be left blank when not applicable.'
    }
  },
  prhm: {
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sources: [source('原始论文与问卷计分', 'https://doi.org/10.2147/PPA.S394855')],
    rights: '作者发表的题本采用 CC BY 4.0。保留作者及文献出处。',
    adapt(definition) {
      for (const rule of Object.values(definition.scoring)) {
        if (rule.method !== 'sum' || Object.values(rule.items).some(value => value !== 1)) throw new Error('PRHM 计分键发生变化')
        rule.method = 'sum_coded'
      }
      return 'Mapped the standard sum of directly coded item values to OSD sum_coded.'
    }
  },
  'psq-iii': {
    license: 'RAND terms for non-commercial use',
    licenseUrl: 'https://www.rand.org/health/surveys.html',
    sources: [source('RAND PSQ-III 官方计分手册', psqScoring), source('RAND 量表使用条款', 'https://www.rand.org/health/surveys.html')],
    rights: '使用 RAND 医疗结局研究题项，按 RAND 条件供免费非商业施测，保留出处。',
    unscored: ['psq3_30'],
    adapt(definition) {
      // RAND Table 1 uses MOS presentation order, not the scoring variable number.
      // Negative indices denote agreement with a favorable statement (reverse raw 1–5 coding).
      const keys = {
        gsat: [-3, 33, -42, 21, -11, 49],
        tech: [-15, 2, -8, 12, -23, 36, -50, 45, -31, 41],
        inter: [29, -47, 39, -17, 26, -34, 9],
        comm: [-6, 18, -13, 38, -43],
        finan: [-14, 4, -27, 10, -44, 24, -32, 19],
        time: [-46, 35],
        access: [-1, 16, -5, 22, -37, 28, -40, 48, -20, 7, -25, -51]
      }
      for (const [dimension, items] of Object.entries(keys)) {
        definition.scoring[dimension].items = Object.fromEntries(items.map(index => [`psq3_${Math.abs(index)}`, Math.sign(index)]))
      }
      return 'Corrected the financial scale key using RAND Table 1. Item 30 is presented but not scored.'
    }
  }
}

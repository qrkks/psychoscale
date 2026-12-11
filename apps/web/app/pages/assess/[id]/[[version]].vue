<script setup lang="ts">
import { assessmentVersions, languageLabel, localizeScale, scaleCatalog } from '~/lib/catalog'
import { loadAssessment } from '~/lib/assessments'
import { bandCopy, englishAssessments, sourceLabel } from '~/lib/assessment-display'
import { getAssessmentResults, getOptions, getPresentation, getQuestionHead, translate, type Answer, type Answers, type Outcome } from '~/lib/osd'

const route = useRoute()
const { locale, t } = useI18n()
const localePath = useLocalePath()
definePageMeta({ key: route => [route.params.id, route.params.version].join(':') })
const scale = scaleCatalog.find(entry => entry.id === route.params.id && entry.status === 'available')
if (!scale) {
  throw createError({ statusCode: 404, statusMessage: t('assess.unavailable'), fatal: true })
}
const versions = assessmentVersions(scale)
const version = route.params.version ? versions.find(entry => entry.assessmentLocale === route.params.version) : versions[0]
if (!version) throw createError({ statusCode: 404, statusMessage: t('assess.unavailable'), fatal: true })
const bundle = await loadAssessment(scale, version)
const metadata = bundle['x-psychoscale']
const localized = computed(() => localizeScale(scale, locale.value))
const title = computed(() => locale.value === 'zh' && scale.external
  ? localized.value.name
  : localized.value.instrumentTitle ?? localized.value.name)
const language = computed(() => languageLabel(version.assessmentLocale, locale.value))
const formatScore = computed(() => new Intl.NumberFormat(locale.value === 'en' ? 'en' : 'zh-CN', { maximumFractionDigits: 3 }).format)
const formDetails = computed(() => [t('search.items', scale.itemCount), localized.value.recall,
  localized.value.population, language.value].filter(Boolean).join(' · '))
const englishCopy = englishAssessments[scale.id]
const edition = computed(() => {
  if (metadata.translationStatus === 'unvalidated') return t('assess.unvalidatedEdition')
  if (version.versionId !== scale.versionId) return locale.value === 'zh' && metadata.locale === 'en'
    ? t('assess.englishOriginal')
    : metadata.edition
  if (locale.value === 'zh') return metadata.edition
  return englishCopy?.edition ?? (scale.external?.version ? t('assess.importedEdition', { version: scale.external.version }) : metadata.edition)
})
const sharedHead = translate(bundle, bundle.definition.likert_options?.question_head)
useHead(() => ({ title: title.value }))

const answers = ref<Answers>({})
const submitted = ref(false)
const showMissing = ref(false)
const resultHeading = ref<HTMLElement | null>(null)
const formHeading = ref<HTMLElement | null>(null)
const ready = ref(false)
onMounted(() => { ready.value = true })
const presentation = computed(() => getPresentation(bundle, answers.value))
const missingIds = computed(() => new Set(presentation.value.missing.map(item => item.id)))
const numbers = computed(() => new Map(presentation.value.questions.map((item, index) => [item.id, index + 1])))
const results = computed(() => submitted.value ? getAssessmentResults(bundle, answers.value) : null)
const shownResults = computed(() => results.value?.map(({ outcome, score }) => {
  if (metadata.translationStatus === 'unvalidated') {
    return { outcome, score, label: undefined, interpretation: undefined, direction: undefined }
  }
  const copy = bandCopy(bundle, outcome.dimension, score.band, locale.value)
  const interpretation = locale.value === 'en' ? copy.interpretation ?? englishCopy?.defaultInterpretation : score.interpretation
  const direction = scale.id === 'phq9' ? t('assess.phq9Direction')
    : locale.value === 'en' ? englishCopy?.direction ?? (metadata.locale === 'en' ? outcome.direction : undefined)
    : outcome.direction
  return { outcome, score, label: copy.label, interpretation, direction }
}))
const primaryResults = computed(() => shownResults.value?.filter(({ outcome }) => !outcome.parentDimension))
const facetsByDimension = computed(() => {
  const groups = new Map<string, NonNullable<typeof shownResults.value>>()
  for (const result of shownResults.value ?? []) {
    const parent = result.outcome.parentDimension
    if (!parent) continue
    const group = groups.get(parent) ?? []
    group.push(result)
    groups.set(parent, group)
  }
  return groups
})
const supportNeeded = computed(() => metadata.supportItem && Number(answers.value[metadata.supportItem]) > 0)
const answeredCount = computed(() => Object.keys(presentation.value.activeAnswers).length)

function scoreMethod(outcome: Outcome) {
  const rule = bundle.definition.scoring[outcome.dimension]!
  const entries = Array.isArray(rule.items) ? rule.items.map(id => [id, 1] as const) : Object.entries(rule.items)
  const scored = entries.filter(([, code]) => code !== 0)
  const answered = scored.filter(([id]) => Object.hasOwn(presentation.value.activeAnswers, id))
  if (!answered.length && outcome.scoreEmptyAsZero) return t('assess.zeroSkipped')
  if (locale.value === 'zh' && version?.versionId === scale?.versionId && answered.length === scored.length) return outcome.method
  const count = answered.length
  const reversed = answered.filter(([, code]) => code === -1).length
  return [t(rule.method === 'mean_coded' ? 'assess.mean' : 'assess.sum', count),
    reversed ? t('assess.reverse', reversed) : '',
    ...(rule.transform ?? []).map(step => t('assess.' + step.op, { value: step.value }))].filter(Boolean).join(' ')
}

function answer(id: string, value: Answer | undefined) {
  const next = { ...answers.value }
  if (value === undefined) delete next[id]
  else next[id] = value
  answers.value = getPresentation(bundle, next).activeAnswers
}

function numberAnswer(id: string, event: Event) {
  const input = event.target as HTMLInputElement
  answer(id, input.value !== '' && input.validity.valid ? input.valueAsNumber : undefined)
}

function textAnswer(id: string, event: Event) {
  answer(id, (event.target as HTMLInputElement | HTMLTextAreaElement).value)
}

async function submit() {
  showMissing.value = true
  const first = presentation.value.missing[0]
  if (first) {
    await nextTick()
    document.getElementById('item-' + first.id)?.querySelector<HTMLElement>('input, textarea')?.focus()
    return
  }
  if (!getAssessmentResults(bundle, answers.value)) return
  submitted.value = true
  await nextTick()
  resultHeading.value?.focus()
}

async function revise(clear: boolean) {
  if (clear) answers.value = {}
  showMissing.value = false
  submitted.value = false
  await nextTick()
  formHeading.value?.focus()
}
</script>

<template>
  <InnerHeader />
  <main class="container page assessment">
    <NuxtLink class="quiet-link back-link" :to="localePath('/scales/' + scale.id + '/')">{{ t('assess.details', { code: scale.code }) }}</NuxtLink>

    <template v-if="shownResults">
      <header class="assessment-title">
        <h1 ref="resultHeading" class="page-title" tabindex="-1">{{ t('assess.result', { code: scale.code }) }}</h1>
        <p class="muted">{{ [language, edition, localized.recall].filter(Boolean).join(' · ') }}</p>
      </header>

      <AssessmentSupport v-if="supportNeeded" />
      <p v-if="!shownResults.length" class="muted">{{ t('assess.noScores') }}</p>
      <p v-else-if="shownResults.length < (metadata.additionalOutcomes?.length ?? 0) + 1" class="muted">{{ t('assess.partialScores') }}</p>
      <section v-for="{ outcome, score, label, direction } in primaryResults" :key="outcome.dimension" class="score-card" :aria-label="outcome.label ?? t('assess.total')">
        <div class="score-top">
          <div>
            <p class="score-caption">{{ scale.id !== 'phq9' && outcome.label ? outcome.label : t(outcome.rawMaximum ? 'assess.standard' : 'assess.total') }}</p>
            <p class="score-number"><strong>{{ formatScore(score.value) }}</strong><span> / {{ formatScore(outcome.maximum) }}</span></p>
          </div>
          <p v-if="label" class="score-band">{{ label }}</p>
        </div>
        <meter class="score-meter" :value="score.value" :min="outcome.minimum ?? 0" :max="outcome.maximum" :aria-label="t('assess.meter')" />
        <p v-if="scale.external" class="muted">{{ t('assess.range', { min: formatScore(outcome.minimum ?? 0), max: formatScore(outcome.maximum) }) }}</p>
        <p v-if="outcome.rawMaximum" class="muted">{{ t('assess.raw', { value: score.raw, maximum: outcome.rawMaximum }) }}</p>
        <p v-if="direction">{{ direction }}</p>
        <details v-if="facetsByDimension.has(outcome.dimension)" class="score-facets">
          <summary>{{ t('assess.facets', { trait: outcome.label }) }}</summary>
          <dl class="facts">
            <div v-for="facet in facetsByDimension.get(outcome.dimension)" :key="facet.outcome.dimension">
              <dt>{{ facet.outcome.label }}</dt>
              <dd>{{ formatScore(facet.score.value) }} / {{ formatScore(facet.outcome.maximum) }}</dd>
            </div>
          </dl>
        </details>
      </section>

      <section v-if="shownResults[0]?.interpretation" class="info-section result-section">
        <h2>{{ t('assess.interpret') }}</h2>
        <p>{{ shownResults[0].interpretation.description }} {{ t('assess.diagnosis') }}</p>
        <h2>{{ t('assess.next') }}</h2>
        <p>{{ shownResults[0].interpretation.nextStep }}</p>
      </section>

      <section v-if="shownResults.length" class="info-section result-section">
        <h2>{{ t('assess.method') }}</h2>
        <p v-for="{ outcome } in primaryResults" :key="outcome.dimension"><template v-if="shownResults.length > 1">{{ outcome.label }} · </template>{{ scoreMethod(outcome) }}</p>
        <p v-if="facetsByDimension.size">{{ t('assess.facetScoring') }}</p>
        <p v-if="scale.external" class="muted">{{ t('assess.diagnosis') }}</p>
        <p v-if="scale.external" class="citation">{{ bundle.definition.scale_info.citation }}</p>
        <ul class="source-list">
          <li v-for="source in metadata.sources" :key="source.url">
            <a :href="source.url" rel="noreferrer">{{ sourceLabel(source.label, source.url, locale) }}</a>
          </li>
        </ul>
      </section>

      <div class="form-actions">
        <button type="button" class="button button--outline" @click="revise(false)">{{ t('assess.edit') }}</button>
        <button type="button" class="button button--outline" @click="revise(true)">{{ t('assess.restart') }}</button>
      </div>
    </template>

    <template v-else>
      <header class="assessment-title">
        <h1 ref="formHeading" class="page-title" tabindex="-1">{{ title }}</h1>
        <p class="muted">{{ formDetails }}</p>
      </header>
      <p v-if="metadata.translationStatus === 'unvalidated'" class="muted">{{ t('assess.unvalidatedEdition') }}</p>
      <p class="privacy-note">{{ t('assess.privacy') }}</p>
      <p v-if="sharedHead" class="instructions" :lang="version.assessmentLocale">{{ sharedHead }}</p>

      <form novalidate @submit.prevent="submit">
        <div class="assessment-progress">
          <span>{{ t('assess.progress') }}</span>
          <span role="status">{{ t('assess.progressCount', { answered: answeredCount, total: presentation.questions.length }) }}</span>
          <progress :value="answeredCount" :max="presentation.questions.length" :aria-label="t('assess.progress')" />
        </div>

        <template v-for="item in presentation.visible" :key="item.id">
          <h2 v-if="item.type === 'section' && (item.title_key || item.text_key)" class="question-section" :lang="version.assessmentLocale">{{ translate(bundle, item.title_key ?? item.text_key) }}</h2>
          <p v-else-if="item.type === 'inst'" class="instructions" :lang="version.assessmentLocale">{{ translate(bundle, item.text_key) }}</p>
          <fieldset
            v-else-if="item.type !== 'section'"
            :id="'item-' + item.id"
            :disabled="!ready"
            :class="['question', { 'question--missing': showMissing && missingIds.has(item.id) }]"
          >
            <legend :lang="version.assessmentLocale">
              <span class="question-number">{{ numbers.get(item.id) }}</span>
              {{ translate(bundle, item.text_key) }}
            </legend>
            <p v-if="getQuestionHead(bundle, item) && getQuestionHead(bundle, item) !== sharedHead" class="muted" :lang="version.assessmentLocale">{{ getQuestionHead(bundle, item) }}</p>

            <div v-if="item.type === 'likert' || item.type === 'multi'" class="options">
              <label v-for="option in getOptions(bundle, item)" :key="String(option.value)" class="option">
                <input
                  :name="item.id"
                  type="radio"
                  :value="String(option.value)"
                  :checked="answers[item.id] === option.value"
                  :aria-invalid="showMissing && missingIds.has(item.id) ? 'true' : undefined"
                  :aria-describedby="showMissing && missingIds.has(item.id) ? 'error-' + item.id : undefined"
                  @change="answer(item.id, option.value)"
                >
                <span :lang="version.assessmentLocale">{{ option.label }}</span>
              </label>
            </div>
            <input
              v-else-if="item.type === 'number'"
              class="question-input"
              type="number"
              :aria-label="translate(bundle, item.text_key)"
              :min="item.min"
              :max="item.max"
              :step="item.step ?? 'any'"
              :value="String(answers[item.id] ?? '')"
              @input="numberAnswer(item.id, $event)"
            >
            <textarea
              v-else-if="item.type === 'long'"
              class="question-input"
              :aria-label="translate(bundle, item.text_key)"
              :value="String(answers[item.id] ?? '')"
              @input="textAnswer(item.id, $event)"
            />
            <input
              v-else
              class="question-input"
              type="text"
              :aria-label="translate(bundle, item.text_key)"
              :value="String(answers[item.id] ?? '')"
              @input="textAnswer(item.id, $event)"
            >
            <button
              v-if="item.required === false"
              class="quiet-link"
              type="button"
              :disabled="answers[item.id] === undefined"
              @click="answer(item.id, undefined)"
            >
              {{ t('assess.clearAnswer') }}
            </button>
            <AssessmentSupport v-if="supportNeeded && metadata.supportItem === item.id" />
            <p v-if="showMissing && missingIds.has(item.id)" :id="'error-' + item.id" class="field-error">
              {{ t('assess.missing') }}
            </p>
          </fieldset>
        </template>

        <div class="form-actions">
          <button class="button button--dark" type="submit" :disabled="!ready">{{ t('assess.submit') }}</button>
          <p v-if="showMissing && missingIds.size" class="field-error" role="alert">{{ t('assess.missingCount', missingIds.size) }}</p>
        </div>
      </form>
    </template>
  </main>
</template>

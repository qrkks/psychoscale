<script setup lang="ts">
import { languageLabel, scaleCatalog } from '~/lib/catalog'
import { loadAssessment } from '~/lib/assessments'
import { getAssessmentResults, getOptions, getPresentation, getQuestionHead, translate, type Answer, type Answers } from '~/lib/osd'

const route = useRoute()
definePageMeta({ key: route => route.path })
const scale = scaleCatalog.find(entry => entry.id === route.params.id && entry.status === 'available')
if (!scale) {
  throw createError({ statusCode: 404, statusMessage: '此量表没有在线自评', fatal: true })
}
const bundle = await loadAssessment(scale)
const metadata = bundle['x-psychoscale']
const title = scale.instrumentTitle ?? scale.name
const formatScore = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 }).format
const formDetails = [scale.itemCount + ' 题', scale.recall, scale.population,
  scale.assessmentLocale && languageLabel(scale.assessmentLocale)].filter(Boolean).join(' · ')
const sharedHead = translate(bundle, bundle.definition.likert_options?.question_head)
useHead({ title })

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
const supportNeeded = computed(() => metadata.supportItem && Number(answers.value[metadata.supportItem]) > 0)
const answeredCount = computed(() => presentation.value.questions.length - presentation.value.missing.length)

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
    <NuxtLink class="quiet-link back-link" :to="'/scales/' + scale.id + '/'">{{ scale.code }} 量表资料</NuxtLink>

    <template v-if="results">
      <header class="assessment-title">
        <h1 ref="resultHeading" class="page-title" tabindex="-1">{{ scale.code }} 自评结果</h1>
        <p class="muted">{{ [metadata.edition, scale.recall].filter(Boolean).join(' · ') }}</p>
      </header>

      <AssessmentSupport v-if="supportNeeded" />
      <section v-for="{ outcome, score } in results" :key="outcome.dimension" class="score-card" :aria-label="outcome.label ?? '本次自评分数'">
        <div class="score-top">
          <div>
            <p class="score-caption">{{ outcome.label ?? (outcome.rawMaximum ? '换算分' : '总分') }}</p>
            <p class="score-number"><strong>{{ formatScore(score.value) }}</strong><span> / {{ formatScore(outcome.maximum) }}</span></p>
          </div>
          <p v-if="score.band" class="score-band">{{ score.band }}</p>
        </div>
        <meter class="score-meter" :value="score.value" :min="outcome.minimum ?? 0" :max="outcome.maximum" aria-label="分数在总量程中的位置" />
        <p v-if="scale.external" class="muted">量程 {{ formatScore(outcome.minimum ?? 0) }}–{{ formatScore(outcome.maximum) }}</p>
        <p v-if="outcome.rawMaximum" class="muted">原始分 {{ score.raw }} / {{ outcome.rawMaximum }}</p>
        <p v-if="outcome.direction">{{ outcome.direction }}</p>
      </section>

      <section v-if="results[0]?.score.interpretation" class="info-section result-section">
        <h2>这个结果怎么理解？</h2>
        <p>{{ results[0].score.interpretation.description }} 自评结果可以作为沟通参考，诊断需要由专业人员评估。</p>
        <h2>接下来可以做什么？</h2>
        <p>{{ results[0].score.interpretation.nextStep }}</p>
      </section>

      <section class="info-section result-section">
        <h2>计分依据</h2>
        <p v-for="{ outcome } in results" :key="outcome.dimension"><template v-if="results.length > 1">{{ outcome.label }} · </template>{{ outcome.method }}</p>
        <p v-if="scale.external" class="muted">自评分数可以作为沟通参考，诊断需要由专业人员评估。</p>
        <p v-if="scale.external" class="citation">{{ bundle.definition.scale_info.citation }}</p>
        <ul class="source-list">
          <li v-for="source in metadata.sources" :key="source.url">
            <a :href="source.url" rel="noreferrer">{{ source.label }}</a>
          </li>
        </ul>
      </section>

      <div class="form-actions">
        <button type="button" class="button button--outline" @click="revise(false)">修改答案</button>
        <button type="button" class="button button--outline" @click="revise(true)">重新作答</button>
      </div>
    </template>

    <template v-else>
      <header class="assessment-title">
        <h1 ref="formHeading" class="page-title" tabindex="-1">{{ title }}</h1>
        <p class="muted">{{ formDetails }}</p>
      </header>
      <p class="privacy-note">答案只在当前页面内用于计分。关闭或刷新页面后，答案会清空。</p>
      <p v-if="sharedHead" class="instructions" :lang="scale.assessmentLocale">{{ sharedHead }}</p>

      <form novalidate @submit.prevent="submit">
        <div class="assessment-progress">
          <span>作答进度</span>
          <span role="status">{{ answeredCount }} / {{ presentation.questions.length }} 题</span>
          <progress :value="answeredCount" :max="presentation.questions.length" aria-label="作答进度" />
        </div>

        <template v-for="item in presentation.visible" :key="item.id">
          <h2 v-if="item.type === 'section' && (item.title_key || item.text_key)" class="question-section" :lang="scale.assessmentLocale">{{ translate(bundle, item.title_key ?? item.text_key) }}</h2>
          <p v-else-if="item.type === 'inst'" class="instructions" :lang="scale.assessmentLocale">{{ translate(bundle, item.text_key) }}</p>
          <fieldset
            v-else-if="item.type !== 'section'"
            :id="'item-' + item.id"
            :disabled="!ready"
            :class="['question', { 'question--missing': showMissing && missingIds.has(item.id) }]"
          >
            <legend :lang="scale.assessmentLocale">
              <span class="question-number">{{ numbers.get(item.id) }}</span>
              {{ translate(bundle, item.text_key) }}
            </legend>
            <p v-if="getQuestionHead(bundle, item) && getQuestionHead(bundle, item) !== sharedHead" class="muted" :lang="scale.assessmentLocale">{{ getQuestionHead(bundle, item) }}</p>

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
                <span :lang="scale.assessmentLocale">{{ option.label }}</span>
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
            <AssessmentSupport v-if="supportNeeded && metadata.supportItem === item.id" />
            <p v-if="showMissing && missingIds.has(item.id)" :id="'error-' + item.id" class="field-error">
              请完成这一题。
            </p>
          </fieldset>
        </template>

        <div class="form-actions">
          <button class="button button--dark" type="submit" :disabled="!ready">查看完整结果</button>
          <p v-if="showMissing && missingIds.size" class="field-error" role="alert">还有 {{ missingIds.size }} 题需要作答。</p>
        </div>
      </form>
    </template>
  </main>
</template>

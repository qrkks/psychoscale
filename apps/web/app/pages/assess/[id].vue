<script setup lang="ts">
import { scaleCatalog } from '~/lib/catalog'
import { loadAssessment } from '~/lib/assessments'
import { getOptions, getPresentation, getResult, translate, type Answer, type Answers } from '~/lib/osd'

const route = useRoute()
definePageMeta({ key: route => route.path })
const scale = scaleCatalog.find(entry => entry.id === route.params.id && entry.status === 'available')
if (!scale) {
  throw createError({ statusCode: 404, statusMessage: '此量表没有在线自评', fatal: true })
}
const bundle = await loadAssessment(scale)
const metadata = bundle['x-psychoscale']
useHead({ title: scale.instrumentTitle ?? scale.name })

const answers = ref<Answers>({})
const submitted = ref(false)
const showMissing = ref(false)
const resultHeading = ref<HTMLElement | null>(null)
const formHeading = ref<HTMLElement | null>(null)
const presentation = computed(() => getPresentation(bundle, answers.value))
const missingIds = computed(() => new Set(presentation.value.missing.map(item => item.id)))
const numbers = computed(() => new Map(presentation.value.questions.map((item, index) => [item.id, index + 1])))
const result = computed(() => submitted.value ? getResult(bundle, answers.value) : null)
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
  if (!getResult(bundle, answers.value)) return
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

    <template v-if="result">
      <header class="assessment-title">
        <h1 ref="resultHeading" class="page-title" tabindex="-1">{{ scale.code }} 自评结果</h1>
        <p class="muted">{{ metadata.edition }} · {{ scale.recall }}</p>
      </header>

      <section class="score-card" aria-label="本次自评分数">
        <div class="score-top">
          <div>
            <p class="score-caption">{{ metadata.outcome.rawMaximum ? '换算分' : '总分' }}</p>
            <p class="score-number"><strong>{{ result.value }}</strong><span> / {{ metadata.outcome.maximum }}</span></p>
          </div>
          <p v-if="result.band" class="score-band">{{ result.band }}</p>
        </div>
        <meter class="score-meter" :value="result.value" :min="metadata.outcome.minimum ?? 0" :max="metadata.outcome.maximum" aria-label="分数在总量程中的位置" />
        <p v-if="metadata.outcome.rawMaximum" class="muted">原始分 {{ result.raw }} / {{ metadata.outcome.rawMaximum }}</p>
        <p>{{ metadata.outcome.direction }}</p>
      </section>

      <section v-if="result.interpretation" class="info-section result-section">
        <h2>这个结果怎么理解？</h2>
        <p>{{ result.interpretation.description }} 自评结果可以作为沟通参考，诊断需要由专业人员评估。</p>
        <h2>接下来可以做什么？</h2>
        <p>{{ result.interpretation.nextStep }}</p>
      </section>

      <section class="info-section result-section">
        <h2>计分依据</h2>
        <p>{{ metadata.outcome.method }}</p>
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
        <h1 ref="formHeading" class="page-title" tabindex="-1">{{ scale.instrumentTitle }}</h1>
        <p class="muted">{{ scale.itemCount }} 题 · {{ scale.recall }} · {{ scale.population }}</p>
      </header>
      <p class="privacy-note">答案只在当前页面内用于计分。关闭或刷新页面后，答案会清空。</p>

      <form novalidate @submit.prevent="submit">
        <div class="assessment-progress">
          <span>作答进度</span>
          <span role="status">{{ answeredCount }} / {{ presentation.questions.length }} 题</span>
          <progress :value="answeredCount" :max="presentation.questions.length" aria-label="作答进度" />
        </div>

        <template v-for="item in presentation.visible" :key="item.id">
          <h2 v-if="item.type === 'section' && item.title_key" class="question-section">{{ translate(bundle, item.title_key) }}</h2>
          <p v-else-if="item.type === 'inst'" class="instructions">{{ translate(bundle, item.text_key) }}</p>
          <fieldset
            v-else-if="item.type !== 'section'"
            :id="'item-' + item.id"
            :class="['question', { 'question--missing': showMissing && missingIds.has(item.id) }]"
          >
            <legend>
              <span class="question-number">{{ numbers.get(item.id) }}</span>
              {{ translate(bundle, item.text_key) }}
            </legend>
            <p v-if="item.question_head" class="muted">{{ translate(bundle, item.question_head) }}</p>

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
                <span>{{ option.label }}</span>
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
            <p v-if="showMissing && missingIds.has(item.id)" :id="'error-' + item.id" class="field-error">
              请完成这一题。
            </p>
          </fieldset>
        </template>

        <div class="form-actions">
          <button class="button button--dark" type="submit">查看完整结果</button>
          <p v-if="showMissing && missingIds.size" class="field-error" role="alert">还有 {{ missingIds.size }} 题需要作答。</p>
        </div>
      </form>
    </template>
  </main>
</template>

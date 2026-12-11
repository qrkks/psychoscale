<script setup lang="ts">
import { languageLabel, localizeScale, orderedAssessmentVersions, preferredAssessmentPath, searchLocation, searchScales, type ScaleRecord } from '~/lib/catalog'

const { locale, t } = useI18n()
const localePath = useLocalePath()
useHead(() => ({ title: t('search.title') }))

const route = useRoute()
const ready = ref(false)
const resultsSummary = ref<HTMLElement | null>(null)
const pageSize = 20
onMounted(() => { ready.value = true })
const query = computed(() => {
  if (!ready.value) return { text: '', status: 'all', page: 1 }
  const params = new URLSearchParams(route.hash.slice(1))
  const status = params.get('status') ?? 'all'
  const page = Number(params.get('page'))
  return {
    text: (params.get('q') ?? '').trim().slice(0, 120),
    status: ['available', 'reference'].includes(status) ? status : 'all',
    page: Number.isSafeInteger(page) && page > 1 ? page : 1
  }
})
const results = computed(() => searchScales(query.value.text))
const entries = computed(() => results.value.filter(scale => query.value.status === 'all' || scale.status === query.value.status))
const pageCount = computed(() => Math.max(1, Math.ceil(entries.value.length / pageSize)))
const page = computed(() => Math.min(query.value.page, pageCount.value))
const visibleEntries = computed(() => entries.value.slice((page.value - 1) * pageSize, page.value * pageSize)
  .map(scale => localizeScale(scale, locale.value)))
watch(page, () => resultsSummary.value?.focus(), { flush: 'post' })
const filters = [
  { id: 'all', key: 'all' },
  { id: 'available', key: 'available' },
  { id: 'reference', key: 'reference' }
]

function count(id: string) {
  return id === 'all' ? results.value.length : results.value.filter(scale => scale.status === id).length
}

function languageSummary(scale: ScaleRecord) {
  const language = (tag: string) => languageLabel(tag, locale.value)
  const versions = orderedAssessmentVersions(scale, locale.value)
  if (versions.length) return t('search.answerLanguage', {
    language: versions.map(version => language(version.assessmentLocale)).join(t('search.separator'))
  })
  const languages = scale.external?.languages ?? []
  const matching = languages.filter(tag => tag.split('-')[0] === locale.value)
  if (matching.length) return matching.map(language).join(t('search.separator'))
  return languages.length === 1 ? language(languages[0]!) : t('search.languageCount', { count: languages.length })
}
</script>

<template>
  <InnerHeader />
  <main class="container page">
    <h1 class="page-title">{{ t('search.title') }}</h1>
    <div class="results-search">
      <ScaleSearch :query="query.text" :status="query.status" />
    </div>

    <div class="results-layout">
      <nav class="filter-list" :aria-label="t('search.filter')">
        <NuxtLink
          v-for="filter in filters"
          :key="filter.id"
          :to="localePath(searchLocation(query.text, filter.id))"
          :class="['filter-link', { selected: query.status === filter.id }]"
          :aria-current="query.status === filter.id ? 'true' : undefined"
        >
          <span>{{ t('search.' + filter.key) }}</span>
          <span class="filter-count">{{ count(filter.id) }}</span>
        </NuxtLink>
      </nav>

      <section :aria-label="t('search.results')">
        <p ref="resultsSummary" class="results-count" role="status" tabindex="-1">
          {{ t('search.count', entries.length) }}<span v-if="query.text">{{ t('search.related', { query: query.text }) }}</span>
        </p>
        <template v-if="entries.length">
          <article v-for="scale in visibleEntries" :key="scale.id" class="result-row">
            <div>
              <p class="result-code">
                <span class="record-code">{{ scale.code }}</span>{{ scale.topic }}<span v-if="locale === 'zh' && scale.external && scale.aliases[0]">· {{ scale.aliases[0] }}</span>
              </p>
              <h2>
                <NuxtLink :to="localePath('/scales/' + scale.id + '/')" :prefetch="false">{{ scale.name }}</NuxtLink>
              </h2>
              <p v-if="scale.description" class="result-description">{{ scale.description }}</p>
              <ul class="inline-data" :aria-label="t('search.info')">
                <li v-if="scale.population">{{ scale.population }}</li>
                <li>{{ t('search.items', scale.itemCount) }}</li>
                <li v-if="scale.recall">{{ scale.recall }}</li>
                <li v-if="scale.assessmentLocale || scale.external?.languages.length">{{ languageSummary(scale) }}</li>
              </ul>
            </div>
            <NuxtLink
              :class="['button', scale.status === 'available' ? 'button--dark' : 'button--outline']"
              :to="localePath(scale.status === 'available' ? preferredAssessmentPath(scale, locale) : '/scales/' + scale.id + '/')"
              :prefetch="false"
              :aria-label="scale.code + ' ' + t(scale.status === 'available' ? 'start' : 'search.details')"
            >
              {{ t(scale.status === 'available' ? 'start' : 'search.details') }}
            </NuxtLink>
          </article>
          <nav v-if="pageCount > 1" class="result-pagination" :aria-label="t('search.pagination')">
            <NuxtLink v-if="page > 1" class="button button--outline" :to="localePath(searchLocation(query.text, query.status, page - 1))">{{ t('search.previous') }}</NuxtLink>
            <span class="muted">{{ t('search.page', { page, total: pageCount }) }}</span>
            <NuxtLink v-if="page < pageCount" class="button button--outline" :to="localePath(searchLocation(query.text, query.status, page + 1))">{{ t('search.next') }}</NuxtLink>
          </nav>
        </template>
        <div v-else class="empty">
          <h2>{{ t('search.empty') }}</h2>
          <p>{{ t('search.retry') }}</p>
          <NuxtLink class="button button--outline" :to="localePath('/search/')">{{ t('search.browse') }}</NuxtLink>
        </div>
      </section>
    </div>
  </main>
</template>

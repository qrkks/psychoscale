<script setup lang="ts">
import { languageLabel, searchLocation, searchScales } from '~/lib/catalog'

useHead({ title: '量表检索' })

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
const visibleEntries = computed(() => entries.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(page, () => resultsSummary.value?.focus(), { flush: 'post' })
const filters = [
  { id: 'all', label: '全部量表' },
  { id: 'available', label: '免费自评' },
  { id: 'reference', label: '仅资料' }
]

function count(id: string) {
  return id === 'all' ? results.value.length : results.value.filter(scale => scale.status === id).length
}

function languageSummary(languages: string[]) {
  const chinese = languages.filter(tag => /^zh(?:-|$)/.test(tag))
  if (chinese.length) return chinese.map(languageLabel).join('、')
  return languages.length === 1 ? languageLabel(languages[0]!) : `${languages.length} 种语言`
}
</script>

<template>
  <InnerHeader />
  <main class="container page">
    <h1 class="page-title">量表检索</h1>
    <div class="results-search">
      <ScaleSearch :query="query.text" :status="query.status" />
    </div>

    <div class="results-layout">
      <nav class="filter-list" aria-label="筛选量表">
        <NuxtLink
          v-for="filter in filters"
          :key="filter.id"
          :to="searchLocation(query.text, filter.id)"
          :class="['filter-link', { selected: query.status === filter.id }]"
          :aria-current="query.status === filter.id ? 'true' : undefined"
        >
          <span>{{ filter.label }}</span>
          <span class="filter-count">{{ count(filter.id) }}</span>
        </NuxtLink>
      </nav>

      <section aria-label="搜索结果">
        <p ref="resultsSummary" class="results-count" role="status" tabindex="-1">
          {{ entries.length }} 份量表<span v-if="query.text">与「{{ query.text }}」相关</span>
        </p>
        <template v-if="entries.length">
          <article v-for="scale in visibleEntries" :key="scale.id" class="result-row">
            <div>
              <p class="result-code">
                <span class="record-code">{{ scale.code }}</span>{{ scale.topic }}<span v-if="scale.external && scale.aliases[0]">· {{ scale.aliases[0] }}</span>
              </p>
              <h2>
                <NuxtLink :to="'/scales/' + scale.id + '/'" :prefetch="false">{{ scale.name }}</NuxtLink>
              </h2>
              <p v-if="scale.description" class="result-description">{{ scale.description }}</p>
              <ul class="inline-data" aria-label="量表信息">
                <li v-if="scale.population">{{ scale.population }}</li>
                <li>{{ scale.itemCount }} 题</li>
                <li v-if="scale.recall">{{ scale.recall }}</li>
                <li v-if="scale.assessmentLocale">{{ languageLabel(scale.assessmentLocale) }}作答</li>
                <li v-else-if="scale.external?.languages.length">{{ languageSummary(scale.external.languages) }}</li>
              </ul>
            </div>
            <NuxtLink
              :class="['button', scale.status === 'available' ? 'button--dark' : 'button--outline']"
              :to="(scale.status === 'available' ? '/assess/' : '/scales/') + scale.id + '/'"
              :prefetch="false"
              :aria-label="scale.code + (scale.status === 'available' ? ' 免费自评' : ' 查看资料')"
            >
              {{ scale.status === 'available' ? '免费自评' : '查看资料' }}
            </NuxtLink>
          </article>
          <nav v-if="pageCount > 1" class="result-pagination" aria-label="搜索结果分页">
            <NuxtLink v-if="page > 1" class="button button--outline" :to="searchLocation(query.text, query.status, page - 1)">上一页</NuxtLink>
            <span class="muted">第 {{ page }} / {{ pageCount }} 页</span>
            <NuxtLink v-if="page < pageCount" class="button button--outline" :to="searchLocation(query.text, query.status, page + 1)">下一页</NuxtLink>
          </nav>
        </template>
        <div v-else class="empty">
          <h2>没有找到匹配的量表</h2>
          <p>换一个更短的关键词，或查看全部量表。</p>
          <NuxtLink class="button button--outline" to="/search/">查看全部量表</NuxtLink>
        </div>
      </section>
    </div>
  </main>
</template>

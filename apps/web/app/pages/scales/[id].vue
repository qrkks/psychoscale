<script setup lang="ts">
import { languageLabel, scaleCatalog } from '~/lib/catalog'
import { loadAssessment } from '~/lib/assessments'
import { exportOsd } from '~/lib/osd'

const route = useRoute()
definePageMeta({ key: route => route.path })
const scale = scaleCatalog.find(item => item.id === route.params.id)
if (!scale) throw createError({ statusCode: 404, statusMessage: '未找到该量表', fatal: true })
const bundle = scale.status === 'available' ? await loadAssessment(scale) : undefined
const metadata = bundle?.['x-psychoscale']
const firstSource = scale.sources[0]!
const sources = Array.from(new Map(
  [...scale.sources, ...(metadata?.sources ?? [])].map(source => [source.url, source])
).values())
const languages = scale.external?.languages.map(languageLabel).join('、')
useHead({ title: scale.code + ' ' + scale.name })

function download() {
  if (!bundle || !metadata?.allowRedistribution) return
  const file = new Blob([exportOsd(bundle)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = bundle.definition.scale_info.code + '.osd'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <InnerHeader />
  <main class="container page">
    <header class="detail-heading">
      <p class="result-code">
        <span class="record-code">{{ scale.code }}</span>{{ scale.topic }}<span v-if="scale.external && scale.aliases[0]">· {{ scale.aliases[0] }}</span>
      </p>
      <h1 class="page-title">{{ scale.name }}</h1>
      <p v-if="scale.description" class="intro">{{ scale.description }}</p>
    </header>

    <div class="detail-layout">
      <div>
        <section class="info-section" aria-labelledby="profile-title">
          <h2 id="profile-title">量表信息</h2>
          <dl class="facts">
            <div v-if="scale.population"><dt>适用人群</dt><dd>{{ scale.population }}</dd></div>
            <div v-if="scale.recall"><dt>回顾时间</dt><dd>{{ scale.recall }}</dd></div>
            <div><dt>题项数量</dt><dd>{{ scale.itemCount }} 题</dd></div>
            <div v-if="metadata?.edition || scale.edition || scale.external?.version">
              <dt>{{ scale.external ? '来源文件版本' : '收录版本' }}</dt>
              <dd>{{ metadata?.edition ?? scale.edition ?? scale.external?.version }}</dd>
            </div>
            <div v-if="languages"><dt>来源列出的语言</dt><dd>{{ languages }}</dd></div>
          </dl>
        </section>

        <section v-if="scale.evidence?.length" class="info-section" aria-labelledby="evidence-title">
          <h2 id="evidence-title">中文版验证研究</h2>
          <article v-for="study in scale.evidence" :key="study.url" class="evidence">
            <h3><a :href="study.url" rel="noreferrer">{{ study.title }}</a></h3>
            <p class="muted citation">{{ study.citation }}</p>
            <p>{{ study.description }}</p>
          </article>
        </section>

        <section class="info-section" aria-labelledby="sources-title">
          <h2 id="sources-title">来源与使用条件</h2>
          <p v-if="metadata">{{ metadata.rights }}</p>
          <p v-if="scale.external && bundle" class="citation">{{ bundle.definition.scale_info.citation }}</p>
          <p v-if="scale.external?.license">OpenScales 标注的许可为 {{ scale.external.license }}。具体条件见来源页。</p>
          <ul class="source-list">
            <li v-for="source in sources" :key="source.url">
              <a :href="source.url" rel="noreferrer">{{ source.label }}</a>
            </li>
          </ul>
          <button v-if="metadata?.allowRedistribution" class="button button--outline" type="button" @click="download">下载 OSD 文件</button>
        </section>
      </div>

      <aside class="action-card" aria-label="获取方式">
        <template v-if="scale.status === 'available'">
          <h2>在线自评</h2>
          <p>免登录。答题和计分在你的浏览器内完成。</p>
          <p v-if="scale.assessmentLocale">作答语言为{{ languageLabel(scale.assessmentLocale) }}。</p>
          <NuxtLink class="button button--dark" :to="'/assess/' + scale.id + '/'">免费自评</NuxtLink>
        </template>
        <template v-else>
          <h2>仅收录资料</h2>
          <p>{{ scale.access?.description ?? '请通过量表来源核对所需版本、计分说明和使用许可。' }}</p>
          <a class="button button--dark" :href="firstSource.url" rel="noreferrer">{{ scale.access?.label ?? (scale.external ? '前往 OpenScales' : '查看获取方式') }}</a>
        </template>
      </aside>
    </div>
  </main>
</template>

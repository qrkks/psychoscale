<script setup lang="ts">
import { assessmentPath, assessmentVersions, languageLabel, localizeScale, orderedAssessmentVersions, scaleCatalog } from '~/lib/catalog'
import { loadAssessment } from '~/lib/assessments'
import { englishAssessments, sourceLabel } from '~/lib/assessment-display'
import { exportOsd } from '~/lib/osd'

const route = useRoute()
const { locale, t } = useI18n()
const localePath = useLocalePath()
definePageMeta({ key: route => route.path })
const record = scaleCatalog.find(item => item.id === route.params.id)
if (!record) throw createError({ statusCode: 404, statusMessage: t('details.notFound'), fatal: true })
const scale = computed(() => localizeScale(record, locale.value))
const versions = assessmentVersions(record)
const orderedVersions = computed(() => orderedAssessmentVersions(record, locale.value))
const displayedVersion = orderedVersions.value[0]
const bundle = displayedVersion ? await loadAssessment(record, displayedVersion) : undefined
const metadata = bundle?.['x-psychoscale']
const firstSource = record.sources[0]!
const sources = Array.from(new Map(
  [...record.sources, ...(metadata?.sources ?? [])].map(source => [source.url, source])
).values())
const languages = computed(() => record.external?.languages.map(tag => languageLabel(tag, locale.value)).join(t('search.separator')))
const edition = computed(() => {
  if (!metadata) return scale.value.edition ?? record.external?.version
  if (metadata.translationStatus === 'unvalidated') return t('assess.unvalidatedEdition')
  if (displayedVersion?.versionId !== record.versionId) return metadata.edition
  if (locale.value === 'zh') return metadata.edition
  return englishAssessments[record.id]?.edition ?? (record.external?.version
    ? t('assess.importedEdition', { version: record.external.version }) : metadata.edition)
})
useHead(() => ({ title: scale.value.code + ' ' + scale.value.name }))

function download() {
  if (!bundle || !metadata?.allowRedistribution) return
  const file = new Blob([exportOsd(bundle)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = [bundle.definition.scale_info.code, ...(versions.length > 1 ? [displayedVersion?.assessmentLocale] : []), 'osd'].join('.')
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <InnerHeader />
  <main class="container page">
    <header class="detail-heading">
      <p class="result-code">
        <span class="record-code">{{ scale.code }}</span>{{ scale.topic }}<span v-if="locale === 'zh' && scale.external && scale.aliases[0]">· {{ scale.aliases[0] }}</span>
      </p>
      <h1 class="page-title">{{ scale.name }}</h1>
      <p v-if="scale.description" class="intro">{{ scale.description }}</p>
    </header>

    <div class="detail-layout">
      <div>
        <section class="info-section" aria-labelledby="profile-title">
          <h2 id="profile-title">{{ t('details.info') }}</h2>
          <dl class="facts">
            <div v-if="scale.population"><dt>{{ t('details.population') }}</dt><dd>{{ scale.population }}</dd></div>
            <div v-if="scale.recall"><dt>{{ t('details.recall') }}</dt><dd>{{ scale.recall }}</dd></div>
            <div><dt>{{ t('details.items') }}</dt><dd>{{ t('search.items', scale.itemCount) }}</dd></div>
            <div v-if="edition">
              <dt>{{ t(scale.external && !metadata ? 'details.sourceEdition' : 'details.edition') }}</dt>
              <dd>{{ edition }}</dd>
            </div>
            <div v-if="languages"><dt>{{ t('details.languages') }}</dt><dd>{{ languages }}</dd></div>
          </dl>
        </section>

        <section v-if="scale.evidence?.length" class="info-section" aria-labelledby="evidence-title">
          <h2 id="evidence-title">{{ t('details.studies') }}</h2>
          <article v-for="study in scale.evidence" :key="study.url" class="evidence">
            <h3><a :href="study.url" rel="noreferrer">{{ study.title }}</a></h3>
            <p class="muted citation">{{ study.citation }}</p>
            <p>{{ study.description }}</p>
          </article>
        </section>

        <section class="info-section" aria-labelledby="sources-title">
          <h2 id="sources-title">{{ t('details.sources') }}</h2>
          <p v-if="metadata">{{ locale === 'en' ? bundle?.definition.scale_info.license : metadata.rights }}</p>
          <p v-if="scale.external && bundle" class="citation">{{ bundle.definition.scale_info.citation }}</p>
          <p v-if="!metadata && scale.external?.license">{{ t('details.sourceLicense', { license: scale.external.license }) }}</p>
          <ul class="source-list">
            <li v-for="source in sources" :key="source.url">
              <a :href="source.url" rel="noreferrer">{{ sourceLabel(source.label, source.url, locale) }}</a>
            </li>
          </ul>
          <button v-if="metadata?.allowRedistribution" class="button button--outline" type="button" @click="download">{{ t('details.download') }}</button>
        </section>
      </div>

      <aside class="action-card" :aria-label="t('details.access')">
        <template v-if="scale.status === 'available'">
          <h2>{{ t('details.assess') }}</h2>
          <p>{{ t('details.privacy') }}</p>
          <p v-if="versions.length === 1">{{ t('details.versionLanguage', { language: languageLabel(versions[0]!.assessmentLocale, locale) }) }}</p>
          <p v-else>{{ t('details.choose') }}</p>
          <div class="version-actions">
            <NuxtLink v-for="(version, index) in orderedVersions" :key="version.versionId"
              :class="['button', index === 0 ? 'button--dark' : 'button--outline']"
              :to="localePath(assessmentPath(scale, version))" :prefetch="false">
              {{ versions.length === 1 ? t('start') : t('details.takeVersion', { language: languageLabel(version.assessmentLocale, locale) }) }}
              <span v-if="version.translationStatus === 'unvalidated'"> · {{ t('assess.unvalidatedShort') }}</span>
            </NuxtLink>
          </div>
        </template>
        <template v-else>
          <h2>{{ t('details.reference') }}</h2>
          <p>{{ scale.access?.description ?? t('details.referenceHelp') }}</p>
          <a class="button button--dark" :href="firstSource.url" rel="noreferrer">{{ scale.access?.label ?? t(scale.external ? 'details.openScales' : 'details.get') }}</a>
        </template>
      </aside>
    </div>
  </main>
</template>

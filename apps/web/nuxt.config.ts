import assessmentHolds from '../../data/scales/assessment-holds.json'
import { fileURLToPath } from 'node:url'
import { assessmentPath, assessmentVersions, scaleCatalog } from './app/lib/catalog'

const scaleDirectory = fileURLToPath(new URL('../../data/scales/', import.meta.url))
const routes = ['/', '/search/', ...scaleCatalog.flatMap(scale => [
  '/scales/' + scale.id + '/', ...assessmentVersions(scale).map(version => assessmentPath(scale, version))
])]

// Keep previously shared URLs working on the static site without serving retired forms.
const retiredRoutes: Record<string, { redirect: string }> = {}
for (const [id, hold] of Object.entries(assessmentHolds)) {
  const canonical = 'canonicalId' in hold ? hold.canonicalId : undefined
  for (const locale of ['', '/en']) {
    if (canonical) retiredRoutes[`${locale}/scales/${id}/`] = { redirect: `${locale}/scales/${canonical}/` }
    for (const version of ['', 'zh-cn/']) {
      retiredRoutes[`${locale}/assess/${id}/${version}`] = {
        redirect: canonical ? `${locale}/assess/${canonical}/${version}` : `${locale}/scales/${id}/`
      }
    }
  }
}

export default defineNuxtConfig({
  routeRules: retiredRoutes,
  compatibilityDate: '2026-11-01',
  devtools: { enabled: false },
  telemetry: false,
  modules: ['@nuxtjs/i18n'],
  i18n: {
    strategy: 'prefix_except_default',
    defaultLocale: 'zh',
    detectBrowserLanguage: false,
    baseUrl: 'https://qrkks.github.io',
    locales: [
      { code: 'zh', language: 'zh-CN', file: 'zh.json' },
      { code: 'en', language: 'en', file: 'en.json' }
    ]
  },
  css: [
    '@fontsource/instrument-serif/latin-400.css',
    '@fontsource/instrument-serif/latin-400-italic.css',
    '~/assets/main.css'
  ],
  postcss: { plugins: { autoprefixer: false, cssnano: false } },
  alias: { '#scale-data': scaleDirectory },
  app: {
    head: {
      titleTemplate: '%s · PsychoScale',
      link: [{ rel: 'icon', type: 'image/png', href: '/favicon.png' }],
      meta: [
        { name: 'referrer', content: 'no-referrer' }
      ]
    }
  },
  nitro: {
    prerender: {
      failOnError: true,
      routes: [...routes, ...routes.map(path => '/en' + path), ...Object.keys(retiredRoutes)]
    }
  }
})

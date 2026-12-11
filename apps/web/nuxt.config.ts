import { fileURLToPath } from 'node:url'
import { assessmentPath, assessmentVersions, scaleCatalog } from './app/lib/catalog'

const scaleDirectory = fileURLToPath(new URL('../../data/scales/', import.meta.url))
const routes = ['/', '/search/', ...scaleCatalog.flatMap(scale => [
  '/scales/' + scale.id + '/', ...assessmentVersions(scale).map(version => assessmentPath(scale, version))
])]

export default defineNuxtConfig({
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
      routes: [...routes, ...routes.map(path => '/en' + path)]
    }
  }
})

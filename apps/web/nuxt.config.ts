import { fileURLToPath } from 'node:url'
import catalog from '../../data/scales/catalog.json'
import imported from '../../data/scales/openscales.json'

const scaleDirectory = fileURLToPath(new URL('../../data/scales/', import.meta.url))

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: false },
  telemetry: false,
  css: [
    '@fontsource/instrument-serif/latin-400.css',
    '@fontsource/instrument-serif/latin-400-italic.css',
    '~/assets/main.css'
  ],
  postcss: { plugins: { autoprefixer: false, cssnano: false } },
  alias: { '#scale-data': scaleDirectory },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      titleTemplate: '%s · PsychoScale',
      link: [{ rel: 'icon', type: 'image/png', href: '/favicon.png' }],
      meta: [
        { name: 'description', content: '查找有来源的中文心理自评量表，免费作答并在浏览器里查看完整结果。' },
        { name: 'referrer', content: 'no-referrer' }
      ]
    }
  },
  nitro: {
    prerender: {
      failOnError: true,
      routes: [
        '/',
        '/search/',
        ...catalog.flatMap(scale => scale.status === 'available'
          ? ['/scales/' + scale.id + '/', '/assess/' + scale.id + '/']
          : ['/scales/' + scale.id + '/']),
        ...imported.map(scale => '/scales/' + scale.id + '/')
      ]
    }
  }
})

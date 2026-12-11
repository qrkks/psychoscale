<script setup lang="ts">
const { locale, t } = useI18n()
const switchPath = useSwitchLocalePath()
const target = computed(() => locale.value === 'en' ? 'zh' : 'en')
</script>

<template>
  <NuxtLink
    class="quiet-link locale-switch"
    :to="switchPath(target)"
    :lang="target === 'zh' ? 'zh-CN' : 'en'"
    :hreflang="target === 'zh' ? 'zh-CN' : 'en'"
    :aria-label="t('site.language') + ' · ' + (target === 'zh' ? '中文' : 'English')"
    :prefetch="false"
  >
    {{ target === 'zh' ? '中文' : 'English' }}
  </NuxtLink>
</template>

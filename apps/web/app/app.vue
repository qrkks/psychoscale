<script setup lang="ts">
const { t } = useI18n()
const localeHead = useLocaleHead()
useHead(() => ({
  ...localeHead.value,
  meta: [...(localeHead.value.meta ?? []), { name: 'description', content: t('site.description') }]
}))
</script>

<template>
  <NuxtPage />
</template>

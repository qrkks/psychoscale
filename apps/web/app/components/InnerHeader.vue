<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
</script>

<template>
  <header class="site-header">
    <div class="container header-inner">
      <NuxtLink class="brand" :to="localePath('/')">PsychoScale</NuxtLink>
      <div class="header-actions">
        <NuxtLink class="quiet-link" :to="localePath('/search/')">{{ t('search.title') }}</NuxtLink>
        <LocaleSwitch />
      </div>
    </div>
  </header>
</template>

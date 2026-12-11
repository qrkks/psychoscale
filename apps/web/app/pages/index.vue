<script setup lang="ts">
const { t } = useI18n()
useHead(() => ({ title: t('site.title'), titleTemplate: 'PsychoScale · %s' }))
</script>

<template>
  <main class="home">
    <div class="home-content">
      <h1 class="home-title">Psycho<span>Scale</span></h1>
      <ScaleSearch />
    </div>
    <LocaleSwitch class="home-language" />
  </main>
</template>

<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <div class="assessment-support" role="alert">
    <p><strong>{{ t('support.title') }}</strong> {{ t('support.urgent') }}</p>
    <p>{{ t('support.followUp') }}</p>
  </div>
</template>

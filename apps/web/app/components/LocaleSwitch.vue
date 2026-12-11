<script setup lang="ts">
const { locale, t } = useI18n()
const switchPath = useSwitchLocalePath()
const target = computed(() => locale.value === 'en' ? 'zh' : 'en')
const pending = useState('locale-switch-pending', () => false)

async function switchLanguage(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (pending.value) return

  pending.value = true
  try {
    await navigateTo(switchPath(target.value))
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <a
    class="quiet-link locale-switch"
    :href="switchPath(target)"
    :lang="target === 'zh' ? 'zh-CN' : 'en'"
    :hreflang="target === 'zh' ? 'zh-CN' : 'en'"
    :aria-label="t('site.language') + ' · ' + (target === 'zh' ? '中文' : 'English')"
    :aria-disabled="pending || undefined"
    @click="switchLanguage"
  >
    {{ target === 'zh' ? '中文' : 'English' }}
  </a>
</template>

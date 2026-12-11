<script setup lang="ts">
import { searchLocation } from '~/lib/catalog'

const props = defineProps<{ query?: string; status?: string }>()
const { t } = useI18n()
const localePath = useLocalePath()
const input = ref(props.query ?? '')
const ready = ref(false)
onMounted(() => { ready.value = true })
watch(() => props.query, query => { input.value = query ?? '' })

function submit() {
  return navigateTo(localePath(searchLocation(input.value, props.status ?? 'all')))
}
</script>

<template>
  <form class="search-box" role="search" @submit.prevent="submit">
    <label class="visually-hidden" for="scale-search">{{ t('search.placeholder') }}</label>
    <span class="search-icon" aria-hidden="true" />
    <input
      id="scale-search"
      v-model="input"
      type="search"
      maxlength="120"
      autocomplete="off"
      :placeholder="t('search.placeholder')"
      :disabled="!ready"
    >
    <button class="button button--dark search-submit" type="submit" :disabled="!ready">{{ t('search.submit') }}</button>
  </form>
</template>

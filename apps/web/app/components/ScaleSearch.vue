<script setup lang="ts">
import { searchLocation } from '~/lib/catalog'

const props = defineProps<{ query?: string; status?: string }>()
const input = ref(props.query ?? '')
watch(() => props.query, query => { input.value = query ?? '' })

function submit() {
  return navigateTo(searchLocation(input.value, props.status ?? 'all'))
}
</script>

<template>
  <form class="search-box" role="search" @submit.prevent="submit">
    <label class="visually-hidden" for="scale-search">搜索量表或日常困扰</label>
    <span class="search-icon" aria-hidden="true" />
    <input
      id="scale-search"
      v-model="input"
      type="search"
      maxlength="120"
      autocomplete="off"
      placeholder="搜索量表或日常困扰"
    >
    <button class="button button--dark search-submit" type="submit">搜索</button>
  </form>
</template>

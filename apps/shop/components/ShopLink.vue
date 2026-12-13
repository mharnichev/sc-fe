<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { shopDestination } from '~/utils/shopPaths'

defineProps<{ to: RouteLocationRaw }>()
const { locale } = useShopLocale()
</script>

<template>
  <NuxtLink :to="shopDestination(to, locale)"><slot /></NuxtLink>
</template>

<script setup lang="ts">
import ShopEditorialEditor from '~/components/shopEditorial/ShopEditorialEditor.vue'

const route = useRoute()
const pageId = Number(route.params.id)
if (!Number.isSafeInteger(pageId) || pageId < 1) {
  throw createError({ statusCode: 404, statusMessage: 'Editorial page not found' })
}
</script>

<template>
  <ShopEditorialEditor :page-id="pageId" />
</template>

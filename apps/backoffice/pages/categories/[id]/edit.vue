<script setup lang="ts">
const route = useRoute()
const categoryId = Number(route.params.id)
if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
  throw createError({ statusCode: 404, statusMessage: 'Category not found' })
}
</script>

<template>
  <CategoryEditor :category-id="categoryId" />
</template>

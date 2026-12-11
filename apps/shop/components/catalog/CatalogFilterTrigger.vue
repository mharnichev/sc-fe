<script setup lang="ts">
withDefaults(defineProps<{
  count?: number
  disabled?: boolean
}>(), {
  count: 0,
  disabled: false,
})

const { terms } = useShopLocale()
</script>

<template>
  <BaseButton
    class="catalog-filter-trigger"
    type="button"
    :label="terms.catalog.filters"
    variant="dark"
    size="sm"
    :disabled="disabled"
    :aria-label="terms.catalog.filters"
  >
    <template #leading>
      <BaseIcon name="filter" size="xxs" />
    </template>
    <template v-if="count" #trailing>
      <span class="catalog-filter-trigger__count sc-control-label">{{ count }}</span>
    </template>
  </BaseButton>
</template>

<style scoped>
.catalog-filter-trigger {
  min-height: 2.5rem;
}

@media (width >= 768px) {
  .catalog-filter-trigger {
    padding-inline: 0.65rem;
  }
}

.catalog-filter-trigger__count {
  font-size: 0.7em;
  opacity: 0.8;
}
</style>

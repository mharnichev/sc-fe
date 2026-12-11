<script setup lang="ts">
const props = defineProps<{
  id: string
  label: string
  tabs: Array<{ value: string; label: string }>
}>()
const model = defineModel<string>({ required: true })
const tabList = ref<HTMLElement | null>(null)

const navigate = (event: KeyboardEvent, index: number) => {
  let next = index
  if (event.key === 'ArrowRight') next = (index + 1) % props.tabs.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + props.tabs.length) % props.tabs.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = props.tabs.length - 1
  else return
  event.preventDefault()
  model.value = props.tabs[next]!.value
  void nextTick(() => {
    const tab = tabList.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]
    tab?.focus({ preventScroll: true })
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}
</script>

<template>
  <div ref="tabList" class="base-tabs" role="tablist" :aria-label="label">
    <BaseButton
      v-for="(tab, index) in tabs"
      :id="`${id}-tab-${tab.value}`"
      :key="tab.value"
      :label="tab.label"
      type="button"
      variant="text"
      role="tab"
      :aria-selected="model === tab.value"
      :aria-controls="`${id}-panel-${tab.value}`"
      :tabindex="model === tab.value ? 0 : -1"
      @click="model = tab.value"
      @keydown="navigate($event, index)"
    />
  </div>
</template>

<style scoped>
.base-tabs {
  --base-tabs-gutter: 1rem;
  display: flex;
  min-width: 0;
  gap: 0.25rem;
  border-bottom: 1px solid #e5e5e5;
}
.base-tabs .sc-button {
  min-width: 0;
  text-decoration: none;
  flex: 1;
  padding-inline: 0.4rem;
  padding-block: 0.25rem;
  border-radius: 0;
  border-bottom: 2px solid transparent;
}
.base-tabs .sc-button[aria-selected="true"] {
  border-bottom-color: currentColor;
}

.base-tabs .sc-button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

@media (max-width: 519px) {
  .base-tabs {
    --base-tabs-gutter: 0.5rem;
  }
}

@media (max-width: 575px) {
  .base-tabs {
    width: calc(100% + var(--base-tabs-gutter) + var(--base-tabs-gutter));
    margin-inline: calc(0rem - var(--base-tabs-gutter));
    padding: 0.375rem var(--base-tabs-gutter);
    overflow-x: auto;
    scroll-padding-inline: var(--base-tabs-gutter);
    overscroll-behavior-inline: contain;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .base-tabs::-webkit-scrollbar {
    display: none;
  }

  .base-tabs .sc-button {
    flex: 1 0 0;
    min-width: max-content;
    min-height: 2.75rem;
    white-space: nowrap;
  }
}
</style>

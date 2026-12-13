<script setup lang="ts">
import { sanitizeInput } from '~/utils/inputSafety'
const onSearchInput = (event: Event) => {
  if ((event as InputEvent).isComposing) return
  const input = event.target as HTMLInputElement
  input.value = sanitizeInput(input.value, 'search')
  isSearchFocus.value = true
  emit('active-change', true)
  searchTerm.value = input.value
}
import type { CategoryTreeNodeDto } from '@shared-types'

const TYPE_MS = 95
const ERASE_MS = 45
const PAUSE_MS = 1200

const props = withDefaults(defineProps<{
  categoryTree?: CategoryTreeNodeDto[]
  variant?: 'desktop' | 'modal'
  autofocus?: boolean
}>(), {
  categoryTree: () => [],
  variant: 'desktop',
  autofocus: false,
})

const emit = defineEmits<{
  'active-change': [value: boolean]
  close: [restoreFocus?: boolean]
}>()

const { locale, terms, localizedPath } = useShopLocale()
const {
  searchTerm,
  suggestions,
  normalizedSearchTerm,
  hasSearchQuery,
  isSearchLoading,
  restorePreviousSearch,
  clearSearch,
} = useProductSearch(6)

const searchInput = ref<HTMLInputElement | null>(null)
const searchPanel = ref<HTMLElement | null>(null)
const panelId = `shop-search-results-${useId()}`
const isSearchFocus = ref(props.variant === 'modal')
const searchPlaceholderText = ref('')
const isDeletingPlaceholder = ref(false)
const activePlaceholderSampleIndex = ref(0)
const activePlaceholderCharIndex = ref(0)
let placeholderTimer: ReturnType<typeof setTimeout> | undefined
let closeTimer: ReturnType<typeof setTimeout> | undefined

const searchSamples = computed(() => terms.value.header.searchSamples)
const animatedSearchPlaceholder = computed(() => {
  if (isSearchFocus.value || searchTerm.value) return terms.value.header.searchPlaceholder
  return searchPlaceholderText.value || terms.value.header.searchPlaceholder
})
const isSearchResultVisible = computed(() =>
  hasSearchQuery.value && (props.variant === 'modal' || isSearchFocus.value),
)

const prefersReducedMotion = () => {
  if (!import.meta.client) return true
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false
}

const stopSearchPlaceholderTyping = (reset = false) => {
  if (placeholderTimer) {
    clearTimeout(placeholderTimer)
    placeholderTimer = undefined
  }
  if (!reset) return

  searchPlaceholderText.value = ''
  isDeletingPlaceholder.value = false
  activePlaceholderCharIndex.value = 0
}

const tickSearchPlaceholder = () => {
  if (!import.meta.client || props.variant === 'modal' || isSearchFocus.value || searchTerm.value || prefersReducedMotion()) return

  const samples = searchSamples.value
  const sample = samples[activePlaceholderSampleIndex.value] || terms.value.header.searchPlaceholder

  if (!isDeletingPlaceholder.value) {
    if (activePlaceholderCharIndex.value < sample.length) {
      activePlaceholderCharIndex.value += 1
      searchPlaceholderText.value = sample.slice(0, activePlaceholderCharIndex.value)
      placeholderTimer = setTimeout(tickSearchPlaceholder, TYPE_MS)
      return
    }

    placeholderTimer = setTimeout(() => {
      isDeletingPlaceholder.value = true
      tickSearchPlaceholder()
    }, PAUSE_MS)
    return
  }

  if (activePlaceholderCharIndex.value > 0) {
    activePlaceholderCharIndex.value -= 1
    searchPlaceholderText.value = sample.slice(0, activePlaceholderCharIndex.value)
    placeholderTimer = setTimeout(tickSearchPlaceholder, ERASE_MS)
    return
  }

  isDeletingPlaceholder.value = false
  activePlaceholderSampleIndex.value = (activePlaceholderSampleIndex.value + 1) % Math.max(samples.length, 1)
  placeholderTimer = setTimeout(tickSearchPlaceholder, TYPE_MS)
}

const startSearchPlaceholderTyping = () => {
  stopSearchPlaceholderTyping()
  if (!import.meta.client || props.variant === 'modal' || isSearchFocus.value || searchTerm.value || prefersReducedMotion()) return
  placeholderTimer = setTimeout(tickSearchPlaceholder, TYPE_MS)
}

const focusSearch = () => {
  if (closeTimer) clearTimeout(closeTimer)
  stopSearchPlaceholderTyping()
  restorePreviousSearch()
  isSearchFocus.value = true
  emit('active-change', true)
}

const closeSearch = () => {
  if (closeTimer) clearTimeout(closeTimer)
  isSearchFocus.value = false
  searchInput.value?.blur()
  emit('active-change', false)
  if (!searchTerm.value) startSearchPlaceholderTyping()
}

const closeDesktopSearchOnResize = () => {
  if (props.variant !== 'desktop' || window.innerWidth >= 768 || !isSearchFocus.value) return
  const focused = document.activeElement
  if (focused instanceof HTMLElement && searchPanel.value?.contains(focused)) focused.blur()
  closeSearch()
}

const closeSearchSoon = () => {
  if (props.variant === 'modal') return
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = setTimeout(closeSearch, 160)
}

const dismissSearch = () => {
  closeSearch()
  emit('close', true)
  if (props.variant === 'desktop') {
    searchInput.value?.focus()
    isSearchFocus.value = false
    emit('active-change', false)
  }
}

const cancelSearchClose = () => {
  if (closeTimer) clearTimeout(closeTimer)
}

const focusSearchResults = (event: KeyboardEvent) => {
  if (props.variant !== 'desktop' || !isSearchResultVisible.value) return
  const firstResult = searchPanel.value?.querySelector<HTMLElement>('.header-search__result a[href], .header-search__result button:not(:disabled):not(.header-search__close)')
  if (!firstResult) return
  event.preventDefault()
  firstResult.focus()
  cancelSearchClose()
}

const submitSearch = async (value = searchTerm.value) => {
  const q = value.trim()
  closeSearch()
  emit('close')
  await navigateTo({ path: localizedPath('/catalog'), query: q ? { q } : undefined })
}

const selectResult = () => {
  closeSearch()
  emit('close')
}

watch([isSearchFocus, searchTerm], ([isFocus, term]) => {
  if (isFocus || term) {
    stopSearchPlaceholderTyping()
    return
  }
  startSearchPlaceholderTyping()
})

watch(locale, () => {
  stopSearchPlaceholderTyping(true)
  activePlaceholderSampleIndex.value = 0
  startSearchPlaceholderTyping()
})

onMounted(async () => {
  if (props.variant === 'desktop') {
    window.addEventListener('resize', closeDesktopSearchOnResize, { passive: true })
    closeDesktopSearchOnResize()
  }
  if (props.autofocus) {
    await nextTick()
    searchInput.value?.focus()
    return
  }
  startSearchPlaceholderTyping()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', closeDesktopSearchOnResize)
  if (closeTimer) clearTimeout(closeTimer)
  stopSearchPlaceholderTyping()
})

defineExpose({ closeSearch })
</script>

<template>
  <form
    :class="['header-search', `header-search--${variant}`, { 'is-active': isSearchFocus || searchTerm }]"
    role="search"
    @submit.prevent="submitSearch()"
    @keydown.esc.stop.prevent="dismissSearch"
  >
    <div class="header-search__control">
      <input
        ref="searchInput"
        :value="searchTerm"
        maxlength="120"
        @input="onSearchInput"
        @compositionend="onSearchInput"
        class="header-search__field"
        type="search"
        :aria-label="terms.header.searchPlaceholder"
        :aria-controls="isSearchResultVisible ? panelId : undefined"
        :placeholder="animatedSearchPlaceholder"
        autocomplete="off"
        @focus="focusSearch"
        @blur="closeSearchSoon"
        @keydown.esc.stop.prevent="dismissSearch"
        @keydown.down="focusSearchResults"
      >

      <button
        v-if="searchTerm"
        type="button"
        class="header-search__clear"
        :aria-label="terms.common.clear"
        @pointerdown.prevent
        @focus="cancelSearchClose"
        @blur="closeSearchSoon"
        @click.stop="clearSearch"
      >
        <BaseIcon name="close" size="xxs" />
      </button>

      <button
        type="submit"
        class="header-search__submit"
        :class="{ 'is-active': normalizedSearchTerm.length > 2 }"
        :aria-label="terms.common.search"
        @focus="cancelSearchClose"
        @blur="closeSearchSoon"
        @keydown.tab="!$event.shiftKey && focusSearchResults($event)"
        @keydown.down="focusSearchResults"
      >
        <BaseIcon name="search" size="xxs" />
      </button>
    </div>

    <ClientOnly>
    <Teleport to="#shop-header-search-results" :disabled="variant === 'modal'" defer>
      <Transition name="search-panel">
        <div
          v-if="isSearchResultVisible"
          :id="panelId"
          ref="searchPanel"
          class="header-search__panel"
          :class="{ 'header-search__panel--desktop': variant === 'desktop' }"
          @focusin="cancelSearchClose"
          @focusout="closeSearchSoon"
          @keydown.esc.stop.prevent="dismissSearch"
        >
          <div :class="{ 'site-container header-search__panel-container': variant === 'desktop' }">
            <HeaderSearchResults
              class="header-search__result"
              :query="normalizedSearchTerm"
              :loading="isSearchLoading"
              :results="suggestions"
              :category-tree="categoryTree"
              @select="selectResult"
              @suggestion="submitSearch"
            >
              <template v-if="variant === 'desktop'" #heading-actions>
                <BaseButton class="header-search__close" variant="outline-dark" size="sm" shape="circle" :aria-label="terms.common.closeDialog" @click="dismissSearch">
                  <BaseIcon name="close" size="xxs" />
                </BaseButton>
              </template>
            </HeaderSearchResults>
          </div>
        </div>
      </Transition>
    </Teleport>
    </ClientOnly>
  </form>
</template>

<style scoped>
.header-search {
  position: relative;
  width: min(100%, 25rem);
  min-width: 14rem;
}

.header-search.is-active {
  z-index: 84;
}

.header-search__control {
  position: relative;
  display: flex;
  width: 100%;
  border-radius: 6px;
  overflow: hidden;
  background: var(--shop-header-search-surface, rgb(23 23 23 / 0.025));
  -webkit-backdrop-filter: var(--shop-header-search-blur, none);
  backdrop-filter: var(--shop-header-search-blur, none);
  transition:
    background-color var(--shop-header-theme-duration, 180ms) ease,
    -webkit-backdrop-filter var(--shop-header-theme-duration, 180ms) ease,
    backdrop-filter var(--shop-header-theme-duration, 180ms) ease;
}

.header-search__control:focus-within {
  background: rgb(23 23 23 / 0.05);
}

.header-search__field {
  position: relative;
  z-index: 1;
  width: 100%;
  min-width: 0;
  min-height: 2.5rem;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0 2.9rem 0 0.9rem;
  color: var(--shop-header-search-ink, #0a0a0a);
  transition: color var(--shop-header-theme-duration, 180ms) ease;
  font-size: 0.9rem;
  outline: none;
}

.header-search__control:has(.header-search__clear) .header-search__field {
  padding-right: 5.5rem;
}

.header-search__field::-webkit-search-cancel-button {
  display: none;
  appearance: none;
  -webkit-appearance: none;
}

.header-search__field::-ms-clear {
  display: none;
}

.header-search__field::placeholder {
  color: var(--shop-header-search-ink, rgb(82 82 82 / 0.72));
  transition: color var(--shop-header-theme-duration, 180ms) ease;
}

.header-search__clear {
  position: absolute;
  top: 0;
  right: 3.4rem;
  bottom: 0;
  z-index: 2;
  display: inline-flex;
  width: 1.75rem;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: #737373;
  cursor: pointer;
  transition: color 180ms ease;
}

.header-search__clear:hover,
.header-search__clear:focus-visible {
  color: #0a0a0a;
}

.header-search__clear:focus-visible {
  outline: 1px solid currentColor;
  outline-offset: -0.25rem;
}

.header-search__submit {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 2;
  display: inline-flex;
  width: 2.9rem;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: var(--shop-header-search-ink, #0a0a0a);
}

.header-search__submit {
  right: 0;
  background: var(--shop-header-search-submit-surface, var(--sc-surface-muted));
  transition:
    background-color var(--shop-header-theme-duration, 180ms) ease,
    color var(--shop-header-theme-duration, 180ms) ease;
}

.header-search__submit.is-active {
  background: #0a0a0a;
  color: #ffffff;
}

.header-search__submit:focus-visible {
  outline: none;
}

.header-search__result {
  position: relative;
  width: 100%;
}

.header-search__panel--desktop {
  position: absolute;
  top: 100%;
  right: 0;
  left: 0;
  z-index: 84;
  max-height: calc(100dvh - var(--shop-header-offset, 8rem) - 1rem);
  overflow-y: auto;
  background: #ffffff;
}

.header-search__panel-container {
  position: relative;
  padding-block: 1rem;
}

.header-search__panel--desktop .header-search__result {
  overflow: visible;
  max-height: none;
  padding: 0;
}

.header-search__panel--desktop :deep(.header-search-results__products.catalog-product-grid) {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.search-panel-enter-active,
.search-panel-leave-active {
  transition: opacity 220ms ease, transform 260ms ease;
}

.search-panel-enter-from,
.search-panel-leave-to {
  opacity: 0;
  transform: translateY(-1rem);
}

@media (prefers-reduced-motion: reduce) {
  .search-panel-enter-active,
  .search-panel-leave-active { transition: none; }
}

.header-search--modal {
  width: 100%;
  min-width: 0;
}

.header-search--modal .header-search__control {
  border: 0;
  background: #ffffff;
}

.header-search--modal .header-search__field {
  min-height: 3rem;
}

.header-search--modal .header-search__result {
  position: relative;
  inset: auto;
  width: 100%;
  max-height: calc(100dvh - 8.5rem);
  margin-top: 0.75rem;
  border: 0;
}
</style>

<script setup lang="ts">
import { ArrowRightOnRectangleIcon, UserIcon } from '@heroicons/vue/24/outline'
import type { NavigationMenuInput, ModalEvents } from '../../../utils/modal-registry'

defineProps<NavigationMenuInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'navigation.menu'>>()
const auth = useAuthStore()
const route = useRoute()
</script>

<template>
  <BaseModal :model-value="modelValue" bottom-sheet max-width-class="max-w-2xl" aria-label="Навігація"
    @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')">
    <template #head="{ close, titleId }">
      <ModalHeading :title-id="titleId" close-label="Закрити меню" @close="close">Навігація</ModalHeading>
    </template>
    <template #body>
      <div v-if="auth.user" class="mb-4 flex min-w-0 items-center gap-3">
        <MasterProfileAvatar v-if="linkedMaster" :master-id="linkedMaster.id" :master="linkedMaster" :name="profileName">
          <template #fallback><UserIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" /></template>
        </MasterProfileAvatar>
        <UserIcon v-else class="h-9 w-9 text-ui-secondary" aria-hidden="true" />
        <div class="min-w-0">
          <p class="break-words text-sm font-semibold text-ui-primary">{{ profileName }}</p>
          <p class="text-xs text-ui-secondary">{{ profilePosition }}</p>
        </div>
      </div>
      <nav class="grid gap-4">
        <section
          v-for="section in menuSections"
          :key="section.title"
          class="border-t border-[var(--bo-border)] pt-4 first:border-t-0 first:pt-0"
        >
          <p class="type-eyebrow mb-2 px-3 text-[0.7rem] text-[var(--bo-text-muted)]">
            {{ section.title }}
          </p>
          <div class="grid gap-2">
            <NuxtLink
              v-for="link in section.links"
              :key="link.to"
              :to="link.to"
              @click="emit('update:modelValue', false)"
              class="flex min-h-11 items-center gap-3 rounded-2xl px-3 py-2 text-sm transition"
              :class="isActive(link.to) ? 'bg-[var(--bo-control)] font-semibold' : 'text-[var(--bo-text-secondary)] hover:bg-[var(--bo-control)]'"
              :aria-current="route.path === link.to ? 'page' : undefined"
            >
              <component :is="link.icon" class="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{{ link.label }}</span>
            </NuxtLink>
          </div>
        </section>
      </nav>
      <BaseButton
        v-if="auth.user"
        variant="secondary"
        class="mt-4 min-h-11 w-full"
        @click="logout"
      >
        <ArrowRightOnRectangleIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>Вийти</span>
      </BaseButton>
      <AppInstallHelp v-if="auth.user" />
    </template>
  </BaseModal>
</template>

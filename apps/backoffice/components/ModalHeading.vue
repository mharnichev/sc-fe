<script setup lang="ts">
defineProps<{ disabled?: boolean }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <h2 class="min-w-0 break-words font-semibold"><slot /></h2>
    <ModalCloseButton class="shrink-0" :disabled="disabled" @click="$emit('close')" />
  </div>
</template>

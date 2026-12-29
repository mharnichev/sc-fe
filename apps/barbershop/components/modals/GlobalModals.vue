<script setup lang="ts">
const entries = useScopedModals()
const ScopedModals = () => Array.from(entries.values())
</script>

<template>
  <ScopedModals />
</template>

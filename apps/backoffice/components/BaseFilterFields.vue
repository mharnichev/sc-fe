<script setup lang="ts">
import { provide } from 'vue'
provide('backofficeFilterPanel', true)
</script>

<template>
  <div><slot /></div>
</template>

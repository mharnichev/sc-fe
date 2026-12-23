<script setup lang="ts">
import { DocumentTextIcon } from '@heroicons/vue/24/outline'
import type { PosCheckout, PosSaleDetail } from '~/types/posSale'

const props = defineProps<{ sale: PosSaleDetail | PosCheckout }>()
const { canPrint, printBusy, printError, print } = usePosReceipt(() => props.sale, true)
</script>

<template>
  <BaseButton v-if="canPrint" variant="ghost" size="lg" :loading="printBusy" @click="print">
    <DocumentTextIcon class="h-5 w-5" aria-hidden="true" />Відкрити чек
  </BaseButton>
  <BaseNotice v-if="printError" tone="danger" role="alert">{{ printError }}</BaseNotice>
</template>

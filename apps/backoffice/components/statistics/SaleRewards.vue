<script setup lang="ts">
import { salesMoney, type ProductSale } from '~/utils/productSales'

defineProps<{ sale: ProductSale }>()
const assetUrl = useAssetUrl()
</script>

<template>
  <div class="space-y-2 text-sm">
    <div v-for="master in sale.masters" :key="master.master_id" class="flex items-center gap-2 text-left">
      <MasterProfileAvatar :master-id="master.master_id" :name="master.name" :avatar-url="assetUrl(master.avatar_url)" />
      <div class="min-w-0">
        <p class="whitespace-normal break-words text-xs text-ui-secondary">{{ master.name }}</p>
        <BaseBadge v-if="master.amount_minor == null" tone="warning">До звірки</BaseBadge>
        <b v-else>{{ salesMoney(master.amount_minor) }}</b>
      </div>
    </div>
    <p v-if="!sale.masters?.length || (sale.masters.length > 1 && sale.rewards_minor != null) || (sale.rewards_minor == null && sale.masters.every(m => m.amount_minor != null))">
      <BaseBadge v-if="sale.rewards_minor == null" tone="warning">До звірки</BaseBadge>
      <b v-else>{{ salesMoney(sale.rewards_minor) }}</b>
    </p>
  </div>
</template>

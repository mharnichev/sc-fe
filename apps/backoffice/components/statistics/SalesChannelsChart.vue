<script setup lang="ts">
import { BuildingStorefrontIcon, GlobeAltIcon } from '@heroicons/vue/24/outline'
import { salesChannels, salesMoney, type ProductSalesReport } from '~/utils/productSales'

const props = defineProps<{ channels: ProductSalesReport['channels'] }>()
const maximum = computed(() => Math.max(1, ...props.channels.flatMap(row => [row.gross_minor, row.refunds_minor])))
const series = [
  { key: 'gross_minor', label: 'Продажі', color: 'bg-[var(--bo-success)]' },
  { key: 'refunds_minor', label: 'Повернення', color: 'bg-[var(--bo-danger)]' },
] as const
</script>

<template>
  <BaseCard padding="sm" as="section" class="space-y-4">
    <h2 class="font-semibold">Продажі та повернення за каналами</h2>
    <div class="grid gap-5 lg:grid-cols-2">
      <div v-for="row in channels" :key="row.channel" class="min-w-0 space-y-2 text-sm tabular-nums">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <h3 class="flex items-center gap-1.5 font-medium">
            <component :is="row.channel === 'shop' ? GlobeAltIcon : BuildingStorefrontIcon" class="size-4 text-ui-accent" />
            {{ salesChannels[row.channel] }}
          </h3>
          <span class="text-xs text-ui-secondary">Виторг <b class="text-sm text-ui-primary">{{ salesMoney(row.gross_minor - row.refunds_minor) }}</b></span>
        </div>
        <div v-for="item in series" :key="item.key" class="grid grid-cols-[auto_minmax(2rem,1fr)_auto] items-center gap-2 text-xs">
          <span class="w-20 text-ui-secondary">{{ item.label }}</span>
          <div aria-hidden="true" class="h-2.5 overflow-hidden rounded-full bg-current/10">
            <div class="h-full rounded-full" :class="item.color" :style="{ width: row[item.key] / maximum * 100 + '%' }" />
          </div>
          <span class="min-w-20 text-right">{{ salesMoney(row[item.key]) }}</span>
        </div>
      </div>
    </div>
  </BaseCard>
</template>

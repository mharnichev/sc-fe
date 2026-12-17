<script setup lang="ts">
interface EmailProps {
  address: string
  subject?: string
}

const props = defineProps<EmailProps>()
const parts = computed(() => props.address.split('@'))
const ready = ref(false)
onMounted(() => { ready.value = true })

// Keep the address copyable in static HTML. Only the browser creates the mailto link.
const href = computed(() => {
  if (!ready.value) return undefined
  const query = props.subject ? '?subject=' + encodeURIComponent(props.subject) : ''
  return 'mailto:' + props.address + query
})
</script>

<template>
  <a :href="href">
    <slot name="icon" />
    <slot :mailbox="parts[0]" :domain="parts[1]"><span>{{ parts[0] }}<wbr>@<wbr>{{ parts[1] }}</span></slot>
  </a>
</template>

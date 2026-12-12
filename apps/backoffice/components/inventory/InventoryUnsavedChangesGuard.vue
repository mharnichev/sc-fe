<script setup lang="ts">
const props = defineProps<{
  dirty: boolean
  busy?: boolean
  documentId?: number | null
  guardDocumentChanges?: boolean
}>()

const ask = useConfirm()
const requestLeave = () => {
  if (props.busy) return false
  if (!props.dirty) return true
  return ask({
    title: 'Залишити сторінку?',
    message: 'На сторінці є незбережені дані. Якщо ви підете, ці зміни буде втрачено. Збережені рядки та чернетки залишаться доступними.',
    confirmLabel: 'Вийти без збереження',
    cancelLabel: 'Залишитися',
    destructive: true,
  })
}

onBeforeRouteLeave(requestLeave)
onBeforeRouteUpdate((to, from) => {
  if (!props.guardDocumentChanges || to.query.id === from.query.id) return true
  // Creating a draft adds its saved ID to the URL without discarding the form.
  if (props.documentId && to.query.id === String(props.documentId)) return true
  return requestLeave()
})

const beforeUnload = (event: BeforeUnloadEvent) => {
  if (!props.dirty && !props.busy) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<template />

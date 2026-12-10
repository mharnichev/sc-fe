<script setup lang="ts">
const props = defineProps<{ pageName: string }>()
const title = defineModel<string | null>('title', { required: true })
const description = defineModel<string | null>('description', { required: true })
const discoverable = defineModel<boolean>('discoverable', { required: true })

const titleLength = computed(() => (title.value?.trim() || '').length)
const descriptionLength = computed(() => (description.value?.trim() || '').length)
</script>

<template>
  <div class="space-y-3">
    <BaseInput v-model="title" label="Заголовок для пошуку" :placeholder="props.pageName" />
    <p v-if="titleLength > 60" class="text-xs text-ui-secondary">
      {{ titleLength }} символів. Довгий заголовок може обрізатися. Поставте назву або головну відмінність на початок.
    </p>
    <BaseTextarea v-model="description" label="Опис для пошуку" rows="3" hint="Коротко напишіть, що є на сторінці й чим це корисно покупцеві." />
    <p v-if="descriptionLength > 160" class="text-xs text-ui-secondary">
      {{ descriptionLength }} символів. Першого речення має вистачити, якщо пошук покаже тільки частину опису.
    </p>
    <p class="text-xs text-ui-muted">Якщо залишити поля порожніми, сайт використає назву та опис сторінки.</p>
    <BaseField label="Видимість у пошуку" hint="Застосовується до опублікованих сторінок. Приховування з пошуку не вимикає саму сторінку." as="div">
      <BaseToggle v-model="discoverable" label="Показувати сторінку в пошуку" />
    </BaseField>
  </div>
</template>

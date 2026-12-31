<script setup lang="ts">
import type {
  BlogEditorialLocale,
  BlogEditorialPost,
  BlogEditorialPostWritePayload,
} from '~/types/blogEditorial'

const props = withDefaults(defineProps<{
  initialPost?: BlogEditorialPost | null
  mode: 'create' | 'edit'
  saving?: boolean
  publishing?: boolean
  error?: string | null
}>(), {
  initialPost: null,
  saving: false,
  publishing: false,
  error: null,
})

const emit = defineEmits<{
  save: [payload: BlogEditorialPostWritePayload]
  publish: [payload: BlogEditorialPostWritePayload]
  unpublish: [payload: BlogEditorialPostWritePayload]
}>()

const locale = ref<BlogEditorialLocale>('uk')
const form = reactive<BlogEditorialPostWritePayload>({
  slug: '',
  title_uk: '',
  title_en: '',
  summary_uk: '',
  summary_en: '',
  body_uk: '',
  body_en: '',
  seo_title_uk: '',
  seo_title_en: '',
  seo_description_uk: '',
  seo_description_en: '',
  cover_url: '',
  cover_alt_uk: '',
  cover_alt_en: '',
  is_noindex: false,
})

const applyInitialPost = (post: BlogEditorialPost | null | undefined) => {
  if (!post) return
  form.slug = post.slug
  form.title_uk = post.title.uk || ''
  form.title_en = post.title.en || ''
  form.summary_uk = post.summary.uk || ''
  form.summary_en = post.summary.en || ''
  form.body_uk = post.body.uk || ''
  form.body_en = post.body.en || ''
  form.seo_title_uk = post.seo_title.uk || ''
  form.seo_title_en = post.seo_title.en || ''
  form.seo_description_uk = post.seo_description.uk || ''
  form.seo_description_en = post.seo_description.en || ''
  form.cover_url = post.cover_url || ''
  form.cover_alt_uk = post.cover_alt.uk || ''
  form.cover_alt_en = post.cover_alt.en || ''
  form.is_noindex = post.is_noindex
}

watch(() => props.initialPost, applyInitialPost, { immediate: true })

const activeFields = computed(() => locale.value === 'uk'
  ? {
      title: 'title_uk' as const,
      summary: 'summary_uk' as const,
      body: 'body_uk' as const,
      seoTitle: 'seo_title_uk' as const,
      seoDescription: 'seo_description_uk' as const,
      coverAlt: 'cover_alt_uk' as const,
    }
  : {
      title: 'title_en' as const,
      summary: 'summary_en' as const,
      body: 'body_en' as const,
      seoTitle: 'seo_title_en' as const,
      seoDescription: 'seo_description_en' as const,
      coverAlt: 'cover_alt_en' as const,
    })

const currentPayload = (): BlogEditorialPostWritePayload => ({
  ...form,
  slug: form.slug?.trim() || undefined,
  title_uk: form.title_uk.trim(),
  title_en: form.title_en?.trim() || null,
  summary_uk: form.summary_uk?.trim() || null,
  summary_en: form.summary_en?.trim() || null,
  body_uk: form.body_uk?.trim() || null,
  body_en: form.body_en?.trim() || null,
  seo_title_uk: form.seo_title_uk?.trim() || null,
  seo_title_en: form.seo_title_en?.trim() || null,
  seo_description_uk: form.seo_description_uk?.trim() || null,
  seo_description_en: form.seo_description_en?.trim() || null,
  cover_url: form.cover_url?.trim() || null,
  cover_alt_uk: form.cover_alt_uk?.trim() || null,
  cover_alt_en: form.cover_alt_en?.trim() || null,
})

const submit = () => emit('save', currentPayload())
const hasPublicCopy = computed(() => Boolean(form.title_uk.trim() && form.summary_uk?.trim() && form.body_uk?.trim()))

const titleLabel = computed(() => locale.value === 'uk' ? 'Назва статті українською' : 'Назва статті англійською')
const bodyLabel = computed(() => locale.value === 'uk' ? 'Текст статті українською' : 'Текст статті англійською')
const localeDescription = computed(() => locale.value === 'uk'
  ? 'Порожній англійський переклад показуватиме український текст.'
  : 'Порожній український текст показуватиме англійський переклад.')
</script>

<template>
  <form class="space-y-5" @submit.prevent="submit">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex rounded-full border border-ui bg-ui-surface p-1" role="group" aria-label="Мова матеріалу">
        <BaseButton variant="ghost"
          v-for="item in (['uk', 'en'] as const)"
          :key="item"
          type="button"
          class="min-h-11 rounded-full px-4 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          :class="locale === item ? 'bg-ui-active text-ui-primary' : 'text-ui-secondary hover:bg-ui-hover'"
          :aria-pressed="locale === item"
          @click="locale = item"
        >
          {{ item === 'uk' ? 'Українська' : 'English' }}
        </BaseButton>
      </div>
      <p class="text-sm text-ui-secondary">{{ localeDescription }}</p>
    </div>

    <p v-if="error" class="rounded-xl border border-ui-danger bg-ui-danger-surface px-4 py-3 text-sm text-ui-danger" role="alert">
      {{ error }}
    </p>

    <section class="space-y-4">
      <BaseInput
        v-model="form[activeFields.title]"
        :label="titleLabel"
        required
        maxlength="255"
        autocomplete="off"
      />
      <BaseField
        :label="locale === 'uk' ? 'Короткий опис українською' : 'Короткий опис англійською'"
        hint="Показується в картці матеріалу та використовується як SEO-опис за замовчуванням."
      >
        <textarea
          v-model="form[activeFields.summary]"
          rows="3"
          maxlength="1000"
          class="base-control min-h-24 w-full resize-y px-4 py-3 text-sm"
        />
      </BaseField>
      <BaseField
        :label="bodyLabel"
        hint="Розділяйте абзаци порожнім рядком. Текст відображатиметься без HTML."
      >
        <textarea
          v-model="form[activeFields.body]"
          rows="14"
          maxlength="200000"
          class="base-control min-h-72 w-full resize-y px-4 py-3 text-sm leading-7"
        />
      </BaseField>
    </section>

    <section class="space-y-4 border-t border-ui pt-5">
      <h2 class="text-base font-semibold text-ui-primary">Пошукова оптимізація</h2>
      <BaseInput
        v-model="form[activeFields.seoTitle]"
        :label="locale === 'uk' ? 'SEO-заголовок українською' : 'SEO-заголовок англійською'"
        maxlength="255"
      />
      <BaseField :label="locale === 'uk' ? 'SEO-опис українською' : 'SEO-опис англійською'">
        <textarea
          v-model="form[activeFields.seoDescription]"
          rows="3"
          maxlength="500"
          class="base-control min-h-24 w-full resize-y px-4 py-3 text-sm"
        />
      </BaseField>
      <BaseInput
        v-model="form.slug"
        label="URL матеріалу"
        hint="Під час створення залиште поле порожнім, щоб створити URL з української назви. Зміна опублікованого URL створить перенаправлення."
        maxlength="160"
        autocomplete="off"
      />
      <BaseToggle v-model="form.is_noindex">
        Не додавати матеріал до індексу пошукових систем
      </BaseToggle>
    </section>

    <section class="space-y-4 border-t border-ui pt-5">
      <h2 class="text-base font-semibold text-ui-primary">Обкладинка</h2>
      <BaseInput
        v-model="form.cover_url"
        label="Посилання на зображення"
        hint="Приймається шлях на цьому сайті або посилання HTTP чи HTTPS."
        type="text"
        maxlength="2048"
      />
      <BaseInput
        v-model="form[activeFields.coverAlt]"
        :label="locale === 'uk' ? 'Альтернативний текст українською' : 'Альтернативний текст англійською'"
        maxlength="500"
      />
    </section>

    <p v-if="mode === 'edit' && !hasPublicCopy" class="text-sm text-ui-secondary">
      Для публікації потрібні назва, короткий опис і текст статті українською.
    </p>
    <div class="flex flex-wrap items-center gap-3 border-t border-ui pt-5">
      <BaseButton
        type="submit"
        :disabled="saving || !form.title_uk.trim() || (initialPost?.status === 'published' && !hasPublicCopy)"
        class="min-h-11 px-5"
      >
        {{ saving ? 'Збереження…' : mode === 'create' ? 'Створити чернетку' : 'Зберегти зміни' }}
      </BaseButton>
      <BaseButton
        v-if="mode === 'edit' && initialPost?.status !== 'published'"
        type="button"
        variant="secondary"
        :disabled="publishing || saving || !hasPublicCopy"
        class="min-h-11 px-5"
        @click="emit('publish', currentPayload())"
      >
        {{ publishing ? 'Публікація…' : 'Опублікувати' }}
      </BaseButton>
      <BaseButton
        v-else-if="mode === 'edit'"
        type="button"
        variant="secondary"
        :disabled="publishing || saving"
        class="min-h-11 px-5"
        @click="emit('unpublish', currentPayload())"
      >
        {{ publishing ? 'Оновлення…' : 'Зняти з публікації' }}
      </BaseButton>
    </div>
  </form>
</template>

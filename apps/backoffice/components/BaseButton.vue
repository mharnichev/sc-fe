<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { Component } from 'vue'

defineOptions({ inheritAttrs: false })

type ButtonVariant =
  | 'primary'
  | 'success'
  | 'info'
  | 'warning'
  | 'danger'
  | 'danger-outline'
  | 'danger-icon'
  | 'secondary'
  | 'neutral'
  | 'create'
  | 'ghost'
  | 'outline'
  | 'icon'
  | 'unstyled'

const props = withDefaults(defineProps<{
  type?: 'button' | 'submit' | 'reset'
  to?: RouteLocationRaw
  variant?: ButtonVariant
  icon?: Component
  iconOnly?: boolean
  size?: 'sm' | 'md' | 'lg'
  block?: boolean
  loading?: boolean
  loadingLabel?: string
  disabled?: boolean
  buttonClass?: string
}>(), {
  variant: 'unstyled',
  size: 'md',
  loadingLabel: 'Завантаження',
  buttonClass: '',
})

const attrs = useAttrs()
const passthroughAttrs = computed(() => {
  const { class: _class, ...rest } = attrs
  return rest
})
const attrsClass = computed(() => attrs.class)

const baseClass = computed(() => {
  if (props.variant === 'unstyled') return ''

  const isIconVariant = props.iconOnly || props.variant === 'icon' || props.variant === 'danger-icon'
  const iconSize = props.iconOnly && props.size === 'lg' ? 'h-11 w-11' : 'h-8 w-8'
  const sizeClass = isIconVariant ? `${iconSize} gap-0 p-0` : {
    sm: 'min-h-8 gap-1.5 px-3 py-0.5 text-xs',
    md: 'min-h-8 gap-2 px-4 py-1 text-sm',
    lg: 'min-h-11 gap-2 px-5 py-3 text-sm',
  }[props.size]

  return [
    'base-button',
    props.block ? 'w-full' : '',
    sizeClass,
  ].join(' ')
})

const variantClass = computed(() => {
  if (props.variant === 'unstyled') return ''
  if (props.variant === 'create') return 'base-button--primary'
  if (props.variant === 'danger-icon') return 'base-button--danger-outline'
  return `base-button--${props.variant}`
})
</script>

<template>
  <NuxtLink
    v-if="to != null && !disabled && !loading"
    v-bind="passthroughAttrs"
    :to="to"
    :class="[baseClass, variantClass, buttonClass, attrsClass]"
  >
    <component :is="icon" v-if="icon" class="shrink-0" :class="size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'" aria-hidden="true" />
    <slot />
  </NuxtLink>
  <button
    v-else
    v-bind="passthroughAttrs"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :class="[baseClass, variantClass, buttonClass, attrsClass]"
  >
    <slot v-if="loading" name="loading">
      <BaseLoader as="span" inline size="sm" inherit-color :label="loadingLabel" label-class="sr-only" />
    </slot>
    <template v-else>
      <component :is="icon" v-if="icon" class="shrink-0" :class="size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'" aria-hidden="true" />
      <slot />
    </template>
  </button>
</template>

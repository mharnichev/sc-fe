<script lang="ts">
import { defineComponent, h, mergeProps, onBeforeUnmount, onMounted, onUpdated, useId } from 'vue'
import type { Component, PropType } from 'vue'
import { scopedModalRegistry } from '~/utils/modal-registry'

export default defineComponent({
  inheritAttrs: false,
  props: {
    name: { type: String as PropType<keyof typeof scopedModalRegistry>, required: true },
    modelValue: { type: Boolean, default: true },
  },
  setup(props, { attrs, slots }) {
    const entries = useScopedModals()
    const id = useId()
    let mounted = false
    function remove() {
      entries.delete(id)
      mounted = false
    }
    function sync() {
      if (!props.modelValue && !mounted) return remove()
      const dialog: Component = scopedModalRegistry[props.name]
      entries.set(id, h(dialog, mergeProps(attrs, {
        key: id,
        modelValue: props.modelValue,
        onVnodeMounted: () => { mounted = true },
        onAfterLeave: () => { if (!props.modelValue) remove() },
      }), { ...slots }))
    }
    onMounted(sync)
    onUpdated(sync)
    onBeforeUnmount(remove)
    return () => null
  },
})
</script>

import { computed, defineComponent, onMounted, onScopeDispose, shallowRef, toRaw, watch, type Slots } from 'vue'
import type { CommerceKey } from '~/utils/modal-registry'

export interface CommerceDialogInput {
  identity: string | number
  token: object
}

interface CommerceContent {
  slots: Slots
  props: {
    dialogLabel: string
    compact: boolean
    maxWidthClass?: string
    busy: boolean
  }
}

// Only an opaque token enters Pinia. The owner keeps its live command state,
// permissions, recovery keys and slot functions for the life of the request.
const contents = new WeakMap<object, CommerceContent>()
export const commerceContent = (token: object) => contents.get(toRaw(token))

export function useCommerceDialog(key: CommerceKey) {
  const modal = useModalStore()
  const request = shallowRef<AbortController>()
  const active = computed(() => !!request.value)
  let content: CommerceContent | undefined
  let dismissed: (() => void) | undefined

  const dismiss = () => {
    request.value?.abort()
    request.value = undefined
  }
  const show = async (identity: string | number) => {
    if (!content || request.value) return
    const controller = new AbortController()
    request.value = controller
    const token = {}
    contents.set(token, content)
    try {
      await modal.open(key, { identity, token }, { signal: controller.signal })
    } finally {
      contents.delete(token)
      if (request.value === controller) {
        request.value = undefined
        dismissed?.()
      }
    }
  }

  // Renderless slot definition. Only the registered host creates a dialog.
  const Content = defineComponent({
    name: 'CommerceContent',
    props: {
      dialogLabel: { type: String, required: true },
      compact: Boolean,
      maxWidthClass: String,
      busy: Boolean,
      identity: [String, Number],
    },
    emits: ['dismiss'],
    setup(props, { slots, emit }) {
      content = { props, slots }
      dismissed = () => emit('dismiss')
      onMounted(() => {
        watch(() => props.identity, id => {
          dismiss()
          if (id != null) void show(id)
        }, { immediate: true })
      })
      onScopeDispose(() => {
        dismiss()
        content = undefined
        dismissed = undefined
      })
      return () => null
    },
  })
  return { Content, active, show, dismiss }
}

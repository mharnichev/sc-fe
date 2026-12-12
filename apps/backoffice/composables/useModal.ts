import type { ModalInput } from '~/utils/modal-registry'

export const useModal = () => useModalStore()

type ConfirmResult = void | boolean | string

type ConfirmOptions = ModalInput<'common.confirm'> & {
  onConfirm?: () => ConfirmResult | Promise<ConfirmResult>
}

export function useConfirm() {
  const modal = useModal()
  let active: AbortController | undefined
  const cancel = () => active?.abort()
  onScopeDispose(cancel)

  const confirm = async ({ onConfirm, ...props }: ConfirmOptions) => {
    if (active) return false
    const controller = new AbortController()
    active = controller
    const state = shallowReactive({ ...props, pending: false, error: '' })
    try {
      return Boolean(await modal.open('common.confirm', state, {
        signal: controller.signal,
        beforeResolve: onConfirm && (async () => {
          state.pending = true
          state.error = ''
          try {
            const result = await onConfirm()
            if (typeof result === 'string') {
              state.error = result
              return false
            }
            return result !== false
          } catch {
            state.error = 'Не вдалося виконати дію. Спробуйте ще раз.'
            return false
          } finally {
            state.pending = false
          }
        }),
      }))
    } finally {
      active = undefined
    }
  }
  return Object.assign(confirm, { cancel })
}

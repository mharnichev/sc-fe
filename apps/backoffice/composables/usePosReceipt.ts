import type { PosCheckout, PosSaleDetail } from '~/types/posSale'

type ReceiptSale = Pick<PosCheckout | PosSaleDetail, 'order_id' | 'checkout_id' | 'payment' | 'receipt' | 'employee'>

export function usePosReceipt(sale: () => ReceiptSale | null, history = false) {
  const api = useApi(), auth = useAuthStore()
  const { getMasterMonoState } = useBackofficeApi()
  const printBusy = ref(false), printError = ref('')
  const pdf = ref<string | null>()
  const eligible = computed(() => {
    const row = sale()
    return row && auth.user?.is_active && auth.isAuthenticated && row.payment.status === 'paid'
      && row.receipt.status === 'accepted' ? row : null
  })
  watch([eligible, () => auth.sessionRevision], async ([row], _, invalidate) => {
    pdf.value = null
    if (!row || !history || row.receipt.pdf_url || row.employee.user_id !== auth.user?.id) return
    let current = true
    invalidate(() => { current = false })
    try {
      const state = await getMasterMonoState(row.order_id)
      if (current) pdf.value = state.receipt_pdf_path
    } catch { /* Receipt metadata is optional for historical sales. */ }
  }, { immediate: true, flush: 'sync' })
  const canPrint = computed(() => !!eligible.value && (eligible.value.receipt.pdf_url ?? pdf.value)
    === `/api/v1/backoffice/master-mono/orders/${eligible.value.order_id}/receipt/pdf`)
  const popups = new Set<Window>(), blobs = new Set<string>()
  let printGeneration = 0
  function reset() {
    printGeneration++
    popups.forEach(p => p.close())
    popups.clear()
    blobs.forEach(url => URL.revokeObjectURL(url))
    blobs.clear()
    printBusy.value = false
    printError.value = ''
  }
  watch(() => [sale()?.order_id, sale()?.checkout_id, auth.user?.id, auth.sessionRevision].join(':'), reset, { flush: 'sync' })
  onScopeDispose(reset)
  const print = async () => {
    if (!eligible.value || !canPrint.value || printBusy.value) return
    const generation = printGeneration, orderId = eligible.value.order_id
    const popup = window.open('about:blank', '_blank')
    if (!popup) { printError.value = 'Дозвольте відкриття вікна чека.'; return }
    popup.opener = null; popups.add(popup); printBusy.value = true; printError.value = ''
    try {
      const blob = await api<Blob>(`/backoffice/master-mono/orders/${orderId}/receipt/pdf`, { responseType: 'blob', retry: 0, cache: 'no-store' })
      if (generation !== printGeneration) { popup.close(); return }
      if (!(blob instanceof Blob) || blob.type.split(';')[0] !== 'application/pdf') throw new Error('invalid receipt')
      const url = URL.createObjectURL(blob); blobs.add(url); popup.location.replace(url)
    } catch { popup.close(); if (generation === printGeneration) printError.value = 'Чек поки недоступний. Спробуйте пізніше.' }
    finally { if (generation === printGeneration) printBusy.value = false }
  }
  return { canPrint, printBusy, printError, print }
}

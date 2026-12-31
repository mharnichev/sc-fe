<script setup lang="ts">
import { canAccessShopBalance } from '~/utils/shopBalanceAccess'
import { canManageCatalog } from '~/utils/catalogAccess'
import {
  HomeIcon,
  CubeIcon,
  ArchiveBoxIcon,
  TagIcon,
  BuildingStorefrontIcon,
  ShoppingBagIcon,
  TicketIcon,
  ArrowUturnLeftIcon,
  UsersIcon,
  CalendarDaysIcon,
  ClockIcon,
  BookOpenIcon,
  UserGroupIcon,
  UserIcon,
  ChatBubbleLeftRightIcon,
  SparklesIcon,
  StarIcon,
  WalletIcon,
  ChartBarSquareIcon,
  TrophyIcon,
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  BellIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ShieldCheckIcon,
} from '@heroicons/vue/24/outline'


const props = defineProps<{
  collapsed?: boolean
}>()

const emit = defineEmits<{
  'update:collapsed': [value: boolean]
}>()

const auth = useAuthStore()
const attention = useAttentionStore()
const toast = useBaseToastNotification()
const catalogEditable = computed(() => canManageCatalog(auth.user))
const route = useRoute()
const api = useBackofficeApi()
const modal = useModal()
const menu = computed(() => modal.stack.find(entry => entry.key === 'navigation.menu' && !entry.closing))
const menuOpen = computed(() => Boolean(menu.value))
const closeMenu = () => {
  if (menu.value) modal.close(menu.value.id)
}
function openMenu(event: MouseEvent) {
  // WebKit does not focus tapped buttons. BaseModal restores the active element on close.
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  void modal.open('navigation.menu', {
    get menuSections() { return menuSections.value },
    get profileName() { return profileName.value },
    get profilePosition() { return profilePosition.value },
    get linkedMaster() { return linkedMaster.value },
    isActive, logout,
  })
}

const bottomNavHidden = ref(false)
const lastScrollY = ref(0)
let desktopMedia: MediaQueryList | undefined

const closeDesktopMenu = () => {
  if (desktopMedia?.matches) {
    closeMenu()
    revealActiveLink()
  }
}
const { data: publicMasters } = useAsyncData('sidebar-public-masters', () => api.getPublicMasters())
const masterList = computed(() => publicMasters.value || [])
const { isAdmin, isBarber, linkedMaster, roleLabel, canReviewMasterRegistrations } = useBackofficeAccess(masterList)
const { masterName } = useBookingFormatting()
const profileName = computed(() => auth.user?.full_name?.trim()
  || (linkedMaster.value ? masterName(linkedMaster.value) : auth.user?.email) || roleLabel.value)
const profilePosition = computed(() => {
  const master = linkedMaster.value
  if (isAdmin.value || !master) return roleLabel.value
  const positions = { ambassador: 'Амбасадор', senior_master: 'Старший майстер', master: 'Майстер' }
  return master.position_uk || (master.position && positions[master.position]) || roleLabel.value
})



const barberShopLinks = computed(() => [
  ...(isBarber.value
    ? [
        { label: 'Дашборд', to: '/dashboard', icon: HomeIcon },
        { label: 'Статистика', to: '/statistics', icon: ChartBarSquareIcon },
        { label: 'Мої винагороди', to: '/my-sales-rewards', icon: TrophyIcon },
        { label: 'Бронювання', to: '/bookings', icon: CalendarDaysIcon },
        { label: 'Мої послуги', to: '/my-services', icon: SparklesIcon },
        { label: 'Моя доступність', to: '/my-time-blocks', icon: ClockIcon },
      ]
    : []),
  ...(isAdmin.value
    ? [
        { label: 'Дашборд барбершопу', to: '/admin/dashboards/barbershop', icon: HomeIcon },
        ...(canAccessShopBalance(auth.user) ? [{ label: 'Загальний баланс', to: '/general-balance', icon: WalletIcon }] : []),
        { label: 'Статистика', to: '/admin/statistics', icon: ChartBarSquareIcon },
        ...(auth.user?.is_active && auth.user?.is_superuser ? [{ label: 'Продажі товарів', to: '/admin/product-sales', icon: ShoppingBagIcon }] : []),
        ...(auth.user?.is_active && auth.user?.is_superuser ? [{ label: 'Винагороди майстрів', to: '/admin/sales-rewards', icon: TrophyIcon }] : []),
        { label: 'Бронювання', to: '/bookings', icon: CalendarDaysIcon },
        { label: 'Майстри', to: '/masters', icon: UserGroupIcon },
        { label: 'Базові послуги', to: '/services', icon: SparklesIcon },
        ...(auth.user?.is_active && auth.user.is_superuser
          ? [{ label: 'Локації', to: '/local-locations', icon: BuildingStorefrontIcon }]
          : []),
        { label: 'Доступність', to: '/time-blocks', icon: ClockIcon },
        { label: 'Акції', to: '/promotions', icon: TicketIcon },
        { label: 'Клієнти', to: '/customers', icon: UsersIcon },
        { label: 'Сегменти', to: '/customers/segments', icon: UserGroupIcon },
        { label: 'Відгуки', to: '/reviews', icon: StarIcon },
        { label: 'Кампанії', to: '/messaging/campaigns', icon: ChatBubbleLeftRightIcon },
        { label: 'Сповіщення', to: '/messaging/notifications', icon: ChatBubbleLeftRightIcon },
      ]
    : canReviewMasterRegistrations.value ? [{ label: 'Майстри', to: '/masters', icon: UserGroupIcon }] : []),
  ...(auth.user?.is_active && (auth.user.is_superuser || auth.user.can_manage_admin_users)
    ? [{ label: 'Адміністратори', to: '/admin/users', icon: UsersIcon }]
    : []),
])

const onlineStoreLinks = computed(() => [
  ...(auth.user?.can_record_sales || auth.user?.is_superuser ? [{ label: 'Продати товар', to: '/orders/pos', icon: ShoppingBagIcon }] : []),
  { label: 'Склад', to: '/inventory', icon: ArchiveBoxIcon },
  ...(isAdmin.value
    ? [
        { label: 'Дашборд магазину', to: '/admin/dashboards/store', icon: HomeIcon },
        ...(catalogEditable.value ? [{ label: 'Товари', to: '/products', icon: CubeIcon }] : []),
        { label: 'Акції товарів', to: '/shop-promotions', icon: TicketIcon },
        ...(catalogEditable.value ? [{ label: 'Сторінки магазину', to: '/shop-editorial', icon: BookOpenIcon }] : []),
        { label: 'Категорії', to: '/categories', icon: TagIcon },
        ...(catalogEditable.value ? [{ label: 'Атрибути товарів', to: '/catalog-attributes', icon: TagIcon }] : []),
        { label: 'Бренди', to: '/brands', icon: BuildingStorefrontIcon },
        { label: 'Замовлення', to: '/orders', icon: ShoppingBagIcon },
      ]
    : []),
])

const blogLinks = computed(() => [
  ...(isAdmin.value
    ? [
        ...(auth.user?.is_active && auth.user.is_superuser
          ? [{ label: 'Статті', to: '/blog/posts', icon: BookOpenIcon }]
          : []),
        { label: 'Статистика', to: '/blog/statistics', icon: BookOpenIcon },
      ]
    : []),
])

const seoLinks = computed(() =>
  isAdmin.value && catalogEditable.value
    ? [{ label: 'Перенаправлення', to: '/redirects', icon: ArrowUturnLeftIcon }]
    : [],
)

const barberBottomLinks = computed(() =>
  isBarber.value
    ? [
        { label: 'Дашборд', to: '/dashboard', icon: HomeIcon },
        { label: 'Бронювання', to: '/bookings', icon: CalendarDaysIcon },
        { label: 'Статистика', to: '/statistics', icon: ChartBarSquareIcon },
        { label: 'Моя доступність', to: '/my-time-blocks', icon: ClockIcon },
      ]
    : [],
)

const menuSections = computed(() => {
  const allBarbershopLinks = barberShopLinks.value
  const findLinks = (labels: string[]) => allBarbershopLinks.filter(link => labels.includes(link.label))
  const managementLinks = findLinks(['Майстри', 'Базові послуги', 'Мої послуги', 'Доступність', 'Моя доступність', 'Акції', 'Відгуки'])
  const customerLabels = ['Клієнти', 'Сегменти']
  const systemLabels = ['Кампанії', 'Сповіщення']
  const generalLinks = [
    ...allBarbershopLinks.filter(link => !managementLinks.includes(link) && !systemLabels.includes(link.label) && !customerLabels.includes(link.label)),
    { label: 'Безпека', to: '/settings/security', icon: ShieldCheckIcon },
  ]

  return [
    { title: 'General', links: generalLinks },
    { title: 'Management', links: managementLinks },
    { title: 'Клієнти', links: findLinks(customerLabels) },
    { title: 'Business', links: [...onlineStoreLinks.value, ...blogLinks.value, ...seoLinks.value] },
    { title: 'Комунікації', links: allBarbershopLinks.filter(link => systemLabels.includes(link.label)) },
  ].filter(section => section.links.length > 0)
})

const isActive = (to: string) => route.path === to || (to === '/customers'
  ? /^\/customers\/\d+(?:\/|$)/.test(route.path)
  : to !== '/' && route.path.startsWith(`${to}/`))
const isCollapsed = computed(() => Boolean(props.collapsed))

const desktopNav = ref<HTMLElement>()
function revealActiveLink() {
  const nav = desktopNav.value
  const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
  if (!nav || !active || !nav.clientHeight) return
  if (active.offsetTop < nav.scrollTop || active.offsetTop + active.offsetHeight > nav.scrollTop + nav.clientHeight) {
    nav.scrollTop = active.offsetTop - (nav.clientHeight - active.offsetHeight) / 2
  }
}

watch([() => route.path, isCollapsed, menuSections], revealActiveLink, { flush: 'post' })

const desktopTitles: Record<string, string> = { General: 'Огляд', Management: 'Керування', Business: 'Магазин і блог' }

const toggleCollapsed = () => {
  emit('update:collapsed', !isCollapsed.value)
}

const inStore = computed(() => onlineStoreLinks.value.some(link => route.path === link.to))
watch(inStore, active => {
  if (active && isAdmin.value && route.path !== '/orders') void preloadRouteComponents('/orders')
}, { immediate: true })

watch(
  () => route.fullPath,
  () => {
    closeMenu()
    bottomNavHidden.value = false
  },
)

const handleScroll = () => {
  if (menuOpen.value) return
  const currentScrollY = window.scrollY
  const delta = currentScrollY - lastScrollY.value

  if (Math.abs(delta) < 8) return

  bottomNavHidden.value = delta > 0 && currentScrollY > 80
  lastScrollY.value = currentScrollY
}

onMounted(() => {
  revealActiveLink()
  lastScrollY.value = window.scrollY
  window.addEventListener('scroll', handleScroll, { passive: true })
  desktopMedia = window.matchMedia('(min-width: 1280px)')
  desktopMedia.addEventListener('change', closeDesktopMenu)
})

onBeforeUnmount(() => {
  closeMenu()
  window.removeEventListener('scroll', handleScroll)
  desktopMedia?.removeEventListener('change', closeDesktopMenu)
})

const logout = async () => {
  if (!auth.user) return
  try {
    await auth.logout()
    closeMenu()
  }
  catch (cause: unknown) {
    const message = typeof cause === 'object' && cause && 'name' in cause && cause.name === 'SessionTransitionLockUnavailableError' && 'message' in cause
      ? String(cause.message)
      : 'Не вдалося завершити сесію. Перевірте з’єднання та спробуйте ще раз.'
    toast.error(message)
  }
}
</script>

<template>
  <div class="backoffice-mobile-header sticky top-0 z-[220] h-[4.5rem] min-h-[4.5rem] xl:hidden">
    <header
      class="backoffice-shell-surface relative top-0 z-[220] h-[4.5rem] min-h-[4.5rem] shrink-0 border-b border-white/10 bg-black/70 px-4 py-3 text-white shadow-sm backdrop-blur-2xl xl:hidden"
    >
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs uppercase tracking-[0.3em] text-white/55">Soul Cuts</p>
          <p v-if="auth.user" class="mt-1 truncate text-xs text-white/45">{{ auth.user.email }}</p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <InternalNotificationBell />
          <BaseButton variant="ghost"
            type="button"
            class="!p-0 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-ui-elevated text-white transition hover:bg-ui-hover"
            :aria-expanded="menuOpen"
            aria-haspopup="dialog"
            @click="openMenu"
          >
            <Bars3Icon class="h-6 w-6" aria-hidden="true" />
            <span class="sr-only">Відкрити меню</span>
          </BaseButton>
        </div>
      </div>
    </header>
  </div>

  <aside
    class="sticky top-0 hidden h-dvh min-w-0 flex-col self-start border-r border-ui bg-ui-surface xl:flex"
    aria-label="Backoffice"
  >
    <div class="flex shrink-0 items-center gap-2 border-b border-ui p-3" :class="isCollapsed && 'flex-col'">
      <div v-if="!isCollapsed" class="flex min-w-0 flex-1 items-center gap-2 pl-1">
        <img src="/icons/icon-192.png" alt="" class="h-9 w-9" />
        <div>
          <p class="text-base font-semibold leading-5 text-ui-primary">Soul Cuts</p>
          <p class="text-xs text-ui-muted">Backoffice</p>
        </div>
      </div>
      <div v-if="attention.role" class="flex h-11 w-11 shrink-0 items-center justify-center">
        <InternalNotificationBell v-if="attention.available" />
        <BellIcon v-else class="h-5 w-5 text-ui-muted" aria-hidden="true" />
      </div>
      <BaseButton
        variant="ghost" icon-only size="lg"
        :icon="isCollapsed ? ChevronRightIcon : ChevronLeftIcon"
        :aria-expanded="!isCollapsed"
        :aria-label="isCollapsed ? 'Розгорнути меню' : 'Згорнути меню'"
        :title="isCollapsed ? 'Розгорнути меню' : 'Згорнути меню'"
        @click="toggleCollapsed"
      />
    </div>
    <nav ref="desktopNav" aria-label="Основна навігація"
      class="relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4 [scrollbar-width:thin]">
      <section v-for="section in menuSections" :key="section.title"
        :class="isCollapsed && 'border-t border-ui pt-4 first:border-0 first:pt-0'">
        <p :class="isCollapsed ? 'sr-only' : 'mb-1 px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-ui-muted'">
          {{ desktopTitles[section.title] || section.title }}
        </p>
        <div class="space-y-0.5">
          <NuxtLink
            v-for="link in section.links"
            :key="link.to"
            :to="link.to"
            :prefetch-on="inStore ? 'interaction' : undefined"
            class="sidebar-link flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm"
            :class="isCollapsed && 'justify-center'"
            :aria-current="isActive(link.to) ? 'page' : undefined"
            :aria-label="isCollapsed ? link.label : undefined"
            :title="isCollapsed ? link.label : undefined"
          >
            <component :is="link.icon" class="h-5 w-5 shrink-0" aria-hidden="true" />
            <span v-if="!isCollapsed">{{ link.label }}</span>
          </NuxtLink>
        </div>
      </section>
    </nav>
    <div v-if="auth.user" class="flex shrink-0 items-center gap-2 border-t border-ui p-3" :class="isCollapsed && 'justify-center'">
      <template v-if="!isCollapsed">
        <div class="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ui-elevated">
          <UserIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-ui-primary" :title="auth.user.email">{{ auth.user.email }}</p>
          <p class="truncate text-xs text-ui-muted">{{ roleLabel }}</p>
        </div>
      </template>
      <BaseButton variant="ghost" icon-only size="lg" :icon="ArrowRightOnRectangleIcon"
        aria-label="Вийти" title="Вийти" @click="logout" />
    </div>
  </aside>

  <nav
    v-if="barberBottomLinks.length"
    class="backoffice-shell-surface backoffice-bottom-nav fixed bottom-0 left-2 right-2 z-50 rounded-t-2xl border border-b-0 border-white/10 bg-black/70 px-1.5 pt-1.5 shadow-[0_-18px_44px_rgb(0_0_0_/_0.35)] backdrop-blur-2xl transition-transform duration-300 ease-out xl:hidden"
    :class="bottomNavHidden ? 'translate-y-[calc(100%+env(safe-area-inset-bottom)+0.5rem)]' : 'translate-y-0'"
    style="padding-bottom: calc(0.375rem + env(safe-area-inset-bottom));"
    aria-label="Швидка навігація майстра"
  >
    <div class="mx-auto grid max-w-3xl grid-cols-4 gap-1">
      <NuxtLink
        v-for="link in barberBottomLinks"
        :key="link.to"
        :to="link.to"
        class="backoffice-bottom-nav-link flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0 text-center text-[0.62rem] font-medium leading-tight transition"
        :class="isActive(link.to) ? 'is-active' : ''"
      >
        <component :is="link.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="max-w-full" :class="{ truncate: link.to !== '/my-time-blocks' }">{{ link.label }}</span>
      </NuxtLink>
    </div>
  </nav>
</template>

<style scoped>
.sidebar-link {
  color: var(--bo-text-secondary);
  transition: background-color 150ms, color 150ms;
}

.sidebar-link:hover {
  background: var(--bo-surface-hover);
  color: var(--bo-text-primary);
}

.sidebar-link[aria-current="page"] {
  background: var(--bo-success-surface);
  color: var(--bo-success-text);
  font-weight: 600;
}

.sidebar-link:focus-visible {
  outline: 2px solid var(--bo-focus-border);
  outline-offset: 2px;
}
</style>

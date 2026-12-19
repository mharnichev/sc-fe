import type { PublicMasterDto } from '~/utils/seoRoutes'

type MasterPhoto = Pick<PublicMasterDto, 'photo_width' | 'photo_url'>
type MasterAvatar = Pick<PublicMasterDto, 'avatar_thumbnail_url'>

export const masterPhotoPath = /^\/media\/barbers\/([a-z0-9_-]+-[0-9a-f]{32}\.(?:webp|jpg|png))$/

// Only the public API knows whether this upload has responsive variants.
function responsivePhoto(master?: MasterPhoto | null) {
  const path = master?.photo_url
  if (path && master?.photo_width && master.photo_width > 800 && masterPhotoPath.test(path)) return path
}

export function masterPhotoThumbnail(master?: MasterPhoto | null) {
  const path = responsivePhoto(master)
  if (path) return `${path}?width=160`
}

export function masterAvatarThumbnail(master?: MasterAvatar | null) {
  return master?.avatar_thumbnail_url || undefined
}

export function masterPhotoSrcset(master: MasterPhoto) {
  const path = responsivePhoto(master)
  if (path && master.photo_width) {
    return `${path}?width=480 480w, ${path}?width=800 800w, ${path}?width=1200 ${Math.min(master.photo_width, 1200)}w`
  }
}

import type { PublicMasterDto } from '~/utils/seoRoutes'

type MasterPhoto = Pick<PublicMasterDto, 'photo_width' | 'photo_url'>
type MasterAvatar = Pick<PublicMasterDto, 'avatar_thumbnail_url'>

export const masterPhotoPath = /^\/media\/barbers\/([a-z0-9_-]+-[0-9a-f]{32}\.(?:webp|jpg|png))$/

// Only the public API knows whether this upload has responsive variants.
function responsivePhoto(master?: MasterPhoto | null) {
  const path = master?.photo_url
  if (path && master?.photo_width && master.photo_width > 800 && masterPhotoPath.test(path)) {
    return path.replace('/media/', '/media/display/v2/')
  }
}

export function masterPhotoDisplay(master: MasterPhoto) {
  const path = responsivePhoto(master)
  if (path) return `${path}/1200.webp`
}

export function masterPhotoThumbnail(master?: MasterPhoto | null) {
  const path = responsivePhoto(master)
  if (path) return `${path}/160.webp`
}

export function masterAvatarThumbnail(master?: MasterAvatar | null) {
  return master?.avatar_thumbnail_url || undefined
}

export function masterPhotoSrcset(master: MasterPhoto) {
  const path = responsivePhoto(master)
  if (path && master.photo_width) {
    return `${path}/480.webp 480w, ${path}/800.webp 800w, ${path}/1200.webp ${Math.min(master.photo_width, 1200)}w`
  }
}

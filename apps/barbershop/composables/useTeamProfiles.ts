import type { MasterDto } from '@shared-types'

export type TeamProfile = Pick<MasterDto,
  'id' | 'name' | 'full_name' | 'first_name_uk' | 'full_name_uk' | 'first_name_en' | 'full_name_en'
  | 'position_uk' | 'position_en' | 'title_uk' | 'title_en' | 'title'
  | 'description' | 'description_uk' | 'description_en' | 'bio' | 'bio_uk' | 'bio_en'
> & { image: string, srcset?: string, profilePath: string }

export function useTeamProfiles() {
  const domain = useBarbershopDomain()
  const assetUrl = useAssetUrl()
  const key = 'home-team-public-profiles'
  return useAsyncData(key, async (): Promise<TeamProfile[]> => {
    const publicMasters = indexablePublicMasters(await domain.getMasters())
    return publicMasters.map(master => ({
      id: master.id,
      name: master.name,
      full_name: master.full_name,
      first_name_uk: master.first_name_uk,
      full_name_uk: master.full_name_uk,
      first_name_en: master.first_name_en,
      full_name_en: master.full_name_en,
      position_uk: master.position_uk,
      position_en: master.position_en,
      title_uk: master.title_uk,
      title_en: master.title_en,
      title: master.title,
      description: master.description,
      description_uk: master.description_uk,
      description_en: master.description_en,
      bio: master.bio,
      bio_uk: master.bio_uk,
      bio_en: master.bio_en,
      image: assetUrl(masterPhotoDisplay(master) || master.photo || master.photo_url),
      srcset: masterPhotoSrcset(master),
      profilePath: masterSeoPath(master),
    }))
  }, {
    timeout: 3000,
    default: () => [],
    // The navigation and the team section on /masters use the same response.
    immediate: !useNuxtApp().payload.data[key],
  })
}

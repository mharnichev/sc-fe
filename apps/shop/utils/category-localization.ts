export interface LocalizedCategory {
  name: string
  name_en?: string | null
}

export const localizedCategoryName = (category: LocalizedCategory, locale: string): string =>
  locale === 'en' && category.name_en?.trim() ? category.name_en : category.name

// Fallbacks for public catalog categories whose API descriptions are empty.
const categoryIntros = new Map<string, { uk?: string, en: string }>([
  ['profesiini-grebeni-ta-shchitki', {
    uk: 'Підберіть гребінь для рівного проділу або щітку для укладання феном. Порівняйте форму й відстань між зубцями для вашої довжини волосся.',
    en: 'Compare combs for clean partings with brushes for detangling and blow-drying. Choose the shape and tooth spacing that suit your hair.',
  }],
  ['kosmetika-dlia-borodi', {
    en: 'Build a beard care routine with washes, oils, balms and brushes. Find products for cleansing, softening and shaping your beard.',
  }],
  ['kosmetika-dlia-tila', {
    en: 'Choose shower products, deodorants and daily body care by format and scent. Explore face care for a separate cleansing routine.',
  }],
  ['kosmetika-dlia-volossia', {
    en: 'Pair a shampoo with a conditioner for your hair type. Compare everyday cleansing, deep cleansing and leave-in hair care options.',
  }],
  ['kosmetika', {
    en: 'Explore men’s grooming by routine, from washing and styling your hair to caring for your beard, face and body after shaving.',
  }],
  ['kosmetika-dlia-volossia-shampun', {
    uk: 'Оберіть шампунь для щоденного миття, сухого волосся або глибокого очищення після укладання. Порівняйте призначення й об’єм флаконів.',
    en: 'Compare everyday shampoos with formulas for dry hair or deep cleansing after styling. Choose a bottle size that fits your routine.',
  }],
  ['kosmetika-ukladochni', {
    en: 'Compare pomades, clays, creams and powders by hold and finish. Choose how much volume, texture and shine you want from your styling product.',
  }],
  ['kosmetika-pislia-golinnia', {
    en: 'Find the right finish for your shave. Compare soothing balms, light lotions and colognes by texture, scent and bottle size.',
  }],
  ['kosmetika-dlia-borodi-oliia', {
    uk: 'Оберіть олію для пом’якшення бороди й догляду за шкірою під нею. Порівняйте аромати та об’єми для дому чи подорожей.',
    en: 'Choose a beard oil to soften facial hair and care for the skin underneath. Compare fragrance notes and bottle sizes for home or travel.',
  }],
  ['kosmetika-pislia-golinnia-odekolon', {
    en: 'Choose a cologne to finish your shave. Compare fragrance notes and bottle sizes to find a scent for daily wear or special occasions.',
  }],
  ['kosmetika-dlia-borodi-shchitki', {
    en: 'Find a beard brush to detangle hair, distribute beard oil and shape your beard. Compare brush sizes and bristles for your beard length.',
  }],
  ['kosmetika-dlia-volossia-konditsioneri', {
    uk: 'Підберіть кондиціонер, щоб пом’якшити волосся й полегшити розчісування після миття. Порівняйте змивні та незмивні засоби.',
    en: 'Choose a conditioner to soften hair and make combing easier after washing. Compare rinse-out and leave-in care for your hair type.',
  }],
  ['kosmetika-ukladochni-pomada', {
    uk: 'Підберіть помаду для гладкого зачісу або чіткого проділу. Порівняйте силу фіксації та фініш від матового до виразного блиску.',
    en: 'Find a pomade for a slick back or a defined side part. Compare water-based formulas, hold strength and finishes from matte to high shine.',
  }],
  ['kosmetika-ukladochni-krem', {
    en: 'Choose a styling cream for natural movement, defined curls or light texture. Compare hold and finish for styles you can reshape.',
  }],
  ['kosmetika-ukladochni-glina', {
    en: 'Compare hair clays for a matte finish and defined texture. Choose a hold that suits your hair length and the volume you want.',
  }],
  ['kosmetika-dlia-tila-dezodorant', {
    en: 'Compare deodorants by scent, format and size. Pick an option for your morning routine, gym bag or travel kit.',
  }],
  ['kosmetika-ukladochni-pudra', {
    en: 'Add lift at the roots with styling powder. Compare matte finishes and hold for fine hair, short cuts and textured styles.',
  }],
  ['kosmetika-pislia-golinnia-losion', {
    en: 'Explore aftershave lotions for a light, refreshing finish. Compare scents and ingredients before choosing a lotion for your skin.',
  }],
  ['kosmetika-pislia-golinnia-balzam', {
    en: 'Find a moisturising aftershave balm for dry or sensitive skin. Compare textures, scents and ingredients for your post-shave routine.',
  }],
  ['kosmetika-dlia-tila-dlia-oblichchia-ochishchennia-ta-tonizatsiia', {
    en: 'Choose a face wash for daily cleansing and a toner to follow it. Compare formulas by skin type and how they fit into your routine.',
  }],
  ['kosmetika-ukladochni-gel', {
    en: 'Compare styling gels for a defined part or a sleek wet look. Choose the strength of hold and level of shine for your hairstyle.',
  }],
  ['kosmetika-dlia-tila-dlia-oblichchia', {
    en: 'Build a daily face care routine. Find cleansers and toners for your skin type and choose a moisturiser to apply after washing.',
  }],
  ['kosmetika-ukladochni-pasta', {
    en: 'Find a styling paste for separation and flexible texture. Compare hold and shine for short cuts or longer hair you want to reshape.',
  }],
  ['kosmetika-dlia-borodi-balzam', {
    en: 'Shape stray hairs and soften your beard with a balm. Compare hold, texture and scent for daily grooming as your beard grows.',
  }],
  ['kosmetika-ukladochni-sprei-tonik', {
    en: 'Explore sprays and tonics for pre-styling, root lift and texture. Compare products to use before blow-drying or to refresh your style.',
  }],
  ['kosmetika-dlia-tila-gigiena', {
    uk: 'Виберіть засоби для душу та щоденного очищення тіла. Порівняйте аромати й об’єми для дому, спортивної сумки або подорожей.',
    en: 'Find body washes and shower essentials for daily cleansing. Compare fragrances and pack sizes for your bathroom or gym bag.',
  }],
])

export const localizedCategoryDescription = (
  category: { slug?: string, description?: string | null, description_en?: string | null },
  locale: string,
): string => {
  const language = locale === 'en' ? 'en' : 'uk'
  const description = language === 'en' ? category.description_en?.trim() : undefined
  return description || category.description?.trim() || categoryIntros.get(category.slug ?? '')?.[language] || ''
}

const displayName = (name: string) => {
  const clean = name.trim()
  return clean === clean.toUpperCase() ? clean.slice(0, 1) + clean.slice(1).toLowerCase() : clean
}

export const categorySearchLabel = (path: LocalizedCategory[]) => {
  const name = displayName(path.at(-1)?.name ?? '')
  const parent = displayName(path.at(-2)?.name ?? '')
  if (!parent || /^(для|після) /iu.test(name)) return name
  if (/^(для|після) /iu.test(parent)) return `${name} ${parent.toLowerCase()}`
  return `${name} · ${parent}`
}

export const categorySeoDescription = (category: {
  slug?: string
  name: string
  name_en?: string | null
  description?: string | null
  description_en?: string | null
}, locale: string): string => {
  const authored = locale === 'en'
    ? category.description_en?.trim() || categoryIntros.get(category.slug ?? '')?.en || ''
    : localizedCategoryDescription(category, locale)
  if (authored) return authored
  const name = localizedCategoryName(category, locale).trim()
  if (!name) return ''
  return locale === 'en'
    ? `Browse ${name} in the Soul Cuts grooming catalog and compare products before choosing.`
    : ''
}

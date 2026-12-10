import { slugify } from '@shared-utils'

const ukrainianLetters: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z',
  и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ь: '', ю: 'iu', я: 'ia',
}

export const catalogAddressFromName = (name: string) => slugify(
  name.normalize('NFC').toLowerCase().replace(/[а-щьюяєіїґ'’ʼ]/g, letter => ukrainianLetters[letter] ?? ''),
).slice(0, 255).replace(/-$/, '')

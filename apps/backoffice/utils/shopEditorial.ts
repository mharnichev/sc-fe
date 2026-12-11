const ukrainianTransliteration: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z',
  и: 'y', і: 'i', ї: 'yi', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ь: '', ю: 'yu', я: 'ya', ъ: '', ы: 'y', э: 'e', ё: 'yo',
}

export const shopEditorialSlugFromTitle = (title: string) => {
  const transliterated = Array.from(title.toLocaleLowerCase('uk-UA'))
    .map(character => ukrainianTransliteration[character] ?? character)
    .join('')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')

  return transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '')
}

export const shopEditorialLifecycleLabel = (lifecycle: string) => ({
  draft: 'Чернетка',
  scheduled: 'Заплановано',
  published: 'Опубліковано',
  expired: 'Завершено',
  evergreen: 'Доступна після завершення',
}[lifecycle] || lifecycle)

export const shopEditorialDateLabel = (value: string | null | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return '—'
  const [yearText, monthText, dayText] = value.split('-')
  const date = new Date(Number(yearText), Number(monthText) - 1, Number(dayText))
  if (date.getFullYear() !== Number(yearText) || date.getMonth() + 1 !== Number(monthText) || date.getDate() !== Number(dayText)) return '—'
  return new Intl.DateTimeFormat('uk-UA', { dateStyle: 'medium' }).format(date)
}

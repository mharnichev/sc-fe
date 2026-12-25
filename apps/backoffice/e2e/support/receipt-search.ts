import { expect, type Page } from '@playwright/test'

export const receiptSearchButton = (page: Page) => page.getByRole('button', { name: 'Знайти / сканувати товар', exact: true })
export const receiptFinder = (page: Page) => page.getByRole('dialog', { name: 'Швидкий пошук товару' })

export async function openReceiptSearch(page: Page) {
  await receiptSearchButton(page).click()
  const finder = receiptFinder(page)
  await expect(finder).toBeVisible()
  return finder
}

export async function findReceiptProduct(page: Page, query: string) {
  const finder = await openReceiptSearch(page)
  const input = finder.getByLabel('Назва або SKU')
  await input.fill(query)
  await input.press('Enter')
  return finder
}

export async function openReceiptCamera(page: Page) {
  const finder = await openReceiptSearch(page)
  await finder.getByRole('button', { name: 'Сканувати камерою' }).click()
}

export async function enterReceiptBarcode(page: Page, code: string) {
  const finder = receiptFinder(page)
  await finder.getByRole('button', { name: 'Ввести штрихкод вручну' }).click()
  const input = finder.getByLabel('Штрихкод', { exact: true })
  await input.fill(code)
  await input.press('Enter')
}

export async function scanReceiptCode(page: Page, code: string) {
  await openReceiptSearch(page)
  await enterReceiptBarcode(page, code)
}

import { expect, test } from '@playwright/test'
import pkg from '../../package.json' with { type: 'json' }

test('浏览器可以直接打开首页并加载版本号与图标', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page).toHaveTitle('Xiaomingxing Space')
  await expect(page.getByRole('heading', { name: 'Xiaomingxing Space' })).toBeVisible()
  await expect(page.getByText(`v${pkg.version}`, { exact: true })).toBeVisible()
  await page.locator('main img').evaluate((img: HTMLImageElement) => img.decode())
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  expect(fits).toBe(true)
  expect(errors).toEqual([])
})

import { expect, test } from '@playwright/test'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const vault = join(root, 'Vault')

test.afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

test('随手记保留收件箱原文，阅读时仅将独占一行的完整 HTTP 和 HTTPS 网址转为链接', async ({ page }) => {
  await mkdir(vault, { recursive: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#inbox')
  const https = 'https://example.org/guide?a=1&b=2'
  const http = 'http://example.org/资料'
  const plain = ['ftp://example.org', 'https://', 'https://example.org:abc', '参考 ' + https, http + ' 暂存']
  const body = ['阅读清单', https, '  ' + http + '  ', ...plain].join('\n')
  const memo = page.getByRole('textbox', { name: '随手记' })
  await memo.fill(body)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(memo).toHaveValue('')
  expect(await readFile(join(vault, '00_Inbox', '阅读清单.md'), 'utf8')).toBe(body)

  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: '搜索文件和任务' }).fill('guide')
  await page.getByRole('option', { name: /阅读清单/ }).click()
  const content = page.getByRole('dialog').locator('.document')
  await expect(content.getByRole('link')).toHaveCount(2)
  for (const url of [https, http]) {
    const link = content.getByRole('link', { name: url, exact: true })
    await expect(link).toHaveAttribute('href', url)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noreferrer')
  }
  for (const line of plain) await expect(content.getByText(line, { exact: true })).toBeVisible()
})

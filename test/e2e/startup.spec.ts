import { _electron as electron, expect, test } from '@playwright/test'
import pkg from '../../package.json' with { type: 'json' }

test('桌面窗口通过受限的预加载接口读取应用版本', async () => {
  const app = await electron.launch({ args: ['.'] })
  try {
    const page = await app.firstWindow()
    await expect(page).toHaveTitle('Xiaomingxing Space')
    await expect(page.getByRole('heading', { name: 'Xiaomingxing Space' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('主进程已连接')
    await expect(page.getByRole('status')).toContainText(`v${pkg.version}`)
    await page.locator('main img').evaluate((img: HTMLImageElement) => img.decode())

    const exposed = await page.evaluate(() => ({
      api: Object.keys(window.desktop),
      ipc: 'ipcRenderer' in window,
      node: 'require' in window || 'process' in window,
    }))
    expect(exposed).toEqual({ api: ['getVersion'], ipc: false, node: false })

    await app.evaluate(({ ipcMain }) => ipcMain.removeHandler('app:get-version'))
    await page.reload()
    await expect(page.getByRole('status')).toContainText('无法连接主进程')
    await app.evaluate(({ ipcMain, app }) => {
      ipcMain.handle('app:get-version', () => app.getVersion())
    })
    await page.getByRole('button', { name: '重新连接' }).click()
    await expect(page.getByRole('status')).toContainText(`v${pkg.version}`)
  } finally {
    await app.close()
  }
})

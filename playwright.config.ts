import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const baseURL = 'http://127.0.0.1:4173'
const id = process.env.SPACE_RUN_ID ??= randomUUID()
const root = join(tmpdir(), 'space-browser-' + id)

export default defineConfig({
  testDir: './test/e2e',
  reporter: 'list',
  workers: 1,
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    env: {
      SPACE_VAULT: join(root, 'Vault'), SPACE_BACKUP: join(root, 'Backups'),
      SPACE_INDEX_DIR: join(root, 'indexes'), SPACE_DISPLAY_NAME: '小陈',
    },
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 360, height: 800 }, isMobile: true } },
  ],
})

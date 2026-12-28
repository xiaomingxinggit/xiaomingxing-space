import path from 'node:path'
import { homedir } from 'node:os'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import { vaultHandler } from './server/api.ts'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function localVault(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), 'SPACE_')
  const backup = env.SPACE_BACKUP || path.join(homedir(), '.xiaomingxing-space', 'backups')
  const api = vaultHandler(env.SPACE_VAULT, backup, {
    indexDir: env.SPACE_INDEX_DIR || path.join(homedir(), '.xiaomingxing-space', 'indexes'),
    displayName: env.SPACE_DISPLAY_NAME?.trim() || '',
  })
  function install({ middlewares }: { middlewares: Connect.Server }) {
    middlewares.use('/api/vault', api)
    // 保留磁盘上的设计稿，已分享的浏览器链接统一转到正式工作台。
    middlewares.use((req, res, next) => {
      if (!/^\/docs\/design(?:\/(?:index\.html)?)?(?:\?|$)/.test(req.url ?? '')) return next()
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' })
      res.end()
    })
  }
  return {
    name: 'local-vault',
    configureServer: install,
    configurePreviewServer: install,
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  server: { host: 'localhost', cors: false, headers: { 'X-Frame-Options': 'DENY' } },
  preview: { host: 'localhost', cors: false, headers: { 'X-Frame-Options': 'DENY' } },
  resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
  optimizeDeps: { include: ['mermaid', '@plantuml/core', '@viz-js/viz', '@xmldom/xmldom'] },
  worker: { format: 'es' },
  build: {
    assetsInlineLimit: 0,
    // 元数据只随画板路由加载，图稿按需从本机 SVG 读取。
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'iconpark', test: /[\\/]shared[\\/]iconpark\.json$/ },
    ] } } },
  },
  plugins: [
    localVault(mode),
    react(),
    tailwindcss(),
    {
      name: 'production-csp',
      apply: 'build',
      transformIndexHtml: () => [{
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'",
        },
      }],
    },
  ],
}))

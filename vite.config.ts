import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { electronSimple } from 'vite-plugin-electron/multi-env'

export default defineConfig(({ command }) => {
  const dev = command === 'serve'

  return {
    base: './',
    // The packaged page only loads assets from its own files.
    build: { assetsInlineLimit: 0 },
    resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'production-csp',
        apply: 'build',
        transformIndexHtml: () => [{
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: "default-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'",
          },
        }],
      },
      electronSimple({
        main: {
          input: 'electron/main/index.ts',
          async onstart({ startup }) {
            await startup(['.'])
          },
          options: {
            build: { outDir: 'dist-electron/main', emptyOutDir: true, sourcemap: dev },
          },
        },
        preload: {
          input: 'electron/preload/index.ts',
          async onstart({ startup, reload }) {
            if (process.electronApp) reload()
            else await startup(['.'])
          },
          options: {
            build: {
              outDir: 'dist-electron/preload',
              emptyOutDir: true,
              sourcemap: dev ? 'inline' : false,
              // A sandboxed preload must be a single CommonJS script.
              rolldownOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } },
            },
          },
        },
      }),
    ],
    clearScreen: false,
  }
})

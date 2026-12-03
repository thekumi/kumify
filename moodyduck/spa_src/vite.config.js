import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'

// The release version from pyproject.toml, baked into the build so the app
// can show which version is actually running.
function appVersion() {
  try {
    const pyproject = readFileSync(new URL('../../pyproject.toml', import.meta.url), 'utf8')
    return pyproject.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? 'dev'
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      injectRegister: null,
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      manifest: {
        name: 'MoodyDuck',
        short_name: 'MoodyDuck',
        description: 'Your personal mood and wellness journal',
        theme_color: '#fdf6f0',
        background_color: '#fdf6f0',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/static/spa/icons/icon.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff,woff2,ttf,svg}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        modifyURLPrefix: { '': '/static/spa/' },
        dontCacheBustURLsMatching: /-[a-zA-Z0-9_-]{8}\./,
      },
    }),
  ],
  base: '/static/spa/',
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion()),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: '../spa',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
      '/accounts': 'http://localhost:8000',
    },
  },
})

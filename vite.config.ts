import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { eventShell404Plugin } from './scripts/vite-event-404.mjs'
import { isolatedPreviewPlugin } from './scripts/isolated-preview.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
// Build-time opt-in only. Missing DB credentials never select a preview build.
const preview = process.env.VITE_GTE_ISOLATED_PREVIEW === '1'
const outDir = preview ? 'dist-preview' : 'dist'

export default defineConfig({
  plugins: [
    react(preview ? { jsxImportSource: 'gte-preview' } : {}),
    eventShell404Plugin(outDir),
    preview && isolatedPreviewPlugin(),
  ],
  resolve: {
    alias: preview ? { 'gte-preview/jsx-runtime': path.resolve(root, 'src/config/preview-jsx.ts') } : {},
  },
  define: {
    'import.meta.env.VITE_GTE_ISOLATED_PREVIEW': JSON.stringify(preview ? '1' : '0'),
    ...(preview && {
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
    }),
  },
  envPrefix: ['VITE_', 'GA_', 'GOOGLE_'],
  build: {
    outDir,
    rollupOptions: {
      input: {
        main: path.resolve(root, 'index.html'),
        privacy: path.resolve(root, 'privacy/index.html'),
        terms: path.resolve(root, 'terms/index.html'),
        resources: path.resolve(root, 'resources/index.html'),
      },
    },
  },
})

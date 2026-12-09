import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { pagesPlugin } from './plugins/pages.ts'

export default defineConfig({
  plugins: [
    pagesPlugin(),
    tailwindcss(),
  ],
  build: {
    modulePreload: { polyfill: false },
  },
})

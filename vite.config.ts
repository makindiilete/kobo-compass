import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Served from https://makindiilete.github.io/kobo-compass/
export default defineConfig({
  base: '/kobo-compass/',
  plugins: [react()],
})

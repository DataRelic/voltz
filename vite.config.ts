import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ['react', 'react-dom/client', 'react/jsx-dev-runtime', 'lucide-react', 'd3-geo'],
  },
  build: { target: 'es2022', assetsInlineLimit: 2048, sourcemap: false },
})

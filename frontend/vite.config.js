import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    build: { rollupOptions: { input: { main: path.resolve('index.html'), connected: path.resolve('connected.html') } } },
    server: {
      proxy: {
        '/api': { target: env.GRIDSENSE_API_TARGET || 'http://127.0.0.1:8002', changeOrigin: true },
        '/health': {
          target: env.GRIDSENSE_API_TARGET || 'http://127.0.0.1:8002',
          changeOrigin: true,
        },
      },
    },
  }
})

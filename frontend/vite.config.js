import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api/ml': {
          target: env.GRIDSENSE_ML_API_TARGET || env.GRIDSENSE_API_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
        '/api': { target: env.GRIDSENSE_API_TARGET || 'http://127.0.0.1:8000', changeOrigin: true },
        '/health': {
          target: env.GRIDSENSE_API_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  }
})

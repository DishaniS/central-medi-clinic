import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'LOCAL_')
  const apiProxyTarget = env.LOCAL_API_PROXY_TARGET || 'http://127.0.0.1:19001'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/': { target: apiProxyTarget, changeOrigin: true },
      },
    },
    preview: {
      proxy: {
        '/api/': { target: apiProxyTarget, changeOrigin: true },
      },
    },
  }
})

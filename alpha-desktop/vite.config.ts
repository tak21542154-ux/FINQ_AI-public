import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import path from 'path'

export default defineConfig(({ mode }) => {
  // 렌더러는 import.meta.env.VITE_API_URL 로 .env 값을 받지만, Electron 메인 프로세스는
  // process.env(셸 환경)만 본다. 소셜 로그인 OAuth 창이 렌더러와 '같은 백엔드'를 쓰도록
  // 빌드타임에 .env 의 VITE_API_URL 을 메인 번들에 define 으로 주입한다(불일치 시 토큰
  // 발급처와 API 통신처가 달라져 소셜 로그인 직후 401 로그아웃되는 잠복버그 차단).
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiUrlDefine = {
    'process.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL || ''),
  }
  return {
  plugins: [
    react(),
    electron([
      {
        entry: 'electron/main.ts',
        vite: {
          define: apiUrlDefine,
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      },
      {
        entry: 'electron/preload.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      }
    ])
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  base: './',
  server: {
    port: 5173
  }
  }
})

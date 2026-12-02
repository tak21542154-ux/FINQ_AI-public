// 브라우저 전용 시각 QA 설정 — electron 플러그인 제외(창 안 뜸). CI/QA 용도.
// 사용: npx vite --config vite.config.webqa.mts --port 5199
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  base: './',
})

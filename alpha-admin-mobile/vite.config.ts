import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Capacitor APK 는 capacitor://localhost 로 로드되므로 상대경로(./) 베이스가 필요.
  // (구 cafe24 PWA 의 '/m-admin/' 절대 베이스는 APK 에서 에셋 로드 실패를 유발)
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})

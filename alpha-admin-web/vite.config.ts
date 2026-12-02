import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base '/admin/': 백엔드(FastAPI)가 /admin 경로에 정적 탑재 — 외부에서
// https://<backend>/admin 으로 접속 (2026-07 서버 탑재)
export default defineConfig({ plugins: [react()], base: '/admin/', server: { port: 3001, allowedHosts: true } })

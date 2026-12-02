import { defineConfig } from 'vitest/config'
import path from 'path'

// vite.config.ts 와 분리한 이유: 그쪽은 vite-plugin-electron 이 붙어 있어, 테스트를
// 돌릴 때마다 Electron 메인/프리로드까지 빌드하고 electron 프로세스를 띄우려 든다.
// 테스트는 순수 모듈 단위라 그럴 필요가 없다.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    // 렌더러 코드는 브라우저 전제로 짜여 있다 — window 이벤트로 화면에 알리는 곳이
    // 있어서(BACKEND_WAKING_EVENT) node 환경에서는 그 경로를 아예 못 탄다.
    // 앞으로 붙일 컴포넌트 테스트도 DOM 이 필요하므로 기본을 happy-dom 으로 둔다.
    environment: 'happy-dom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    reporters: 'dot',
  },
})

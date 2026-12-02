/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  readonly VITE_WS_URL?: string
  readonly VITE_BRIDGE_URL?: string
  readonly VITE_BRIDGE_WS_URL?: string
  // 홈페이지 루트 URL — 데스크톱 '💬 커뮤니티' 버튼이 외부 브라우저로 여는 대상. 미설정 시 준비중 안내.
  readonly VITE_HOMEPAGE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alphasystem.admin',
  appName: 'Alpha System Admin',
  webDir: 'dist',
  // server.url 을 두지 않는다. 번들된 dist 를 로드하고, 모든 백엔드 호출은
  // src/config.ts 의 절대 API_BASE(https://...onrender.com)로 나간다. (상대경로 제거)
  server: {
    androidScheme: 'https',
  },
};

export default config;

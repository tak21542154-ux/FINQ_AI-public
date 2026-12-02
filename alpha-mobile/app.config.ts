import { ExpoConfig, ConfigContext } from 'expo/config';

const APP_ENV = process.env.APP_ENV ?? 'development';

// 2026-07-11 회장님 지시: 브랜드를 핀큐AI로 통일. ★번들ID는 스토어 최초 게시 후
//   변경 불가★ — com.finqai.app 로 확정. 표시명 '핀큐AI'.
const envConfig: Record<string, Partial<ExpoConfig>> = {
  development: {
    name: '핀큐AI (Dev)',
    android: { package: 'com.finqai.app.dev' },
    ios: { bundleIdentifier: 'com.finqai.app.dev' },
  },
  preview: {
    name: '핀큐AI (Preview)',
    android: { package: 'com.finqai.app.preview' },
    ios: { bundleIdentifier: 'com.finqai.app.preview' },
  },
  production: {
    name: '핀큐AI',
    android: { package: 'com.finqai.app' },
    ios: { bundleIdentifier: 'com.finqai.app' },
  },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = envConfig[APP_ENV] ?? envConfig.development;

  return {
    ...config,
    name: env.name ?? '핀큐AI',
    // slug 는 기존 EAS 프로젝트(projectId 7188a250)와 연결돼 있어 유지(내부 식별자).
    slug: 'alpha-system',
    // 1.0.7 — 앱을 껐다 켜면 로그인이 풀린 채 열리던 것을 고쳤다(`src/store/auth.ts`).
    // 1.0.8 — 비로그인 홈의 상단 문 아이콘이 [로그아웃] 이던 것을 [로그인] 으로(`lib/headerSessionAction`).
    version: '1.0.8',
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: 'finqai',
    userInterfaceStyle: 'dark',
    backgroundColor: '#1a1a2e',
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#1a1a2e',
    },
    ios: {
      ...env.ios,
      supportsTablet: false,
      infoPlist: {
        NSFaceIDUsageDescription: '생체인증으로 안전하게 로그인합니다',
        // 수출 규정(암호화): HTTPS(표준 TLS)만 사용 → 면제 대상.
        //   App Store Connect 제출 시 암호화 문항 자동 응답용.
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      ...env.android,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#1a1a2e',
      },
      permissions: ['INTERNET', 'VIBRATE', 'RECEIVE_BOOT_COMPLETED'],
    },
    web: {
      bundler: 'metro',
      output: 'static',
      favicon: './assets/favicon.png',
    },
    // ★expo-notifications 를 여기 다시 넣지 마라★ 안드로이드에서 이 플러그인은
    //   네이티브 시작 시점에 Firebase 를 초기화하는데, 저장소에
    //   google-services.json 이 없어 **JS 가 뜨기도 전에 앱이 죽는다.**
    //   2026-09-07 원스토어 반려 사유가 정확히 이것이었다("앱 실행 → 강제종료").
    //   app.json 에서만 빼고 여기를 안 고쳐서 재빌드한 APK 에도 FCM 클래스가
    //   그대로 들어갔다 — **이 파일이 app.json 을 덮어쓴다.** 설정은 여기가 정본이다.
    //   푸시를 되살리려면 Firebase 프로젝트를 만들어 google-services.json 을 넣고
    //   그때 다시 추가한다(지금 알림은 텔레그램이라 급하지 않다).
    plugins: [
      'expo-router',
      'expo-local-authentication',
      'expo-secure-store',
      'expo-asset',
      'expo-updates',
    ],
    // v9: EAS Update (OTA). ★ 진단용: 시작 시 자동 업데이트 체크 비활성(크래시 격리).
    updates: {
      url: 'https://u.expo.dev/7188a250-7afa-4760-9c7b-b938f7100090',
      enabled: false,
      checkAutomatically: 'ON_ERROR_RECOVERY',
      requestHeaders: {
        'expo-channel-name': APP_ENV,
      },
    },
    runtimeVersion: {
      policy: 'appVersion',
    },
    // RN 0.76 New Architecture — 명시적 활성화 (안정성 ↑, 미지원 라이브러리 사용 안함)
    newArchEnabled: false,
    experiments: {
      typedRoutes: true,
      // ★모바일 웹(/app) 경로★ app.json 의 `experiments.baseUrl` 를 이 객체가 통째로
      //   덮어써 7월 이후 export 된 웹 번들이 `/_expo/...` 를 불러 빈 화면이었다
      //   (2026-10-28 출시 정찰 P1-2). 백엔드가 `/app` 에 마운트하므로 여기가 정본.
      baseUrl: '/app',
    },
    extra: {
      appEnv: APP_ENV,
      eas: {
        // EAS project ID (https://expo.dev/accounts/tonystak/projects/alpha-system)
        projectId: process.env.EAS_PROJECT_ID ?? '7188a250-7afa-4760-9c7b-b938f7100090',
      },
    },
  };
};

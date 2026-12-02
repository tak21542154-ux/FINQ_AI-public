import { defineConfig } from 'vitest/config';

// 모바일 테스트 러너 — ★순수 모듈만★
//
// Expo/RN 컴포넌트는 여기서 돌리지 않는다. `react-native` 를 import 하는 파일은
// Metro 의 변환(flow 타입·플랫폼 확장자)이 필요해 vitest 가 그대로는 못 읽는다.
// 그래서 include 를 `src/lib/**` 로 좁혔다 — 이 폴더는 import 0개의 순수 로직만
// 두기로 한 곳이다. 컴포넌트 테스트가 필요해지면 `@testing-library/react-native`
// 와 RN 프리셋을 따로 붙일 것.
//
// `__DEV__` 는 RN 런타임이 주입하는 전역이라 node 환경에는 없다. `src/lib/marketplace.ts`
// 처럼 `src/api/client.ts`(→ `config.ts`)를 거쳐 오는 순수 모듈이 그 전역에 닿으면
// import 단계에서 `ReferenceError` 로 죽는다 — 테스트가 아니라 **모듈을 못 읽어서**다.
// 앱 번들에는 영향이 없다(vitest 전용 치환). false = 운영 API 베이스.
export default defineConfig({
  define: { __DEV__: 'false' },
  test: {
    environment: 'node',
    // `src/store/**` 도 받는다 — 여기 모듈은 AsyncStorage 한 개만 밖에서 받으므로
    // `vi.mock` 으로 갈아 끼우면 순수 로직과 같다. 실제로 고객 데이터를 지우던
    // 덮어쓰기 결함(조각 ㊳⁗)은 store 안에 있었고, `src/lib` 에서는 잴 수 없다.
    // `src/api/**` 도 받는다 — 주문 POST 가 타임아웃 뒤 «두 번 나가지 않는지» 는
    // 순수 판정이 아니라 `fetch` 호출 횟수로만 잴 수 있다(`client.resend.test.ts`).
    // `client.ts` 는 `react-native` 를 import 하지 않아 node 에서 그대로 읽힌다.
    include: ['src/lib/**/*.test.ts', 'src/store/**/*.test.ts', 'src/api/**/*.test.ts'],
    reporters: 'dot',
  },
});

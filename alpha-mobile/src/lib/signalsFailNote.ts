// 폰 「라이브 매매 신호」 빈상태의 설명 줄 (2026-09-04, 조각 ㊳¹⁰)
//
// ★왜 이 파일이 생겼나★ `app/live-signals.tsx` 의 `load()` 는 `catch {` 로 예외를
//   **인자로 받지도 않았다**(`:51`). 사유가 있는데 안 읽은 게 아니라 손에 쥐지도
//   않은 것이다 — 화면 ㊳ 의 `notifications.tsx:89`·`my-audit.tsx:50`,
//   조각 ㊳⁸ 의 `info.tsx:259`, ㊳⁹ 의 `market.tsx:170` 과 **같은 병**이다.
//   그래서 빈상태(`:174~185`)가 갈래와 무관하게 고정 두 줄만 찍었다 —
//   「신호를 불러오지 못했습니다 / 네트워크·서버 상태를 확인해 주세요. 예시 신호로
//   대체하지 않습니다.」
//
// 그런데 `src/api/client.ts` 가 던지는 값은 갈래를 들고 있고, 갈래마다 **고객이
// 할 일이 다르다**:
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패해 세션이 끊긴 뒤다. 연결은
//     됐다. 새로고침 버튼을 몇 번 눌러도 안 풀리고 다시 로그인해야 한다 —
//     종전 문구가 **틀린 갈래**다.
//   · `API Error: {status} — {detail}`(`:173`) — 연결은 됐고 서버가 거절했다.
//     detail 은 백엔드가 고객에게 하라고 지은 말인데 버려지고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//     — 기다리면 풀린다. "상태를 확인하라" 는 할 일을 잘못 알려 준다.
//   · `Network request failed` — 이때만 종전 문구가 맞다.
// 확인 안 된 원인을 확인된 것처럼 말하지 않는다(§178).
//
// ★이 화면만의 사정★ 신호는 자산군별로 **다른 요청**이다
// (`/api/ai/autoresearch/signals?asset_class=kospi|crypto`). KOSPI 탭은 나오는데
// Crypto 탭만 막히는 경우가 갈리지 않아, 어느 쪽을 물었다가 막혔는지가 화면에
// 없었다 — 라우트 줄에 자산군을 함께 싣는다(조각 ㊳⁹ `chartFailNote` 와 같은 처방).
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·알림·감사로그·등락상위·차트가 그것을 쓴다). 여기서 새로
// 짓는 것은 라우트 라벨뿐이다. 새 표기 규칙 0개.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. 그래서 「새로고침」 안내는
// 갈래를 가리지 않고 남는다(해석 없이 숨기면 네트워크 갈래 고객이 재시도할 자리를 잃는다).
// ★'지어내지 않는다' 는 약속은 지운 게 아니라 옮겼다★ 종전 문구의 뒷문장
// (「예시 신호로 대체하지 않습니다」)은 §178 을 고객에게 못박는 말이라 그대로 남긴다.
//   그 자리가 왜 중요한지는 화면 상단 주석에 남아 있다 — 예전엔 조회가 실패하면
//   하드코딩된 가짜 신호(삼성전자 롱 279,000원 …)를 '살아있는 신호' 로 띄웠다.

import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';

/** 화면이 쥐고 있는 자산군 탭. `app/live-signals.tsx:21` 의 타입과 같은 값이다. */
export type SignalsAsset = 'kospi' | 'crypto';

/** 탭에 찍히는 이름 그대로. 고객이 방금 누른 탭과 같은 말이어야 읽힌다. */
const ASSET_LABEL: Record<SignalsAsset, string> = {
  kospi: 'KOSPI',
  crypto: 'Crypto',
};

/** 빈상태 제목 — 종전 그대로다.
 *
 * ★여기는 안 바꾼다★ 「신호를 불러오지 못했습니다」는 어느 갈래에서도 참인 관측
 * 사실이라 이미 옳다(원인을 단정하지 않는다). 틀렸던 것은 **설명 줄**이다.
 */
export const SIGNALS_FAIL_TITLE = '신호를 불러오지 못했습니다';

/** 사유를 한 마디도 못 얻었을 때 남길 종전 문구 — 그때는 이 말이 맞다. */
const DEFAULT_HINT = '네트워크·서버 상태를 확인해 주세요.';

/** 사유를 얻었을 때 덧붙이는 '다음에 할 일' — 갈래를 가리지 않고 참이다. */
const RETRY_HINT = '아래 새로고침으로 다시 시도할 수 있습니다.';

/** §178 을 고객에게 못박는 뒷문장. 갈래와 무관하게 늘 참이라 항상 남는다. */
const NO_FABRICATION = '예시 신호로 대체하지 않습니다.';

/** 자산군 탭이 실제로 두드리는 라우트(`app/live-signals.tsx:47`). */
export function signalsRoute(asset: SignalsAsset): QuoteRoute {
  return {
    label: `${ASSET_LABEL[asset]} 매매 신호`,
    path: `/api/ai/autoresearch/signals?asset_class=${asset}`,
  };
}

/**
 * 라이브 매매 신호 빈상태 설명 줄.
 *
 * 사유가 있으면 **받은 말 그대로** 앞세우고(+ 어느 자산군의 어느 라우트였는지 한 줄),
 * 뒤에 재시도 안내를 남긴다. 사유가 없으면 종전 문구 그대로다 — `quoteFailNote` 의
 * 기본 문구(`백엔드 연결을 확인해 주세요.`)는 이 화면에 '새로고침' 이라는 제 나름의
 * 동작이 있어 그대로 쓰면 할 일이 안 읽힌다.
 *
 * §178 뒷문장은 어느 갈래에서도 마지막 줄에 남는다.
 */
export function signalsFailNote(asset: SignalsAsset, err: unknown): string {
  const body = quoteFailNote(signalsRoute(asset), err);
  const head = body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? DEFAULT_HINT + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : `${body}\n${RETRY_HINT}`;
  return `${head}\n${NO_FABRICATION}`;
}

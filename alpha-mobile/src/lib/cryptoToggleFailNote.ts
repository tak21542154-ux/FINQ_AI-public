// 폰 코인 홈 「전략 현황」 실행/중지 실패 Alert 의 본문 (2026-09-04, 조각 ㊳¹²)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/crypto-home.tsx` 의 `toggleStrategy` 는
//   `} catch {` 로 예외를 **인자로 받지도 않았다**(`:185`). 사유가 있는데 안 읽은 게
//   아니라 손에 쥐지도 않은 것이다 — 화면 ㊳ 의 `notifications.tsx`·`my-audit.tsx`,
//   ㊳⁸ `info.tsx`, ㊳⁹ `market.tsx`, ㊳¹⁰ `live-signals.tsx`, ㊳¹¹ `briefing.tsx` 와
//   **같은 병**이다. 그래서 Alert 본문이 갈래와 무관하게 고정 한 줄만 찍었다 —
//   「서버에 반영되지 않았습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.」
//
// 그런데 이 라우트가 실제로 거절하는 사유는 백엔드에 적혀 있다
// (`alpha-backend/app/api/routes/crypto.py`, `POST /api/crypto/strategy/{id}/start|stop`):
//   · `400 {exchange} API KEY 미등록` — **거래소 API 키를 아직 안 걸었다.**
//     아무리 다시 눌러도 안 풀리고, 고객이 갈 자리(거래소 연동)가 따로 있다.
//     종전 문구는 이 갈래에서 **틀린 할 일**을 알려 준다.
//   · `404 전략 없음` — 다른 기기에서 지운 전략을 낡은 목록에서 눌렀다. 새로고침이 답이다.
//   · `인증 만료`(`src/api/client.ts:158`·`:161`) — refresh 까지 실패해 세션이 끊겼다.
//     연결은 됐고, 다시 로그인해야 한다.
//   · `서버가 응답하지 않습니다 (110초 대기) … 절전에서 깨어나는 중`(`:95`) — 기다리면 풀린다.
//   · `Network request failed` — **이때만** 종전 문구가 맞았다. 그리고 이 갈래는
//     2026-09-20(조각 ᵈʳᵛ-g⁴) 부터 `quoteFailNote` 가 먼저 갈라 제 문장을 준다 —
//     즉 아래 `DEFAULT_HINT` 로는 **오지 않는다**.
// 확인 안 된 원인을 확인된 것처럼 말하지 않는다(§178).
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·알림·감사로그·등락상위·차트·신호·브리핑이 그것을 쓴다).
// 여기서 새로 짓는 것은 **라우트 라벨 한 줄**뿐이다. 새 표기 규칙 0개.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다.
//
// ★첫 줄은 갈래와 무관하게 참이라 늘 남는다★ 「서버에 반영되지 않았습니다.」는
//   관측 사실이다. 이 화면은 예전에 서버 호출이 실패해도 로컬 상태만 토글해
//   **성공한 것처럼** 보이게 했던 자리라(전략 시작/중지는 실주문에 직결된다),
//   그 약속을 지우지 않고 그대로 앞세운다.

import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';
import { NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText';
import { strategyToggleUrl } from './cryptoStrategyList';

/** Alert 제목 — 종전 그대로다.
 *
 * ★여기는 안 바꾼다★ 「전략 상태를 변경하지 못했습니다」는 시작·중지 어느 갈래에서도
 * 참인 관측 사실이라 이미 옳다. 틀렸던 것은 **본문**이다.
 */
export const CRYPTO_TOGGLE_FAIL_TITLE = '전략 상태를 변경하지 못했습니다';

/** 갈래와 무관하게 참인 첫 문장 — 위장 금지 약속이 여기 걸려 있다(§178). */
const NOT_APPLIED = '서버에 반영되지 않았습니다.';

/**
 * 사유를 한 마디도 못 얻은 회에 남길 말.
 *
 * ★2026-09-20 · 조각 ᵈʳᵛ-g⁴ 가 고쳤다 — 종전에는 「네트워크 상태를 확인한 뒤 다시
 * 시도해 주세요.」였다★ 그 말은 **이 갈래에서 거짓이다.** 닿지 못한 회
 * (`Network request failed`)는 여기로 오지 않는다 — `quoteFailNote` 가 그것을
 * 먼저 갈라 `NETWORK_FAIL_TEXT` 로 보낸다(`quoteFailNote.ts:131`). 그러니 이 갈래에
 * 남는 것은 **서버가 답했는데 그 말이 한국어가 아니었던 회**다:
 *   · `API Error: 500` — `POST /api/crypto/strategy/{id}/stop` 은 `try/except` 가 없어
 *     (`crypto.py:1164`) 터지면 Starlette 기본 본문 `Internal Server Error` 가 나간다.
 *     JSON 이 아니라 `client.ts:242` 가 사유 없이 `API Error: 500` 만 던진다.
 *   · Render 가 재기동·과부하로 내는 502·503(본문이 HTML) — 같은 자리로 온다.
 * 둘 다 **서버까지 갔다 온 회**다. 그때 「네트워크 상태를 확인하라」고 하면 고객이
 * 제 와이파이를 껐다 켜며 서 있는다(§178 — 확인 안 된 원인을 확인된 것처럼 말한다).
 *
 * ★새 어휘를 짓지 않는다★ 모르는 회의 기본 문구는 제품 전체가 쓰는 한 벌
 * (`DEFAULT_QUOTE_FAIL_HINT`)이고, 할 일 한 줄도 이미 있는 한 벌
 * (`NETWORK_FAIL_RETRY_ADVICE`)이다 — 여기서 새로 정하지 않는다.
 * 종전 문구가 주던 「할 일」은 뒤 한 줄이 그대로 잇는다.
 *
 * ★권유를 붙여도 되는 자리인지 쟀다★ 닿지 못한 회가 여기 없으므로(위) 이 갈래는
 * 「요청이 기기를 못 떠났는지 모른다」가 아니다 — 서버가 거절한 것이 확인된 회다.
 * 게다가 첫 줄이 이미 「서버에 반영되지 않았습니다」이고 종전 문구도 「다시 시도해
 * 주세요」였다. 새 약속을 만들지 않았다.
 */
const DEFAULT_HINT = `${DEFAULT_QUOTE_FAIL_HINT} ${NETWORK_FAIL_RETRY_ADVICE}`;

/**
 * 방금 두드린 라우트. 시작과 중지는 **다른 경로**라(`strategyToggleUrl`),
 * 어느 쪽이 막혔는지가 본문에 없으면 문의가 와도 갈리지 않는다.
 *
 * @param enabled 누를 때 켜져 있었는가. 켜져 있었으면 중지, 아니면 시작이다.
 */
export function cryptoToggleRoute(id: number, enabled: boolean): QuoteRoute {
  return {
    label: enabled ? '코인 전략 중지' : '코인 전략 시작',
    path: strategyToggleUrl(id, enabled),
  };
}

/**
 * 실행/중지 실패 Alert 의 본문.
 *
 * 사유를 얻으면 **받은 말 그대로** 둘째 줄에 싣고(+ 어느 라우트였는지 한 줄),
 * 한 마디도 못 얻으면 제품 공통 기본 문구에 할 일 한 줄을 잇는다(`DEFAULT_HINT`) —
 * `quoteFailNote` 의 기본 문구만 그대로 쓰면 이 Alert 에서 할 일이 안 읽힌다.
 *
 * 첫 줄(「서버에 반영되지 않았습니다.」)은 어느 갈래에서도 남는다.
 */
export function cryptoToggleFailNote(id: number, enabled: boolean, err: unknown): string {
  const body = quoteFailNote(cryptoToggleRoute(id, enabled), err);
  if (body.startsWith(DEFAULT_QUOTE_FAIL_HINT)) {
    // 사유가 없다 — 기본 한 줄 뒤에 라우트·기술 문자열만 그대로 남긴다.
    return `${NOT_APPLIED} ${DEFAULT_HINT}${body.slice(DEFAULT_QUOTE_FAIL_HINT.length)}`;
  }
  return `${NOT_APPLIED}\n${body}`;
}

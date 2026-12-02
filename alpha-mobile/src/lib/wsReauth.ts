// 실시간 연결이 «토큰을 못 썼다» 고 말한 회에 무엇을 하는가 — 판정 한 벌(폰).
//
// ★무엇이 거짓이었나(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ¹ · 소스로 셌다)★
//   백엔드 `/ws/realtime` 은 실린 토큰을 못 풀면 **조용히 익명 연결**로 떨어뜨리고,
//   핸드셰이크에 `auth: 'token_rejected'` 를 실어 보낸다(`app/ws/realtime.py:180`).
//   PC 는 그 칸을 읽어 재발급 한 번을 두었는데(`alpha-desktop/src/lib/wsReauth.ts`),
//   **폰에는 그 칸을 읽는 자리가 0곳**이었다(`git grep token_rejected` → 폰 0건).
//   익명 연결에는 `community_notify`(내 글에 달린 댓글 알림)가 **한 건도 안 간다** —
//   `send_to_user` 로만 나가기 때문이다. 액세스 토큰은 60분짜리라 앱을 오래 켜 두면
//   닿고, 그 뒤 재연결이 한 번 일어나면(백그라운드 복귀 · 네트워크 끊김 · 서버 재시작)
//   **그 연결은 영영 익명**이다. 화면에는 아무 말도 없다.
//
// ★새 판정을 짓지 않았다★ 갈래도 규칙도 PC 의 한 벌과 글자까지 같다. 폰이 제 사본을
//   따로 정하면 두 앱의 답이 갈린다(이 제품이 여러 번 겪은 «판정이 두 벌» 부류).

/** 백엔드 핸드셰이크의 `auth` 값(`app/ws/realtime.py` 의 세 갈래). */
export type WsAuthState = 'user' | 'anonymous' | 'token_rejected';

/** `{ type: 'connected', ... }` 메시지에서 이 판정이 보는 칸만. */
export interface WsConnectedMsg {
  type?: string;
  auth?: unknown;
}

/**
 * 실시간 연결을 다시 맺으며 토큰을 재발급할 것인가.
 *
 * @param msg          방금 받은 `connected` 메시지.
 * @param alreadyTried 이 세션 동안 이미 한 번 해 봤는가.
 *
 * ★한 번만 한다★ 재발급이 됐는데도 서버가 또 `token_rejected` 를 주는 회
 * (시계 어긋남 · 서버가 서명 키를 갈았다)에 재연결 폭풍이 나면 폰은 배터리부터 먹는다.
 *
 * ★«모르는 회» 에는 아무것도 안 한다(§178)★ `auth` 칸이 **없는 응답**은 이 칸을
 * 아직 안 보내는 백엔드다(배포가 어긋난 회 — 앱은 고객 폰에 깔려 있고 서버만
 * 먼저 갈리지 않는다). 없는 것을 「거절됐다」로 읽지 않는다.
 *
 * ★비로그인은 건드리지 않는다★ `anonymous` 는 토큰을 **안 실은** 정상 회다.
 */
export function shouldReauthWs(msg: WsConnectedMsg | null | undefined, alreadyTried: boolean): boolean {
  if (!msg) return false;
  if (msg.type !== 'connected') return false;
  if (alreadyTried) return false;
  return msg.auth === 'token_rejected';
}

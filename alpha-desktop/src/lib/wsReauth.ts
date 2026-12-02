// 실시간 연결이 «토큰을 못 썼다» 고 말한 회에 무엇을 하는가 — 판정 한 벌.
//
// ★무엇이 거짓이었나(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ · 소스로 셌다)★
//   백엔드 `/ws/realtime` 은 실린 토큰을 못 풀면 **조용히 익명 연결**로 떨어뜨렸고
//   (`app/ws/realtime.py` `_resolve_ws_user_id` → `None`), 핸드셰이크에는
//   「핀큐AI 실시간 연결 성공」만 보냈다. 익명 연결에는
//     · `execution`      — 내가 낸 주문의 **체결 알림**
//     · `community_notify` — 내 글에 달린 댓글 알림
//   이 **한 건도 안 간다**(그 둘은 `send_to_user` 로만 나간다).
//   액세스 토큰은 60분짜리라(`config.py`) 앱을 오래 켜 두면 닿고, 그 뒤 재연결이
//   한 번 일어나면(졸았다 깬 PC · 네트워크 끊김 · 서버 재시작) **그 연결은 영영
//   익명**이다 — 그런데 화면에는 아무 말도 없다. 고객은 주문을 내고 체결 토스트를
//   기다리다 안 오는 회를 겪었다.
//
// ★새 판정을 짓지 않았다★ 「401 이면 재발급 한 번, 재시도 한 번」은 이 앱이 이미
//   HTTP 에 갖고 있는 수다(`api/backend.ts` `authedFetch`). WS 에는 상태코드가 없어
//   그 수가 안 돌았으므로, 백엔드가 핸드셰이크에 실어 보내는 `auth` 칸을 그 자리에
//   놓는다. 같은 수를 **한 번만** 둔다.

/** 백엔드 핸드셰이크의 `auth` 값(`app/ws/realtime.py` 의 세 갈래). */
export type WsAuthState = 'user' | 'anonymous' | 'token_rejected'

/** `{ type: 'connected', ... }` 메시지에서 이 판정이 보는 칸만. */
export interface WsConnectedMsg {
  type?: string
  auth?: unknown
}

/**
 * 실시간 연결을 다시 맺으며 토큰을 재발급할 것인가.
 *
 * @param msg          방금 받은 `connected` 메시지.
 * @param alreadyTried 이 연결 수명 동안 이미 한 번 해 봤는가.
 *
 * ★한 번만 한다★ 재발급이 됐는데도 서버가 또 `token_rejected` 를 주는 회
 * (시계 어긋남 · 서버가 키를 갈았다)에 재연결 폭풍이 나면 저사양 PC 가 먼저 죽는다.
 *
 * ★«모르는 회» 에는 아무것도 안 한다(§178)★ `auth` 칸이 **없는 응답**은 이 칸을
 * 아직 안 보내는 백엔드다(배포가 어긋난 회 — 앱은 고객 PC 에 깔려 있고 서버만
 * 먼저 갈리지 않는다). 없는 것을 「거절됐다」로 읽지 않는다.
 *
 * ★비로그인은 건드리지 않는다★ `anonymous` 는 토큰을 **안 실은** 정상 회다.
 * 거기서 재발급을 시도하면 로그인하지 않은 고객을 `clearAuth()` 로 흔든다.
 */
export function shouldReauthWs(msg: WsConnectedMsg | null | undefined, alreadyTried: boolean): boolean {
  if (!msg) return false
  if (msg.type !== 'connected') return false
  if (alreadyTried) return false
  return msg.auth === 'token_rejected'
}

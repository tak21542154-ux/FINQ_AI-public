/**
 * idempotencyKey — «한 번의 가입 시도» 를 가리키는 키를 만든다 (순수 · 폰)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ″). 추측 0건★
 *
 * `timedFetch` 는 20초 안에 답이 없으면 **같은 요청을 한 번 더 보낸다**
 * (`src/lib/requestResend.ts` 의 허용 목록에 `/api/auth/trial-signup` 이 있다).
 * 서버가 1차를 받아 계정을 만든 뒤 답만 못 준 회에는 2차가 「이미 사용 중인
 * 아이디입니다」로 거절돼, 계정은 만들어졌는데 고객은 가입 실패로 읽었다.
 *
 * 이 키를 몸통에 실으면 서버가 1차의 결과(토큰)를 붙잡아 뒀다가 2차에 그대로
 * 돌려준다 — 고객은 아무것도 하지 않고 그대로 앱에 들어간다.
 *
 * ★재전송은 같은 몸통을 그대로 다시 보낸다★ 그러므로 키는 «요청 1건»이 아니라
 * «가입 시도 1건»에 하나면 된다. 여기서 만든 값이 재전송에도 그대로 실린다.
 *
 * ★`crypto.randomUUID` 를 쓰지 않는다★ RN 런타임에서는 폴리필 유무를 탄다.
 * 키가 기기마다 안 만들어지면 재전송 회에 종전 문제가 그대로 돌아온다.
 */

/** 서버가 받아 주는 최소 길이(`app/services/signup_idempotency.py`). */
export const MIN_KEY_LEN = 8;

/**
 * 새 멱등 키. 시각(36진수) + 난수 두 덩이 — 같은 기기 같은 ms 에서도 갈린다.
 *
 * @param rand 0 이상 1 미만 난수(테스트에서 갈아끼운다).
 * @param now  epoch ms(테스트에서 갈아끼운다).
 */
export function newIdempotencyKey(
  rand: () => number = Math.random,
  now: () => number = Date.now,
): string {
  const chunk = () => Math.floor(rand() * 0x100000000).toString(36).padStart(6, '0');
  const t = Math.floor(now()).toString(36);
  return `sg-${t}-${chunk()}${chunk()}`;
}

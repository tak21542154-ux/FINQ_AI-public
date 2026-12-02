/**
 * idempotencyKey — «한 번의 가입 시도» 를 가리키는 키를 만든다 (순수 · PC)
 *
 * ★왜 PC 에도 필요했나 — 2026-09-26 · 소스로 셌다 · 추측 0건★
 *
 * 운영 백엔드(Render)는 놀면 잠들고 깨어나는 데 **실측 64.6초**가 걸린다
 * (`api/backend.ts` 의 `COLD_START_TIMEOUT_MS` 주석). PC 의 `timedFetch` 는 20초
 * 뒤 한 번 더 보내 서버를 깨우는데, 그 재전송은 `api/coldStartRetrySafe.ts` 의
 * 허용목록에 든 POST 만 탄다. 지금까지 거기에는 `/api/auth/login` 하나뿐이었다.
 *
 * 그래서 서버가 잠든 날 **무료체험 가입은 20초에서 그냥 끝났다** — 고객이 읽은 것은
 * 「서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기
 * 전에 결과를 먼저 확인해 주세요.」 였다. 가입에는 「먼저 확인」할 결과가 없다
 * (계정이 생겼는지 볼 화면이 아직 없다). 로그인에 같은 문이 열린 것과 같은 까닭이다
 * (조각 ᵈʳᵛ-d²).
 *
 * ★재전송을 열려면 키가 먼저다★ 키 없이 가입 POST 를 한 번 더 보내면, 1차가 계정을
 * 만든 뒤 답만 못 준 회에 2차가 유니크 제약에 걸려 **「이미 사용 중인 아이디입니다」**
 * (400)로 거절된다 — 계정은 만들어졌는데 고객은 가입 실패로 읽는다.
 * 백엔드는 그 자리를 이미 막아 두었다(`app/services/signup_idempotency.py` ·
 * `POST /api/auth/trial-signup` 의 `idempotency_key`): 같은 키로 두 번 들어오면
 * 1차의 결과(토큰)를 그대로 돌려준다. 그 칸을 **폰만 채우고 있었다**
 * (`alpha-mobile/src/lib/idempotencyKey.ts` · 백엔드 주석도 「데스크톱은 이 칸을
 * 안 보낸다」고 적어 두었다).
 *
 * ★재전송은 같은 몸통을 그대로 다시 보낸다★ 그러므로 키는 «요청 1건»이 아니라
 * «가입 시도 1건»에 하나면 된다(`timedFetch` 는 받은 `init` 을 그대로 재사용한다).
 *
 * ★`crypto.randomUUID` 를 쓰지 않는다★ 폰과 같은 값 꼴을 쓴다 — 서버 로그에서
 * 두 클라이언트의 키가 같은 모양이어야 「어느 쪽이 보낸 키인가」를 따로 외우지 않는다.
 */

/** 서버가 받아 주는 최소 길이(`app/services/signup_idempotency.py` 의 `MIN_KEY_LEN`). */
export const MIN_KEY_LEN = 8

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
  const chunk = () => Math.floor(rand() * 0x100000000).toString(36).padStart(6, '0')
  const t = Math.floor(now()).toString(36)
  return `sg-${t}-${chunk()}${chunk()}`
}

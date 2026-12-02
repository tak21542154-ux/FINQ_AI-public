/**
 * cryptoStrategyCycleError — 「실행중」인 코인 전략이 **가장 최근 회차를 건너뛰었을
 * 때**, 폰 카드가 그 사실과 사유를 말하게 한다 (순수)
 *
 * ★근거(2026-09-26 · 백엔드 소스로 셌다 · 추측 0건)★
 * 코인 러너의 틱 루프(`coin_strategy_engine._tick_loop`)는 시세 조회나 전략 본문이
 * 터져도 **루프를 멈추지 않는다** — `except Exception` 으로 사유를
 * `state.last_error` 에 적고 5초 뒤 다시 시도한다. 그래서 거래소 API 키가 끊기거나
 * 호출이 막힌 전략은 **초록 「실행중」인 채로 한 건도 주문을 내지 못하는** 상태가
 * 될 수 있다.
 *
 * 그 사유를 담는 자리는 여태 셋뿐이었다 — 서버 로그 · 매매일지 한 줄
 * (`_record_cycle_error`) · 그리고 **아무도 부르지 않는** 라우트
 * `GET /api/crypto/strategy/{id}/status`(`crypto.py` — 폰·PC 에 호출하는 자리가
 * 0곳이다). 목록 라우트(`GET /api/crypto/strategies`)가 카드를 그리는 유일한 곳인데
 * 그 응답에는 이 칸이 **없었다.** 즉 고객이 카드만 보고 알 길이 0곳이었다.
 *
 * 이제 목록이 `last_error` 를 함께 싣는다(`CryptoStrategyOut.last_error`):
 *   · `null` = 이 워커에 러너가 없어 **모른다**(운영 워커는 둘이다)
 *   · `''`   = 가장 최근 회차는 성공했다(루프가 성공하면 지운다)
 *   · 그 밖  = 그 회차가 이 사유로 건너뛰어졌다
 *
 * ★없는 경보를 울리지 않는다(§178)★
 *  · 고객이 꺼 둔 전략(`enabled === false`)은 도는 중이 아니다 — 말하지 않는다.
 *  · 러너가 **확실히 사라진** 줄(`engineLost === true`)은 이미 ⛔ 한 줄이 그 사실을
 *    말한다(`cryptoStrategyStaleRun`). 같은 카드에 경보를 둘 세우지 않는다.
 *  · 칸이 아예 안 오는 옛 백엔드는 `null` 이고, 그때는 **아무 말도 하지 않는다** —
 *    「괜찮다」고도, 「터졌다」고도 단정하지 않는다.
 *
 * ★원인을 단정하지 않는다★ 사유는 서버가 받은 예외 원문 그대로다. 백엔드
 * `_record_cycle_error` 가 못 박아 둔 규칙과 같다 — 「키가 끊겼습니다」처럼
 * 우리가 지어낸 진단을 붙이지 않는다.
 *
 * ★새 어휘를 0줄 짓지 않는다★ 머리말은 매매일지에 이미 적히는 문장과 **같은 글자**다
 * (`coin_strategy_engine._record_cycle_error` —
 *  「전략이 이번 회차를 건너뛰었습니다(전략은 계속 돕니다) — …」).
 * 같은 일을 두 곳에서 다른 말로 부르면 고객이 둘을 다른 사건으로 읽는다.
 */

/** 줄 앞에 붙는 표식. ⛔(러너 사라짐)와 갈라야 뜻이 다르다는 것이 보인다. */
export const CRYPTO_CYCLE_ERROR_MARK = '⚠'

/** 매매일지 한 줄과 **같은 글자**. 여기서 새로 짓지 않는다. */
export const CRYPTO_CYCLE_ERROR_HEAD = '전략이 이번 회차를 건너뛰었습니다(전략은 계속 돕니다)'

/** 사유 원문이 길면 카드가 화면을 덮는다 — 자른 것을 자른 것으로 보이게 한다. */
export const CRYPTO_CYCLE_ERROR_MAX = 160

export interface CryptoCycleErrorNotice {
  /** 줄 앞 표식 */
  mark: string
  /** 카드 아래 한 줄로 그대로 적는 전문 — 폰에는 툴팁이 없다. */
  text: string
}

/**
 * 도는 줄이 가장 최근 회차를 건너뛰었는가 — 아니거나 모르는 경우는 `null`.
 *
 * @param enabled    고객이 켜 둔 사실(DB `is_active`).
 * @param engineLost 서버가 «증명한» 러너 사라짐. 모르면 `null`.
 * @param lastError  서버 `last_error`. 모르면 `null`.
 */
export function cryptoStrategyCycleError(
  enabled: boolean,
  engineLost: boolean | null,
  lastError: string | null,
): CryptoCycleErrorNotice | null {
  if (!enabled) return null
  if (engineLost === true) return null
  if (typeof lastError !== 'string') return null
  const reason = lastError.trim()
  if (!reason) return null
  const clipped = reason.length > CRYPTO_CYCLE_ERROR_MAX
    ? `${reason.slice(0, CRYPTO_CYCLE_ERROR_MAX)}…`
    : reason
  return { mark: CRYPTO_CYCLE_ERROR_MARK, text: `${CRYPTO_CYCLE_ERROR_HEAD} — ${clipped}` }
}

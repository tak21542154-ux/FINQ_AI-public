/**
 * 웹훅 패널 상시 고지문의 「서버 제한」 한 줄.
 *
 * ★왜 필요한가 — 두 제한 중 ★숫자가 적힌 곳이 0곳★ 이었다★
 *   발화 경로(`alpha-backend/app/api/routes/webhooks.py:fire_webhook`)는 두 가지로
 *   거절한다 :: ⑴ 직전 성공 발화로부터 `WEBHOOK_MIN_FIRE_INTERVAL_SEC`(기본 60초)
 *   안에 또 오면 **429**, ⑵ 이 웹훅이 만든 전략 중 살아있는 것이
 *   `WEBHOOK_MAX_ACTIVE_STRATEGIES`(기본 3) 이상이면 **409**.
 *   그런데 패널 고지문은 「발화 간격과 … 수가 서버에서 제한된다」고만 적어
 *   ★몇 초인지·몇 개인지★ 를 한 글자도 말하지 않았다. 거절은 트레이딩뷰 쪽에서
 *   일어나므로 고객 화면에는 아무것도 뜨지 않는다 — 1분 안에 두 번 쏜 얼럿의
 *   두 번째가 왜 조용히 없어졌는지 알 길이 없었다.
 *
 * ★숫자를 짓지 않는다(§178)★ 두 값 다 `.env` 로 바뀌므로 **서버가 보낸 것**만 쓴다
 *   (`min_fire_interval_sec`·`max_active_strategies`). 못 읽은 회(웹훅 0개 ·
 *   구버전 응답 · `null`)에는 종전 문장을 그대로 돌려준다 — 「60초」·「3개」 라고
 *   단정하지 않는다. 줄 수는 어느 갈래에서도 늘지 않는다(한 문장 그대로).
 */

export interface WebhookLimitsSource {
  min_fire_interval_sec?: number | null
  max_active_strategies?: number | null
}

/** 숫자를 하나도 못 읽은 회에 쓰는 종전 문장 — 제한이 있다는 사실만 말한다. */
export const WEBHOOK_LIMITS_NOTICE_FALLBACK =
  '남용 방지를 위해 발화 간격과 웹훅당 동시 활성 전략 수가 서버에서 제한되며, '
  + '초과 시 서버가 사유(429/409)와 함께 정직하게 거절합니다.'

/** 양의 정수만 받는다 — `null`·NaN·0·음수·실수는 「못 읽었다」로 본다. */
function readPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return Math.floor(value)
}

/**
 * 목록(또는 생성 응답) 중 ★숫자를 실은 첫 행★ 에서 두 제한을 읽는다.
 * 서버 상수라 행마다 같은 값이다 — 행을 고르는 규칙이 아니라 «구버전 행 섞임» 대비다.
 */
export function webhookLimits(
  rows: readonly WebhookLimitsSource[] | null | undefined,
): { intervalSec: number | null; maxActive: number | null } {
  let intervalSec: number | null = null
  let maxActive: number | null = null
  for (const row of rows ?? []) {
    if (!row) continue
    if (intervalSec === null) intervalSec = readPositiveInt(row.min_fire_interval_sec)
    if (maxActive === null) maxActive = readPositiveInt(row.max_active_strategies)
    if (intervalSec !== null && maxActive !== null) break
  }
  return { intervalSec, maxActive }
}

/**
 * 고지문 둘째 줄. 읽은 숫자만 박고 나머지 쪽은 종전 표현을 유지한다 —
 * 한쪽만 아는 회에 다른 쪽을 지어내지 않는다.
 */
export function webhookLimitsNotice(
  rows: readonly WebhookLimitsSource[] | null | undefined,
): string {
  const { intervalSec, maxActive } = webhookLimits(rows)
  if (intervalSec !== null && maxActive !== null) {
    return (
      `남용 방지를 위해 발화는 최소 ${intervalSec}초 간격, 웹훅당 동시 활성 전략은 `
      + `${maxActive}개까지로 서버가 제한하며, 초과 시 사유(429/409)로 거절합니다.`
    )
  }
  if (intervalSec !== null) {
    return (
      `남용 방지를 위해 발화는 최소 ${intervalSec}초 간격이며, 웹훅당 동시 활성 전략 수도 `
      + '서버에서 제한되고, 초과 시 사유(429/409)로 거절합니다.'
    )
  }
  if (maxActive !== null) {
    return (
      `남용 방지를 위해 웹훅당 동시 활성 전략은 ${maxActive}개까지이며, 발화 간격도 `
      + '서버에서 제한되고, 초과 시 사유(429/409)로 거절합니다.'
    )
  }
  return WEBHOOK_LIMITS_NOTICE_FALLBACK
}

/** 전문(hover) — 429 는 상한(409)과 달리 ★기다리면 저절로 풀린다★ 를 적는다. */
export function webhookLimitsNote(
  rows: readonly WebhookLimitsSource[] | null | undefined,
): string | null {
  const { intervalSec } = webhookLimits(rows)
  if (intervalSec === null) return null
  return (
    `직전 발화로부터 ${intervalSec}초가 지나기 전에 온 얼럿은 서버가 거절합니다`
    + '(그 회에는 발화 횟수도 늘지 않습니다). '
    + `${intervalSec}초가 지나면 저절로 다시 받으므로 웹훅을 고칠 일은 없습니다 — `
    + '트레이딩뷰 얼럿을 「한 번만(Once Per Bar Close)」 쪽으로 두면 덜 겹칩니다.'
  )
}

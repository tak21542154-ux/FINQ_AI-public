/**
 * 웹훅 「삭제」 확인 — ★삭제해도 이 웹훅이 만든 전략은 멈추지 않는다★ 표기 한 벌.
 *
 * ★왜 필요한가 — 삭제는 URL 만 끊는다★
 *   `DELETE /api/webhooks/{id}`(`alpha-backend/app/api/routes/webhooks.py:285`)는
 *   `WebhookTrigger` 행 하나만 지운다. 발화로 만들어진 전략은 **FK 가 아니라**
 *   note 의 `[webhook#N]` 마커로만 묶여 있고(`_webhook_marker`), 엔진은 웹훅을
 *   한 번도 보지 않는다(`app/engine/scheduled_strategy_engine.py` 에서 `webhook`
 *   은 주석 2줄뿐 · 판정 0줄). 즉 웹훅을 지워도 그 전략들은 **그대로 돈다** —
 *   `pending_entry` 는 가격에 닿으면 매수되고, `entered` 는 익절·손절까지 간다.
 *
 *   그런데 PC 삭제 흐름이 말한 것은 「삭제하면 이 웹훅 URL은 즉시 무효화됩니다」 ·
 *   「해당 URL은 즉시 무효화」 뿐이었다 — ★남아서 도는 돈에 대해 0글자★ 였다.
 *   「웹훅을 지웠으니 멈췄다」고 읽은 고객의 포지션이 그대로 살아 있게 된다.
 *
 * ★숫자를 짓지 않는다(§178)★ 살아있는 전략 수는 **서버가 센 값**(`active_strategy_count`)
 *   만 쓴다 — 발화 경로의 상한 집계와 같은 기준이다(`_active_strategy_counts`).
 *   0 개인 회에는 `null`(경고할 것이 없다) · 못 읽은 회(구버전 응답 · `null` · NaN)
 *   에도 `null` 이라 ★몇 개인지 모르는 채 겁주지 않는다★ — 형제 한 벌
 *   (`lib/webhookActiveCap`)과 같은 침묵 규칙이다.
 *
 * ★낱말을 새로 짓지 않는다★ 「이 웹훅이 만든 전략 N개」·「전략 운용」 은
 *   `lib/webhookActiveCap` 이 이미 쓰는 말 그대로다.
 */

export interface WebhookDeleteWarnArgs {
  /** 서버가 센 «아직 살아있는» 발화 전략 수 (`WebhookDto.active_strategy_count`). */
  activeStrategyCount?: number | null
}

/** 경고할 값인가 — 1개 이상일 때만 숫자를 돌려준다. */
function readCount(args: WebhookDeleteWarnArgs): number | null {
  const n = args.activeStrategyCount
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const floored = Math.floor(n)
  if (floored < 1) return null
  return floored
}

/** 삭제 확인 중에만 서는 한 줄 — 평상시 카드에는 0픽셀도 더하지 않는다. */
export function webhookDeleteWarnShort(args: WebhookDeleteWarnArgs): string | null {
  const n = readCount(args)
  if (n === null) return null
  return `삭제해도 이 웹훅이 만든 전략 ${n}개는 그대로 돕니다 — 「전략 운용」에서 정리하세요`
}

/** 전문(hover) — 무엇이 남고, 남은 것이 무슨 일을 하는지까지 적는다. */
export function webhookDeleteWarnNote(args: WebhookDeleteWarnArgs): string | null {
  const n = readCount(args)
  if (n === null) return null
  return (
    '웹훅을 삭제하면 이 URL 로 오는 새 신호만 멈춥니다. '
    + `이 웹훅이 만든 전략 ${n}개는 삭제 뒤에도 그대로 돌아갑니다 — `
    + '진입 전 전략은 가격에 닿으면 매수되고, 보유 중인 전략은 익절·손절 조건까지 갑니다. '
    + '함께 멈추려면 「전략 운용」에서 그 전략들을 직접 정리하세요.'
  )
}

/**
 * 삭제 성공 토스트에 덧붙일 꼬리 — 1개 이상일 때만 붙는다.
 * 종전 문장(`웹훅 삭제됨 — … (해당 URL은 즉시 무효화)`)의 괄호 안에 들어간다.
 */
export function webhookDeleteWarnToastSuffix(args: WebhookDeleteWarnArgs): string {
  const n = readCount(args)
  if (n === null) return ''
  return ` · 전략 ${n}개는 계속 돕니다`
}

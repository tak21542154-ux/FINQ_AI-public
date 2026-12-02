/**
 * 웹훅 「동시 활성 전략 상한」 표기 한 벌.
 *
 * ★왜 필요한가 — 상한에 닿은 웹훅은 «조용히» 죽는다★
 *   발화 경로(`alpha-backend/app/api/routes/webhooks.py:fire_webhook`)는 이 웹훅이
 *   만든 전략 중 아직 살아있는 것(`pending_entry`/`entered`/`paused`)이
 *   `WEBHOOK_MAX_ACTIVE_STRATEGIES`(기본 3) 이상이면 **409 로 거절**한다.
 *   거절된 회에는 `fire_count` 가 **늘지 않고** `last_fired_at` 도 안 바뀐다 —
 *   즉 카드의 「⚡ 발화 3회 · 🕒 최근 발화 …」 는 멀쩡한 숫자로 얼어 있고, 고객은
 *   트레이딩뷰 얼럿이 계속 거절되는 것을 목록에서 읽을 방법이 0곳이었다.
 *   특히 `price_below`/`price_above` 웹훅은 가격에 닿기 전까지 `pending_entry` 로
 *   서 있으므로, 진입 안 된 전략 셋만 쌓여도 그 웹훅은 영구히 막힌다.
 *
 * ★숫자를 짓지 않는다(§178)★ 상한도, 현재 활성 수도 **서버가 센 값**만 쓴다
 *   (`max_active_strategies`·`active_strategy_count`). 못 읽은 회(구버전 응답 ·
 *   `null`)에는 `null` 을 돌려 줄이 서지 않는다 — 「0/3」 이라고 단정하지 않는다.
 */

export interface WebhookActiveCapArgs {
  activeStrategyCount?: number | null
  maxActiveStrategies?: number | null
}

/** 서버가 센 두 숫자가 다 유효한가 — 아니면 침묵한다. */
function readPair(args: WebhookActiveCapArgs): { count: number; max: number } | null {
  const count = args.activeStrategyCount
  const max = args.maxActiveStrategies
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return null
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0) return null
  return { count: Math.floor(count), max: Math.floor(max) }
}

/** 이 웹훅이 지금 상한에 닿아 있는가 — 발화 경로의 `active >= MAX` 와 같은 부등호. */
export function webhookActiveCapBlocked(args: WebhookActiveCapArgs): boolean {
  const pair = readPair(args)
  return pair !== null && pair.count >= pair.max
}

/**
 * 한 줄 요약. 살아있는 전략이 0개인 회에는 `null` — 모든 카드에 줄을 늘리지 않는다
 * (이 목록은 카드 세로가 이미 빠듯하다).
 */
export function webhookActiveCapShort(args: WebhookActiveCapArgs): string | null {
  const pair = readPair(args)
  if (!pair) return null
  if (pair.count <= 0) return null
  if (pair.count >= pair.max) {
    return `활성 전략 ${pair.count}/${pair.max} — 상한에 닿아 새 신호가 거절됩니다`
  }
  return `활성 전략 ${pair.count}/${pair.max}`
}

/** 전문(hover) — 무엇을 해야 다시 받는지까지 적는다. */
export function webhookActiveCapNote(args: WebhookActiveCapArgs): string | null {
  const pair = readPair(args)
  if (!pair) return null
  if (pair.count <= 0) return null
  if (pair.count >= pair.max) {
    return (
      `이 웹훅이 만든 전략 ${pair.count}개가 아직 살아 있습니다(상한 ${pair.max}개). ` +
      '상한에 닿은 동안 트레이딩뷰 얼럿이 와도 서버가 거절하므로 새 전략이 생기지 않습니다 ' +
      '— 이때는 발화 횟수도 늘지 않습니다. ' +
      '「전략 운용」에서 끝난 전략을 정리하면 다시 받습니다.'
    )
  }
  return (
    `이 웹훅이 만든 전략 ${pair.count}개가 아직 살아 있습니다. ` +
    `${pair.max}개가 되면 그 동안 오는 얼럿은 서버가 거절합니다.`
  )
}

/**
 * 웹훅 「비활성화」 — ★꺼도 이 웹훅이 만든 전략은 멈추지 않는다★ 표기 한 벌.
 *
 * ★왜 필요한가 — 비활성화는 «멈춤» 이 아니라 «문 닫기» 다★
 *   `PATCH /api/webhooks/{id}`(`alpha-backend/app/api/routes/webhooks.py:266`)가
 *   하는 일은 `w.is_active = body.is_active` **한 줄**이고 함수 전체에
 *   `ScheduledStrategy` 가 **0건**이다. 꺼진 뒤 거절되는 것은 그 URL 로 오는
 *   **새 신호**뿐이다(`fire_webhook` 의 `if not w.is_active` 분기). 이미 만들어진
 *   전략은 형제 한 벌(`lib/webhookDeleteWarn`)이 적어 둔 것과 **같은 이유**로
 *   그대로 돈다 — 전략은 FK 가 아니라 note 의 `[webhook#N]` 마커로만 묶여 있고
 *   (`_webhook_marker`), 엔진은 웹훅을 한 번도 보지 않는다
 *   (`app/engine/scheduled_strategy_engine.py` — `webhook` 은 주석뿐 · 판정 0줄).
 *
 * ★삭제보다 더 위험한 자리다★ 삭제는 ‹삭제 → 삭제 확인› 두 번을 누르게 하고
 *   그 사이에 경고가 서지만, 비활성화는 **확인 없이 한 번**이다. 게다가 끈 뒤
 *   카드는 「비활성」 뱃지가 붙고 행 전체가 흐려진다(`opacity-70`) — 화면이
 *   **꺼졌다고 말하는데** 그 웹훅이 만든 전략은 가격에 닿으면 매수되고 익절·손절
 *   까지 간다. 종전에 이 흐름이 말한 것은 ‹비활성화 — 발화 요청을 거절합니다›(버튼
 *   `title`)·「비활성화됨 (발화 거절)」(토스트) 둘뿐으로, **남아서 도는 돈에 대해
 *   0글자**였다.
 *
 * ★숫자를 짓지 않는다(§178)★ 살아있는 전략 수는 **서버가 센 값**
 *   (`active_strategy_count`)만 쓴다 — 발화 상한 집계(`_active_strategy_counts`)와
 *   같은 기준이라 두 벌로 갈리지 않는다. 0개인 회 · 못 읽은 회(구버전 응답 ·
 *   `null` · NaN)에는 종전 문장 그대로다 — ★몇 개인지 모르는 채 겁주지 않는다★.
 *
 * ★낱말을 새로 짓지 않는다★ 「이 웹훅이 만든 전략 N개」·「전략 운용」·
 *   토스트 꼬리는 형제 한 벌(`lib/webhookActiveCap`·`lib/webhookDeleteWarn`)이
 *   이미 쓰는 말 그대로다.
 */

import { webhookDeleteWarnToastSuffix } from './webhookDeleteWarn'

/** 종전 버튼 `title` — 살아있는 전략을 세지 못한 회에는 이 글자가 그대로 쓰인다. */
export const WEBHOOK_DISABLE_TITLE_PLAIN = '비활성화 — 발화 요청을 거절합니다'
/** 켜는 방향의 `title` — 이쪽은 경고할 것이 없어 한 글자도 바뀌지 않는다. */
export const WEBHOOK_ENABLE_TITLE = '활성화 — 발화 요청을 다시 받습니다'

export interface WebhookDisableWarnArgs {
  /** 지금 활성인가 (`WebhookDto.is_active`) — 켜는 방향에는 경고가 없다. */
  isActive?: boolean | null
  /** 서버가 센 «아직 살아있는» 발화 전략 수 (`WebhookDto.active_strategy_count`). */
  activeStrategyCount?: number | null
}

/** 경고할 값인가 — 1개 이상일 때만 숫자를 돌려준다(형제 한 벌과 같은 침묵 규칙). */
function readCount(args: WebhookDisableWarnArgs): number | null {
  const n = args.activeStrategyCount
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const floored = Math.floor(n)
  if (floored < 1) return null
  return floored
}

/** 남은 전략이 하는 일 — 삭제 전문과 **같은 사실**을 같은 말로 적는다. */
function keepsRunningTail(n: number, head: string): string {
  return (
    `${head} `
    + `이 웹훅이 만든 전략 ${n}개는 그 뒤에도 그대로 돌아갑니다 — `
    + '진입 전 전략은 가격에 닿으면 매수되고, 보유 중인 전략은 익절·손절 조건까지 갑니다. '
    + '함께 멈추려면 「전략 운용」에서 그 전략들을 직접 정리하세요.'
  )
}

/**
 * ‹활성화/비활성화› 버튼의 `title` — ★누르기 전에 읽는 유일한 자리다★
 * 비활성화 방향이고 살아있는 전략이 1개 이상일 때만 사실을 덧붙인다.
 */
export function webhookDisableWarnTitle(args: WebhookDisableWarnArgs): string {
  if (!args.isActive) return WEBHOOK_ENABLE_TITLE
  const n = readCount(args)
  if (n === null) return WEBHOOK_DISABLE_TITLE_PLAIN
  return keepsRunningTail(n, '비활성화하면 이 URL 로 오는 새 신호만 거절됩니다.')
}

/**
 * 비활성화 성공 토스트에 덧붙일 꼬리 — 1개 이상일 때만 붙는다.
 * ★꼬리 글자는 삭제 토스트와 같은 한 벌에서 온다★ 두 벌로 갈리지 않게 위임한다.
 */
export function webhookDisableWarnToastSuffix(args: WebhookDisableWarnArgs): string {
  if (args.isActive) return ''
  return webhookDeleteWarnToastSuffix({ activeStrategyCount: args.activeStrategyCount })
}

/**
 * ★꺼 둔 채 돌아온 회를 위한 한 줄★ 비활성 카드에 살아있는 전략이 남아 있을 때만
 * 선다 — 활성 카드와 전략 0개 카드는 0픽셀도 안 바뀐다. 토스트는 지나가 버리고
 * 버튼 `title` 은 hover 해야 읽히므로, 「비활성」 뱃지와 ★나란히 서는 글자★ 가
 * 없으면 일주일 뒤 돌아온 고객은 꺼졌다고만 읽는다.
 */
export function webhookDisableWarnStandingShort(args: WebhookDisableWarnArgs): string | null {
  if (args.isActive) return null
  const n = readCount(args)
  if (n === null) return null
  return `비활성이어도 이 웹훅이 만든 전략 ${n}개는 아직 돕니다 — 「전략 운용」에서 정리하세요`
}

/** 전문(hover) — 무엇만 꺼졌고 무엇이 남아 무슨 일을 하는지까지 적는다. */
export function webhookDisableWarnStandingNote(args: WebhookDisableWarnArgs): string | null {
  if (args.isActive) return null
  const n = readCount(args)
  if (n === null) return null
  return keepsRunningTail(n, '비활성 상태에서는 이 URL 로 오는 새 신호만 거절됩니다.')
}

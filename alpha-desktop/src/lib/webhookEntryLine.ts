/**
 * webhookEntryLine — 이미 만들어 둔 웹훅 카드가 **언제 진입하는지** 적는 줄.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx` 목록부의 웹훅 카드가 `cfg` 에서 읽는 칸을 전부 세었다 —
 *   `symbol`·`symbol_name`·`asset_class`·`take_profit_pct`·`stop_loss_pct`·
 *   `hold_line_pct`·`auto_hold_*`·`dca_max_tiers`·`dca_drop_pct`·`dca_multiplier`·
 *   `entry_size_type`·`entry_size_value`. ⇒ `entry_condition_type`·`entry_value`
 *   를 읽는 자리가 ★0곳★ 이었다.
 *
 * ★그게 왜 돈 문제인가★ 만들기 폼의 ‹진입 조건› 은 **필수칸**이고
 *   `price_below`/`price_above` 를 고르면 ‹진입 가격› 도 필수다
 *   (`webhookEntryValueError` · 백엔드 `_check_config_semantics` 가 0 이하를 422).
 *   `price_below 70000` 으로 저장된 웹훅은 ★트레이딩뷰 신호가 와도★ 현재가가
 *   70,000원 이하로 내려오기 전까지 **진입하지 않는다** — 발화는 전략을
 *   `pending_entry` 로 만들 뿐이고(`webhooks.py` → `register_scheduled_strategy`),
 *   매수는 엔진의 `_check_entry_condition`(`current_price <= v`)이 참이 된 폴링에서
 *   일어난다. 즉 「신호는 갔는데 왜 안 샀나」의 가장 흔한 까닭인데, 저장된 뒤
 *   그 조건을 볼 화면이 **어디에도 없었다**(카드에 ‹수정›이 0개 — 버튼은
 *   ‹활성화/비활성화›·‹삭제› 둘이고 `patchWebhook` 은 `is_active` 하나다).
 *   백엔드는 이미 내려준다 — 두 칸 다 화이트리스트
 *   (`marketplace.py STRATEGY_SETTING_FIELDS`) 안이고 `webhooks.py:97` 이
 *   `strategy_config` 를 통째로 돌려준다.
 *
 * ★표기를 새로 만들지 않는다★ 조건 글자는 앱 공용 한 벌 `scheduledEntryLabel`
 *   (`lib/scheduledEntry`) 그대로다 — 예약매매 목록·전략 운용 목록·전략마켓 상세가
 *   같은 함수를 쓴다. 그래서 같은 조건이 화면마다 다른 글자로 보이는 일이 없고,
 *   그 함수가 이미 아는 것을 공짜로 얻는다 ::
 *     ㉠ 가격 조건에만 통화·자릿수를 붙인다(`scheduledPriceText`) — $0.00001234
 *       짜리 코인의 진입가가 `≤ 0` 으로 잘리지 않는다.
 *     ㉡ 값을 쓰지 않는 조건(MACD·볼린저)에 숫자를 붙이지 않는다.
 *     ㉢ `finq_condition` 의 `entry_value` 는 가격이 아니라 **조건식 ID** 라
 *       숫자를 찍지 않는다.
 *
 * ★§178 — 모르는 것은 적지 않는다★
 *   · `entry_condition_type` 이 없는 구버전 응답에 「즉시 진입」 이라고 **단정하지
 *     않는다** — `null` 이라 줄이 서지 않는다.
 *   · 값이 필요한 조건(`scheduledEntryNeedsValue`)인데 값이 0·음수·없음이면
 *     `null` 이다 — `진입 ≤ 0원` 은 '0원에 산다'로 읽힌다.
 *   · ★모르는 조건 이름을 고객에게 찍지 않는다★ `scheduledEntryLabel` 은 표에
 *     없는 조건에 **내부 이름 원문**(`condition_search` 등)을 그대로 돌려준다.
 *     그건 이 백로그가 거듭 닫아 온 결함(영문 키가 고객에게 읽힌다)이라
 *     여기서는 침묵한다.
 *
 * ★판정·전송값 0줄★ 서버로 가는 본문 · `patchWebhook` · `validate()` ·
 *   `_LIVE_ORDER_ENABLED` · 발화 경로는 한 글자도 바뀌지 않는다. 이 파일은
 *   **읽는 글자만** 만든다.
 */
import { scheduledPriceText } from '../api/backend'
import {
  SCHEDULED_ENTRY_TYPES,
  scheduledEntryLabel,
  scheduledEntryNeedsValue,
  scheduledEntryValueIsPrice,
} from './scheduledEntry'
import { WEBHOOK_RETOKEN_COST } from './webhookDcaPlan'

/** 저장된 웹훅 `strategy_config` 중 이 줄이 읽는 칸. */
export interface WebhookEntrySaved {
  entry_condition_type?: string | null
  entry_value?: number | null
  asset_class?: string | null
}

/**
 * 고객 글자가 있는 조건 — `scheduledEntryLabel` 의 표를 그대로 본다.
 *
 * 표를 여기 다시 적지 않는다(`SCHEDULED_ENTRY_TYPES` + `finq_condition`). 조건이
 * 하나 늘 때 한쪽만 고쳐져 갈리는 일이 없다.
 */
const NAMED = new Set<string>([...SCHEDULED_ENTRY_TYPES.map((s) => s.id), 'finq_condition'])

/** 적을 수 있는 조건인가 — 아니면 `null`(§178). */
function knownType(cfg?: WebhookEntrySaved | null): string | null {
  const t = String(cfg?.entry_condition_type || '').trim()
  if (!t || !NAMED.has(t)) return null
  if (scheduledEntryNeedsValue(t) && !(Number(cfg?.entry_value) > 0)) return null
  return t
}

/**
 * 카드 한 줄 — 「즉시 진입」 · 「진입 ≤ 70,000원」 · 「MACD 골든크로스」.
 * 적을 수 없으면 `null` 이라 줄 자체가 서지 않는다.
 */
export function webhookEntryLineShort(cfg?: WebhookEntrySaved | null): string | null {
  const t = knownType(cfg)
  if (!t) return null
  return scheduledEntryLabel(t, cfg?.entry_value, cfg?.asset_class)
}

/**
 * 같은 사실의 전문 — `title` 로 단다. 적을 수 없으면 `null`.
 *
 * ★가격 조건에는 「신호가 와도 안 산다」를 말한다★ 그게 이 줄을 붙이는 까닭이다.
 * 고칠 길과 **그 대가**까지 적는다(`WEBHOOK_RETOKEN_COST` 한 벌 — 같은 카드의
 * 하락 % 게이트 줄·총 투입금 줄·1회 투입 줄과 같은 글자다).
 */
export function webhookEntryLineNote(cfg?: WebhookEntrySaved | null): string | null {
  const t = knownType(cfg)
  if (!t) return null
  let head: string
  if (t === 'market') {
    head = '트레이딩뷰 신호가 오면 가격 조건 없이 곧바로 진입을 감시합니다.'
  } else if (scheduledEntryValueIsPrice(t)) {
    // 가격 글자는 `scheduledEntryLabel` 과 **같은 함수**다 — 한 줄 요약과 안 갈린다.
    const price = scheduledPriceText(Number(cfg?.entry_value), cfg?.asset_class)
    const side = t === 'price_below' ? '이하로 내려오기' : '이상으로 올라오기'
    head = `트레이딩뷰 신호가 와도 현재가가 ${price} ${side} 전에는 진입하지 않습니다.`
  } else {
    head = `트레이딩뷰 신호가 와도 ‹${scheduledEntryLabel(t, cfg?.entry_value, cfg?.asset_class)}› 조건이 충족되기 전에는 진입하지 않습니다.`
  }
  return `${head} 만들기 폼의 ‹진입 조건› 칸에 저장된 값입니다. 이 값을 바꾸려면 이 웹훅을 삭제하고 다시 만드세요 — ${WEBHOOK_RETOKEN_COST}`
}

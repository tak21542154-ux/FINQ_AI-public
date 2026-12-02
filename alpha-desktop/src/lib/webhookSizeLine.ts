/**
 * webhookSizeLine — 이미 만들어 둔 웹훅 카드가 **한 신호에 얼마가 들어가는지** 적는 줄.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx` 목록부의 웹훅 카드가 `cfg` 에서 읽는 칸은 `symbol`·`symbol_name`·
 *   `asset_class`·`take_profit_pct`·`stop_loss_pct`·`hold_line_pct`·`auto_hold_*`·
 *   `dca_max_tiers`·`dca_drop_pct`·`dca_multiplier`·`entry_size_type`·`entry_size_value`
 *   인데, 뒤의 두 칸(=**1회 투입 사이즈**)을 읽는 자리는 `webhookDcaListTotal*` **안**
 *   뿐이다. 그 줄은 ★물타기가 도는 웹훅에만★ 선다 — `webhookDcaListTotalApplies` 가
 *   차수 2 이상 · 하락 % 0 초과 · 금액 단위(krw/usdt)를 모두 요구한다.
 *   ⇒ 물타기를 **안 쓴** 웹훅(만들기 폼의 ‹차수 물타기(DCA) 사용› 기본값은 **끔**)의
 *     카드는 ★한 신호에 나가는 돈이 0글자★ 였다.
 *
 * ★그런데 이 칸은 폼의 필수칸이다★ `WebhookPanel.tsx` `validate()` 가
 *   `if (!(Number(sizeValue) > 0)) return '1회 투입(진입 사이즈)은 0보다 커야 합니다.'`
 *   로 막으므로 폼으로 만든 웹훅에는 **반드시** 값이 있다. 그리고 카드에 ‹수정›이
 *   0개라(버튼은 ‹활성화/비활성화›·‹삭제› 둘 · `patchWebhook` 은 `is_active` 하나)
 *   저장된 뒤 그 숫자를 보는 화면이 **어디에도 없었다**.
 *   백엔드는 이미 내려준다 — `entry_size_type`·`entry_size_value` 둘 다 화이트리스트
 *   (`marketplace.py:64 STRATEGY_SETTING_FIELDS`) 안이고 `webhooks.py:97` 이
 *   `strategy_config` 를 통째로 돌려준다.
 *
 * ★표기를 새로 만들지 않는다★ 금액·수량·잔고 % 글자는 앱 공용 한 벌
 *   `scheduledSizeText`(=`paperMoney`/`scheduledQtyText`) 그대로다 —
 *   `webhookDcaPlan` 의 총액 줄도 같은 함수를 쓴다. 그래서 같은 웹훅의 💵 줄과
 *   🪜 줄이 **다른 꼴의 숫자**를 적는 일이 생기지 않는다(테스트가 직접 대조).
 *
 * ★「1회」와 「1차」를 가르는 이유 — 엔진 조건 그대로★
 *   물타기가 **도는** 회(`dca_max_tiers >= 2` · `dca_drop_pct > 0` — 엔진의
 *   `if (tiers or 1) <= 1 or (drop or 0) <= 0: return` 과 같은 판정)에는 이 금액이
 *   한 신호의 전부가 아니라 **1차** 투입금이다. 그때 「1회 500,000원」 이라고 적으면
 *   바로 앞 회차가 닫은 결함(「1회 투입만 보고 그 금액짜리 웹훅인 줄 알았다」)을
 *   같은 카드에서 다시 만든다. 그래서 그 회에는 **1차** 라고 적고, 총액은 같은 카드의
 *   🪜 줄(`webhookDcaListTotalShort`)이 맡는다.
 *   낱말은 둘 다 이 제품이 이미 쓰는 것이다 — 폼 라벨 「1회 투입 사이즈」 ·
 *   모달 문장 「1차 {금액}」(`webhookDcaPlanNote`).
 *
 * ★§178 — 모르는 것은 적지 않는다★ 서버가 `entry_size_value` 를 안 줬거나 0·음수면
 *   `null` 이라 **한 글자도 안 뜬다**(`scheduledSizeText` 의 `—` 를 카드에 찍지
 *   않는다 — '0원이 들어간다'로 읽힌다). 계약 수·잔고 % 계좌에서는 금액을 모르는
 *   채로 **단위 그대로**(「3계약」·「잔고 20%」) 적는다 — 그 둘은 `scheduledSizeText`
 *   가 이미 참으로 적을 수 있는 값이다. 금액으로 환산하지 않는다(승수·증거금률·
 *   잔고가 이 화면에 0건이다).
 *
 * ★판정·전송값 0줄★ 서버로 가는 본문 · `patchWebhook` · `validate()` ·
 *   `_LIVE_ORDER_ENABLED` · 발화 경로는 한 글자도 바뀌지 않는다. 이 파일은
 *   **읽는 글자만** 만든다.
 */
import { scheduledSizeText } from '../api/backend'
import { WEBHOOK_RETOKEN_COST } from './webhookDcaPlan'

/** 저장된 웹훅 `strategy_config` 중 이 줄이 읽는 칸. */
export interface WebhookSizeSaved {
  entry_size_type?: string | null
  entry_size_value?: number | null
  asset_class?: string | null
  /** 「1회」/「1차」를 가르는 두 칸 — 엔진의 물타기 진입 조건과 같다. */
  dca_max_tiers?: number | null
  dca_drop_pct?: number | null
}

/**
 * 물타기가 **실제로 도는** 회인가 — 엔진 조건 그대로(차수 2 이상 · 하락 % 0 초과).
 *
 * `webhookDcaListGateApplies`(=`dcaDropGateApplies`) 는 「차수는 2 이상인데 하락 %가
 * 0 인」 ★결함★ 만 참이라 여기에 쓸 수 없다 — 차수가 1 인 회(결함 아님 · 물타기 없음)도
 * `false` 다. 여기서 알고 싶은 것은 '2차 이후가 들어가는가' 라서 둘을 직접 본다.
 */
function dcaRuns(cfg: WebhookSizeSaved): boolean {
  const tiers = Number(cfg.dca_max_tiers)
  const drop = Number(cfg.dca_drop_pct)
  return Number.isFinite(tiers) && tiers >= 2 && Number.isFinite(drop) && drop > 0
}

/** 저장된 1회 투입 사이즈 글자 — 적을 수 없으면 `null`(§178). */
function sizeText(cfg?: WebhookSizeSaved | null): string | null {
  if (!cfg) return null
  const v = Number(cfg.entry_size_value)
  if (!Number.isFinite(v) || v <= 0) return null
  const text = scheduledSizeText(cfg.entry_size_type, v, cfg.asset_class)
  // `scheduledSizeText` 는 값이 없을 때 `—` 를 준다 — 카드에 그 글자를 찍지 않는다.
  return text === '—' ? null : text
}

/**
 * 카드 한 줄 — 「1회 500,000원」 · 물타기가 도는 회에는 「1차 500,000원」.
 * 적을 수 없으면 `null` 이라 줄 자체가 서지 않는다.
 */
export function webhookSizeLineShort(cfg?: WebhookSizeSaved | null): string | null {
  const text = sizeText(cfg)
  if (!text) return null
  return `${dcaRuns(cfg as WebhookSizeSaved) ? '1차' : '1회'} ${text}`
}

/**
 * 같은 사실의 전문 — `title` 로 단다. 적을 수 없으면 `null`.
 *
 * 고칠 길과 **그 대가**까지 적는다(`WEBHOOK_RETOKEN_COST` 한 벌 — 같은 카드의
 * 하락 % 게이트 줄·총 투입금 줄과 같은 글자다).
 */
export function webhookSizeLineNote(cfg?: WebhookSizeSaved | null): string | null {
  const text = sizeText(cfg)
  if (!text) return null
  const head = dcaRuns(cfg as WebhookSizeSaved)
    ? `물타기 1차에 ${text} 만큼 들어갑니다 — 2차 이후는 차수·배수에 따라 더 들어갑니다.`
    : `신호 한 번에 ${text} 만큼 들어갑니다.`
  return `${head} 만들기 폼의 ‹1회 투입 사이즈› 칸에 저장된 값입니다. 이 값을 바꾸려면 이 웹훅을 삭제하고 다시 만드세요 — ${WEBHOOK_RETOKEN_COST}`
}

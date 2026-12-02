/**
 * webhookDcaPlan — PC 「웹훅 만들기」의 ‹차수 물타기(DCA)› 두 줄.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx` 의 ‹차수 물타기(DCA) 사용› 을 켜면 칸이 셋 뜬다 ::
 *     「차수 (1~10)」 기본 `3` · 「하락 % (차수 간)」 기본 `5` · 「배수 (1~10)」 기본 `1`.
 *   그런데 그 칸들이 **얼마를 쓰게 되는지** 를 적는 자리가 이 화면에 **0곳**이었다.
 *   ⑴ ★‹1회 투입 사이즈› 는 1차 투입금일 뿐이다★ 엔진은 차수마다
 *     `entry_size_value × 배수^(차수-1)` 을 **추가로** 매수한다
 *     (`scheduled_strategy_engine.py:2981~2988` 의 물타기 갈래). 기본값 그대로
 *     「1회 500,000원 · 3차 · 배수 1」 로 만들면 실제로 들어가는 돈은 **1,500,000원**이고,
 *     배수를 2로 올리면 **3,500,000원**이다. 웹훅은 걸어 두고 자리를 뜨는 트리거라
 *     (`liveOrderNotice` 머리주석이 같은 사실을 적어 뒀다) 고객이 그 총액을 모른 채
 *     [만들기] 를 누르면 신호가 올 때 비로소 알게 된다.
 *   ⑵ ★하락 %가 0 이면 2차 이후는 **영원히** 안 산다★ 엔진은
 *     `if (strategy.dca_max_tiers or 1) <= 1 or (strategy.dca_drop_pct or 0) <= 0: return`
 *     로 물타기 판정 자체를 빠져나간다(`scheduled_strategy_engine.py:2981`).
 *     그런데 이 폼의 검증은 그 값을 **허용한다** — `validate()` 가
 *     `Number(dcaDrop) >= 0 && <= 50` 이다(`WebhookPanel.tsx:172`). 즉 3차로 적어 둔
 *     웹훅이 조용히 1차짜리가 되고, 화면은 그 사실을 한 글자도 말하지 않았다.
 *
 * ★형제 경로 둘은 이미 말하고 있었다 — 웹훅만 뒤에 남아 있었다★
 *   · PC 예약매매 등록 폼: 예상 테이블·예상필요금액 + `dcaDropGateNote`
 *     (`lib/dcaPreviewText.ts`).
 *   · 폰 예약매매 등록 폼: `dcaPlanNote` + `dcaDropGateNote`
 *     (`alpha-mobile/src/lib/dcaPlan.ts`).
 *   ⇒ 같은 엔진·같은 칸을 세 화면이 다르게 말하면 안 되므로 **계산은 새로 짓지 않고**
 *     PC 한 벌(`dcaPlannedTotal`·`dcaDropGateApplies`)을 그대로 부른다. 금액 표기도
 *     앱 공용 `scheduledSizeText`(=`paperMoney`) 그대로다 — 폰 `dcaPlan.planMoneyText`
 *     와 같은 출력이다.
 *
 * ★§178 — 모르는 것은 적지 않는다★
 *   · 1회 투입이 **계약 수**(`shares` — 국내 선물·옵션)면 금액을 모른다. 승수·증거금률이
 *     이 화면에 없다(`DCA_CONTRACT_AMOUNT_NOTE` 가 같은 사실을 적어 뒀다).
 *   · **잔고 %**(`percent_balance`)도 금액을 모른다. 게다가 차수마다 잔고가 달라지므로
 *     퍼센트를 더해 「잔고 70%」라고 적으면 없는 사실이 된다. 폰 `dcaAmountKnown` 과
 *     같은 판정이다.
 *   · 하락 %가 0 인 회에는 총액을 **적지 않는다** — 들어갈 돈이 1차뿐이라 「최대
 *     3,500,000원」은 거짓이다. 대신 그 자리에서 왜 안 적는지를 말한다(아래 게이트 줄).
 *
 * ★판정·전송값 0줄★ 서버로 가는 `dca_max_tiers`·`dca_drop_pct`·`dca_multiplier` ·
 *   `validate()` 의 범위 판정 · `entry_size_value` 는 한 글자도 바뀌지 않는다.
 *   이 파일은 **읽는 글자만** 만든다.
 */
import { scheduledSizeText } from '../api/backend'
import { dcaPlannedTotal } from './dcaPreview'
import { dcaDropGateApplies } from './dcaPreviewText'
import type { WebhookSizeType } from './webhookSizeUnit'

/**
 * ★웹훅 카드에 ‹수정›이 0개라서 생기는 대가★ 저장된 값을 고치는 길은 **삭제 후 다시
 * 만들기** 하나뿐이고(버튼은 ‹활성화/비활성화›·‹삭제› 둘 · `patchWebhook` 은
 * `is_active` 하나만 보낸다), 다시 만들면 `url_token` 이 새로 발급된다 —
 * 트레이딩뷰 얼럿의 Webhook URL 도 다시 붙여넣어야 한다. 그 대가를 빼고
 * 「삭제하고 다시 만드세요」만 적으면 고객은 얼럿이 죽은 줄 모른다(§178).
 *
 * ★한 벌로 둔다★ 같은 대가를 말하는 자리가 셋이다(하락 % 게이트 · 총 투입금 ·
 * 1회 투입 사이즈) — 글자가 갈리면 같은 화면이 같은 사실을 다르게 말한다.
 * 이 상수를 뺀 뒤에도 기존 두 문장의 출력은 **한 글자도 바뀌지 않는다**(테스트가 대조).
 */
export const WEBHOOK_RETOKEN_COST =
  '삭제하면 이 웹훅 URL은 즉시 무효화되므로, 새로 발급된 URL을 트레이딩뷰 얼럿의 Webhook URL 칸에 다시 붙여넣어야 합니다.'

/** 1회 투입이 **금액**인 단위인가 — 계약 수·잔고 %면 아니다(폰 `dcaAmountKnown` 과 같다). */
export function webhookDcaAmountKnown(sizeType?: string | null): boolean {
  const st = (sizeType || '').trim().toLowerCase()
  return st === 'krw' || st === 'usdt'
}

export interface WebhookDcaPlanInput {
  /** 체크박스 ‹차수 물타기(DCA) 사용›. 끈 회에는 두 줄 모두 `null`·`false` 다. */
  enabled: boolean
  /** ‹단위› 셀렉트 값(`entry_size_type`). */
  sizeType?: WebhookSizeType | string | null
  /** ‹1회 투입 사이즈› 칸의 값(=1차 투입금). 폼은 문자열로 들고 있다. */
  sizeValue?: string | number | null
  /** ‹차수 (1~10)›. */
  tiers?: string | number | null
  /** ‹하락 % (차수 간)›. */
  dropPct?: string | number | null
  /** ‹배수 (1~10)›. */
  multiplier?: string | number | null
  /** 고른 계좌의 자산군 — 금액 통화를 가른다. */
  assetClass?: string | null
}

/** 폼 입력(문자열)을 숫자로 — 빈칸·문자는 `0` 이다. 폼의 `Number(...)` 와 같다. */
function num(v: string | number | null | undefined): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * **차수를 다 채우면 최대 얼마가 들어가는지** 한 줄. 적을 수 없으면 `null`.
 *
 * `null` 인 경우(= 화면에 아무 말도 하지 않는다) ::
 *   · 체크박스를 끈 회 — 물타기가 없다
 *   · 1차 투입금이 비었거나 0 이하 — 아직 고객이 안 넣었다
 *   · 1회 투입이 금액이 아니다(계약 수·잔고 %) — 금액을 모른다(§178)
 *   · 차수가 1 이하 — 총액이 곧 1차 투입금이라 새 사실이 0개다
 *   · 하락 %가 0 — 엔진이 2차 이후를 안 산다(아래 게이트 줄이 그 사실을 말한다)
 *
 * 문장은 폰 등록 폼(`alpha-mobile/src/lib/dcaPlan.dcaPlanNote`)과 **같은 꼴**이다 —
 * 같은 사실을 두 화면이 다른 말로 적지 않는다.
 */
export function webhookDcaPlanNote(input: WebhookDcaPlanInput): string | null {
  if (!input.enabled) return null
  const perTier = num(input.sizeValue)
  if (perTier <= 0) return null
  if (!webhookDcaAmountKnown(input.sizeType)) return null

  const tiers = Math.max(1, Math.min(10, Math.round(num(input.tiers) || 1)))
  if (tiers <= 1) return null
  // 하락 %가 0 이면 엔진이 2차를 아예 안 산다 — 총액은 1차뿐이므로 적지 않는다.
  if (!(num(input.dropPct) > 0)) return null

  const mult = Math.max(1, num(input.multiplier) || 1)
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers })
  const st = String(input.sizeType || '')
  const totalText = scheduledSizeText(st, total, input.assetClass)
  const perTierText = scheduledSizeText(st, perTier, input.assetClass)
  const multText =
    mult > 1
      ? `차수마다 ×${mult.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      : '차수마다 같은 금액'
  return `${tiers}차까지 다 채우면 최대 ${totalText}이 들어갑니다 — 1차 ${perTierText} · ${multText}`
}

/**
 * 하락 %가 0 이라 **2차 이후가 아예 실행되지 않는** 회인가.
 *
 * ★판정은 PC 한 벌(`dcaDropGateApplies`)을 그대로 부른다★ 폰도 같은 규칙이다.
 * 체크박스를 끈 회에는 물타기가 없으므로 `false` 다.
 */
export function webhookDcaDropGateApplies(input: WebhookDcaPlanInput): boolean {
  if (!input.enabled) return false
  return dcaDropGateApplies({ tiers: num(input.tiers), dropPct: num(input.dropPct) })
}

/**
 * 그때 그 자리에서 적을 말.
 *
 * ★기존 `dcaDropGateNote` 를 그대로 쓰지 않는 이유★ 그 문장은 「위 표와 예상필요금액은
 * 1차까지만 계산했습니다」라고 적는다 — 예약매매 등록 폼에는 예상 테이블이 있지만
 * **웹훅 모달에는 그 표가 0개**다. 없는 화면을 가리키면 고객이 찾아 헤맨다(§178).
 * 사실 문장('하락 … 0 이라 2차 이후는 매수되지 않습니다')과 고치는 길을 가리키는 꼴은
 * 폰 등록 폼(`dcaPlan.dcaDropGateNote`)과 같은 규약이고, 칸 이름은 **이 폼 자신의
 * 라벨 그대로** 「하락 %」 다(`WebhookPanel.tsx` ‹하락 % (차수 간)›).
 */
export function webhookDcaDropGateNote(requestedTiers: string | number | null | undefined): string {
  const n = Math.max(2, Math.min(10, Math.round(num(requestedTiers) || 2)))
  return `하락 %가 0 이라 2차 이후는 매수되지 않습니다 — ${n}차로 등록해도 실제로 들어가는 돈은 1차 투입금뿐입니다. 2차 이후를 받으려면 하락 %를 0보다 크게 입력하세요.`
}

/* ───────────────────────────────────────────────────────────────────────────
 * 이미 만들어 둔 웹훅의 **목록**이 같은 사실을 말하는 자리
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   위 두 줄(`webhookDcaPlanNote`·`webhookDcaDropGateNote`)은 **만들기 모달**에만 있다.
 *   `WebhookPanel.tsx` 목록부의 웹훅 카드가 읽는 `cfg` 키는 `symbol`·`symbol_name`·
 *   `asset_class` 셋뿐이고 `dca_max_tiers`·`dca_drop_pct` 를 읽는 자리가 **0곳**이다 —
 *   즉 하락 % 0 으로 저장된 웹훅이 **조용히 1차짜리**라는 사실을 ★만든 뒤에는 볼 곳이
 *   없었다★. 웹훅은 걸어 두고 자리를 뜨는 트리거라 그 사실을 알게 되는 순간이
 *   «신호가 와서 1차만 들어간 뒤» 다.
 *   백엔드는 이미 보내 준다 — `api/routes/webhooks.py:97` 이 `strategy_config` 를
 *   통째로(`w.strategy_config or {}`) 돌려주고 `dca_*` 는 화이트리스트 안이다.
 *
 * ★형제 경로는 이미 말한다★ PC 예약매매 **목록**은 같은 게이트를 한 줄로 띄우고
 *   전문을 `title` 로 단다(`ScheduledStrategyPanel.tsx:181` — `dcaDropGateListShort`
 *   + `dcaDropGateListNote`). 판정도 그 한 벌(`dcaDropGateApplies`)을 그대로 부른다.
 *
 * ★그 문장을 그대로 쓰지 않는 이유 — 낱말과 고칠 길이 다르다★
 *   ⑴ 예약매매의 낱말은 「회차」·「하락 트리거」 지만 **이 화면 자신의 라벨**은
 *     「차수 (1~10)」·「하락 % (차수 간)」 이다(`WebhookPanel.tsx`). 고객이 고칠 칸을
 *     가리키려면 그 칸 이름으로 적어야 한다.
 *   ⑵ 예약매매는 「취소하고 다시 등록」 이지만 ★웹훅 카드에 ‹취소›·‹수정›은 0개★ 다 —
 *     세었다. 버튼은 ‹활성화/비활성화›·‹삭제› 둘뿐이고 `patchWebhook` 이 보내는 것은
 *     `is_active` 하나다(`api/backend.ts`). 그래서 고칠 길은 **삭제 후 다시 만들기** 다.
 *   ⑶ ★그 길에는 대가가 있고 이 화면이 이미 그렇게 적어 뒀다★ 「삭제하면 이 웹훅 URL은
 *     즉시 무효화됩니다」 — 다시 만들면 토큰이 새로 나오므로 트레이딩뷰 얼럿의
 *     Webhook URL 도 다시 붙여넣어야 한다. 그 대가를 빼고 「삭제하고 다시 만드세요」만
 *     적으면 고객은 얼럿이 죽은 줄 모른다(§178).
 *
 * ★금액은 한 글자도 적지 않는다★ 게이트가 걸린 회에 들어가는 돈은 1차뿐이라
 *   「최대 …원」 은 거짓이고(위 `webhookDcaPlanNote` 가 같은 이유로 침묵한다),
 *   차수만으로 참인 사실 — '매수되는 것은 1차뿐' — 만 적으므로 계약 수·잔고 %
 *   계좌에서도 그대로 참이다.
 * ─────────────────────────────────────────────────────────────────────────── */

/** 저장된 웹훅 `strategy_config` 중 이 판정이 읽는 두 칸. */
export interface WebhookDcaSaved {
  dca_max_tiers?: number | null
  dca_drop_pct?: number | null
}

/**
 * 이미 만들어 둔 웹훅에 하락 % 게이트가 걸렸는가 — 차수 2 이상 · 하락 % 0.
 *
 * ★판정은 PC 한 벌(`dcaDropGateApplies`)을 그대로 부른다★ 예약매매 목록·폰과 같은
 * 규칙이다. `dca_drop_pct` 가 `undefined`/`null` 인 응답(구버전 서버·물타기 미설정)
 * 에는 `false` — 확인되지 않은 결함을 지어내지 않는다(§178).
 */
export function webhookDcaListGateApplies(cfg?: WebhookDcaSaved | null): boolean {
  if (!cfg) return false
  return dcaDropGateApplies({ tiers: cfg.dca_max_tiers, dropPct: cfg.dca_drop_pct })
}

/** 카드 한 줄 요약 — 자리가 좁다. 전문은 `webhookDcaListGateNote` 를 `title` 로 단다. */
export function webhookDcaListGateShort(savedTiers: string | number | null | undefined): string {
  const n = Math.max(2, Math.min(10, Math.round(num(savedTiers) || 2)))
  return `${n}차로 저장됐지만 하락 % 0 — 매수되는 것은 1차뿐`
}

/** 같은 사실의 전문 — 고칠 길과 그 대가까지. */
export function webhookDcaListGateNote(savedTiers: string | number | null | undefined): string {
  const n = Math.max(2, Math.min(10, Math.round(num(savedTiers) || 2)))
  return `하락 %가 0 이라 ${n}차로 저장돼 있어도 2차 이후는 매수되지 않습니다 — 실제로 매수되는 것은 1차 투입금뿐입니다. 2차 이후를 받으려면 이 웹훅을 삭제하고 하락 %를 0보다 크게 넣어 다시 만드세요 — ${WEBHOOK_RETOKEN_COST}`
}

/* ───────────────────────────────────────────────────────────────────────────
 * 목록이 **총 투입금**을 말하는 자리
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   바로 위 게이트 줄은 **하락 % 0** 인 웹훅에만 선다. 그런데 하락 %를 제대로 넣어
 *   물타기가 **도는** 웹훅 — 즉 돈이 실제로 1회 투입의 몇 배 들어가는 웹훅 — 의
 *   카드는 `dca_max_tiers`·`dca_multiplier`·`entry_size_value` 를 읽는 자리가 **0곳**
 *   이었다. 그래서 「1회 500,000원 · 3차 · 배수 2」 로 저장된 웹훅이 한 신호에
 *   **3,500,000원**을 쓴다는 사실을 목록에서 읽을 수 없었다.
 *   만들기 모달은 그 줄을 이미 말한다(`webhookDcaPlanNote`) — 그러나 웹훅은 걸어 두고
 *   자리를 뜨는 트리거이고, 카드에 ‹수정›이 0개라 저장된 뒤 그 숫자를 다시 보는 유일한
 *   화면이 이 목록이다.
 *
 * ★계산·문장을 새로 짓지 않는다★ `webhookDcaPlanNote` 한 벌을 저장값으로 그대로
 *   부른다 — 만들기 모달과 목록이 같은 웹훅에 **같은 금액·같은 낱말**을 적는다
 *   (테스트가 두 출력을 직접 대조한다). 금액 표기도 앱 공용 `scheduledSizeText` 다.
 *
 * ★§178 — 모르는 금액은 적지 않는다★ `entry_size_type` 이 **계약 수**(`shares`)·
 *   **잔고 %**(`percent_balance`)면 총액을 모르고(승수·증거금률이 이 화면에 없다),
 *   구버전 응답처럼 그 칸이 **없으면** 달러라고 단정하지 않는다 — 셋 다 침묵한다.
 *   하락 % 0 인 회에도 침묵한다(들어가는 돈이 1차뿐이라 「최대 …원」이 거짓이다) —
 *   그 회는 바로 위 게이트 줄이 맡으므로 ★두 줄이 같은 카드에 같이 서는 일은 없다★.
 * ─────────────────────────────────────────────────────────────────────────── */

/** 저장된 웹훅 `strategy_config` 중 총 투입금이 읽는 칸 — 게이트 두 칸 + 금액 세 칸. */
export interface WebhookDcaSavedTotal extends WebhookDcaSaved {
  entry_size_type?: string | null
  entry_size_value?: number | null
  dca_multiplier?: number | null
  asset_class?: string | null
}

/** 저장값을 모달과 **같은 입력**으로 — 판정·계산이 갈리지 않게 한 군데서만 옮긴다. */
function savedToPlanInput(cfg: WebhookDcaSavedTotal): WebhookDcaPlanInput {
  return {
    enabled: true,
    sizeType: cfg.entry_size_type ?? null,
    sizeValue: cfg.entry_size_value ?? null,
    tiers: cfg.dca_max_tiers ?? null,
    dropPct: cfg.dca_drop_pct ?? null,
    multiplier: cfg.dca_multiplier ?? null,
    assetClass: cfg.asset_class ?? null,
  }
}

/**
 * 이 카드에 총 투입금을 적을 수 있는가 — **모달이 적을 수 있는 회와 정확히 같다**.
 *
 * 판정을 새로 쓰지 않고 `webhookDcaPlanNote` 가 `null` 인지로 가른다. 그래서
 * 「모달에서는 금액이 떴는데 목록에서는 안 뜬다」 같은 어긋남이 구조적으로 생기지 않는다.
 */
export function webhookDcaListTotalApplies(cfg?: WebhookDcaSavedTotal | null): boolean {
  if (!cfg) return false
  return webhookDcaPlanNote(savedToPlanInput(cfg)) !== null
}

/**
 * 카드 한 줄 요약 — 적을 수 없으면 `null`.
 *
 * ★배수·1차 투입금은 여기에 안 적는다★ 카드 한 줄은 플로팅 최소 360px 에서도 서야
 * 하므로(`system/ToolWindow.tsx:27`) 모달 문장을 그대로 넣으면 네 줄이 된다.
 * 대신 **합계 한 숫자**만 적고 전문을 `title` 로 단다 — 바로 위 게이트 줄과 같은 꼴이다.
 */
export function webhookDcaListTotalShort(cfg?: WebhookDcaSavedTotal | null): string | null {
  if (!webhookDcaListTotalApplies(cfg)) return null
  const c = cfg as WebhookDcaSavedTotal
  const tiers = Math.max(1, Math.min(10, Math.round(num(c.dca_max_tiers) || 1)))
  const total = dcaPlannedTotal({
    perTierAmount: num(c.entry_size_value),
    multiplier: Math.max(1, num(c.dca_multiplier) || 1),
    tiers,
  })
  const totalText = scheduledSizeText(String(c.entry_size_type || ''), total, c.asset_class)
  return `${tiers}차까지 다 채우면 최대 ${totalText}`
}

/**
 * 같은 사실의 전문 — 모달 문장 **그대로** + 이 화면에서 그 금액을 고치는 길.
 *
 * ★고칠 길의 대가를 빼먹지 않는다★ 카드에 ‹수정›이 0개라 금액을 줄이려면 삭제 후
 * 다시 만들어야 하고, 그러면 URL 이 새로 발급되어 트레이딩뷰 얼럿도 다시 붙여넣어야
 * 한다 — 게이트 줄이 같은 대가를 같은 말로 적는다.
 */
export function webhookDcaListTotalNote(cfg?: WebhookDcaSavedTotal | null): string | null {
  if (!cfg) return null
  const base = webhookDcaPlanNote(savedToPlanInput(cfg))
  if (!base) return null
  return `${base}. 이 금액을 바꾸려면 이 웹훅을 삭제하고 다시 만드세요 — ${WEBHOOK_RETOKEN_COST}`
}

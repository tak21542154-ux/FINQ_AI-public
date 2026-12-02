/**
 * dcaPreviewText — 전략 등록 폼 '예상 테이블 · 하단 요약' 의 단위 표기.
 *
 * ★왜 필요한가★ 폼의 1회 투입은 자산군마다 **세는 것이 다르다**(`sizeTypeFor`):
 *   국내주식·코인 → 원 · 미국주식/글로벌 현물·선물 → 달러 · 국내 선물·옵션 → 계약 수.
 * 그런데 예상 테이블과 요약은 그걸 보지 않고 `toLocaleString()` 뒤에 '원' 을 붙였다.
 * 실측(2026-08-27):
 *   · AAPL 1회 $500 · 3회 배수2 → 예상필요금액 **"약 3,500원"**(실제 $3,500 ≈ 470만원)
 *     예상손절가격 **"169원"**(실제 $169) · 매수가 185.32 → **"185"**(센트가 사라진다)
 *   · K200 선물 3계약 → 수량 **0.0073계약** · 매입금액 **"3원"** · 손절 **"384원"**(384pt)
 *   · SHIB $0.00001234 → 매수가·평단·예상손절가격이 전부 **"0"**
 *
 * ★표기를 새로 만들지 않는다★ 금액은 `scheduledSizeText`, 가격은 `scheduledPriceText`,
 * 수량은 `scheduledQtyText` — 예약매매 화면들이 이미 쓰는 그 한 벌을 그대로 부른다.
 * 국내주식·코인만 쓰는 고객의 숫자는 한 자리도 안 바뀌고 '원' 이 붙을 뿐이다.
 */
import { scheduledCurrency, scheduledQtyText, scheduledSizeText } from '../api/backend'
import { dcaPlannedTotal, dcaTiersExecutable, dcaTiersUnderCap } from './dcaPreview'

/** 원화 정산이 아닌 자산군의 통화 표기 — 해외주식은 USD, 글로벌 현물·선물은 USDT. */
function foreignUnit(assetClass?: string | null): string {
  return (assetClass || '').toLowerCase() === 'us_stock' ? 'USD($)' : 'USDT'
}

/** 국내 지수 파생(선물·옵션)인가 — 가격이 통화가 아니라 지수 포인트다. */
function isKrDerivative(assetClass?: string | null): boolean {
  const ac = (assetClass || '').toLowerCase()
  return ac === 'kr_futures' || ac === 'kr_options'
}

/** 등록 폼이 쓰는 1회 투입 타입(`sizeTypeFor` 반환값). */
export type DcaSizeType = 'krw' | 'usdt' | 'shares'

/**
 * 1회 투입 입력칸 옆 단위.
 * ★해외주식은 USD 다★ 타입 이름을 그대로 대문자로 찍어 'USDT' 로 나왔다 —
 * 폰(`scheduled-new.tsx`)은 이미 구분한다.
 */
export function dcaSizeUnit(sizeType: DcaSizeType, assetClass?: string | null): string {
  if (sizeType === 'krw') return '원'
  if (sizeType === 'shares') return '계약'
  return foreignUnit(assetClass)
}

/**
 * **가격** 입력칸(1차매수가) 옆 단위.
 *
 * ★사이즈 단위를 그대로 쓰면 안 된다★ 폼은 1차매수가에도 `dcaSizeUnit` 을 붙이고
 * 있었다. 국내 선물·옵션은 사이즈가 **계약 수**라, KOSPI200 선물 1차매수가
 * 385.20 옆에 **'계약'** 이 찍혔다 — 385.20 은 계약 수가 아니라 **지수 포인트**다
 * (1pt = 승수 25만원 · 미니 5만원). 예상 테이블의 가격 표기 `scheduledPriceText`
 * 는 이미 같은 이유로 'pt' 를 쓴다 — 한 화면에서 갈리면 안 된다.
 */
export function dcaPriceUnit(assetClass?: string | null): string {
  if (isKrDerivative(assetClass)) return 'pt'
  return scheduledCurrency(assetClass) === 'KRW' ? '원' : foreignUnit(assetClass)
}

/**
 * **매수상한**(종목당 총 매수 상한) 입력칸 옆 단위 — 계좌 정산 통화다.
 *
 * ★사이즈 단위를 그대로 쓰면 안 된다★ 국내 선물·옵션에서 사이즈 단위는 '계약'
 * 이지만 상한은 계약 수가 아니라 **금액**이다(도움말: "종목당 총 매수 상한 금액").
 * 그래서 '500,000계약' 이 찍혔다. 통화 판정은 앱 공용 `scheduledCurrency` 를
 * 그대로 쓴다 — 국내 파생도 정산은 원이다.
 */
export function dcaCapUnit(assetClass?: string | null): string {
  return scheduledCurrency(assetClass) === 'KRW' ? '원' : foreignUnit(assetClass)
}

/**
 * 환경설정 '종목당 매수금액 제한'(**원 금액**)을 매수상한 기본값으로 옮겨도 되는가.
 *
 * ★환율을 지어내지 않는다★ 그 설정은 원 금액인데(환경설정 라벨도 '원'), 폼은
 * 계좌 통화를 보지 않고 그대로 넣었다 — 해외주식 계좌에서 500,000원 이
 * **'500,000 USD($)'** 상한으로 읽혔다. 원을 달러로 바꾸려면 환율이 있어야 하고
 * 이 폼에 없다. 없는 값을 옮겨 적지 않고 비워 둔 뒤 사유를 낸다(§178).
 */
export function dcaCapPrefillApplies(assetClass?: string | null): boolean {
  return scheduledCurrency(assetClass) === 'KRW'
}

/** 매수상한 기본값을 옮기지 않은 이유 — 원화 정산이 아닌 계좌에서만 화면에 붙인다. */
export const DCA_CAP_PREFILL_NOTE =
  '환경설정의 종목당 매수금액 제한은 원 금액이라 이 계좌(해외 통화 정산)에는 옮기지 않았습니다 — 필요하면 계좌 통화 기준으로 직접 입력하세요.'

/** 1회 투입이 '금액' 인가 — 계약 수(국내 선물·옵션)면 아니다. */
export function dcaAmountApplies(sizeType: DcaSizeType): boolean {
  return sizeType !== 'shares'
}

/**
 * 매입금액(누적) · 예상필요금액 표기.
 * 계약 수 입력이면 금액을 **모른다** — 0 이나 포인트 합을 적지 않고 `—` 를 낸다(§178).
 */
export function dcaAmountText(
  value: number | null | undefined,
  sizeType: DcaSizeType,
  assetClass?: string | null,
): string {
  if (!dcaAmountApplies(sizeType)) return '—'
  return scheduledSizeText(sizeType, value, assetClass)
}

/**
 * 수량(누적) 표기.
 *
 * 이 표의 수량은 **추정치**(투입금÷가격)라 1 이상이면 소수 4자리로 충분하다 —
 * 예전 표기와 같은 자릿수다. 1 미만에서는 4자리가 값을 망가뜨린다: BTC $5어치
 * 0.000078개가 **0.0001개**(28% 부풀림)가 되고, 더 작으면 아예 **0** 이 된다.
 * 그래서 1 미만일 때만 첫 유효숫자부터 세 자리를 남긴다 — 값 크기로 자릿수를
 * 정하는 것은 가격 표기 `scheduledPriceText` 와 같은 생각이고 이유도 같다.
 * 있는 수량을 0 으로 적지 않는다(§178). 단위('주'·'개'·'계약')는 앱 공용
 * `scheduledQtyText` 가 붙인다.
 */
export function dcaQtyText(qty: number | null | undefined, assetClass?: string | null): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty) || qty <= 0) return '—'
  // 1 이상이면 종전과 같은 4자리. 1 미만이면 첫 유효숫자부터 세 자리를 남긴다(최대 8자리).
  const d = qty >= 1 ? 4 : Math.min(8, Math.ceil(-Math.log10(qty)) + 2)
  return scheduledQtyText(Number(qty.toFixed(d)), assetClass)
}

/** 금액을 계산하지 않은 이유. 계약 수 입력일 때만 화면에 붙인다. */
export const DCA_CONTRACT_AMOUNT_NOTE =
  '국내 선물·옵션은 1회 투입이 계약 수라, 필요 금액은 상품별 승수와 증거금률로 정해집니다 — 이 표에서는 계산하지 않습니다.'

/**
 * 매수상한에 걸려 회차가 줄었을 때의 안내 — **줄었다는 사실을 숨기지 않는다.**
 *
 * ★상한은 화면 장식이 아니라 등록되는 값을 바꾼다★ 백엔드에는 상한 컬럼이 없어
 * (`ScheduledStrategy` 모델 실측) 엔진은 총액을 보지 않고 차수를 채운다. 그래서
 * 폼은 상한을 넘는 차수를 **등록하지 않는 방식**으로 상한을 지킨다 — 고객이 고른
 * 회차보다 적게 실행되므로 몇 회차가 왜 빠졌는지 그 자리에서 말해야 한다.
 */
export function dcaCapLimitNote(
  plannedTiers: number,
  requestedTiers: number,
  capAmount: number,
  sizeType: DcaSizeType,
  assetClass?: string | null,
): string {
  const capText = scheduledSizeText(sizeType, capAmount, assetClass)
  if (plannedTiers <= 0) {
    return `1회 투입금이 매수상한(${capText})을 이미 넘습니다 — 상한을 올리거나 1회 투입금을 줄여야 등록됩니다.`
  }
  return `매수상한 ${capText} 에 걸려 ${requestedTiers}회차 중 ${plannedTiers}회차까지만 등록됩니다 — 나머지 차수는 실행되지 않습니다. 더 받으려면 상한을 올리세요.`
}


/**
 * 등록 폼의 예상 테이블·예상필요금액이 **1차까지만** 계산된 이유.
 *
 * ★표가 조용히 짧아지면 안 된다★ 3회차로 입력했는데 표에 1행만 찍히면 고객은
 * 계산이 고장난 줄 안다. 엔진이 2차 이후를 평가하지 않는다는 사실
 * (`scheduled_strategy_engine.py:2097` — `dca_drop_pct` 가 0 이면 즉시 return)과
 * **어디를 고치면 2차가 도는지**를 같이 적는다.
 */
export function dcaDropGateNote(requestedTiers: number): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)))
  return `하락폭이 0 이라 2차 이후는 실행되지 않습니다 — ${n}회차로 등록해도 실제로 매수되는 것은 1차뿐이라 위 표와 예상필요금액은 1차까지만 계산했습니다. 2차 이후를 받으려면 하락폭을 0보다 크게 입력하세요.`
}

/**
 * **이미 등록된 전략**에 하락 트리거 게이트가 걸렸는가 — 회차 2 이상 · 하락 트리거 0.
 *
 * ★모르면 판단하지 않는다★ `dropPct` 가 `undefined`/`null` 이면(구버전 서버 응답)
 * `false` 다 — 확인되지 않은 결함을 지어내지 않는다(§178).
 *
 * ★`dcaCapOverrun` 안의 `dcaOff` 와 같은 판정이다★ 그쪽은 상한 초과일 때만
 * 도달하므로, 상한을 쓰지 않는 고객에게는 이 함수가 유일한 통로다.
 * 폰(`alpha-mobile/src/lib/dcaPlan.ts`의 `dcaDropGateApplies`)과 같은 규칙 —
 * 두 화면이 같은 전략에 다른 말을 하면 안 된다.
 */
export function dcaDropGateApplies(input: {
  tiers?: number | null
  dropPct?: number | null
}): boolean {
  const tiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
  if (tiers <= 1) return false
  if (input.dropPct === undefined || input.dropPct === null) return false
  return !(Number(input.dropPct) > 0)
}

/**
 * **이미 등록된 전략**의 예약매매 상세에서, 하락 트리거가 0 이라 2차 이후가
 * 실행되지 않는다는 사실.
 *
 * ★상한과 독립이다★ 지금까지 PC 가 이 사실을 말하는 곳은 상한초과 경고의 꼬리말
 * (`dcaOffTail`)뿐이었다 — 환경설정 '종목당 매수금액 제한' 을 **끄고 쓰거나**
 * 1차가 상한 안이면 `dcaCapOverrunNote` 가 `null` 이라 목록·상세 어디에도
 * 2차 이후가 안 돈다는 말이 없었다. 상한을 안 쓰는 쪽이 더 흔하다.
 *
 * ★등록 폼(`dcaDropGateNote`)과 문장을 나눠 쓰는 이유★ 폼에는 아직 입력칸이 있어
 * "하락폭을 0보다 크게 입력하세요" 로 그 자리를 고칠 수 있다. 이미 서버에 저장된
 * 전략에는 그 칸이 없으므로 `dcaCapOverrunNote` 와 같이 **취소·재등록**을 가리킨다.
 *
 * ★금액을 한 글자도 말하지 않는다★ 1회 투입이 계약 수(`shares`)거나 잔고 비율
 * (`percent_balance`)이면 이 화면에 금액이 없다(§178). 회차만으로 참인 사실
 * — '실행되는 것은 1차뿐' — 만 적으므로 입력 타입을 가리지 않는다.
 */
export function dcaDropGateListNote(requestedTiers: number): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)))
  return `하락 트리거가 0 이라 ${n}회차로 등록돼 있어도 2차 이후는 실행되지 않습니다 — 실제로 매수되는 것은 1차뿐입니다. 2차 이후를 받으려면 취소하고 하락 트리거를 0보다 크게 넣어 다시 등록하세요.`
}

/**
 * 같은 사실의 **한 줄 요약** — 예약매매 목록처럼 자리가 좁은 곳에 쓴다.
 *
 * `dcaCapOverrunShort`/`dcaCapOverrunNote` 와 같은 짝 구조다 — 목록은 이 한 줄을
 * 띄우고 취소·재등록 안내까지 담은 `dcaDropGateListNote` 를 `title`(툴팁)로 단다.
 * 꼬리말(`dcaOffTail`)과 같은 말투를 쓴다.
 */
export function dcaDropGateListShort(requestedTiers: number): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)))
  return `${n}회차로 등록됐지만 하락 트리거 0 — 실행되는 것은 1차뿐`
}

/**
 * 이미 등록된 전략의 총 투입금을 환경설정 '종목당 매수금액 제한'(**원 금액**)과
 * 비교할 수 있는가.
 *
 * ★비교할 수 없는 것을 비교하지 않는다★ 1회 투입이 계약 수(`shares` — 국내
 * 선물·옵션)거나 잔고 비율(`percent_balance` — 웹훅 전략)이면 그 값은 금액이
 * 아니라 원 금액 상한과 대소를 따질 수 없다. 계좌 정산 통화가 원이 아니면
 * (해외주식·글로벌 현물·선물) 환율이 있어야 하는데 이 화면에 없다 —
 * `dcaCapPrefillApplies` 가 등록 폼에서 기본값을 옮기지 않는 이유와 같다.
 */
export function dcaCapComparable(sizeType?: string | null, assetClass?: string | null): boolean {
  const st = (sizeType || '').toLowerCase()
  if (st !== 'krw' && st !== 'usdt') return false
  return dcaCapPrefillApplies(assetClass)
}

export interface DcaCapOverrunInput {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  tiers?: number | null
  multiplier?: number | null
  assetClass?: string | null
  /** 환경설정 '종목당 매수금액 제한'(원). 0/빈값이면 무제한 → 초과 없음. */
  capAmount: number
  /**
   * 다음 차수 진입 트리거 — 직전 차수 체결가 대비 하락%(`dca_drop_pct`).
   *
   * ★0 이면 엔진은 2차 이후를 영원히 사지 않는다★
   * (`alpha-backend/app/engine/scheduled_strategy_engine.py:2097`:
   * `if (strategy.dca_max_tiers or 1) <= 1 or (strategy.dca_drop_pct or 0) <= 0: return`)
   * 회차가 3차로 등록돼 있어도 실제로 들어가는 돈은 1차뿐이다 — 그때
   * "3회차를 다 채우면 3,500,000원" 이라며 상한 초과 경고를 띄우면 **없는 지출로
   * 없는 경고를 만드는 것**이다(§178). 폰(`alpha-mobile/src/lib/dcaPlan.ts`)은
   * 이미 이 게이트를 태운다 — 두 화면이 같은 전략에 다른 말을 하면 안 된다.
   *
   * 모르면(`undefined`/`null` — 구버전 서버 응답) 종전 판단을 바꾸지 않는다.
   */
  dropPct?: number | null
}

/**
 * 이미 등록된 전략이 상한을 넘기는지 — 넘기면 사실(회차·총액·상한·상한 안 회차),
 * 아니면 `null`. **문구는 만들지 않는다** — 상세는 긴 문장으로, 목록은 한 줄로
 * 같은 이 값을 각자 읽는다.
 */
function dcaCapOverrun(input: DcaCapOverrunInput):
  | {
      tiers: number          // **실행되는** 회차 — 하락 트리거가 0 이면 1
      requestedTiers: number // 서버에 등록된 회차
      dcaOff: boolean        // 하락 트리거 0 이라 2차 이후가 실행되지 않는가
      total: number
      cap: number
      fitTiers: number
      totalText: string
      capText: string
    }
  | null {
  const cap = Number(input.capAmount) || 0
  const perTier = Number(input.entrySizeValue) || 0
  if (cap <= 0 || perTier <= 0) return null
  if (!dcaCapComparable(input.entrySizeType, input.assetClass)) return null

  const requestedTiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
  // ★들어가지 않을 돈으로 경고를 만들지 않는다★ 하락 트리거가 0 이면 엔진은
  // 2차 이후를 평가조차 하지 않으므로 실행되는 회차는 1차뿐이다. 모르면
  // (구버전 서버) 종전대로 등록된 회차를 그대로 본다.
  const dcaOff =
    requestedTiers > 1 &&
    input.dropPct !== undefined &&
    input.dropPct !== null &&
    !(Number(input.dropPct) > 0)
  const tiers = dcaOff ? 1 : requestedTiers
  const mult = Math.max(1, Number(input.multiplier) || 1)
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers })
  if (total <= cap * (1 + 1e-9)) return null

  return {
    tiers,
    requestedTiers,
    dcaOff,
    total,
    cap,
    fitTiers: dcaTiersUnderCap({ perTierAmount: perTier, multiplier: mult, tiers, capAmount: cap }),
    totalText: scheduledSizeText(input.entrySizeType, total, input.assetClass),
    capText: scheduledSizeText(input.entrySizeType, cap, input.assetClass),
  }
}

/**
 * 하락 트리거가 0 이라 1차만 실행되는데 그 1차가 이미 상한을 넘는 경우의 꼬리말.
 *
 * ★1차만 넘는 것도 초과다★ 게이트가 걸렸다고 침묵하면, 1회 500,000원짜리 전략이
 * 상한 100,000원을 넘기는 사실까지 같이 사라진다 — 그건 다른 거짓말이다. 다만
 * 실행되지 않을 2·3차를 총액에 넣지 않고, 등록된 회차가 왜 실행되지 않는지 적는다.
 */
function dcaOffTail(o: { dcaOff: boolean; requestedTiers: number }): string {
  return o.dcaOff
    ? ` 하락 트리거가 0 이라 ${o.requestedTiers}회차로 등록돼 있어도 2차 이후는 실행되지 않습니다.`
    : ''
}

/**
 * **이미 등록된 전략**이 환경설정 상한을 넘기는지 — 넘기면 안내 문구, 아니면 `null`.
 *
 * ★조용히 고치지 않는다★ 등록 폼은 이제 상한을 넘는 차수를 등록하지 않지만
 * (`dcaTiersUnderCap`), 그 전에 등록된 전략은 서버에 **회차 그대로** 살아 있고
 * 백엔드에는 상한 컬럼이 없어 엔진이 총액을 막지 않는다. 화면이 남의 전략 설정을
 * 임의로 바꿀 수는 없으므로(고객이 건 전략이다) **사실을 보여 주고 판단을 맡긴다** —
 * 얼마까지 사게 되는지, 상한이 얼마인지, 몇 회차까지가 상한 안인지 전부 적는다.
 *
 * @param capAmount 환경설정 '종목당 매수금액 제한'(원). 0/빈값이면 무제한 → `null`.
 */
export function dcaCapOverrunNote(input: DcaCapOverrunInput): string | null {
  const o = dcaCapOverrun(input)
  if (!o) return null
  if (o.tiers <= 1) {
    // 실행되는 것이 1차뿐인데 그 1차가 상한을 넘는다 — '회차를 다 채우면' 이라는
    // 말이 성립하지 않으므로 다른 문장을 쓴다.
    return `이 전략은 1차 매수 ${o.totalText} 만으로 환경설정의 종목당 매수금액 제한 ${o.capText}을 넘습니다.${dcaOffTail(o)} 줄이려면 취소 후 다시 등록하세요.`
  }
  const fitText = o.fitTiers > 0
    ? `${o.tiers}회차 중 ${o.fitTiers}회차까지가 상한 안입니다`
    : '1회차부터 이미 상한을 넘습니다'
  // ★언제 왜 이렇게 등록됐는지는 모른다★ 상한 도입 전 등록일 수도, 폼에서 다른
  // 상한을 넣었을 수도, 환경설정을 나중에 낮췄을 수도 있다 — 이유를 단정하지 않고
  // 지금 확인되는 사실(회차·총액·상한)만 적는다(§178).
  return `이 전략은 ${o.tiers}회차를 다 채우면 최대 ${o.totalText}을 사들입니다 — 환경설정의 종목당 매수금액 제한 ${o.capText}을 넘습니다(${fitText}). 등록된 회차가 서버에 그대로 남아 있어 엔진이 총액을 막지 않습니다 — 줄이려면 취소 후 다시 등록하세요.`
}

/**
 * 같은 사실의 **한 줄 요약** — 예약매매 목록처럼 자리가 좁은 곳에 쓴다.
 *
 * ★긴 문구와 같은 계산을 쓴다★ `dcaCapOverrunNote` 와 한 함수(`dcaCapOverrun`)를
 * 공유하므로 목록과 상세가 서로 다른 금액·회차를 말할 수 없다. 목록에서는 이 한
 * 줄을 띄우고 **긴 문구를 `title`(툴팁)로** 함께 달아 취소·재등록 안내까지 닿게 한다.
 */
export function dcaCapOverrunShort(input: DcaCapOverrunInput): string | null {
  const o = dcaCapOverrun(input)
  if (!o) return null
  if (o.tiers <= 1) {
    const why = o.dcaOff ? ' · 하락 트리거 0 이라 2차 이후 미실행' : ''
    return `1차 ${o.totalText} 만으로 상한 ${o.capText} 초과${why}`
  }
  const fitText = o.fitTiers > 0 ? `${o.fitTiers}회차까지 상한 안` : '1회차부터 초과'
  return `${o.tiers}회차 다 채우면 최대 ${o.totalText} — 상한 ${o.capText} 초과(${fitText})`
}

/**
 * 마켓플레이스 템플릿 상세의 **'차수 물타기' 값 한 줄**.
 *
 * ★없는 물타기를 팔지 않는다★ 템플릿 상세는 `dca_max_tiers > 1` 이기만 하면
 * "최대 3차 · 하락 -0% 마다 · 2배수" 라고 적었다. 하락 트리거가 0 이면 엔진은
 * 2차 이후를 **평가조차 하지 않는다**(`scheduled_strategy_engine.py:2097`) —
 * 받아 쓰는 고객은 3차 물타기 전략인 줄 알고 1차짜리를 받는다. 게다가
 * '하락 -0% 마다' 는 문장으로도 말이 안 된다(0% 내릴 때마다 산다).
 * ★같은 파일이 이미 알고 있었다★ 이 화면의 백테스트 매핑은 예전부터
 * `tiers > 1 && drop > 0` 로 게이트를 태우고 있어, 같은 템플릿을 **설명과
 * 백테스트가 서로 다르게** 보고 있었다.
 *
 * 숨기지는 않는다 — 템플릿에 저장된 회차는 그대로 말하고, 그것이 실행되지
 * 않는다는 사실을 함께 적는다.
 */
export function dcaTemplateSpecValue(input: {
  tiers: number | null | undefined
  dropPct: number | null | undefined
  multiplier: number | null | undefined
}): string {
  const tiers = Math.max(1, Math.round(Number(input.tiers) || 1))
  const drop = Number(input.dropPct) || 0
  const mult = Number(input.multiplier) || 1
  if (drop <= 0) {
    return `1차만 실행 — 하락 트리거가 0% 이라 ${tiers}차로 저장돼 있어도 2차 이후는 매수되지 않습니다`
  }
  return `최대 ${tiers}차 · 하락 -${drop}% 마다 · ${mult}배수`
}

/** 전략 1줄 요약(공유 모달)의 물타기 조각 — 같은 게이트를 짧게. */
export function dcaTemplateSpecShort(input: {
  tiers: number | null | undefined
  dropPct: number | null | undefined
}): string {
  const tiers = Math.max(1, Math.round(Number(input.tiers) || 1))
  const drop = Number(input.dropPct) || 0
  if (drop <= 0) return `물타기 ${tiers}차(하락 0% — 1차만 실행)`
  return `물타기 ${tiers}차/-${drop}%`
}

/**
 * 예약매매 **상세** 설정 표의 「하락폭」 칸 한 토막.
 *
 * ★왜 있나 — 그 칸은 ⟪0%⟫ 라고 적고 있었다★ `dca_drop_pct` 는 ★0 이 «비활성»
 * 센티넬★ 이다(`app/models/models.py:577` 「0 = 비활성」 ·
 * `db/runtime_migrations.py:100` `NOT NULL DEFAULT 0` · 조회는 언제나 값을 싣는다
 * — `api/routes/scheduled_strategy.py:257`). 엔진은 그 값이 0 이면
 * `_dca_should_add` 첫 줄에서 ★돌아서 나간다★
 * (`app/engine/scheduled_strategy_engine.py:3110`
 * `if (dca_max_tiers or 1) <= 1 or (dca_drop_pct or 0) <= 0: return False`) ⇒
 * ★2차 이후를 평가조차 하지 않는다★.
 * 그런데 상세 표는 `` `${dca_drop_pct}%` `` 로 적어 ⟪0% 하락하면 다음 차수를 산다⟫
 * = ★즉시 추가매수★ 로 읽혔다 — 사실은 ⟪추가매수를 하지 않는다⟫ 로 정반대다.
 * 바로 옆 칸이 「회차 3회」 라고 적고 있어 그 오독이 더 굳었다.
 *
 * ★경고 줄로는 덮이지 않는 갈래가 있다★ `StrategyPanel` 의 `dropGateNote` 는
 * ⑴ 상한초과 경고가 뜬 회(그쪽 꼬리말이 같은 사실을 말한다) ⑵ ★청산·만료·취소된
 * 전략★(`TERMINAL_STATUS`)에 `null` 이다 — ⑵ 에서는 지난 매매를 복기하는 고객이
 * 「회차 3회 · 하락폭 0%」 만 읽는다. 그러므로 ★칸 자체★ 가 참을 말해야 한다.
 *
 * ★잰 값을 버리지 않는다(§178)★ 0 은 ⟪측정값⟫ 이 아니라 ⟪꺼짐을 뜻하는 약속된
 * 수⟫ 다 — 그것을 숫자로 적는 쪽이 거짓이다. 0보다 큰 값은 ★종전과 한 글자도
 * 같게★ 적고(`2.5%`), 못 받은 회(`undefined`/`null`/`NaN`)는 종전처럼 `—` 다
 * (구버전 서버를 「없음」 이라고 단정하지 않는다).
 *
 * ★낱말을 새로 짓지 않았다★ 「없음」 은 이 화면이 이미 쓰는 말이다.
 * 왜 2차가 안 나가는지의 ★문장★ 은 `dcaDropGateListNote` 한 벌 그대로 쓴다.
 *
 * @param dropPct 저장된 `dca_drop_pct`.
 * @returns `2.5%` · `없음`(0 이하 = 비활성) · `—`(못 받았다).
 */
export function scheduledDropPctText(dropPct?: number | null): string {
  if (dropPct === undefined || dropPct === null) return '—'
  const n = Number(dropPct)
  if (!Number.isFinite(n)) return '—'
  return n > 0 ? `${dropPct}%` : '없음'
}

/**
 * 차수 물타기를 **다 채우면 얼마가 들어가는가** — 한 줄. 붙일 수 없으면 `null`.
 *
 * ★왜 PC 에 새로 두는가 — 같은 자리가 PC 에서 0글자였다(2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᵖᶜ`)★
 * 폰 전략마켓 상세는 바로 앞 조각(`ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵐᵏᵗ` · `5ed3c5d9b`)이 이 줄을 세웠는데,
 * PC `TemplateDetailModal` 은 「1회 투입」(`entry_size_value`)과 「차수 물타기」
 * (`dcaTemplateSpecValue`)를 **따로** 찍고 둘을 곱한 총액은 어디에도 없었다 —
 * 1회 200,000원 · 3차 · 2배수 템플릿을 PC 로 본 고객은 ⟪20만원짜리⟫ 로 읽고
 * [내 것으로 복제] 를 눌렀고, 총액은 등록 폼의 예상 테이블에서야 보였다.
 *
 * ★문장을 새로 짓지 않았다★ 폰 `src/lib/dcaPlan.ts` 의 `dcaPlanNote` 와
 * **한 글자도 같다**(같은 템플릿을 두 기기가 다르게 말하면 안 된다). 금액 표기는
 * 이 앱 공용 `scheduledSizeText`(→ `paperMoney`)로, 폰 `planMoneyText` 와 같은 규약이다.
 *
 * `null` 인 경우(= 화면에 아무 말도 하지 않는다 · §178):
 *   · 1차 투입금이 비었거나 0 이하 — 셀 수가 없다
 *   · 1회 투입이 금액이 아니다(계약 수 `shares` · 잔고 비율 `percent_balance`) —
 *     승수·증거금률·잔고가 이 화면에 없다
 *   · 회차가 1 이하 — 총액이 곧 1차 투입금이라 새 정보가 없다
 *   · 하락 트리거가 0 이하 — 엔진이 2차 이후를 사지 않는다(들어갈 돈이 1차뿐)
 */
export function dcaPlanNote(input: {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  tiers?: number | null
  multiplier?: number | null
  dropPct?: number | null
  assetClass?: string | null
}): string | null {
  const perTier = Number(input.entrySizeValue) || 0
  if (perTier <= 0) return null
  const st = (input.entrySizeType || '').toLowerCase()
  if (st !== 'krw' && st !== 'usdt') return null

  const tiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
  if (tiers <= 1) return null

  // 하락 트리거가 0 이면 엔진이 2차를 아예 안 산다 — 총액은 1차뿐이므로 침묵한다
  // (`scheduled_strategy_engine.py` `_dca_should_add` 첫 줄). 모르는 값(구버전
  // 서버 — `undefined`/`null`)으로는 판단하지 않는다(폰 `dcaPlanNote` 와 같은 갈래).
  if (input.dropPct !== undefined && input.dropPct !== null && !(Number(input.dropPct) > 0)) {
    return null
  }

  const mult = Math.max(1, Number(input.multiplier) || 1)
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers })
  const totalText = scheduledSizeText(st, total, input.assetClass)
  const perTierText = scheduledSizeText(st, perTier, input.assetClass)
  const multText =
    mult > 1
      ? `차수마다 ×${mult.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      : '차수마다 같은 금액'
  return `${tiers}차까지 다 채우면 최대 ${totalText}이 들어갑니다 — 1차 ${perTierText} · ${multText}`
}

/**
 * 전략마켓 **템플릿 상세**의 「차수 물타기」 행에 붙는 총액 한 줄.
 *
 * ★게이트를 ⟪행 값⟫ 과 맞춘다(§178 — 폰 `dcaTemplateTotalNote` 와 같은 사유)★
 * 같은 행의 값 `dcaTemplateSpecValue` 는 하락 트리거가 **비면(`null`/`undefined`)**
 * 0 으로 셈해 「1차만 실행 … 2차 이후는 매수되지 않습니다」 라고 적는데,
 * `dcaPlanNote` 는 모르는 값으로 판단하지 않아 그 회에도 총액을 적는다.
 * 그대로 이으면 한 행이 스스로를 부정하며 ⟪없는 지출⟫ 을 지어낸다 — 그래서
 * 행 값과 **같은 잣대**(`Number(dropPct) || 0 > 0`)로 침묵한다.
 */
export function dcaTemplateTotalNote(input: {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  tiers?: number | null
  multiplier?: number | null
  dropPct?: number | null
  assetClass?: string | null
}): string | null {
  if (!((Number(input.dropPct) || 0) > 0)) return null
  return dcaPlanNote(input)
}

/**
 * 전략마켓 **템플릿 상세**의 「차수 물타기」 행에 붙는 **상한 초과 한 줄**.
 *
 * ★왜 있나 — 복제를 누른 뒤에야 알았다★ 바로 위 총액 줄(`dcaTemplateTotalNote`)은
 * 「3차까지 다 채우면 최대 1,400,000원이 들어갑니다」 까지 적어 주지만, 그 금액이
 * **고객이 환경설정에 적어 둔 「종목당 매수금액 제한」을 넘는가**는 이 화면에서
 * 0글자였다. 넘는 템플릿을 복제하면 등록 폼이 조용히 회차를 깎거나
 * (`StrategyForm.tsx:728` `dcaTiersUnderCap` → `effectiveTiers`) 1차부터 넘으면
 * **등록 자체를 거절한다**(`:1145` `capBlocks` → `toastError` 후 `return`) ⇒
 * 고객은 ⟪3차 물타기 전략⟫ 을 골랐는데 1차짜리를 받거나 아무것도 못 받았고,
 * 그 사유를 [내 것으로 복제] 를 누른 **뒤에야** 읽었다.
 *
 * ★문장을 새로 짓지 않는다★ 등록 폼이 같은 사실에 쓰는 그 한 벌
 * (`dcaCapLimitNote`)을 그대로 부른다 — 상세와 폼이 다른 말을 하면 안 된다.
 * 셈도 폼과 같은 두 함수(`dcaTiersExecutable`·`dcaTiersUnderCap`)다.
 *
 * ★게이트를 ⟪행 값⟫ 과 맞춘다(§178 — 형제 `dcaTemplateTotalNote` 와 같은 사유)★
 * 하락 트리거가 0/빈값이면 엔진은 2차 이후를 평가조차 하지 않으므로
 * (`scheduled_strategy_engine.py` `_dca_should_add` 첫 줄) 실행되는 회차는 1차뿐이다
 * — 그 회에 「3회차를 다 채우면」 으로 상한을 견주면 ⟪없는 지출로 없는 경고⟫ 를
 * 만든다. 그래서 폼과 같이 `dcaTiersExecutable` 위에서 견준다(그 회에도 **1차가
 * 상한을 넘으면** 그 사실은 적는다 — 등록이 거절되는 것은 1차 때문이다).
 *
 * ★모르면 말하지 않는다★ 원 상한을 견줄 수 없는 투입(계약 수·잔고 비율) ·
 * 원화 정산이 아닌 계좌(`dcaCapComparable` — 등록 폼이 상한을 옮기지 않는 그 갈래) ·
 * 1회 투입금 0 이하 · 상한 무제한(빈칸·0) · 상한 안.
 *
 * @param capAmount 환경설정 '종목당 매수금액 제한'(원). 0/빈값이면 무제한 → `null`.
 */
export function dcaTemplateCapNote(input: {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  tiers?: number | null
  multiplier?: number | null
  dropPct?: number | null
  assetClass?: string | null
  capAmount: number
}): string | null {
  if (!dcaCapComparable(input.entrySizeType, input.assetClass)) return null
  const cap = Number(input.capAmount) || 0
  if (cap <= 0) return null
  const perTier = Number(input.entrySizeValue) || 0
  if (perTier <= 0) return null

  const mult = Math.max(1, Number(input.multiplier) || 1)
  const execTiers = dcaTiersExecutable(Number(input.tiers) || 1, Number(input.dropPct) || 0)
  const fitTiers = dcaTiersUnderCap({ perTierAmount: perTier, multiplier: mult, tiers: execTiers, capAmount: cap })
  if (fitTiers >= execTiers) return null

  const st = (input.entrySizeType || '').toLowerCase() as DcaSizeType
  return dcaCapLimitNote(fitTiers, execTiers, cap, st, input.assetClass)
}

/**
 * 전략마켓 **템플릿 상세**의 「1회 투입」 행에 붙는 **상한 초과 한 줄**.
 *
 * ★왜 따로 있나 — ⟪차수 물타기⟫ 행은 1차짜리 템플릿에 아예 안 그려진다★
 * 형제 `dcaTemplateCapNote` 가 내는 줄은 「차수 물타기」 행의 꼬리말이고, 그 행은
 * `dca_max_tiers > 1` 일 때만 그려진다(`TemplateDetailModal.tsx:114`) ⇒
 * **물타기 없는 템플릿(1차짜리)의 1회 투입금이 상한을 넘어도 0픽셀**이었다.
 * 그 템플릿을 복제하면 등록 폼이 ★등록 자체를 거절한다★
 * (`StrategyForm.tsx` `capBlocks` ← `dcaTiersUnderCap(tiers:1) === 0` → `toastError`
 * 후 `return`) — 고객은 토스트 한 줄을 [내 것으로 복제] 를 누른 **뒤에야** 읽었다.
 *
 * ★문장·셈을 새로 짓지 않는다★ 형제 `dcaTemplateCapNote` 를 ⟪1차⟫ 로 그대로 부른다 —
 * 문장은 등록 폼이 쓰는 `dcaCapLimitNote` 의 1차 갈래이고, 셈도 폼과 같은 두 함수
 * (`dcaTiersExecutable`·`dcaTiersUnderCap`)다. 침묵하는 자리(견줄 수 없는 투입·
 * 해외 정산·상한 무제한·투입금 0·상한 안)도 전부 그 한 벌에서 온다.
 *
 * ★같은 말을 두 번 적지 않는다★ `tiers > 1` — 즉 「차수 물타기」 행이 그려지는
 * 템플릿 — 이면 `null` 이다. 그 행의 꼬리말이 이미 같은 사실을 말하고(하락 트리거가
 * 0 인 회에도 ⟪1차가 상한을 넘는 사실⟫ 까지 적는다), 두 행이 같은 경고를 겹쳐 적으면
 * 고객은 ⟪다른 두 초과⟫ 로 읽는다. 판정은 그 행을 그리는 식과 **같은 꼴**
 * (`Number(tiers) > 1`)이다 — 갈리면 두 줄이 동시에 서거나 동시에 사라진다.
 *
 * @param tiers 템플릿의 `dca_max_tiers`(없으면 `null`/`undefined` — 1차짜리다).
 * @param capAmount 환경설정 '종목당 매수금액 제한'(원). 0/빈값이면 무제한 → `null`.
 */
export function templateEntryCapNote(input: {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  tiers?: number | null
  assetClass?: string | null
  capAmount: number
}): string | null {
  if (Number(input.tiers) > 1) return null
  return dcaTemplateCapNote({ ...input, tiers: 1, multiplier: 1, dropPct: 0 })
}

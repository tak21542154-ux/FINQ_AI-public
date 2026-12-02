/**
 * marketplaceSizePrefill — 전략마켓 «내 것으로 복제» 가 넘긴 **1회 투입금**을
 * 등록 폼에 넣어도 되는지 판정한다.
 *
 * ★왜 필요한가 — 같은 숫자가 다른 통화로 읽혔다★
 * 폼의 투입 단위는 템플릿이 아니라 **지금 고른 계좌**가 정한다
 * (`StrategyForm.tsx:98 sizeTypeFor(assetClass)` → 등록 시 `:593 entry_size_type`).
 * 그런데 복제 경로(`TemplateDetailModal.tsx:196 setPendingStrategyTemplate`)는
 * 인스턴스를 **바꾸지 않는다.** 그래서 `StrategyForm` 의 프리필이 값만 그대로
 * 넣으면(`if (Number(t.entry_size_value) > 0) setPdAmt(...)`), 글로벌 선물 계좌가
 * 활성인 채로 국내주식 템플릿을 복제한 고객의 폼에는 **`100000` 옆에 'USDT'** 가
 * 붙는다. 10만원짜리 전략이 10만 USDT 짜리로 읽힌다.
 *
 * ★폰은 이미 이 이유로 안 옮긴다★ `alpha-mobile/src/lib/marketplacePrefill.ts` 가
 * 「투입 단위는 고른 계좌의 통화를 따라 바뀌므로 직접 넣어주세요」로 물러난다.
 * PC 만 반대였다. 이 모듈은 **단위가 같으면 넣고, 다르면 무엇이 달라서 안 넣었는지
 * 말한다** — 폰보다 한 걸음 더 가되 뭉뚱그리지 않는다(§178).
 *
 * ★표기를 새로 만들지 않는다★ 금액 문구는 예약매매 화면들이 쓰는
 * `scheduledSizeText` 한 벌 그대로다(`dcaAmountText` 와 같은 판단).
 */
import { scheduledSizeText } from '../api/backend'
import { dcaSizeUnit, type DcaSizeType } from './dcaPreviewText'

/**
 * 자산군 → 폼의 투입 단위.
 * ★단일 원본이다★ `StrategyForm.sizeTypeFor` 가 이 함수를 부른다. 두 곳에 같은
 * 규칙을 적어 두면 한쪽만 자산군이 늘 때 조용히 갈린다.
 * (백엔드 정합: stock/crypto=krw · us_stock/spot/futures=usdt · 국내 파생=계약 수)
 */
export function sizeTypeForAsset(assetClass?: string | null): DcaSizeType {
  const ac = (assetClass || '').toLowerCase()
  if (ac === 'kr_futures' || ac === 'kr_options') return 'shares'
  return (ac === 'stock' || ac === 'crypto') ? 'krw' : 'usdt'
}

/**
 * 「전략 등록」 폼을 **열 때 ‹1회 투입금› 칸에 미리 채울 숫자** — ★단위에서 끌어낸다★.
 *
 * ★왜 단위에서 끌어내는가★ 종전 폼은 `isStock ? '500000' : '100'`
 * (`StrategyForm.tsx:463`) 이라 **자산군 이름으로** 숫자를 골랐다. 그런데 그 숫자가
 * 세는 것은 자산군이 아니라 바로 위 `sizeTypeForAsset` 이 정하는 ★단위★ 다
 * (`dcaSizeUnit` 이 칸 옆에 그린다). 그래서 `stock` 이 아닌 자산군 둘이 조용히
 * 어긋나 있었다 — 고객이 **한 글자도 안 쳐도** 선다 ::
 *   ⑴ `crypto` 는 단위가 `krw`(원)인데 `'100'` 이라 ★100원★ 이었다. 코인은
 *      최소 주문금액 5,000원이 있어(`alpha-backend/app/engine/paper_account.py:151`)
 *      조건이 도달해도 ★주문이 서지 않는다★ — 조용히 실패한다.
 *   ⑵ `kr_futures`·`kr_options` 는 단위가 `shares`(`dcaSizeUnit` → 「계약」)인데
 *      `'100'` 이라 ★100계약★ 이었다. KOSPI200 선물 1계약은 승수 25만원이라
 *      (`dcaPreviewText.ts:50`) 385pt 에서 1계약이 ≈9,600만원 — 100계약은
 *      ★≈96억원★ 이다.
 * 단위로 고르면 자산군이 늘어도 한쪽만 고치는 일이 구조적으로 안 생긴다.
 *
 * ★지어낸 숫자 0개(§178)★ 세 값은 모두 저장소가 이미 쓰던 값 그대로다 ::
 *   `krw` `'500000'` — **이 폼의 국내주식 값 그대로**(종전 `isStock` 갈래) ·
 *   `usdt` `'100'` — **이 폼의 비(非)국내주식 값 그대로**(종전 else 갈래) ·
 *   `shares` `'1'` — 형제 폼이 같은 단위에 쓰는 값
 *   (`scheduledAssetSwitch.ts scheduledFormSizeValue` → `case 'shares': return '1'`).
 * ⇒ ★국내주식·해외주식·글로벌 현물·글로벌 선물의 기본값은 한 글자도 안 바뀐다★
 *   (`stock` 500000 · 나머지 셋 100). 바뀌는 것은 위 ⑴⑵ 세 자산군뿐이다.
 *
 * ★예약매매 폼의 `krw` 값(100000)에 맞추지 않았다★ 두 폼이 서로 다른 숫자를 쓰는데
 * 어느 쪽으로 모을지는 **고객이 읽는 기본값을 바꾸는 일**이라 이 조각에서 하지 않는다 —
 * 여기서는 ★이 폼이 제 입으로 쓰던 숫자★ 만 단위에 다시 묶는다(지어내지 말 것).
 */
export function strategyFormSizeValue(assetClass?: string | null): string {
  switch (sizeTypeForAsset(assetClass)) {
    case 'shares': return '1'
    case 'krw': return '500000'
    default: return '100'
  }
}

export interface MarketplaceSizePrefillInput {
  /** 템플릿이 저장될 때의 투입 단위(`entry_size_type`). 레거시 행은 비어 있을 수 있다. */
  templateSizeType?: string | null
  /** 템플릿의 자산군. 위 칸이 비었을 때 여기서 단위를 유도한다. */
  templateAssetClass?: string | null
  templateSizeValue?: number | string | null
  /** 지금 고른 계좌가 정하는 폼의 투입 단위. */
  formSizeType: DcaSizeType
  /** 지금 고른 계좌의 자산군 — 단위 이름(USD/USDT)이 갈린다. */
  formAssetClass?: string | null
}

export interface MarketplaceSizePrefillResult {
  /** 폼에 넣을 값. `null` 이면 **넣지 않는다**(폼 기본값을 그대로 둔다). */
  value: string | null
  /** 왜 안 넣었는지. 넣었으면 `null` — 그때는 아무 말도 하지 않는다. */
  note: string | null
}

const NOT_APPLIED: MarketplaceSizePrefillResult = { value: null, note: null }

/** 폼에 있는 세 단위. `percent_balance` 는 폼에 칸이 없다. */
const FORM_SIZE_TYPES: DcaSizeType[] = ['krw', 'usdt', 'shares']

export function marketplaceSizePrefill(input: MarketplaceSizePrefillInput): MarketplaceSizePrefillResult {
  const raw = input.templateSizeValue
  const n = raw === null || raw === undefined || raw === '' ? NaN : Number(raw)
  // 옮길 값이 없으면 아무 말도 하지 않는다 — 없는 것을 '못 옮겼다' 고 하면 거짓이다.
  if (!Number.isFinite(n) || n <= 0) return NOT_APPLIED

  const st = (input.templateSizeType || '').toLowerCase()

  // ★잔고 비율은 폼에 칸이 없다★ 숫자만 옮기면 '잔고 10%' 가 '10원' 이 된다.
  if (st === 'percent_balance') {
    return {
      value: null,
      note: `마켓 설정의 1회 투입은 잔고 ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}% 인데 이 폼에는 비율 칸이 없어 넣지 않았습니다 — 금액으로 직접 입력하세요.`,
    }
  }

  // 단위를 못 정하면 넣지 않는다. `entry_size_type` 이 비어 있어도 자산군이 있으면
  // 거기서 유도한다(등록 시 폼이 자산군으로 단위를 정하는 것과 같은 규칙이다).
  const known = (FORM_SIZE_TYPES as string[]).includes(st)
  const templateType: DcaSizeType | null = known
    ? (st as DcaSizeType)
    : input.templateAssetClass
      ? sizeTypeForAsset(input.templateAssetClass)
      : null
  if (!templateType) {
    return {
      value: null,
      note: '마켓 설정의 1회 투입금이 어느 단위로 저장된 것인지 알 수 없어 넣지 않았습니다 — 직접 입력하세요.',
    }
  }

  if (templateType === input.formSizeType) return { value: String(n), note: null }

  const from = scheduledSizeText(templateType, n, input.templateAssetClass)
  const to = dcaSizeUnit(input.formSizeType, input.formAssetClass)
  return {
    value: null,
    note: `마켓 설정의 1회 투입금 ${from} 은 지금 고른 계좌의 단위(${to})와 달라 넣지 않았습니다 — 이 계좌 기준으로 직접 입력하세요.`,
  }
}

/**
 * 복제 **토스트**에 실을 짧은 한 줄. 넣었으면 `null`(할 말이 없다).
 *
 * ★왜 폼 안 사유로 부족한가★ 사유는 1회 투입금 칸 **아래**에 붙는데, 이 폼이 서는
 * 주문열은 기본 260px·최소 220px 이라 3~4줄로 접힌다 — 복제 직후 고객의 눈은
 * 토스트에 있다. 토스트가 「설정을 적용했습니다」로만 끝나면 **적용 안 된 칸이
 * 있는데 적용했다고 말하는 것**이다(§178). `trailingTemplateCloneShort` 와 같은 꼴.
 *
 * ★판정을 두 벌로 만들지 않는다★ 폼과 **같은 입력**으로 위 함수를 부르고 결과만 줄인다.
 */
export function marketplaceSizePrefillShort(input: MarketplaceSizePrefillInput): string | null {
  const r = marketplaceSizePrefill(input)
  if (r.value !== null || r.note === null) return null
  return '1회 투입금은 넣지 못했습니다 — 폼에서 사유를 확인하고 직접 입력하세요'
}

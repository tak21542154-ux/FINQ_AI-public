/**
 * licensePriceNotice — 서버가 공개하는 라이선스 요금표를 화면 문구로 옮기는 규칙.
 *
 * ★왜 있나(실측 2026-09-06)★ `PaymentModal` 의 결제 금액 칸은 **「월 ○○,○○○원 /
 * 계좌」라는 글자 그대로의 자리표시자**였다. 고객은 증권사를 하나 더 붙이려다
 * 금액을 알 수 없는 결제창에 막혔다. 그런데 백엔드는 요금을 **실제로 공개하고
 * 있다** — `GET /api/payment/prices` 가 등급별 금액과 「현재 수기 처리 모드 —
 * 계좌이체 후 어드민에서 수동 연장」이라는 안내를 함께 준다.
 *
 * ★두 상품을 섞지 않는다★ 이 요금표는 **라이선스 등급**의 가격이지
 * '증권사 1개 추가' 단가가 아니다. 서버에 증권사 추가 단가는 없다 —
 * 그러니 이 값으로 그 자리를 채우면 10배 어긋난 금액을 청구 예고하는 셈이다.
 * 여기서는 서버가 준 것을 **그대로 라이선스 요금이라고만** 적는다.
 *
 * ★§178★ 서버가 안 주면 아무 말도 하지 않는다(`null`). 금액이 양수가 아니면
 * 그 줄을 버린다 — 「0원」은 지어낸 값이다. 안내 문구는 **서버가 쓴 문장** 그대로
 * 옮기고 우리가 고쳐 쓰지 않는다.
 */

import { apiErrorText } from './apiErrorText'

export interface LicensePricesDto {
  prices?: Record<string, unknown> | null
  note?: string | null
}

export interface LicensePriceRow {
  grade: string
  /** 한국어 등급명. 모르는 등급은 서버가 준 문자열 그대로(지어내지 않는다). */
  label: string
  /** '5,000,000원' */
  amountText: string
  amount: number
}

export interface LicensePriceNotice {
  rows: LicensePriceRow[]
  /** 서버가 쓴 안내. 없으면 빈 문자열 — 그때는 그리지 않는다. */
  note: string
}

/** 백엔드 `LICENSE_PRICES` 의 표기 순서. 값이 아니라 **순서만** 안다. */
const GRADE_ORDER = ['gold', 'platinum', 'diamond']

const GRADE_LABEL: Record<string, string> = {
  gold: '골드',
  platinum: '플래티넘',
  diamond: '다이아',
}

/**
 * 등급 이름 한 벌. 요금 줄과 등급 비교표(`planCompare`)가 **같은 말**을 쓰게 한다.
 * ★모르는 등급은 지어내지 않는다★ 서버가 준 코드를 그대로 적는다.
 */
export function licenseGradeLabel(grade: string | null | undefined): string {
  const key = (grade ?? '').trim()
  if (!key) return ''
  return GRADE_LABEL[key.toLowerCase()] ?? key
}

export function licensePriceNotice(dto: LicensePricesDto | null | undefined): LicensePriceNotice | null {
  const prices = dto?.prices
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) return null

  const rows: LicensePriceRow[] = []
  for (const [grade, raw] of Object.entries(prices)) {
    const key = String(grade || '').trim()
    if (!key) continue
    const amount = typeof raw === 'number' ? raw : Number(raw)
    // 0·음수·NaN·Infinity 는 값이 아니다 — 「0원」이라고 적지 않는다.
    if (!Number.isFinite(amount) || amount <= 0) continue
    rows.push({
      grade: key,
      label: licenseGradeLabel(key),
      amount,
      amountText: `${Math.round(amount).toLocaleString('ko-KR')}원`,
    })
  }
  if (rows.length === 0) return null

  rows.sort((a, b) => {
    const ia = GRADE_ORDER.indexOf(a.grade)
    const ib = GRADE_ORDER.indexOf(b.grade)
    // 아는 등급이 먼저(서버 표기 순서), 모르는 등급은 뒤에 금액 오름차순.
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return a.amount - b.amount
  })

  const note = typeof dto?.note === 'string' ? dto.note.trim() : ''
  return { rows, note }
}

/**
 * 요금표를 못 읽었을 때 화면에 적을 한 줄.
 *
 * ★금액을 대신 적지 않는다★ 못 읽었으면 못 읽었다고만 한다.
 *
 * ★날것을 싣지 않는다(조각 ⓜ-1ᵇ‴)★ 예전에는 `err.message` 를 **그대로** 붙였다.
 * 그런데 이 자리에 오는 예외는 `fetchLicensePrices()` → `apiFetch`
 * (`api/backend.ts:271`)가 던진 것이라 원문이
 * `` `/api/payment/prices → 500: {"detail":"…"}` `` 꼴이고, 서버에 닿지도 못했으면
 * Chromium 의 `Failed to fetch` 가 그대로 올라온다. 두 모달
 * (`PaymentModal:167` · `MyLicenseModal:221`)이 그 문자열을 `break-all` 로
 * **한 글자도 안 빼고** 그렸다 — 고객은 내부 API 경로와 JSON, 또는 영어를 읽었다.
 * 표시 직전 이 한 자리에서만 걷어낸다(`backend.ts` 의 throw 형식은 무수정).
 *
 * ★상태코드는 살려 둔다★ 사유 없이 코드만 온 실패는 「사유를 알 수 없습니다 (503)」
 * 로 남는다 — 고객이 문의할 때 그 숫자가 유일한 단서다.
 */
export function licensePriceFailText(err: unknown): string {
  return `라이선스 요금 정보를 불러오지 못했습니다 · ${apiErrorText(err, '사유를 알 수 없습니다')}`
}

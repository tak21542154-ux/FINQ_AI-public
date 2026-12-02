/**
 * planCompare — 「등급별로 무엇이 달라지는가」를 나란히 놓는 규칙 (2026-09-07, 조각 ㉡-3ᵃ)
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★ 조각 ㉡-3ᵇ′ 이 PC 에 「내 라이선스」를
 * 만들어 한도·사용량·요금을 볼 수 있게 했지만, 그 화면이 말하는 한도는 **내 등급 하나**
 * 였다. 요금은 세 줄로 나오는데(`/api/payment/prices`) 「500만원과 800만원이 무엇이
 * 다른지」는 어디에도 없었다 — 등급을 올릴지 정하려는 고객이 근거 없이 금액만 봤다.
 * 등급별 한도를 주는 공개 라우트가 서버에 없어서였다. 이번 회차에 백엔드
 * `GET /api/payment/plans` 를 새로 냈고, 이 파일은 그 응답을 표로 옮기는 규칙이다.
 *
 * ★§178 — 모르는 것과 무제한을 갈라 적는다★
 * · `null` 은 서버가 「무제한」이라고 **말한** 값이다 → 「무제한」.
 * · **칸 자체가 없으면** 모른다 → 화면이 흐리게 「—」. 「무제한」이라 적으면 없는
 *   권리를 약속하는 셈이다.
 * · `mock_only` 가 불리언이 아니면 실전 매매가 되는지 안 되는지 **대신 답하지 않는다**
 *   (주문과 직결된 말이다 — `licenseMockOnlyText` 와 같은 규칙).
 * · 금액이 양수가 아니면 그 등급을 통째로 버린다(`licensePriceNotice` 와 같은 규칙) —
 *   「0원」은 지어낸 값이다.
 *
 * ★등급 어휘 두 벌은 이미 «파는 이름» 하나로 정해졌다 — 화면에 둘 다 적지 않는다★
 * 결제 등급은 gold/platinum/diamond, 내부 라이선스 종류는 starter/pro/vip 인데
 * **회장님 결정 「골드·플래티넘·다이아로 통일」**(2026-09-16)로 백엔드
 * `LICENSE_TIERS` 의 starter·pro·vip `label` 이 그 이름으로 바뀌었다
 * (`instance_manager.py:673~689`). 폰은 그날 화면에서도 내부 이름을 걷었는데
 * (`79286d54d`) **PC 만 남아 있었다** — 위에는 「🥇 골드」, 바로 아래에는 「스타터」였고
 * 업그레이드 안내도 「골드(스타터) 5,000,000원」이었다. 고객이 산 적 없는 이름이다.
 * 두 어휘가 달랐을 때는 「골드를 사면 스타터가 발급된다」를 잇는 다리였지만, 이제는
 * 같은 말을 두 번 하거나 없는 이름을 덧붙이는 것뿐이다.
 * ★`license_type` 자체는 계속 읽는다★ 「지금 등급」을 칠하는 판정(`isCurrent`)은
 * 저장된 어휘가 어느 쪽이든 맞아야 하므로 **둘 다** 견준다 — 화면에만 안 적는다.
 */
import { apiErrorText } from './apiErrorText'
import { assetClassLabel } from './assetClassLabel'
import { licenseGradeLabel } from './licensePriceNotice'
import { SUPPORT_BOARD_NAME } from './licensePurchaseGuide'

/** 백엔드 `/api/payment/plans` 의 한도 칸. **전부 없을 수 있다.** */
export interface PlanLimitsDto {
  max_instances?: number | null
  ai_monthly_limit?: number | null
  backtest_monthly_limit?: number | null
  mock_only?: boolean | null
  asset_classes?: unknown
}

export interface PlanDto {
  grade?: string
  price?: unknown
  period_days?: number | null
  /** 결제하면 실제로 발급되는 라이선스 종류. 서버가 모르면 `null`. */
  license_type?: string | null
  license_label?: string | null
  limits?: PlanLimitsDto | null
}

export interface PlansResponse {
  plans?: PlanDto[] | null
  note?: string | null
  limits_note?: string | null
}

export interface PlanColumn {
  grade: string
  /** '골드' — 모르는 등급은 서버가 준 문자열 그대로. */
  label: string
  /** '5,000,000원' */
  priceText: string
  /** '30일' — 서버가 기간을 줬을 때만. */
  periodText: string | null
  // ★내부 이름 칸을 없앴다 (2026-09-16 · 회장님 결정 「골드·플래티넘·다이아로 통일」)★
  //   여기엔 `licenseTypeText`('스타터' 등)가 있었고 화면이 등급 이름 바로 아래에
  //   그렸다. 파는 이름 하나로 통일했으므로 같은 말을 두 번 하거나 고객이 산 적 없는
  //   이름을 덧붙이는 것밖에 안 된다. 폰은 이미 걷어 냈다(`79286d54d`).
  /** 지금 내 등급인가. 모르면 `false`(칠하지 않는다). */
  isCurrent: boolean
}

export interface PlanCompareRow {
  key: 'instances' | 'ai' | 'backtest' | 'live' | 'assets'
  label: string
  /** `columns` 와 **같은 순서·같은 길이**. 모르는 칸은 `null`. */
  cells: (string | null)[]
}

export interface PlanCompare {
  columns: PlanColumn[]
  rows: PlanCompareRow[]
  /** 서버가 쓴 결제 방식 안내. 없으면 빈 문자열. */
  note: string
  /** 한도의 기준이 무엇인지 서버가 밝힌 문장. 없으면 빈 문자열. */
  limitsNote: string
}

/** 등급 표기 순서 — 값이 아니라 **순서만** 안다(`licensePriceNotice` 와 같은 표). */
const GRADE_ORDER = ['gold', 'platinum', 'diamond']

function amountOf(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw)
  // 0·음수·NaN·Infinity 는 값이 아니다.
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 한도 한 칸.
 *
 * ★칸이 없는 것과 `null` 이 다르다★ 이 함수가 있는 이유가 그것이다. 칸이 아예
 * 없으면 `null` 을 돌려주고, 화면은 그것을 흐린 「—」로 그린다(모른다는 뜻).
 */
function limitCell(
  limits: PlanLimitsDto | null | undefined,
  key: 'max_instances' | 'ai_monthly_limit' | 'backtest_monthly_limit',
  unit: string,
): string | null {
  if (!limits || !(key in limits)) return null
  const raw = limits[key]
  if (raw === null) return '무제한'
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n < 0) return null
  return `${Math.trunc(n).toLocaleString('ko-KR')}${unit}`
}

/** 자산군 칸. 목록이 배열이 아니면 `null` — 「전부」라고도 「없음」이라고도 안 한다. */
function assetCell(limits: PlanLimitsDto | null | undefined): string | null {
  const raw = limits?.asset_classes
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const item of raw) {
    const code = typeof item === 'string' ? item.trim() : ''
    if (!code) continue
    const label = assetClassLabel(code)
    if (label && !out.includes(label)) out.push(label)
  }
  return out.length > 0 ? out.join(' · ') : null
}

/** 실전 매매 칸. 불리언이 아니면 대신 답하지 않는다. */
function liveCell(limits: PlanLimitsDto | null | undefined): string | null {
  const raw = limits?.mock_only
  if (typeof raw !== 'boolean') return null
  return raw ? '모의투자만' : '가능'
}

const ROW_META: Array<{ key: PlanCompareRow['key']; label: string }> = [
  { key: 'instances', label: '인스턴스' },
  { key: 'ai', label: 'AI 호출 / 월' },
  { key: 'backtest', label: '백테스트 / 월' },
  { key: 'live', label: '실전 매매' },
  { key: 'assets', label: '자산군' },
]

/**
 * 등급 비교표.
 *
 * @param currentLicenseType `GET /api/account/license` 의 `license_type`.
 *        모르면 넘기지 않는다 — 그때는 아무 칸도 「내 등급」으로 칠하지 않는다.
 *
 * 쓸 수 있는 값이 하나도 없으면 `null`(빈 표를 그리지 않는다).
 */
export function planCompare(
  dto: PlansResponse | null | undefined,
  currentLicenseType?: string | null,
): PlanCompare | null {
  const raw = dto?.plans
  if (!Array.isArray(raw)) return null

  const mine = (currentLicenseType ?? '').trim().toLowerCase()

  const picked: Array<{ plan: PlanDto; grade: string; amount: number }> = []
  for (const plan of raw) {
    if (!plan || typeof plan !== 'object') continue
    const grade = String(plan.grade ?? '').trim()
    if (!grade) continue
    const amount = amountOf(plan.price)
    if (amount === null) continue
    picked.push({ plan, grade, amount })
  }
  if (picked.length === 0) return null

  picked.sort((a, b) => {
    const ia = GRADE_ORDER.indexOf(a.grade)
    const ib = GRADE_ORDER.indexOf(b.grade)
    // 아는 등급이 먼저(서버 표기 순서), 모르는 등급은 뒤에 금액 오름차순.
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return a.amount - b.amount
  })

  const columns: PlanColumn[] = picked.map(({ plan, grade, amount }) => {
    const lt = (plan.license_type ?? '').trim()
    const days =
      typeof plan.period_days === 'number' && Number.isFinite(plan.period_days) && plan.period_days > 0
        ? Math.trunc(plan.period_days)
        : null
    return {
      grade,
      label: licenseGradeLabel(grade),
      priceText: `${Math.round(amount).toLocaleString('ko-KR')}원`,
      periodText: days === null ? null : `${days}일`,
      // 등급 이름과 발급 종류 **둘 다** 견준다 — 어느 어휘로 저장돼 있어도 내 등급이다.
      isCurrent: !!mine && (mine === grade.toLowerCase() || mine === lt.toLowerCase()),
    }
  })

  const rows: PlanCompareRow[] = ROW_META
    .map((meta) => ({
      key: meta.key,
      label: meta.label,
      cells: picked.map(({ plan }) => {
        const limits = plan.limits
        if (meta.key === 'instances') return limitCell(limits, 'max_instances', '개')
        if (meta.key === 'ai') return limitCell(limits, 'ai_monthly_limit', '회')
        if (meta.key === 'backtest') return limitCell(limits, 'backtest_monthly_limit', '회')
        if (meta.key === 'live') return liveCell(limits)
        return assetCell(limits)
      }),
    }))
    // 한 줄이 통째로 비면(어느 등급도 그 칸을 안 줬다) 그 줄은 뜻이 없다.
    .filter((row) => row.cells.some((c) => c !== null))

  return {
    columns,
    rows,
    note: typeof dto?.note === 'string' ? dto.note.trim() : '',
    limitsNote: typeof dto?.limits_note === 'string' ? dto.limits_note.trim() : '',
  }
}

/**
 * 등급 비교를 못 읽었을 때 적을 한 줄.
 * ★한도를 대신 적지 않는다★ 못 읽었으면 못 읽었다고만 한다.
 *
 * ★날것을 싣지 않는다(조각 ⓜ-1ᵇ‴)★ 예전에는 `err.message` 를 그대로 붙였다.
 * 이 자리에 오는 예외는 `fetchPlans()` → `apiFetch` 가 던진
 * `` `/api/payment/plans → 500: {"detail":"…"}` `` 꼴이고, `MyLicenseModal:291`
 * 이 그것을 `break-all` 로 그대로 그렸다. 표시 직전 여기서만 걷어낸다.
 */
export function planCompareFailText(err: unknown): string {
  return `등급별 한도를 불러오지 못했습니다 · ${apiErrorText(err, '사유를 알 수 없습니다')}`
}

/**
 * 「모의투자 전용 (실전 주문 불가)」 뒤에 붙일 한 줄 — **실계좌를 쓰려면 무엇을 사야 하는가.**
 *
 * ★왜 필요했나(실측 2026-09-09 — 추측 0건, 소스로 셌다)★ 폰(`app/my-license.tsx`)은
 * 「실계좌 사용을 위해서는 스타터 이상 등급으로 업그레이드하세요」라고 **팔지도 않는
 * 이름**을 손으로 적어 두었고, 조각 ㉡-3ᵃ‴(`ee8970760`)이 그것을 서버 표에서 읽도록
 * 고쳤다. 그때 남긴 숙제가 「PC 에도 같은 줄이 있는지 안 셌다」(㉡-3ᵃ⁗)였다.
 * 이번에 PC 를 셌다 — **손으로 적은 등급 이름은 없었다.** 대신 더 조용한 자리였다:
 * `licenseMockOnlyText()` 가 「모의투자 전용 (실전 주문 불가)」 한 줄만 적고 **끝난다.**
 * 무엇을 사면 그 제한이 풀리는지는 PC 어디에도 없어서, 고객이 아래 「등급별로 무엇이
 * 다른가」 표의 '실전 매매' 줄을 스스로 눈으로 훑어야 알 수 있었다.
 *
 * ★등급 이름을 지어내지 않는다(§178)★ 이 함수는 **서버가 준 표에서 고르기만** 한다.
 * · 표를 못 읽었거나 서버가 「실전 매매」 칸을 아예 안 줬으면 → `unknown`.
 * · 서버가 칸을 줬는데 되는 등급이 하나도 없으면 → `none`. 「업그레이드하세요」라고
 *   권하지 않는다 — 살 수 있는 것이 없는데 권하면 그것이 거짓말이다.
 * · 되는 등급이 있으면 → 그 등급의 **이름·발급 종류·금액을 서버가 준 그대로** 적는다.
 *   「이상」이라고 묶지 않는다(등급 사이의 포함 관계를 서버가 말한 적 없다).
 *
 * ★문구는 폰과 한 벌★ 같은 사실을 기기마다 다르게 말하지 않는다
 * (`alpha-mobile/src/lib/planCompare.ts` 의 같은 이름 함수와 문장까지 같다).
 */
export type LiveUpgradeHint =
  | { kind: 'grades'; text: string }
  | { kind: 'none'; text: string }
  | { kind: 'unknown'; text: string }

/** `liveCell` 이 「실전 매매 가능」에 쓰는 그 문자열. 한 곳에서만 정한다. */
const LIVE_OK_CELL = '가능'

/**
 * PC 에서 등급 표의 머리글에 **실제로 그려지는 글자**. 화면이 손으로 적지 않게
 * 한 곳에서만 정한다 — 고객 문구가 이 이름을 가리킬 때 어긋나지 않게 하려는 것이다
 * (`ᵈʳᵛ-n²` 가 세운 규약). ★폰은 같은 표를 「🏆 등급 비교」라 적는다★
 */
export const PLAN_COMPARE_SECTION_NAME = '등급별로 무엇이 다른가'

/**
 * ★있는 통로만 가리킨다(2026-09-23, 조각 ᵈʳᵛ-o¹ᵃ)★ 종전에는 「아래 「등급 비교」를
 * 확인해 주세요」였다. 두 군데가 틀렸다 —
 * ⑴ **PC 에 그 이름의 자리가 없다.** PC 등급 표의 머리글은
 *    `MyLicenseModal.tsx` 의 「등급별로 무엇이 다른가」다(`PLAN_COMPARE_SECTION_NAME`).
 *    「등급 비교」라고 적힌 글자는 폰(`app/my-license.tsx` 「🏆 등급 비교」)에만 있다 —
 *    같은 문장을 두 기기가 함께 쓰면서 폰의 이름만 적고 있었다(`ᵈʳᵛ-n` 과 같은 자리).
 * ⑵ **이 갈래는 표가 답을 못 주는 회다.** 여기 오는 것은 표를 못 읽었거나(`!view`)
 *    서버가 「실전 매매」 칸을 안 줘서 그 줄이 아예 없는(`!row`) 때뿐이다. 표를
 *    가리켜 봐야 PC 는 그 자리에 표가 그려지지도 않고(`plans && rows.length > 0`),
 *    폰은 표가 있어도 그 줄이 없다.
 * 그래서 표를 안 가리키고, **기기에 실재하는 문의 통로**를 적는다
 * (바로 아래 `LIVE_UPGRADE_NONE_TEXT` 와 같은 규약).
 */
export const LIVE_UPGRADE_UNKNOWN_TEXT =
  '실계좌를 쓸 수 있는 등급은 아직 확인하지 못했습니다 — 등급별로 실계좌 매매가 되는지를 ' +
  `서버가 알려 주지 않았습니다. 상단 「${SUPPORT_BOARD_NAME}」로 문의해 주세요.`

/**
 * ★있는 통로만 가리킨다(2026-09-09, 조각 ㉡-3ᵃ⁵)★ 종전에는 폰 문장을 그대로 써서
 * 「설정 › 고객 지원」이라고 적었는데, **PC 에는 그런 메뉴가 없다** — PC 의 왕복
 * 게시판은 상단 도구줄의 「🛟 오류신고·건의」다(`ToolTabsBar.tsx:182`).
 * 같은 사실이라도 기기마다 **실재하는 이름**으로 적는다(없는 메뉴를 찾게 하지 않는다).
 */
export const LIVE_UPGRADE_NONE_TEXT =
  `서버가 알려 준 등급 가운데 실계좌 매매가 되는 것이 없습니다 — 상단 「${SUPPORT_BOARD_NAME}」로 문의해 주세요.`

export function liveUpgradeHint(view: PlanCompare | null | undefined): LiveUpgradeHint {
  const row = view?.rows.find((r) => r.key === 'live')
  if (!view || !row) return { kind: 'unknown', text: LIVE_UPGRADE_UNKNOWN_TEXT }

  const ok: string[] = []
  row.cells.forEach((cell, i) => {
    if (cell !== LIVE_OK_CELL) return
    const col = view.columns[i]
    if (!col) return
    // ★괄호로 내부 이름을 덧붙이지 않는다★ 종전에는 「골드(스타터)」처럼 적었다.
    //   두 어휘가 달랐을 때의 다리였는데, 이제 파는 이름 하나로 통일했다(폰과 같다).
    ok.push(`${col.label} ${col.priceText}`)
  })

  if (ok.length === 0) return { kind: 'none', text: LIVE_UPGRADE_NONE_TEXT }
  return { kind: 'grades', text: `실계좌 매매가 되는 등급 — ${ok.join(' · ')}` }
}

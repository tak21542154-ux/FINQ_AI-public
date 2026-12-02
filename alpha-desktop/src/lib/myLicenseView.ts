/**
 * myLicenseView — PC 「내 라이선스」 화면이 무슨 말을 할지 정하는 규칙
 * (2026-09-07, 조각 ㉡-3ᵇ′)
 *
 * ★왜 이 파일이 생겼나(실측 2026-09-07 — 추측 0건, 소스로 셌다)★
 *   · 백엔드 `GET /api/account/license`(`account.py`)는 등급·만료일만 주는 게
 *     아니라 **한도(`limits`)와 실제 사용량(`usage`)** 까지 같이 준다 —
 *     `max_instances`·`ai_monthly_limit`·`backtest_monthly_limit`·`mock_only`·
 *     `asset_classes` / `instances_used`·`ai_used_30d`·`backtest_used_30d`.
 *   · 폰에는 그것을 보는 화면(`app/my-license.tsx`)이 있다.
 *   · **PC 에는 없었다.** 데스크톱이 이 응답에서 읽던 칸은 `days_left` 하나뿐
 *     (창 맨 위 배지)이고, `limits`·`usage` 를 읽는 곳은 **0곳**이었다
 *     (grep 확인). 타입(`MyLicenseInfo`)에도 그 두 칸이 없었다.
 *     → PC 고객은 「AI 를 이번 달에 몇 번 썼는지 · 몇 번까지 쓸 수 있는지」를
 *     앱 안에서 볼 자리가 없었고, 한도에 막히고 나서야 한도가 있는 줄 알았다.
 *
 * ★§178 — 모르면 아무 말도 하지 않는다★
 *   · 서버가 안 준 칸은 **그리지 않는다.** 「무제한」은 서버가 그 칸을 `null` 로
 *     **명시했을 때만** 하는 말이다 — 칸이 아예 없는 응답(옛 서버·부분 응답)에
 *     대고 무제한이라 하면 없는 권리를 약속하는 셈이다.
 *   · 사용량을 우리가 세지 않는다. 남은 횟수도 서버가 준 두 수로만 뺀다.
 *   · 한도를 모르면 진행률(막대)을 그리지 않는다 — 분모 없는 비율은 없다.
 */
import { assetClassLabel } from './assetClassLabel'
import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote'

/** `GET /api/account/license` 의 `limits`. 칸은 전부 없을 수 있다. */
export interface MyLicenseLimitsDto {
  /** `null` = 무제한(서버가 그렇게 **말한** 것). 칸 자체가 없으면 모른다. */
  max_instances?: number | null
  asset_classes?: unknown
  /**
   * 모의투자에서만 추가로 열리는 자산군(2026-09-16 에 생긴 칸).
   * ★낡은 백엔드는 안 준다 = «모름»★ 없으면 종전처럼 실계좌 목록만으로 말한다.
   */
  asset_classes_mock?: unknown
  mock_only?: boolean | null
  ai_monthly_limit?: number | null
  backtest_monthly_limit?: number | null
  /**
   * 주문 검증 5단계가 실제로 쓰는 금액·리스크 한도(2026-10-01 에 생긴 칸).
   * ★낡은 백엔드는 안 준다 = «모름»★ 없으면 줄을 하나도 그리지 않는다.
   */
  order_limits?: MyLicenseOrderLimitsDto | null
  /**
   * 문자열이면 «그 등급이 **권한표**(`LICENSE_TIERS`)에 없어 위의
   * `mock_only`·`max_instances`·`asset_classes` 가 기본값으로 떨어졌다»
   * (2026-10-01 에 생긴 칸). ★낡은 백엔드는 안 준다 = «모름»★
   * ★`order_limits.unknown_grade` 와 **다른 표**다★ 그쪽은 주문 **금액** 한도표
   * (`DEFAULT_LIMITS`)다. 한쪽을 다른 쪽의 근거로 쓰면 표가 갈라지는 날 거짓이 된다.
   */
  unknown_grade?: string | null
  unknown_grade_note?: string | null
}

/** `GET /api/account/license` 의 `limits.order_limits`. 칸은 전부 없을 수 있다. */
export interface MyLicenseOrderLimitsDto {
  per_stock?: number | null
  daily?: number | null
  /**
   * ★오늘 이미 매수에 쓴 금액(원) — 2026-10-09 에 생긴 칸★
   * 엔진이 일일 한도를 막을 때 세는 `used` 와 **같은 함수**에서 온다
   * (`services/daily_buy_usage.daily_buy_used_krw`).
   * ★`null` 은 «못 쟀다» 다 — 0 과 다르다★(0 은 「오늘 0원 썼다」는 사실이다).
   * ★위 네 줄(`licenseOrderLimitRows`)에는 들어가지 않는다★ 한도가 아니라
   * ⟪쓴 수⟫ 라, 읽는 자리는 그 아래 한 줄(`licenseDailyBuyUsedNote`)이다.
   */
  used_today?: number | null
  max_stocks?: number | null
  daily_loss?: number | null
  /** 문자열이면 «그 등급이 한도표에 없어 체험판 한도가 걸려 있다». */
  unknown_grade?: string | null
  unknown_grade_note?: string | null
}

/** `GET /api/account/license` 의 `usage`. */
export interface MyLicenseUsageDto {
  instances_used?: number | null
  ai_used_30d?: number | null
  backtest_used_30d?: number | null
}

export interface MyLicenseViewDto {
  ok?: boolean
  has_license?: boolean
  license_key?: string | null
  license_type?: string | null
  license_label?: string | null
  start_date?: string | null
  end_date?: string | null
  status?: string
  days_left?: number | null
  /**
   * ★만료 안내 «메일» 이 이 회원에게 닿을 수 있는가★ (2026-10-03 · ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ)
   * `false` = 가입 경로가 지어 넣은 자리채움 주소(`.local`)라 메일은 ★0통★ 이다
   * (백엔드 `routes/account.py:318` · `services/placeholder_email`).
   * 읽는 규칙은 `lib/licenseMailUnreachable.ts` — ★`false` 인 회만★ 한 줄이 선다.
   */
  expiry_mail_reachable?: boolean
  limits?: MyLicenseLimitsDto | null
  usage?: MyLicenseUsageDto | null
}

/** 한도·사용량 한 줄. 값이 하나도 없는 줄은 애초에 만들지 않는다. */
export interface LicenseUsageRow {
  key: 'instances' | 'ai' | 'backtest'
  label: string
  /** '3건' — 서버가 사용량을 줬을 때만. 없으면 `null`(0 으로 채우지 않는다). */
  usedText: string | null
  /** '5건' 또는 '무제한' — 서버가 한도를 말했을 때만. */
  limitText: string | null
  /** 0~1. 한도가 유한하고 사용량도 알 때만. 막대를 그릴 근거다. */
  ratio: number | null
  /** 한도를 이미 다 썼거나 넘었다. `ratio` 가 있을 때만 참이 될 수 있다. */
  reached: boolean
}

/** 사용량 줄의 이름과 단위. 서버 칸 이름과 1:1 로 붙어 있다. */
const ROW_META: Array<{
  key: LicenseUsageRow['key']
  label: string
  unit: string
  limitField: keyof MyLicenseLimitsDto
  usageField: keyof MyLicenseUsageDto
}> = [
  { key: 'instances', label: '트레이딩 인스턴스', unit: '개', limitField: 'max_instances', usageField: 'instances_used' },
  { key: 'ai', label: 'AI 코파일럿 (최근 30일)', unit: '회', limitField: 'ai_monthly_limit', usageField: 'ai_used_30d' },
  { key: 'backtest', label: '백테스트 (최근 30일)', unit: '회', limitField: 'backtest_monthly_limit', usageField: 'backtest_used_30d' },
]

/** 음이 아닌 정수만 값으로 인정한다. 그 밖(문자열·NaN·음수)은 모른다. */
function countOrNull(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null
  return Math.floor(raw)
}

/**
 * 한도·사용량 줄을 만든다.
 *
 * 줄을 **안 만드는** 경우: 그 줄의 한도도 사용량도 서버가 말하지 않았다.
 * (하나라도 있으면 아는 쪽만 적는다 — 반쪽을 0 이나 무제한으로 채우지 않는다.)
 */
export function licenseUsageRows(dto: MyLicenseViewDto | null | undefined): LicenseUsageRow[] {
  const limits = dto?.limits
  const usage = dto?.usage
  const hasLimits = !!limits && typeof limits === 'object'
  const hasUsage = !!usage && typeof usage === 'object'
  if (!hasLimits && !hasUsage) return []

  const rows: LicenseUsageRow[] = []
  for (const meta of ROW_META) {
    // ★`null`(무제한)과 '칸이 없음'(모름)은 다른 말이다★
    const limitKnown = hasLimits && meta.limitField in (limits as object)
    const limitRaw = limitKnown ? (limits as Record<string, unknown>)[meta.limitField] : undefined
    const limit = countOrNull(limitRaw)
    const unlimited = limitKnown && limitRaw === null
    const used = hasUsage ? countOrNull((usage as Record<string, unknown>)[meta.usageField]) : null

    const limitText = unlimited ? '무제한' : limit !== null ? `${limit.toLocaleString('ko-KR')}${meta.unit}` : null
    if (limitText === null && used === null) continue

    // 분모가 0 이면 비율이 없다(0으로 나누지 않는다). 한도 0 은 「쓸 수 없다」이므로
    // 사용량을 아는 회차에는 `reached` 로만 말한다.
    const ratio = limit !== null && limit > 0 && used !== null ? Math.min(used / limit, 1) : null
    const reached = limit !== null && used !== null && used >= limit && !unlimited

    rows.push({
      key: meta.key,
      label: meta.label,
      usedText: used !== null ? `${used.toLocaleString('ko-KR')}${meta.unit}` : null,
      limitText,
      ratio,
      reached,
    })
  }
  return rows
}

/** `per_stock`·`daily` 꼬리말 — 예약매매(전략)에만 걸린다. */
export const SCHEDULED_ONLY_SCOPE_NOTE =
  '예약매매(전략) 주문에만 적용됩니다 — 손으로 낸 주문에는 적용되지 않습니다.'

/** `max_stocks`·`daily_loss` 꼬리말 — 지금은 어떤 주문에도 안 걸린다. */
export const NOT_ENFORCED_SCOPE_NOTE =
  '지금은 어떤 주문에도 적용되지 않습니다.'

/** 주문 한도 한 줄. */
export interface LicenseOrderLimitRow {
  key: 'per_stock' | 'daily' | 'max_stocks' | 'daily_loss'
  label: string
  /** '500,000원' · '3종목' — 서버가 그 칸을 줬을 때만 줄이 생긴다. */
  valueText: string
  /**
   * ★이 한도가 실제로 어디에 걸리는지(2026-10-11, 조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ`)★
   * 네 줄이 나란히 같은 꼴로 서지만 실제로 거는 자리가 다르다 — 그 차이를
   * 숨기지 않는다(§178). 소스로 센 것(추측 0건):
   *   · `per_stock`·`daily` — `engine/scheduled_strategy_engine._limit_blocks_buy`
   *     가 **예약매매(전략) 주문에만** 건다(`:2279`·`:2293`). 수동 주문은 PC는
   *     로컬 브리지로 키움에 바로 나가고(`api/bridge.ts:128`), 폰·웹도 이 한도를
   *     거는 경로를 ★한 번도 지나지 않는다★.
   *   · `max_stocks`·`daily_loss` — 이 둘을 거는 함수(`order_validator._step4_risk`)
   *     를 부르는 라우트(`POST /api/order/buy`·`/sell`)의 호출부가 PC·폰·웹 전부
   *     해서 ★0곳★ 이다 — 예약매매도 이 둘은 0번 읽는다(`_limit_blocks_buy` 주석
   *     "한도(Step3)만 떼어 적용한다"). ⟹ **지금은 어떤 주문에도 걸리지 않는다.**
   * ★한도를 손으로 낸 주문까지 거는 것은 이 파일이 정할 몫이 아니다★ — 그건
   * 실주문 경로를 바꾸는 일이고 그 결정은 CLAUDE.md 가 사람에게 둔다. 이 줄은
   * ⟪지금 무엇이 사실인가⟫만 말한다.
   */
  scopeNote: string
}

const ORDER_LIMIT_META: Array<{
  key: LicenseOrderLimitRow['key']
  label: string
  unit: string
  scopeNote: string
}> = [
  { key: 'per_stock', label: '종목당 주문 한도', unit: '원', scopeNote: SCHEDULED_ONLY_SCOPE_NOTE },
  { key: 'daily', label: '일일 매수 한도', unit: '원', scopeNote: SCHEDULED_ONLY_SCOPE_NOTE },
  { key: 'max_stocks', label: '동시 보유 종목', unit: '종목', scopeNote: NOT_ENFORCED_SCOPE_NOTE },
  { key: 'daily_loss', label: '일일 손실 한도', unit: '원', scopeNote: NOT_ENFORCED_SCOPE_NOTE },
]

/**
 * 주문 한도 줄을 만든다(2026-10-01, 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐).
 *
 * ★왜 생겼나★ 앞 조각(`7d52c115f`)이 고친 것은 **주문 거부 사유**라, 고객은
 * ⑴ 주문을 내고 ⑵ 막힌 뒤에야 자기 한도를 알았다. 이 화면의 「한도와 사용량」은
 * 인스턴스·AI·백테스트뿐이고 ★주문 금액 한도는 한 칸도 없었다★.
 *
 * ★§178★ 서버가 안 준 칸은 줄을 만들지 않는다 — 우리가 표를 들고 있지 않다.
 * 한도 값은 서버(`middleware/order_validator.DEFAULT_LIMITS`)가 주문을 판정할 때
 * 쓰는 바로 그 수다. 낡은 백엔드는 이 칸이 없어 줄이 0개가 되고, 화면은
 * 종전과 똑같이 동작한다.
 */
export function licenseOrderLimitRows(
  dto: MyLicenseViewDto | null | undefined,
): LicenseOrderLimitRow[] {
  const raw = dto?.limits?.order_limits
  if (!raw || typeof raw !== 'object') return []
  const rows: LicenseOrderLimitRow[] = []
  for (const meta of ORDER_LIMIT_META) {
    const value = countOrNull((raw as Record<string, unknown>)[meta.key])
    if (value === null) continue
    rows.push({
      key: meta.key,
      label: meta.label,
      valueText: `${value.toLocaleString('ko-KR')}${meta.unit}`,
      scopeNote: meta.scopeNote,
    })
  }
  return rows
}

/**
 * ★「오늘 얼마 썼고 얼마 남았는가」 — 한도 네 줄 아래 한 줄 (2026-10-09)★
 *
 * ★왜 생겼나 (실측 · 소스로 셌다 · 추측 0건)★
 *   · 등록 전 경고(`lib/strategyOrderLimitNote.strategyDailyOrderLimitNote`)는
 *     「오늘 이미 매수에 N원을 썼으므로 …」 까지 말한 뒤 ★마지막 문장으로★
 *     「한도는 「🔑 내 라이선스」에서 볼 수 있습니다.」 라고 **이 창을 가리킨다**.
 *   · 그런데 이 창이 그리던 것은 한도 네 줄뿐이었다 — `grep used_today`
 *     `components/modals/MyLicenseModal.tsx`·`lib/myLicenseView.ts` ★0건★ ·
 *     이 파일의 `MyLicenseOrderLimitsDto` 에도 그 칸이 ★없었다★.
 *   ⟹ 「일일 매수 한도 초과」로 막힌 고객이 그 문장이 가리킨 자리로 와도
 *     ⟪오늘 이미 쓴 금액⟫ 과 ⟪남은 금액⟫ 은 ★0글자★ 였다. 그래서 ⓐ 금액을
 *     줄여 지금 다시 걸지 ⓑ 내일로 미룰지를 정할 근거가 없었다.
 *
 * ★서버가 진작 내려주고 있었다★ `GET /api/account/license` 의
 * `limits.order_limits.used_today` 는 **엔진이 막을 때 세는 그 수**다
 * (`services/daily_buy_usage.daily_buy_used_krw` — 예약매매·수동 두 원장의 합).
 * 그래서 이 줄은 ⟪화면이 따로 세는 수⟫ 가 아니다.
 *
 * ★§178 — 모르면 아무 말도 하지 않는다★
 *   · `used_today` 가 없거나 수가 아니거나 음수면 `null`(0 으로 채우지 않는다 —
 *     0 은 「오늘 0원 썼다」는 **사실**이고 없음은 「못 쟀다」다).
 *   · `daily` 가 양수가 아니면 `null` — 분모 없이 ⟪남은 금액⟫ 을 말할 수 없다.
 *   · 남은 금액은 ★서버가 준 두 수로만 뺀다★(이 파일 머리주석의 그 규율).
 *     한도를 이미 넘긴 회는 음수로 적지 않고 `0원` 이라고 적는다.
 *
 * ★새 어휘 0단어★ 「일일 매수 한도」·「일일 매수 한도 초과」는 엔진·등록 전 경고가
 * 쓰는 낱말 그대로이고(`DAILY_ORDER_LIMIT_BLOCK_REASON` 을 **같은 한 벌로 읽는다**),
 * 「오늘 이미 매수에 …」·「오늘 아직 매수에 쓴 금액이 없습니다」도 그 경고의 머리말
 * 그대로다 — 같은 사실을 두 자리가 다른 말로 하면 상담이 갈라진다.
 *
 * ★「상향·업그레이드」는 0글자다★ 이 줄은 지금 걸려 있는 것을 보이게만 한다.
 *
 * ★★꼬리말로 ⟪이 수가 센 범위⟫ 를 함께 적는다 (2026-10-09 · 조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ` ⑹)★★
 * `used_today` 를 세는 `daily_buy_used_krw` 는 원장 ★둘★ 을 합산한다고 적혀 있지만,
 * 그중 ② `orders` 는 ★영영 비어 있다★ — 그 행을 만드는 자리가 전 저장소에
 * `api/routes/order.py:65` ★하나★ 이고 그 라우트(`POST /api/order/buy`·`/sell`)를
 * 부르는 고객 클라이언트가 ★0곳★ 이다(PC `grep api/order/` → 주석 한 줄 ·
 * 폰 `client.ts:729`·`:732` 호출부 0곳 · 웹은 브리지로 나간다). 그리고 ①
 * `order_executions` 행을 만드는 것은 `reserve_execution` 한 자리이고 그것을
 * 부르는 것은 `engine/scheduled_strategy_engine.py:1041` ★하나★ 다.
 * ⟹ ★이 수는 예약매매(전략)가 낸 매수만 센다★ · PC 매매화면에서 손으로 낸 매수는
 * 로컬 브리지로 키움에 바로 나가(`api/bridge.ts:128`) ★어느 원장에도 안 적힌다★.
 * 그래서 머리말만 두면 수동으로 5천만원을 산 당일에도 「오늘 아직 매수에 쓴 금액이
 * 없습니다」 가 서고, 그 한 줄은 ★거짓★ 이다(§178).
 * ★새 낱말 0단어★ 「예약매매(전략)」·「손으로 낸 주문」 둘 다 이 제품이 2026-09 부터
 * 쓰는 글자 그대로다(`lib/instanceFills.INSTANCE_FILLS_SCOPE_NOTE`).
 * ★머리말은 한 글자도 안 바꿨다★ 같은 머리말을 등록 전 경고
 * (`strategyOrderLimitNote`·`batchOrderLimitNote`)가 쓰고 있어, 거기서 다른 말을
 * 하게 되면 상담이 갈라진다 — 고친 것은 ⟪꼬리말 한 문장⟫ 뿐이다.
 * ★「한도가 없습니다」는 0글자다★ 손으로 낸 주문에 한도를 걸 것인가는 사람이 정할
 * 몫이다(그 항목 ⓐ) — 이 줄은 ⟪센 범위⟫ 만 말한다.
 */
export const LICENSE_DAILY_BUY_SCOPE_NOTE =
  '이 수는 예약매매(전략)가 낸 매수만 셉니다 — 손으로 낸 주문은 이 셈에 없습니다.'

/** @see LICENSE_DAILY_BUY_SCOPE_NOTE — 꼬리말의 사유는 위 머리주석에 있다. */
export function licenseDailyBuyUsedNote(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  const raw = dto?.limits?.order_limits
  if (!raw || typeof raw !== 'object') return null
  const used = countOrNull(raw.used_today)
  if (used === null) return null
  const daily = countOrNull(raw.daily)
  if (daily === null || daily <= 0) return null
  const left = Math.max(0, daily - used)
  const lead = used === 0
    ? '오늘 아직 매수에 쓴 금액이 없습니다'
    : `오늘 이미 매수에 ${used.toLocaleString('ko-KR')}원을 썼습니다`
  if (left === 0) {
    return (
      `${lead} — 남은 일일 매수 한도는 0원이라, 오늘 나가는 매수는 ` +
      `「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다. ` +
      `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`
    )
  }
  return (
    `${lead} — 남은 일일 매수 한도는 ${left.toLocaleString('ko-KR')}원입니다. ` +
    `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`
  )
}

/**
 * «내 등급이 한도표에 없어 체험판 한도가 걸려 있다»를 고객에게 알리는 문장.
 * 없으면 `null` — 제 등급의 한도를 그대로 받은 회차에는 아무 말도 하지 않는다.
 *
 * ★문장을 우리가 짓지 않는다★ 서버가 **주문 거부 사유에 쓰는 같은 문장**을
 * 그대로 싣는다(`order_validator.unknown_grade_text`). 같은 사실을 화면과
 * 거부 사유가 다르게 말하면 상담이 갈라진다.
 */
export function licenseUnknownGradeNote(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  const raw = dto?.limits?.order_limits
  if (!raw || typeof raw !== 'object') return null
  const note = raw.unknown_grade_note
  if (typeof note !== 'string') return null
  const text = note.trim()
  return text.length > 0 ? text : null
}

/**
 * «내 등급이 **권한표**에 없어 체험 기준이 걸려 있다»를 알리는 문장.
 * 없으면 `null` — 제 등급의 권한을 그대로 받은 회차에는 아무 말도 하지 않는다.
 *
 * ★문장을 우리가 짓지 않는다★ 서버가 **인스턴스 생성 거부 사유에 쓰는 같은 문장**
 * 을 그대로 싣는다(`instance_manager.unknown_grade_tier_note`). 같은 사실을 화면과
 * 거부 사유가 다르게 말하면 상담이 갈라진다.
 *
 * ★`licenseUnknownGradeNote` 와 **다른 칸**이다★ 그쪽은 주문 **금액** 한도표
 * (`order_limits`)를 읽는다. 두 표가 갈라지는 날을 대비해 섞지 않는다.
 */
export function licenseUnknownTierNote(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  const note = dto?.limits?.unknown_grade_note
  if (typeof note !== 'string') return null
  const text = note.trim()
  return text.length > 0 ? text : null
}

/**
 * «내 등급이 **권한표**에 없다»고 서버가 말한 그 등급 이름. 없으면 `null`.
 *
 * ★문장이 아니라 «사실» 이 필요한 자리가 생겼다★ (2026-10-01 · `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹`)
 * `licenseUnknownTierNote` 는 **고객에게 보여 줄 문장**이고, 이 함수는 «권한이 기본값
 * 으로 떨어진 회인가»라는 **판정**이다. 자산군 설명 줄은 문장을 다시 적는 것이 아니라
 * 「등급을 올리셔야 합니다」를 **뺄지**만 정하므로, 서버가 문장을 안 준 회에도 판정이
 * 서야 한다 — 두 자리를 한 함수로 묶으면 그 회에 「올리셔야」가 되살아난다.
 *
 * ★`order_limits.unknown_grade` 와 **다른 표**다★ 섞지 않는다.
 */
export function licenseUnknownTierGrade(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  const raw = dto?.limits?.unknown_grade
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  return text.length > 0 ? text : null
}

/**
 * 이 등급이 다룰 수 있는 자산군.
 *
 * 서버가 목록을 안 줬거나 목록이 배열이 아니면 `null` — 「전부 됩니다」라고도
 * 「아무것도 안 됩니다」라고도 하지 않는다.
 *
 * ★이름은 PC 한 벌(`assetClassLabel`)을 쓴다 (2026-09-07, 조각 ㉡-3ᵃ)★ 여기에만
 * 있던 표는 **서버가 쓰지 않는 코드**로 짜여 있었다 — 등급 표(`LICENSE_TIERS`)가
 * 내려보내는 것은 `stock`·`spot`·`futures` 인데 표의 키는 `kr_stock`·
 * `global_futures`·`forex` 였다. 그래서 이 화면은 「stock · spot · futures」처럼
 * **내부 코드를 그대로** 적고 있었다. 같은 창에 붙는 등급 비교표가 「국내주식 ·
 * 코인 현물」이라 말하는데 이 줄만 코드로 남으면 한 화면이 두 말을 하게 된다.
 *
 * ★2026-09-30 — 가진 것을 «없다» 고 말하고 있었다★ 이 함수는 **실계좌 목록
 * (`asset_classes`) 하나만** 읽었다. 그런데 무료체험 등급은 그 목록이
 * `stock`·`crypto` 둘뿐이고, 해외주식·코인 현물·코인 선물 셋은
 * `asset_classes_mock` 에 담겨 **모의투자에서 실제로 열려 있다**(백엔드
 * `LICENSE_TIERS['trial']` · 2026-08-25). 홈페이지도 「무료체험(모의투자)에서도
 * 5개 자산군을 모두 사용해 보실 수 있습니다」라고 약속한다. 즉 체험 고객이 살지
 * 말지를 정하는 창이 **제품이 이미 주는 것을 없다고** 적고 있었다.
 * 폰은 2026-09-16 에 고쳤는데(`alpha-mobile/src/lib/licenseAssetAccess.ts`)
 * PC 만 남아 있었다 — 같은 사실을 기기마다 다르게 말하지 않는다.
 * ★§178★ `asset_classes_mock` 은 새 칸이라 낡은 백엔드는 안 준다. 그때는
 * **고침 전과 글자 하나까지 같다**(꼬리표도 설명 줄도 안 생긴다).
 */
function assetCodeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    const code = typeof item === 'string' ? item.trim() : ''
    if (code && !out.includes(code)) out.push(code)
  }
  return out
}

/** 「모의투자에서만 됩니다」를 이름 뒤에 붙이는 꼬리표 — 폰(`ASSET_ACCESS_BADGE`)과 같은 말이다. */
export const LICENSE_MOCK_ASSET_SUFFIX = ' (모의)'

export function licenseAssetClassLabels(dto: MyLicenseViewDto | null | undefined): string[] | null {
  const raw = dto?.limits?.asset_classes
  if (!Array.isArray(raw)) return null
  const live = assetCodeList(raw)
  // ★「실계좌로 된다」고 적을 코드에서 «모의에서만 되는 것» 을 뺀다★ (2026-10-01)
  //   `mock_only === true` 인 회에는 실계좌 목록도 모의 전용이라, 그 코드가 꼬리표
  //   없이 먼저 실리면 같은 창이 두 말을 한다(아래 `licenseMockOnlyAssetCodes` 참조).
  const mockOnly = licenseMockOnlyAssetCodes(dto)
  const out: string[] = []
  for (const code of live) {
    if (mockOnly.includes(code)) continue
    const label = assetClassLabel(code)
    if (!out.includes(label)) out.push(label)
  }
  // ★실계좌엔 없고 모의엔 있는 것만 꼬리표를 달아 뒤에 잇는다★ 둘 다 있으면 `live` 다 —
  //   실계좌로 되는 것을 「모의에서만 됩니다」라고 말하면 그것도 거짓이다(폰 `assetAccess` 와 같은 규칙).
  for (const code of licenseMockOnlyAssetCodes(dto)) {
    const label = assetClassLabel(code) + LICENSE_MOCK_ASSET_SUFFIX
    if (!out.includes(label)) out.push(label)
  }
  return out.length > 0 ? out : null
}

/**
 * 「실계좌엔 없고 **모의투자에는 있는**」 자산군 코드.
 *
 * ★§178 — 모르면 «모의로도 안 된다» 고도 «된다» 고도 하지 않는다★
 * `asset_classes_mock` 을 안 주는 낡은 백엔드에서는 빈 배열이라, 이 화면은
 * 고침 전과 **글자 하나까지 같게** 동작한다.
 */
export function licenseMockOnlyAssetCodes(dto: MyLicenseViewDto | null | undefined): string[] {
  const live = assetCodeList(dto?.limits?.asset_classes)
  const mock = assetCodeList(dto?.limits?.asset_classes_mock)
  // ★서버가 «실전 주문 불가» 라고 말했으면 실계좌 목록도 «모의에서만» 이다★
  //   (2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹` · 폰 `assetAccess` 와 같은 규칙)
  //   돈을 낸 회원(`License.type="paid"`)은 권한표에 없어 `mock_only=true` 로 떨어지는데
  //   그 회의 `asset_classes` 는 체험 기본값 `['stock','crypto']` 다. 그래서 이 창은
  //   「국내주식 · 코인 KR」을 **꼬리표 없이** 적었다 — 두 줄 위에서 「모의투자 전용
  //   (실전 주문 불가)」라고 적어 놓고서다. 그 고객은 실계좌 인스턴스를 한 개도 못
  //   만든다(`instance_manager._check_license_limits`).
  //   ★불리언 `true` 일 때만★ 이 갈래로 간다 — 낡은 백엔드·못 읽은 회는 종전 그대로다(§178).
  //   ★`LICENSE_TIERS` 의 여덟 등급은 전부 `mock_only: false` 라 표에 있는 등급의
  //   화면은 0글자도 바뀌지 않는다(셌다).★
  if (dto?.limits?.mock_only === true) {
    const out = [...live]
    for (const code of mock) if (!out.includes(code)) out.push(code)
    return out
  }
  return mock.filter((code) => !live.includes(code))
}

/**
 * 「모의」 꼬리표가 하나라도 붙었을 때만 그 뜻을 한 줄로 적는다. 없으면 `null`
 * — 화면은 그 줄을 아예 안 그린다(§178).
 *
 * ★폰과 **같은 문장**이다★ (`alpha-mobile/src/lib/licenseAssetAccess.ts` ·
 * `mockOnlyAssetsNote`). 같은 사실을 기기마다 다르게 말하지 않는다.
 */
export function licenseMockAssetsNote(dto: MyLicenseViewDto | null | undefined): string | null {
  // ★자산군 줄 자체를 못 그리는 회차에는 이 설명도 하지 않는다★ 「모의」 꼬리표가 화면에
  //   한 개도 없는데 그 뜻만 적으면, 고객은 어느 것이 모의인지 찾다가 못 찾는다.
  if (licenseAssetClassLabels(dto) === null) return null
  if (licenseMockOnlyAssetCodes(dto).length === 0) return null
  const head = '「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다.'
  // ★돈을 낸 고객에게 «등급을 올리셔야 합니다» 라고 말하지 않는다★ (2026-10-01)
  //   등급이 **권한표에 없어** 모의로 떨어진 회는 이미 결제한 회원이고, 그 원인은
  //   같은 창이 `licenseUnknownTierNote` 로 **이미 말하고 있다**(`12a166c08`). 여기서
  //   같은 말을 두 번 하지도, 살 것을 권하지도 않는다 — 둘째 문장을 빼는 것이 전부고
  //   ★새 문장은 0벌★ 이다. 폰(`mockOnlyAssetsNote`)과 같은 갈래·같은 글자다.
  if (licenseUnknownTierGrade(dto) !== null) return head
  return head + ' 실계좌 매매는 등급을 올리셔야 합니다.'
}

/**
 * 「모의투자 전용인가」 한 줄.
 *
 * 서버가 `mock_only` 를 안 주면 `null` — 실전 매매가 되는지 안 되는지를
 * 우리가 대신 답하지 않는다(과금·주문과 직결된 말이다).
 */
export function licenseMockOnlyText(dto: MyLicenseViewDto | null | undefined): string | null {
  const raw = dto?.limits?.mock_only
  if (typeof raw !== 'boolean') return null
  return raw ? '모의투자 전용 (실전 주문 불가)' : '실전 매매 가능'
}

/** ISO 문자열 → 'YYYY-MM-DD (KST)'. 못 읽으면 `null`. */
export function licenseDateText(raw: string | null | undefined): string | null {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!s) return null
  const t = Date.parse(s)
  if (!Number.isFinite(t)) return null
  // 서버가 만료일을 KST 로 세므로(`days_left_kst`) 날짜도 KST 로 적는다.
  // 같은 순간을 로컬 시간대로 적으면 배지의 D-day 와 하루 어긋날 수 있다.
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(t))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const y = get('year')
  const m = get('month')
  const d = get('day')
  if (!y || !m || !d) return null
  return `${y}-${m}-${d} (KST)`
}

/**
 * 라이선스 키를 화면에 적을 형태로.
 *
 * ★전부 보여 주지 않는다★ 이 키는 공유 화면·원격 지원 중에도 보이는 자리라,
 * 고객이 문의할 때 대조할 수 있을 만큼(앞 4·뒤 4)만 남긴다.
 */
export function licenseKeyMasked(raw: string | null | undefined): string | null {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!s) return null
  if (s.length <= 12) return s
  return `${s.slice(0, 4)}…${s.slice(-4)}`
}

export type MyLicenseHeadTone = 'none' | 'unknown' | 'active'

export interface MyLicenseHead {
  tone: MyLicenseHeadTone
  /** 등급 이름(서버가 쓴 그대로). 모르면 `null`. */
  planLabel: string | null
  /** 화면 맨 위 한 줄. */
  text: string
}

/**
 * 화면 맨 위 한 줄 — 「무슨 라이선스로 쓰고 있는가」.
 *
 * 배지(`licenseBadge`)는 남은 날짜를 말하고, 이쪽은 **등급과 상태**를 말한다.
 * 두 곳이 서로 다른 말을 하지 않도록 판단 재료는 같은 응답 한 벌만 쓴다.
 */
export function myLicenseHead(dto: MyLicenseViewDto | null | undefined): MyLicenseHead | null {
  if (!dto || dto.ok !== true) return null
  const label = (dto.license_label ?? '').trim() || (dto.license_type ?? '').trim()
  if (dto.has_license === false) {
    return {
      tone: 'none',
      planLabel: null,
      // 배지(㉡-3ᵇ″)와 같은 말이다 — 한도는 서버가 체험 기준으로 먹인다.
      text: '활성 라이선스가 없습니다 · 지금은 라이선스 없이 적용되는 기본 한도로 동작합니다',
    }
  }
  if (dto.has_license !== true) {
    // 옛 서버·부분 응답. 있다고도 없다고도 하지 않는다.
    if (!label) return null
    return { tone: 'unknown', planLabel: label, text: label }
  }
  return {
    tone: 'active',
    planLabel: label || null,
    text: label || '라이선스 사용 중',
  }
}

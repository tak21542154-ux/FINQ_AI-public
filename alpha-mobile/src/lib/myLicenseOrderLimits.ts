/**
 * ★「내 라이선스」가 «주문 한도»를 말한다 — 막히기 전에 읽는다 (2026-10-01)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐ⓑ) ──────────────────────────────
 * 돈을 낸 고객의 등급이 `"paid"` 처럼 **한도표에 없는 낱말**로 적혀 있으면 서버는
 * 체험판 한도(종목당 50만원)를 걸고 주문을 막는다. 앞 조각들이 고친 것은
 *   ⑴ **주문 거부 사유**(`7d52c115f`) — 막힌 **뒤에** 읽는 자리
 *   ⑵ PC 「내 라이선스」(`4d55935d1`) — 막히기 **전에** 읽는 자리
 * 까지다. ★폰에는 이 칸이 0곳이었다★ 그래서 앱만 쓰는 고객은 여전히 ⓐ 주문을 내고
 * ⓑ 막힌 뒤에야 자기 한도를 알았고, 그 50만원을 «내가 산 한도» 로 읽었다.
 *
 * ── 왜 화면이 아니라 여기인가 ──────────────────────────────────────────────
 * 이 화면의 규율이다(`licenseAssetAccess`·`licenseHeadNotice`·`planCompare`) —
 * 판정은 lib 한 벌이 쥐고 화면은 그 결과만 그린다. 같은 사실을 PC 와 폰이 다르게
 * 말하지 않도록 **규칙을 PC `lib/myLicenseView.ts` 와 같은 꼴**로 둔다.
 *
 * ── §178 — 서버가 안 준 칸은 줄을 만들지 않는다 ────────────────────────────
 * 한도 값을 이 앱이 **들고 있지 않다**. `limits.order_limits` 는 2026-10-01 에 생긴
 * 칸이라 낡은 백엔드는 주지 않는다 — 그때는 줄이 **0개**가 되고 화면은 종전과
 * 똑같다. 우리가 「50만원이겠지」 하고 지어 적지 않는다(그 수가 이 파일에 0곳인
 * 것을 시험이 못 박는다).
 *
 * ── ★한도를 올려 주지 않는다★ ────────────────────────────────────────────
 * `"paid"` 가 어느 등급의 한도인가는 실자금이 걸린 «사람이 정할 몫» 이라
 * `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹` 이 쥐고 있다. 이 파일이 하는 일은 **지금 걸려 있는 것을 보이게**
 * 하는 것뿐이고, 「올려·상향·즉시」는 0글자다.
 */

// ★차단 사유 낱말을 다시 적지 않는다★ 엔진·등록 전 경고가 쓰는 그 한 벌을 읽는다 —
//   같은 사실을 두 자리가 다른 말로 하면 상담이 갈라진다(시험이 못 박는다).
import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote';

/** `GET /api/account/license` 의 `limits.order_limits`. 칸은 전부 없을 수 있다. */
export interface LicenseOrderLimitsDto {
  per_stock?: number | null;
  daily?: number | null;
  /**
   * ★오늘 이미 매수에 쓴 금액(원) — 2026-10-09 에 생긴 칸★
   * 엔진이 일일 한도를 막을 때 세는 `used` 와 **같은 함수**에서 온다
   * (`services/daily_buy_usage.daily_buy_used_krw`).
   * ★`null` 은 «못 쟀다» 다 — 0 과 다르다★(0 은 「오늘 0원 썼다」는 사실이다).
   * ★이 화면의 ⟪네 줄⟫ 에는 들어가지 않는다★ 한도가 아니라 ⟪쓴 수⟫ 라
   * `ORDER_LIMIT_META` 는 이 칸을 0번 읽는다 — 읽는 자리는 ★그 네 줄 아래 한 줄★
   * (`licenseDailyBuyUsedNote` · 2026-10-09)과 등록 폼의 한도 줄
   * (`lib/strategyOrderLimitNote.strategyDailyOrderLimitNote`) 둘이다.
   */
  used_today?: number | null;
  max_stocks?: number | null;
  daily_loss?: number | null;
  /** 문자열이면 «그 등급이 한도표에 없어 체험판 한도가 걸려 있다». */
  unknown_grade?: string | null;
  unknown_grade_note?: string | null;
}

/** 이 판정이 읽는 `limits` 의 최소 꼴. 낡은 백엔드는 `order_limits` 를 안 준다. */
export interface LicenseOrderLimitsHolder {
  order_limits?: LicenseOrderLimitsDto | null;
}

/** 주문 한도 한 줄. */
export interface LicenseOrderLimitRow {
  key: 'per_stock' | 'daily' | 'max_stocks' | 'daily_loss';
  label: string;
  /** '500,000원' · '3종목' — 서버가 그 칸을 줬을 때만 줄이 생긴다. */
  valueText: string;
  /**
   * ★이 한도가 실제로 어디에 걸리는지(2026-10-11, 조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ`)★
   * 네 줄이 나란히 같은 꼴로 서지만 실제로 거는 자리가 다르다 — 숨기지
   * 않는다(§178). PC `lib/myLicenseView.ts` 와 **글자까지 같다**(시험이
   * PC 소스를 읽어 맞댄다).
   */
  scopeNote: string;
}

/** `per_stock`·`daily` 꼬리말 — 예약매매(전략)에만 걸린다. PC 와 글자가 같다. */
export const SCHEDULED_ONLY_SCOPE_NOTE =
  '예약매매(전략) 주문에만 적용됩니다 — 손으로 낸 주문에는 적용되지 않습니다.';

/** `max_stocks`·`daily_loss` 꼬리말 — 지금은 어떤 주문에도 안 걸린다. */
export const NOT_ENFORCED_SCOPE_NOTE = '지금은 어떤 주문에도 적용되지 않습니다.';

/**
 * 그릴 네 줄과 그 순서·이름·단위.
 *
 * ★이름을 PC 와 같은 글자로 둔다★ 같은 수를 기기마다 다른 이름으로 부르면
 * 상담이 갈라진다 — PC `lib/myLicenseView.ORDER_LIMIT_META` 와 같은 네 낱말이다.
 */
const ORDER_LIMIT_META: ReadonlyArray<{
  key: LicenseOrderLimitRow['key'];
  label: string;
  unit: string;
  scopeNote: string;
}> = [
  { key: 'per_stock', label: '종목당 주문 한도', unit: '원', scopeNote: SCHEDULED_ONLY_SCOPE_NOTE },
  { key: 'daily', label: '일일 매수 한도', unit: '원', scopeNote: SCHEDULED_ONLY_SCOPE_NOTE },
  { key: 'max_stocks', label: '동시 보유 종목', unit: '종목', scopeNote: NOT_ENFORCED_SCOPE_NOTE },
  { key: 'daily_loss', label: '일일 손실 한도', unit: '원', scopeNote: NOT_ENFORCED_SCOPE_NOTE },
];

/** 수로 읽히지 않으면 `null` — 「무제한」도 「0」도 아니다(모름이다). */
function countOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

/**
 * 주문 한도 줄을 만든다. 서버가 준 칸만 줄이 된다.
 *
 * 값은 **주문 검증 5단계가 실제로 쓰는 그 수**다
 * (`middleware/order_validator.limits_for_license_type`) — 화면 전용 표가 없으니
 * 「화면은 100만원이라는데 주문은 50만원에서 막히는」 회가 생길 수 없다.
 */
export function licenseOrderLimitRows(
  limits: LicenseOrderLimitsHolder | null | undefined,
): LicenseOrderLimitRow[] {
  const raw = limits?.order_limits;
  if (!raw || typeof raw !== 'object') return [];
  const rows: LicenseOrderLimitRow[] = [];
  for (const meta of ORDER_LIMIT_META) {
    const value = countOrNull((raw as Record<string, unknown>)[meta.key]);
    if (value === null) continue;
    rows.push({
      key: meta.key,
      label: meta.label,
      valueText: `${value.toLocaleString()}${meta.unit}`,
      scopeNote: meta.scopeNote,
    });
  }
  return rows;
}

/** 오늘 쓴 금액으로 인정하는 꼴 — 음이 아닌 유한한 수만. 그 밖은 «모름»이다. */
function usedOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

/**
 * ★「오늘 얼마 썼고 얼마 남았는가」 — 한도 네 줄 아래 한 줄 (2026-10-09)★
 *
 * ★왜 생겼나 (실측 · 소스로 셌다 · 추측 0건)★
 *   · 폰의 등록 전 경고(`lib/strategyOrderLimitNote.strategyDailyOrderLimitNote`)는
 *     「오늘 이미 매수에 N원을 썼으므로 …」 까지 말한 뒤 ★마지막 문장으로★
 *     「한도는 「설정 → 내 라이선스」에서 볼 수 있습니다.」 라고 **이 화면을 가리킨다**
 *     (그 경고를 적는 폰 화면이 둘이다 — `app/scheduled-new.tsx`·`app/ai-picks.tsx`).
 *   · 그런데 이 화면이 그리던 것은 한도 네 줄뿐이었다 — `grep used_today`
 *     `app/my-license.tsx` ★0건★ · 이 파일은 그 칸을 ★타입에만★ 가지고 있었다.
 *   ⟹ 「일일 매수 한도 초과」로 막힌 고객이 그 문장이 가리킨 자리로 와도
 *     ⟪오늘 이미 쓴 금액⟫ 과 ⟪남은 금액⟫ 은 ★0글자★ 였다. 그래서 ⓐ 금액을 줄여
 *     지금 다시 걸지 ⓑ 내일로 미룰지를 정할 근거가 없었다. PC 는 `47bc8a1b8` 에서
 *     고쳤고 ★폰만 남아 있었다★.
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
 * ★문장을 PC 와 한 글자도 다르게 두지 않는다★ PC `lib/myLicenseView.licenseDailyBuyUsedNote`
 * 와 **같은 글자**다(시험이 두 소스를 맞대 본다) — 한도를 보러 온 고객이 기기마다
 * 다른 말을 들으면 상담이 갈라진다.
 *
 * ★「상향·업그레이드」는 0글자다★ 이 줄은 지금 걸려 있는 것을 보이게만 한다
 * (등급 상향은 사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
 *
 * ★★꼬리말로 ⟪이 수가 센 범위⟫ 를 함께 적는다 (2026-10-09 · 조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ` ⑹)★★
 * 사유·실측은 PC `lib/myLicenseView.LICENSE_DAILY_BUY_SCOPE_NOTE` 머리주석과
 * ★같은 한 벌★ 이다(요점만 적는다) :: `daily_buy_used_krw` 가 합산하는 원장 둘 중
 * ② `orders` 는 ★영영 비어 있다★(만드는 자리 `api/routes/order.py:65` 하나 ·
 * 그 라우트를 부르는 고객 클라이언트 ★0곳★ · 폰은 `client.ts:729`·`:732` 를
 * 한 번도 안 부른다) · ① `order_executions` 는 `scheduled_strategy_engine.py:1041`
 * 하나가 만든다 ⟹ ★이 수는 예약매매(전략)가 낸 매수만 센다★.
 * 그래서 머리말만 두면 PC 매매화면에서 손으로 5천만원을 산 당일에도 「오늘 아직
 * 매수에 쓴 금액이 없습니다」 가 서고, 그 한 줄은 ★거짓★ 이다(§178).
 * ★새 낱말 0단어★ 「예약매매(전략)」·「손으로 낸 주문」 은 이 앱이 쓰는 글자 그대로다
 * (`lib/instanceFills.INSTANCE_FILLS_SCOPE_NOTE`) · ★머리말은 0글자 바뀜★.
 */
export const LICENSE_DAILY_BUY_SCOPE_NOTE =
  '이 수는 예약매매(전략)가 낸 매수만 셉니다 — 손으로 낸 주문은 이 셈에 없습니다.';

/** @see LICENSE_DAILY_BUY_SCOPE_NOTE — 꼬리말의 사유는 위 머리주석에 있다. */
export function licenseDailyBuyUsedNote(
  limits: LicenseOrderLimitsHolder | null | undefined,
): string | null {
  const raw = limits?.order_limits;
  if (!raw || typeof raw !== 'object') return null;
  const used = usedOrNull(raw.used_today);
  if (used === null) return null;
  const daily = usedOrNull(raw.daily);
  if (daily === null || daily <= 0) return null;
  const left = Math.max(0, daily - used);
  const lead = used === 0
    ? '오늘 아직 매수에 쓴 금액이 없습니다'
    : `오늘 이미 매수에 ${used.toLocaleString('ko-KR')}원을 썼습니다`;
  if (left === 0) {
    return (
      `${lead} — 남은 일일 매수 한도는 0원이라, 오늘 나가는 매수는 ` +
      `「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다. ` +
      `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`
    );
  }
  return (
    `${lead} — 남은 일일 매수 한도는 ${left.toLocaleString('ko-KR')}원입니다. ` +
    `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`
  );
}

/**
 * «내 등급이 한도표에 없어 체험판 한도가 걸려 있다»를 고객에게 알리는 문장.
 * 없으면 `null` — 제 등급의 한도를 그대로 받은 회차에는 아무 말도 하지 않는다.
 *
 * ★문장을 우리가 짓지 않는다★ 서버가 **주문 거부 사유에 쓰는 같은 문장**을 그대로
 * 싣는다(`order_validator.unknown_grade_text`). `unknown_grade` 만 오고 문장이
 * 없으면 우리가 지어 붙이지 않는다(§178) — 같은 사실을 거부 사유와 이 화면이
 * 다르게 말하면 상담이 갈라진다.
 */
export function licenseUnknownGradeNote(
  limits: LicenseOrderLimitsHolder | null | undefined,
): string | null {
  const raw = limits?.order_limits;
  if (!raw || typeof raw !== 'object') return null;
  const note = raw.unknown_grade_note;
  if (typeof note !== 'string') return null;
  const text = note.trim();
  return text.length > 0 ? text : null;
}

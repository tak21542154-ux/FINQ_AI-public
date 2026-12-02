/**
 * planCompare(폰) — 「등급별로 무엇이 달라지는가」를 나란히 놓는 규칙
 * (2026-09-07, 조각 ㉡-3ᵃ′ · PC `alpha-desktop/src/lib/planCompare.ts` 와 **같은 규칙 한 벌**)
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★ 폰 `app/my-license.tsx` 의 「🏆 등급 비교」
 * 표는 **화면에 손으로 적어 둔 숫자**였다(`TierRow` 4줄). 그 숫자가 서버와 어긋나 있었다 —
 * 서버 `LICENSE_TIERS['trial'].max_instances` 는 **`None`(무제한)** 인데
 * (`instance_manager.py:436`, 2026-07-11 정책 변경) 표는 「1」이라고 적었고,
 * 체험 자산군도 `['stock','crypto']`(모의는 5종)인데 표는 「국내주식」이라고만 적었다.
 * 체험 고객이 **되는 것을 안 된다고 읽고** 시도하지 않던 자리다(§178).
 *
 * 이제 서버가 근거를 준다 — `GET /api/payment/plans`(`payment.py:204`, 인증 불필요)가
 * 등급마다 금액·기간·**발급되는 라이선스 종류**·한도를 함께 준다. 이 파일은 그 응답을
 * 표로 옮기는 규칙이고, **못 읽으면 표를 그리지 않는다**(손으로 적은 숫자로 되돌아가지
 * 않는다 — 그것이 바로 이번에 없앤 결함이다).
 *
 * ★§178 — 모르는 것과 무제한을 갈라 적는다★
 * · `null` 은 서버가 「무제한」이라고 **말한** 값이다 → 「무제한」.
 * · **칸 자체가 없으면** 모른다 → 화면이 흐리게 「—」. 「무제한」이라 적으면 없는
 *   권리를 약속하는 셈이다.
 * · `mock_only` 가 불리언이 아니면 실전 매매가 되는지 안 되는지 **대신 답하지 않는다**
 *   (주문과 직결된 말이다).
 * · 금액이 양수가 아니면 그 등급을 통째로 버린다(`licensePriceNotice` 와 같은 규칙) —
 *   「0원」은 지어낸 값이다.
 *
 * ★등급 어휘가 두 벌인 것을 여기서 합치지 않는다★ 결제 등급은 gold/platinum/diamond,
 * 발급되는 라이선스는 starter/pro/vip 다(BACKLOG P00 ③ · 회장님 확인 대기).
 * 서버가 둘 다 주므로 화면도 둘 다 적는다 — 한쪽을 고르면 그것이 곧 결정이 된다.
 */
import { apiErrorText } from './apiErrorText';
import { assetClassLabel } from './assetClassLabel';
import { licenseGradeLabel } from './licensePriceNotice';

/** 백엔드 `/api/payment/plans` 의 한도 칸. **전부 없을 수 있다.** */
export interface PlanLimitsDto {
  max_instances?: number | null;
  ai_monthly_limit?: number | null;
  backtest_monthly_limit?: number | null;
  mock_only?: boolean | null;
  asset_classes?: unknown;
}

export interface PlanDto {
  grade?: string;
  price?: unknown;
  period_days?: number | null;
  /** 결제하면 실제로 발급되는 라이선스 종류. 서버가 모르면 `null`. */
  license_type?: string | null;
  license_label?: string | null;
  limits?: PlanLimitsDto | null;
}

export interface PlansResponse {
  plans?: PlanDto[] | null;
  note?: string | null;
  limits_note?: string | null;
}

export interface PlanColumn {
  grade: string;
  /** '골드' — 모르는 등급은 서버가 준 문자열 그대로. */
  label: string;
  /** '5,000,000원' */
  priceText: string;
  /** '30일' — 서버가 기간을 줬을 때만. */
  periodText: string | null;
  // ★내부 이름 칸을 없앴다 (2026-09-16 · 회장님 결정 「골드·플래티넘·다이아로 통일」)★
  //   여기엔 `licenseTypeText`('스타터' 등)가 있었고 화면이 등급 이름 바로 아래에
  //   그렸다. 두 어휘가 달랐을 때는 「골드를 사면 스타터가 발급된다」를 알려 주는
  //   쓸모가 있었지만, 이제 파는 이름 하나로 통일했으므로 **같은 말을 두 번 하거나
  //   고객이 산 적 없는 이름을 덧붙이는 것**밖에 안 된다.
  /** 지금 내 등급인가. 모르면 `false`(칠하지 않는다). */
  isCurrent: boolean;
}

export interface PlanCompareRow {
  key: 'instances' | 'ai' | 'backtest' | 'live' | 'assets';
  label: string;
  /** `columns` 와 **같은 순서·같은 길이**. 모르는 칸은 `null`. */
  cells: (string | null)[];
}

export interface PlanCompare {
  columns: PlanColumn[];
  rows: PlanCompareRow[];
  /** 서버가 쓴 결제 방식 안내. 없으면 빈 문자열. */
  note: string;
  /** 한도의 기준이 무엇인지 서버가 밝힌 문장. 없으면 빈 문자열. */
  limitsNote: string;
}

/** 등급 표기 순서 — 값이 아니라 **순서만** 안다(`licensePriceNotice` 와 같은 표). */
const GRADE_ORDER = ['gold', 'platinum', 'diamond'];

function amountOf(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw);
  // 0·음수·NaN·Infinity 는 값이 아니다.
  return Number.isFinite(n) && n > 0 ? n : null;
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
  if (!limits || !(key in limits)) return null;
  const raw = limits[key];
  if (raw === null) return '무제한';
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return `${Math.trunc(n).toLocaleString('ko-KR')}${unit}`;
}

/** 자산군 칸. 목록이 배열이 아니면 `null` — 「전부」라고도 「없음」이라고도 안 한다. */
function assetCell(limits: PlanLimitsDto | null | undefined): string | null {
  const raw = limits?.asset_classes;
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const item of raw) {
    const code = typeof item === 'string' ? item.trim() : '';
    if (!code) continue;
    const label = assetClassLabel(code);
    if (label && !out.includes(label)) out.push(label);
  }
  return out.length > 0 ? out.join(' · ') : null;
}

/** 실전 매매 칸. 불리언이 아니면 대신 답하지 않는다. */
function liveCell(limits: PlanLimitsDto | null | undefined): string | null {
  const raw = limits?.mock_only;
  if (typeof raw !== 'boolean') return null;
  return raw ? '모의투자만' : '가능';
}

const ROW_META: Array<{ key: PlanCompareRow['key']; label: string }> = [
  { key: 'instances', label: '인스턴스' },
  { key: 'ai', label: 'AI 호출 / 월' },
  { key: 'backtest', label: '백테스트 / 월' },
  { key: 'live', label: '실전 매매' },
  { key: 'assets', label: '자산군' },
];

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
  const raw = dto?.plans;
  if (!Array.isArray(raw)) return null;

  const mine = (currentLicenseType ?? '').trim().toLowerCase();

  const picked: Array<{ plan: PlanDto; grade: string; amount: number }> = [];
  for (const plan of raw) {
    if (!plan || typeof plan !== 'object') continue;
    const grade = String(plan.grade ?? '').trim();
    if (!grade) continue;
    const amount = amountOf(plan.price);
    if (amount === null) continue;
    picked.push({ plan, grade, amount });
  }
  if (picked.length === 0) return null;

  picked.sort((a, b) => {
    const ia = GRADE_ORDER.indexOf(a.grade);
    const ib = GRADE_ORDER.indexOf(b.grade);
    // 아는 등급이 먼저(서버 표기 순서), 모르는 등급은 뒤에 금액 오름차순.
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.amount - b.amount;
  });

  const columns: PlanColumn[] = picked.map(({ plan, grade, amount }) => {
    const lt = (plan.license_type ?? '').trim();
    const days =
      typeof plan.period_days === 'number' &&
      Number.isFinite(plan.period_days) &&
      plan.period_days > 0
        ? Math.trunc(plan.period_days)
        : null;
    return {
      grade,
      label: licenseGradeLabel(grade),
      priceText: `${Math.round(amount).toLocaleString('ko-KR')}원`,
      periodText: days === null ? null : `${days}일`,
      // 등급 이름과 발급 종류 **둘 다** 견준다 — 어느 어휘로 저장돼 있어도 내 등급이다.
      isCurrent: !!mine && (mine === grade.toLowerCase() || mine === lt.toLowerCase()),
    };
  });

  const rows: PlanCompareRow[] = ROW_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    cells: picked.map(({ plan }) => {
      const limits = plan.limits;
      if (meta.key === 'instances') return limitCell(limits, 'max_instances', '개');
      if (meta.key === 'ai') return limitCell(limits, 'ai_monthly_limit', '회');
      if (meta.key === 'backtest') return limitCell(limits, 'backtest_monthly_limit', '회');
      if (meta.key === 'live') return liveCell(limits);
      return assetCell(limits);
    }),
  }))
    // 한 줄이 통째로 비면(어느 등급도 그 칸을 안 줬다) 그 줄은 뜻이 없다.
    .filter((row) => row.cells.some((c) => c !== null));

  return {
    columns,
    rows,
    note: typeof dto?.note === 'string' ? dto.note.trim() : '',
    limitsNote: typeof dto?.limits_note === 'string' ? dto.limits_note.trim() : '',
  };
}

/**
 * 등급 비교를 못 읽었을 때 적을 한 줄.
 * ★한도를 대신 적지 않는다★ 못 읽었으면 못 읽었다고만 한다.
 *
 * ★날것을 싣지 않는다★ 이 자리에 오는 예외는 `fetchLicensePlans()` → `api.get` 이 던진
 * `` `/api/payment/plans → 500: {"detail":"…"}` `` 꼴이다. 표시 직전 여기서만 걷어낸다.
 */
export function planCompareFailText(err: unknown): string {
  return `등급별 한도를 불러오지 못했습니다 · ${apiErrorText(err, '사유를 알 수 없습니다')}`;
}

/**
 * 「모의투자만 가능합니다」 뒤에 붙일 한 줄 — **실계좌를 쓰려면 무엇을 사야 하는가.**
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★ `app/my-license.tsx:189` 는
 * 「실계좌 사용을 위해서는 **스타터 이상** 등급으로 업그레이드하세요」라고 화면에
 * 박아 두고 있었다. 그런데 바로 아래 「🏆 등급 비교」 표가 서버에서 읽어 오는 등급
 * 이름은 **골드·플래티넘·다이아**다(결제 등급). 「스타터」는 결제하면 발급되는
 * 라이선스 종류의 이름이라 요금표 어디에도 그 이름으로 팔리는 상품이 없다
 * (BACKLOG P00 ③ — 등급 어휘가 두 벌인 것). 고객은 사야 할 것의 이름을 듣지 못했다.
 *
 * ★등급 이름을 지어내지 않는다(§178)★ 이 함수는 **서버가 준 표에서 고르기만** 한다.
 * · 표를 못 읽었거나 서버가 「실전 매매」 칸을 아예 안 줬으면 → `unknown`.
 *   손으로 적어 둔 이름으로 되돌아가지 않는다(그것이 이번에 없앤 결함이다).
 * · 서버가 칸을 줬는데 되는 등급이 하나도 없으면 → `none`. 「업그레이드하세요」라고
 *   권하지 않는다 — 살 수 있는 것이 없는데 권하면 그것이 거짓말이다.
 * · 되는 등급이 있으면 → 그 등급의 **이름·발급 종류·금액을 서버가 준 그대로** 적는다.
 *   「이상」이라고 묶지 않는다(등급 사이의 포함 관계를 서버가 말한 적 없다).
 */
export type LiveUpgradeHint =
  | { kind: 'grades'; text: string }
  | { kind: 'none'; text: string }
  | { kind: 'unknown'; text: string };

/** `liveCell` 이 「실전 매매 가능」에 쓰는 그 문자열. 한 곳에서만 정한다. */
const LIVE_OK_CELL = '가능';

/**
 * 폰에서 등급 표의 머리글에 **실제로 그려지는 글자**. 화면이 손으로 적지 않게
 * 한 곳에서만 정한다 — 고객 문구가 이 이름을 가리킬 때 어긋나지 않게 하려는 것이다.
 * ★PC 는 같은 표를 「등급별로 무엇이 다른가」라 적는다★
 */
export const PLAN_COMPARE_SECTION_NAME = '🏆 등급 비교';

/**
 * ★표가 답을 못 주는 회에는 표를 가리키지 않는다(2026-09-23, 조각 ᵈʳᵛ-o¹ᵃ)★
 * 종전에는 「아래 「등급 비교」를 확인해 주세요」였다. 두 군데가 틀렸다 —
 * ⑴ **PC 에 그 이름의 자리가 없다.** 이 문장은 PC(`alpha-desktop/src/lib/planCompare.ts`)와
 *    **한 벌**인데, 적혀 있던 이름은 폰의 것(`PLAN_COMPARE_SECTION_NAME`)뿐이었다.
 *    PC 등급 표의 머리글은 「등급별로 무엇이 다른가」다(`ᵈʳᵛ-n` 과 같은 자리).
 * ⑵ **이 갈래는 표가 답을 못 주는 회다.** 여기 오는 것은 표를 못 읽었거나(`!view`)
 *    서버가 「실전 매매」 칸을 안 줘서 그 줄이 아예 없는(`!row`) 때뿐이다.
 * 그래서 표를 안 가리키고, **기기에 실재하는 문의 통로**를 적는다
 * (바로 아래 `LIVE_UPGRADE_NONE_TEXT` 와 같은 규약).
 */
export const LIVE_UPGRADE_UNKNOWN_TEXT =
  '실계좌를 쓸 수 있는 등급은 아직 확인하지 못했습니다 — 등급별로 실계좌 매매가 되는지를 '
  + '서버가 알려 주지 않았습니다. 설정 › 고객 지원으로 문의해 주세요.';

export const LIVE_UPGRADE_NONE_TEXT =
  '서버가 알려 준 등급 가운데 실계좌 매매가 되는 것이 없습니다 — 설정 › 고객 지원으로 문의해 주세요.';

export function liveUpgradeHint(view: PlanCompare | null | undefined): LiveUpgradeHint {
  const row = view?.rows.find((r) => r.key === 'live');
  if (!view || !row) return { kind: 'unknown', text: LIVE_UPGRADE_UNKNOWN_TEXT };

  const ok: string[] = [];
  row.cells.forEach((cell, i) => {
    if (cell !== LIVE_OK_CELL) return;
    const col = view.columns[i];
    if (!col) return;
    // ★괄호로 내부 이름을 덧붙이지 않는다★ 종전에는 「골드(스타터)」처럼 적었다.
    //   두 어휘가 달랐을 때의 다리였는데, 이제 파는 이름 하나로 통일했다.
    ok.push(`${col.label} ${col.priceText}`);
  });

  if (ok.length === 0) return { kind: 'none', text: LIVE_UPGRADE_NONE_TEXT };
  return { kind: 'grades', text: `실계좌 매매가 되는 등급 — ${ok.join(' · ')}` };
}

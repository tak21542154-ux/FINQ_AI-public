/**
 * 「수익현황 › 일별 상세」를 **그릴지 말지** 정한다 (2026-09-16).
 *
 * ── 왜 생겼나(실측 — 추측 0건) ─────────────────────────────────────────────
 * 갓 가입한 시험 계정으로 「계좌 › 수익현황」을 열었더니 —
 *
 *     전 기간 누적 실현손익
 *     아직 청산된 예약매매가 없습니다.        ← 앱이 «없다» 는 것을 안다
 *
 *     일별 상세
 *     2026-08-18   +0원   +0.00%
 *     2026-08-19   +0원   +0.00%
 *     …                                      ← 그런데 30줄을 그린다
 *
 * 한 화면이 「없습니다」와 「30일치 표」를 같이 말한다. 매매를 한 번도 안 한
 * 고객에게 30줄짜리 0 표는 **잰 것처럼 보이는 아무것도 아님**이다(§178).
 *
 * ★서버는 이미 답을 준다★ `GET /api/account/profit/lifetime` 이
 * `exit_count: 0` 을 명시한다(운영 실측). 반면 `GET /api/account/profit?days=30`
 * 은 거래가 없어도 **날짜 30칸을 0으로 채워** 돌려준다(운영 실측 — 30행 전부 0).
 * 표를 만드는 쪽은 「없다」를 모르고, 아는 쪽은 표를 안 만든다. 여기서 잇는다.
 *
 * ── 판정 규칙 ──────────────────────────────────────────────────────────────
 * ★「행이 전부 0이면 숨긴다」가 **아니다**★ 실제로 매매한 고객이 어느 창에서
 * 정확히 0원을 낼 수 있고, 그것은 **잰 값**이라 반드시 보여야 한다.
 * 숨기는 것은 **서버가 청산 0건이라고 «말했을» 때** 하나뿐이다.
 * 서버가 그 값을 안 줬거나 못 읽었으면 **종전 그대로 그린다** — 모른다고 해서
 * 고객의 기록을 가리지 않는다(§178 양쪽 방향).
 */

/** `GET /api/account/profit/lifetime` 중 이 판정이 쓰는 칸만. 전부 없을 수 있다. */
export interface LifetimeExitInfo {
  /** 청산 건수. 서버가 안 주면 `undefined`(=모름). */
  exit_count?: number | null;
}

/** 일별 상세 한 줄. */
export interface DailyProfitRow {
  date?: string;
  profit?: number;
  profit_rate?: number;
}

/**
 * 일별 상세 표를 그릴 것인가.
 *
 * - 행이 없으면 당연히 안 그린다.
 * - 서버가 `exit_count === 0`(청산 0건)이라고 **말했으면** 안 그린다.
 * - 그 밖에는 전부 그린다(모를 때 포함).
 */
export function shouldShowDailyDetail(
  lifetime: LifetimeExitInfo | null | undefined,
  rows: readonly DailyProfitRow[] | null | undefined,
): boolean {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const n = lifetime?.exit_count;
  // ★`0` 일 때만 숨긴다★ `undefined`·`null`·숫자가 아닌 값은 «모름» 이라 그린다.
  if (typeof n === 'number' && Number.isFinite(n) && n === 0) return false;
  return true;
}

/**
 * 표 대신 적는 한 줄.
 *
 * ★「데이터가 없습니다」라고 하지 않는다★ 고객이 아무것도 안 한 것이지 조회가
 * 실패한 것이 아니다. 무엇을 하면 채워지는지까지 말한다.
 */
export const DAILY_DETAIL_EMPTY_TEXT =
  '아직 청산된 매매가 없어 일별 기록이 없습니다. 예약 매매가 한 번 청산되면 그날부터 쌓입니다.';

/**
 * 그 자리에 적을 글.
 * 그릴 때는 빈 문자열 — 화면은 빈 문자열이면 아무것도 안 그린다.
 */
export function dailyDetailEmptyText(
  lifetime: LifetimeExitInfo | null | undefined,
  rows: readonly DailyProfitRow[] | null | undefined,
): string {
  if (shouldShowDailyDetail(lifetime, rows)) return '';
  // 행 자체가 없는 회는 종전처럼 아무 말도 하지 않는다(윗 카드가 이미 말한다).
  if (!Array.isArray(rows) || rows.length === 0) return '';
  return DAILY_DETAIL_EMPTY_TEXT;
}

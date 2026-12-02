// 실현손익 집계 범위 고지 (2026-08-28)
//
// `GET /api/account/profit` 이 내려주는 일별 실현손익은
// `profit_aggregator.compute_user_daily_profit` 이 **예약매매(ScheduledStrategy) 청산의
// `realized_pnl` 만** 모아 만든 값이다. 고객이 직접 넣은 주문의 손익은 여기에 없다.
//
// 데스크톱 수익현황 탭은 이 사실을 화면에서 밝힌다
// (`alpha-desktop/src/lib/realizedProfitSummary.ts` 의 `REALIZED_SCOPE_NOTE`).
// 폰은 **같은 엔드포인트의 같은 숫자**를 두 곳에서 보여주면서 그 말을 하지 않았다.
// 숫자가 같은데 한쪽만 범위를 밝히면 밝히지 않은 쪽이 거짓이 된다(§178) —
// 고객이 폰에서 본 '오늘 실현손익' 을 손으로 넣은 주문까지 더한 값으로 읽는다.
//
// ★문구는 데스크톱과 한 글자도 다르지 않다★ 앱과 프로그램을 오가는 고객이
// 두 화면을 다른 집계로 오해하지 않도록.

/** 이 집계가 무엇을 세는지 — 화면이 숫자와 함께 반드시 말해야 하는 범위. */
export const REALIZED_SCOPE_NOTE =
  '예약매매 청산분만 집계한 값입니다 — 직접 넣은 주문의 손익은 들어 있지 않습니다.';

/**
 * 다른 숫자와 나란히 놓인 자리(홈 '오늘의 요약' 카드처럼 타일 넷이 붙어 있는 곳)용.
 * 그 자리에서는 이 고지가 **어느 숫자**를 두고 하는 말인지 밝혀야 한다 —
 * 그러지 않으면 옆의 체결 건수·평가손익까지 예약매매만 센 값으로 읽힌다.
 */
export const REALIZED_SCOPE_NOTE_TODAY = `오늘 실현손익은 ${REALIZED_SCOPE_NOTE}`;

/** 실현손익 조회 상태. 화면의 로딩/에러/완료와 같은 갈래다. */
export type RealizedLoadState = 'loading' | 'error' | 'ready';

/**
 * 지금 이 화면에 고지를 붙여야 하는가.
 *
 * ★없는 숫자에 범위를 말하지 않는다★ 아직 못 불러왔거나(로딩) 못 받았거나(에러)
 * 그릴 숫자가 없으면 붙이지 않는다. 숫자가 없는데 "예약매매 청산분만 집계한 값" 이라고
 * 하면 고객은 **집계된 값이 있다**고 읽는다.
 *
 * ★0 원은 숫자다★ 오늘 청산이 없어 0 원인 것은 집계 결과이므로 고지가 붙는다 —
 * 손으로 넣은 주문으로 벌었는데 0 원이 뜨는 경우가 정확히 이 고지가 필요한 자리다.
 */
export function shouldShowRealizedScopeNote(
  state: RealizedLoadState,
  hasNumber: boolean,
): boolean {
  return state === 'ready' && hasNumber === true;
}

// ── 오늘 레코드를 못 찾았을 때 ────────────────────────────────────────────────
//
// ★실측(2026-08-28)으로 확인한 결함★ 홈 '오늘의 요약' 카드는 오늘(KST) 날짜의
// 레코드를 못 찾으면 **`+0원` 을 그렸다**(`DailySummaryCard.tsx` — "오늘 청산 집계가
// 없으면 실현손익 0"). 그런데 '못 찾았다' 와 '오늘 청산이 없어 0 원' 은 다른 말이다.
//
// 무엇이 사실인지 재고 적는다:
//  · 백엔드(`profit_aggregator.compute_user_daily_profit`)는 창의 **모든 날을 채운다**
//    (`for i in range(days-1, -1, -1)` — 청산이 없는 날도 `profit: 0` 으로 들어간다).
//    즉 서버가 말하는 '오늘' 은 언제나 배열에 있다.
//  · 그런데 **어느 날이 오늘인지는 기기가 정한다.** 폰은 `kstTodayIso()`(기기 시계),
//    서버는 `datetime.now(KST)`(서버 시계)로 각자 자른다. 둘이 어긋나면
//    (기기 날짜가 틀렸거나, 창을 다르게 자르는 구버전 백엔드가 떠 있으면)
//    `find` 는 아무것도 못 찾는다.
//  · 응답이 비었을 때도(`?? []`) 같은 자리로 떨어진다.
// 그 자리에서 `+0원` 을 그리면, 손으로 넣은 주문으로 벌었든 예약매매로 벌었든
// 고객은 **오늘 한 푼도 못 벌었다**고 읽는다(§178). 우리가 아는 것은 오늘 날짜를
// 집계에서 못 찾았다는 것뿐이다.
//
// 데스크톱은 이미 이 경우를 `today: null` + 사유로 낸다
// (`alpha-desktop/src/lib/realizedProfitSummary.ts` 의 `REALIZED_TODAY_MISSING_NOTE`).
// ★문구는 데스크톱과 한 글자도 다르지 않다.★

/**
 * 오늘 값을 못 찾았을 때 그 자리에 쓸 문구.
 *
 * ★'오늘 거래가 없었다' 고 단정하지 않는다★ 우리가 아는 것은 받은 창에 오늘 날짜가
 * 없다는 것뿐이다(서버 시각이 밀렸거나 창이 다르게 잘렸을 수 있다).
 */
export const REALIZED_TODAY_MISSING_NOTE = '오늘 날짜가 집계에 없습니다';

/**
 * 타일 넷이 붙어 있는 홈 카드용 — 어느 칸의 `—` 를 두고 하는 말인지 밝힌다.
 * (`REALIZED_SCOPE_NOTE_TODAY` 가 같은 이유로 같은 모양을 쓴다.)
 */
export const REALIZED_TODAY_MISSING_NOTE_CARD = `오늘 실현손익: ${REALIZED_TODAY_MISSING_NOTE}`;

/** 일별 실현손익 레코드에서 세는 데 필요한 것만. */
export interface RealizedDayRowLike {
  date: string;
  profit?: number;
  profit_rate?: number;
}

/**
 * 받은 일별 레코드에서 **오늘 것만** 집는다.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 오늘 레코드의 값, 못 찾았으면 `null`.
 *          ★0 으로 채우지 않는다★ 못 찾은 것과 '오늘 청산이 없어 0' 은 다른 말이다.
 *          (오늘 레코드가 실제로 `profit: 0` 이면 그건 집계 결과이므로 `0` 을 낸다.)
 */
export function todayRealizedProfit(
  rows: readonly RealizedDayRowLike[] | null | undefined,
  todayKey: string,
): { profit: number; rate: number } | null {
  if (!Array.isArray(rows)) return null;
  const rec = rows.find((r) => r && r.date === todayKey);
  if (!rec) return null;
  return { profit: rec.profit || 0, rate: rec.profit_rate || 0 };
}

/**
 * 지금 이 화면에 '오늘 날짜가 집계에 없습니다' 를 붙여야 하는가.
 *
 * 다 불러왔는데(`ready`) 그릴 숫자가 없을 때만이다. 로딩·에러는 각자의 자리가
 * 이미 있고, 거기에 이 말을 겹쳐 붙이면 원인을 잘못 짚게 한다.
 */
export function shouldShowTodayMissingNote(
  state: RealizedLoadState,
  hasNumber: boolean,
): boolean {
  return state === 'ready' && hasNumber === false;
}

// ── 못 찾았을 때, 집계가 어디까지였는지 ──────────────────────────────────────
//
// ★왜 한 줄 더 필요한가★ 위의 '오늘 날짜가 집계에 없습니다' 는 **사실이지만 거기서
// 끊긴다.** 고객이 그다음에 할 수 있는 일이 없다 — 서버가 이상한 건지, 아직 집계가
// 안 돈 건지, 폰 날짜가 틀린 건지 알 방법이 없어서 앱을 껐다 켜는 것 말고는 없다.
// 그런데 우리는 이미 답의 재료를 손에 들고 있다: **받은 창의 마지막 날짜.**
// "집계는 2026-08-27 까지입니다" 를 덧붙이면, 폰이 8월 29일이라고 믿고 있는 고객은
// 그 두 줄만 보고 자기 기기 날짜를 의심할 수 있다.
//
// ★원인을 말하지 않는다★ 창이 다르게 잘렸을 수도, 서버 집계가 늦었을 수도,
// 기기 날짜가 틀렸을 수도 있다. 우리는 그중 어느 것인지 모른다. 그러므로
// **받은 것만** 적는다 — 날짜 하나. 진단은 고객과 상담에 맡긴다.

/** ISO 일자 'YYYY-MM-DD' 인가. 형식이 아닌 값은 화면에 날짜라고 내지 않는다. */
function isIsoDay(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

/**
 * 받은 창이 **어느 날까지** 덮고 있는지.
 *
 * ★`rows[rows.length - 1]` 이 아니라 최댓값을 고른다★ 백엔드는 오래된 날부터
 * 채워 보내므로(`for i in range(days-1, -1, -1)`) 보통 둘이 같다. 하지만 순서를
 * 보장받은 적은 없고, 정렬이 다른 응답에서 마지막 원소를 집으면 **실제보다 이른
 * 날짜를 '집계 끝' 이라고 말하게 된다.** 최댓값은 어느 순서에서도 참이다.
 * (ISO 일자는 사전순 비교가 곧 날짜순 비교다.)
 *
 * @returns 덮고 있는 마지막 날짜. 받은 게 없거나 날짜 꼴이 하나도 없으면 `null`.
 */
export function realizedCoverageEndDate(
  rows: readonly RealizedDayRowLike[] | null | undefined,
  todayKey: string,
): string | null {
  if (!Array.isArray(rows)) return null;
  let latest: string | null = null;
  for (const r of rows) {
    if (!r || !isIsoDay(r.date)) continue;
    if (latest === null || r.date > latest) latest = r.date;
  }
  // ★스스로 모순되는 말을 하지 않는다★ 오늘이 창의 끝이라면 오늘 레코드가 있었다는
  // 뜻이고, 그러면 애초에 이 문구가 붙는 자리가 아니다. 그래도 방어로 막아 둔다 —
  // '오늘이 집계에 없다' 와 '집계는 오늘까지다' 를 나란히 내면 화면이 고장으로 읽힌다.
  if (latest === todayKey) return null;
  return latest;
}

/**
 * 홈 카드의 '오늘 실현손익' 사유 한 줄.
 *
 * @param coverageEnd `realizedCoverageEndDate()` 의 결과.
 * @returns 덮는 날짜를 알면 그것까지 붙인 문구, 모르면 **예전과 한 글자도 같은** 문구.
 *          ★모를 때 지어내지 않는다★ 창을 아예 못 받았으면(빈 배열) 덧붙일 사실이
 *          없으므로 아무 말도 더 하지 않는다.
 */
export function todayMissingNoteCardText(coverageEnd: string | null): string {
  if (!coverageEnd) return REALIZED_TODAY_MISSING_NOTE_CARD;
  return `${REALIZED_TODAY_MISSING_NOTE_CARD} — 집계는 ${coverageEnd} 까지입니다`;
}

// ── 집계 구간 한 줄 ──────────────────────────────────────────────────────────
//
// ★PC 는 밝히고 폰은 안 밝히던 자리★ 데스크톱 수익현황 탭은 '최근 N일 실현손익'
// 아래에 **어느 날부터 어느 날까지** 를 적는다(`realizedProfitSummary.ts` 의
// `coverageRangeText`, `PortfolioPanel.tsx:616`). 폰
// (`app/(tabs)/account.tsx:312`)은 같은 엔드포인트(`GET /api/account/profit`)의
// 같은 배열을 받아 `실현손익 (최근 {profit.d.length}일)` 이라고만 적었다.
//
// '최근 N일' 만으로는 두 가지를 알 수 없다:
//  · 증권사 명세와 맞춰 볼 수 없다 — 어느 날짜 범위의 합인지 화면에 없다.
//  · 서버 집계가 밀려 창이 통째로 과거여도(예: 끝이 사흘 전) 고객은 '오늘까지'
//    로 읽는다. 그러면 오늘·어제 손익이 빠진 값을 최신 성과로 판단한다(§178).
//
// ★문구·판정은 데스크톱과 한 글자도 다르지 않다★ 아래 세 조각은 데스크톱 사본이며
// `scripts/check_qty_text_parity.py` 가 갈라짐을 막는다.

/** 받은 창의 양 끝과, 날짜를 읽을 수 있었던 레코드 수. */
export interface RealizedCoverageRange {
  /** 창의 첫날(최솟값). */
  start: string;
  /** 창의 끝날(최댓값). */
  end: string;
  /** 날짜 꼴을 갖춘 레코드 수. `rows.length` 가 아니다 — 못 읽은 줄은 안 센다. */
  count: number;
}

/**
 * 받은 창이 덮는 구간.
 *
 * ★첫 원소·마지막 원소가 아니라 최솟값·최댓값이다★ `realizedCoverageEndDate` 와
 * 같은 이유다 — 정렬 순서를 보장받은 적이 없다. ISO 일자는 사전순=날짜순이라
 * 최솟값·최댓값은 어느 순서에서도 참이다.
 *
 * @returns 날짜 꼴 레코드가 하나도 없으면 `null`(그러면 화면은 아무 말도 안 한다).
 */
export function realizedCoverageRange(
  rows: readonly { date?: unknown }[] | null | undefined,
): RealizedCoverageRange | null {
  if (!Array.isArray(rows)) return null;
  let start: string | null = null;
  let end: string | null = null;
  let count = 0;
  for (const r of rows) {
    if (!r || !isIsoDay(r.date)) continue;
    count += 1;
    if (start === null || r.date < start) start = r.date;
    if (end === null || r.date > end) end = r.date;
  }
  if (start === null || end === null) return null;
  return { start, end, count };
}

/** 두 ISO 일자 사이의 달력 일수(양 끝 포함). 같은 날이면 1. */
function inclusiveDaySpan(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

/**
 * '최근 N일 실현손익' 칸 아래에 붙는 집계 구간 한 줄.
 *
 * @returns 구간을 모르면 **빈 문자열** — 그 자리는 예전과 한 글자도 같다(§178).
 *          하루짜리 창이면 날짜 하나만 적는다('2026-08-28 ~ 2026-08-28' 은 읽기 나쁘다).
 *          달력 일수와 받은 날 수가 다르면 **'중 N일치'** 를 붙여 연속이라고
 *          말하지 않는다.
 */
export function coverageRangeText(range: RealizedCoverageRange | null): string {
  if (!range) return '';
  if (range.start === range.end) return `집계 구간 ${range.start} (1일)`;
  const span = inclusiveDaySpan(range.start, range.end);
  const suffix = span > 0 && span !== range.count ? ` 중 ${range.count}일치` : '';
  return `집계 구간 ${range.start} ~ ${range.end}${suffix}`;
}

// ── 지금이 KST 로 며칠인가 ───────────────────────────────────────────────────
//
// ★UTC 날짜로 비교하면 안 된다★ 한국시간 00:00~09:00 사이엔 UTC 날짜가 아직 어제라,
// 백엔드가 주는 KST '오늘' 레코드를 못 찾고 어제 손익을 오늘로 보여준다.
// (`components/DailySummaryCard.tsx` 가 갖고 있던 같은 함수를 여기로 올렸다 —
//  아래 '이번달' 판정도 같은 날짜 기준을 써야 두 화면이 갈리지 않는다.)
export function kstTodayIso(): string {
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  return k.toISOString().slice(0, 10);
}

// ── 이번달(1일 ~ 집계 끝) 실현손익 ───────────────────────────────────────────
//
// ★왜 이제야 낼 수 있나★ `GET /api/account/profit` 의 창이 30 고정이던 동안은
// 31일인 달의 말일에 그 달 1일이 창 밖으로 밀려서, 그 달에만 하루가 빠진 값을
// '이번달' 이라 부르게 됐다. 백엔드에 `days` 가 열리면서(`93ad9403`) 화면이
// '1일 ~ 오늘' 길이를 요청할 수 있게 됐다(`daysToCoverMonth`).
//
// ★그래도 요청한 길이가 아니라 **받은 날짜**로 판정한다★ 이유가 둘 있다.
//  · 구버전 백엔드는 `days` 질의를 무시하고 30 일을 준다(고객 폰은 최신인데 서버가
//    구버전인 조합이 실제로 있다). 그때 1일이 빠진 채로 '이번달' 이라고 부르면
//    처음 문제로 되돌아간다.
//  · 서버 집계가 며칠 밀리면 창이 통째로 과거로 간다. 길이는 맞는데 1일을 못 덮는다.
// → 두 경우 다 **숫자를 내지 않고 어디까지 덮었는지 말한다.**
//
// ★아래 세 조각은 데스크톱 사본이다★ `alpha-desktop/src/lib/realizedProfitSummary.ts`
// 와 한 글자도 다르지 않으며 `scripts/check_qty_text_parity.py` 가 갈라짐을 막는다.
// 같은 계좌를 PC 와 폰으로 보는 고객이 **다른 이번달 손익**을 보면 안 된다.

/** `todayKey`('YYYY-MM-DD') 가 속한 달의 1일. 날짜 꼴이 아니면 `null`. */
export function monthStartKey(todayKey: string): string | null {
  if (!isIsoDay(todayKey)) return null;
  return `${todayKey.slice(0, 7)}-01`;
}

/**
 * 이번달 1일까지 덮으려면 창이 며칠이어야 하는가 — `api.getProfit(days)` 에 쓴다.
 *
 * 창은 '오늘 ~ (days-1)일 전' 이므로(백엔드 `compute_user_daily_profit`) 오늘이
 * 그 달 N일이면 **N일**이면 1일까지 닿는다. 종전 화면이 쓰던 30 일보다 짧아지면
 * 위 칸('최근 N일')이 좁아지므로 최소 30 은 지킨다.
 *
 * @returns 1~366(백엔드 상한). 날짜 꼴이 아니면 종전과 같은 `minDays`.
 */
export function daysToCoverMonth(todayKey: string, minDays = 30): number {
  if (!isIsoDay(todayKey)) return minDays;
  const dom = Number(todayKey.slice(8, 10));
  if (!Number.isFinite(dom) || dom < 1) return minDays;
  return Math.max(minDays, dom);
}

/** 이번달 실현손익 판정 결과. `amount` 가 `null` 이면 화면은 `note` 를 대신 그린다. */
export interface MonthToDateRealized {
  /** 이번달 1일 ~ 집계 끝 실현손익. 1일을 못 덮으면 `null`. */
  amount: number | null;
  /** `amount` 가 있을 때 그 아래 붙는 집계 구간 한 줄. 없으면 빈 문자열. */
  rangeText: string;
  /** `amount` 가 `null` 일 때의 사유 한 줄. 있으면 빈 문자열. */
  note: string;
}

/**
 * 받은 창에서 이번달(1일 ~ 창의 끝) 실현손익을 접는다.
 *
 * ★합계를 0 으로 채우지 않는다★ 창이 그 달 1일을 못 덮었거나 창이 통째로 지난달에서
 * 끝났으면 `amount` 는 `null` 이고, **무엇까지 덮었는지**를 사유로 낸다.
 */
export function monthToDateRealized(
  rows: readonly { date?: unknown; profit?: unknown }[] | null | undefined,
  todayKey: string,
): MonthToDateRealized {
  const monthStart = monthStartKey(todayKey);
  const range = realizedCoverageRange(rows as readonly { date?: unknown }[] | null);
  // 날짜를 하나도 못 읽었으면 덧붙일 사실이 없다 — 아무 말도 하지 않는다(§178).
  if (!monthStart || !range) return { amount: null, rangeText: '', note: '' };
  if (range.end < monthStart) {
    return {
      amount: null, rangeText: '',
      note: `이번달 집계가 아직 없습니다 — 집계는 ${range.end} 까지입니다`,
    };
  }
  if (range.start > monthStart) {
    return {
      amount: null, rangeText: '',
      note: `이번달 1일까지 덮지 못했습니다 — 집계는 ${range.start} 부터입니다`,
    };
  }
  let amount = 0;
  for (const r of rows as readonly { date?: unknown; profit?: unknown }[]) {
    if (!r || !isIsoDay(r.date) || r.date < monthStart) continue;
    amount += typeof r.profit === 'number' && Number.isFinite(r.profit) ? r.profit : 0;
  }
  const rangeText = monthStart === range.end
    ? `집계 구간 ${monthStart} (1일)`
    : `집계 구간 ${monthStart} ~ ${range.end}`;
  return { amount, rangeText, note: '' };
}

// ── 홈 카드의 '누적 실현손익' 한 줄 ──────────────────────────────────────────
//
// ★왜 접두어가 따로 필요한가★ `lifetimeRealizedCard.ts` 의 `note` 는 **카드 한 장만
// 놓인 자리**(수익현황 탭)용이라 그 문장이 어느 숫자를 두고 하는 말인지 적지 않는다.
// 홈 '오늘의 요약' 카드는 타일이 넷~다섯 붙어 있는 자리라, 그 문장을 그대로 내려놓으면
// 바로 옆의 오늘 체결·평가손익까지 예약매매 청산분만 센 값으로 읽힌다.
// `REALIZED_SCOPE_NOTE_TODAY` 가 정확히 같은 이유로 같은 모양을 쓴다.
//
// ★없는 값에는 아무 말도 하지 않는다★ `absent`(구버전 백엔드 404·조회 실패)는
// 타일 자체가 안 그려지는 갈래다. 거기에 범위 고지를 붙이면 고객은 **집계된 값이
// 있다**고 읽는다(§178).

/**
 * 홈 카드에 붙일 누적 실현손익 사유/범위 한 줄.
 *
 * @param state `lifetimeCardView()` 가 낸 갈래.
 * @param note  같은 함수가 낸 문장(구간 · 날짜 없는 건수 · 집계 범위 고지).
 * @returns 붙일 문구. 붙일 게 없으면 빈 문자열이라 줄이 안 그려진다.
 *          ★`empty` 와 `ready` 는 조사가 다르다★ 빈 상태 문장은 그 자체로 완결된
 *          문장('아직 청산된 예약매매가 없습니다.')이라 '~은' 을 붙이면 말이 깨진다.
 */
export function lifetimeNoteCardText(
  state: 'absent' | 'empty' | 'ready' | 'failed',
  note: string | null | undefined,
): string {
  const t = typeof note === 'string' ? note.trim() : '';
  // ★`failed` 에는 범위 고지를 안 붙인다(§178)★ 그 문장은 「불러오지 못했다」라
  // 이미 완결돼 있고, 「누적 실현손익은 …」을 앞에 붙이면 **집계된 값이 있다**고
  // 읽힌다. `absent` 를 빼는 것과 같은 까닭이다.
  if (state === 'absent' || state === 'failed' || t === '') return '';
  return state === 'empty' ? `누적 실현손익 — ${t}` : `누적 실현손익은 ${t}`;
}

// ── 오늘 실현손익에 섞인 «연습으로 낸 돈» ────────────────────────────────────
//
// ★근거(2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹)★ 예약매매는 모의투자 브로커에서도 그대로
// 돈다. 그런데 `profit_aggregator.compute_user_daily_profit` 은 계좌를 한 번도 안 봐서,
// 연습으로 낸 손익이 실계좌 손익과 **한 수로 더해져** 이 카드의 「오늘 실현손익」 에
// 찍혔다 — 모의투자로 +50만원을 본 고객은 그 돈을 찾을 수 없다(§178).
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다(빼면 그 청산이 화면에서
// 통째로 사라진다). 전 기간 카드(`lifetimeRealizedCard.lifetimePaperNote`)와 장 마감
// 알림(`closing_pnl`)이 같은 이유로 같은 길을 골랐다 — 문구도 그 두 벌과 한 어휘다.
//
// ★연습분이 0건이면 한 글자도 안 낸다★ 실계좌만 굴린 고객(대다수)의 카드는 종전과
// 한 글자도 다르지 않다. 백엔드가 **가르지 못한** 경우(`null`)도, 필드 자체가 없는
// 구버전 백엔드(`undefined`)도 같다 — 0건이라고 말하지 않는다.
export const TODAY_PAPER_NOTE_HEAD = '오늘 실현손익 중 모의투자 청산';

/** `paper_profit`·`paper_exit_count` 를 실은 일별 레코드. 구버전 백엔드는 둘 다 없다. */
export interface RealizedDayPaperLike {
  date: string;
  paper_profit?: number | null;
  paper_exit_count?: number | null;
}

/**
 * 「오늘 실현손익 중 모의투자 청산 2건 · +500,000원 포함」 한 줄.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 붙일 문구. 연습분이 없거나·못 갈랐거나·오늘 레코드를 못 찾았으면 빈 문자열.
 */
export function todayPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows)) return '';
  const rec = rows.find((r) => r && r.date === todayKey);
  if (!rec) return '';
  const n = rec.paper_exit_count;
  // `null`(가르지 못함)·`undefined`(구버전 백엔드)·`0`(연습분 없음) 모두 말할 것이 없다.
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '';
  const amount = rec.paper_profit;
  const money =
    typeof amount === 'number' && Number.isFinite(amount)
      ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
      : '';
  return `${TODAY_PAPER_NOTE_HEAD} ${n.toLocaleString()}건${money} 포함`;
}

// ── 「오늘 실현손익」 이 ⟪확정된 수인가⟫ ─────────────────────────────────────
//
// ★근거(2026-10-08 · 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ)★ 실전 엔진은 매도 주문이 **접수(ack)만
// 된** 회에도 행을 청산으로 닫고 `exit_filled_at` 을 찍으며 `realized_pnl` 을
// ⟪그 시점 현재가⟫ 로 계산해 넣는다(`scheduled_strategy_engine` ·
// `exit_fill_confirmed = false`) — 그래서 그 행은 이 카드의 창에 **그대로 들어온다**.
// 뒤에 재폴링·대사가 **진짜 체결가로 되쓰면** 그 수가 말없이 바뀐다(§178).
// 같은 사실을 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿·PC 전 기간
// 카드가 이미 적는데 이 카드만 0글자였다 — ★같은 앱 안에서 앞뒤가 다르다★.
//
// ★숫자는 한 원도 바꾸지 않는다★ 확정 전 손익을 빼 버리는 것도 거짓이다 —
// 위 `todayPaperNote` 와 **같은 규약**으로 갈라 적기만 한다.
//
// ★문장은 ⟪서버가 지은 것⟫ 을 그대로 쓴다★ 아래 함수는 `unconfirmed_notice`
// **한 칸만** 본다. 건수를 보고 화면이 글자를 지으면 위 다섯 자리와 또 갈린다.
//
// ★PC 와 한 글자도 같아야 한다★ 사본은 `alpha-desktop/src/lib/realizedProfitSummary.ts`
// 의 `todayUnconfirmedNote` 다 — 갈라지면 같은 계좌를 PC 와 폰이 다르게 말한다.

/** `unconfirmed_notice` 를 실은 일별 레코드. 구버전 백엔드는 그 칸이 없다. */
export interface RealizedDayUnconfirmedLike {
  date: string;
  unconfirmed_notice?: string | null;
}

/**
 * 「⚠ 청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수
 * 있습니다.」 한 줄.
 *
 * ★글머리 `⚠ ` 는 「통합 포트폴리오」·봇 셋·PC 전 기간 카드와 같다★ 새 어휘 0단어.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 서버가 지은 문장. 0건·구버전 백엔드·오늘 레코드를 못 찾았으면 빈 문자열.
 */
export function todayUnconfirmedNote(
  rows: readonly RealizedDayUnconfirmedLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows)) return '';
  const rec = rows.find((r) => r && r.date === todayKey);
  if (!rec) return '';
  // 꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다 — 모르면 침묵한다(§178).
  const note = typeof rec.unconfirmed_notice === 'string' ? rec.unconfirmed_notice.trim() : '';
  if (!note) return '';
  return `⚠ ${note}`;
}

// ── 「최근 N일 실현손익」 에 섞인 «연습으로 낸 돈» ────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ)★ 앞 회차들이 밝힌 것은 **오늘 한 칸**
// (`todayPaperNote`)과 **전 기간 카드**(`lifetimeRealizedCard.lifetimePaperNote`)
// 뿐이다. 그 사이에 있는 「실현손익 (최근 N일)」 은 창 전체의 합계인데, 그 합계에도
// 같은 연습분이 날마다 섞여 들어간다 — 백엔드는 날마다 `paper_profit` 을 실어
// 보내지만 **창 합계용 필드는 따로 없어서**(`compute_user_daily_profit`) 두 화면
// 다 날짜별 값을 더할 생각을 안 했다. 그래서 오늘 연습분은 밝히고 어제 연습분은
// 밝히지 않는, 같은 화면 안에서 앞뒤가 다른 상태였다(§178).
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다 — 위 두 벌과 같은
// 길이고 문구도 한 어휘다('… 실현손익 중 모의투자 청산 N건 · ±X원 포함').
//
// ★PC 와 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 이 아래 두
// 선언을 PC 사본(`alpha-desktop/src/lib/realizedProfitSummary.ts`)과 대조한다.
export const WINDOW_PAPER_NOTE_HEAD = '실현손익 중 모의투자 청산';

/**
 * 「최근 30일 실현손익 중 모의투자 청산 12건 · +500,000원 포함」 한 줄.
 *
 * ★한 날이라도 «가르지 못했다» 면 아무 말도 안 한다★ 아는 날만 더해 적으면 실제보다
 * 적은 수를 «창 전체» 라고 부르게 된다(§178). 구버전 백엔드는 모든 날이 그 경우다.
 *
 * @param rows `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @returns 붙일 문구. 연습분이 0건이거나·못 갈랐거나·창이 비었으면 빈 문자열.
 *          ★N 은 `rows.length` 다★ 바로 위 타일이 그 수로 '최근 N일' 을 적으므로
 *          다른 수를 쓰면 한 칸과 그 아래 줄이 서로 다른 창을 말하게 된다.
 */
export function windowPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  let count = 0;
  let amount = 0;
  let amountKnown = true;
  for (const r of rows) {
    const n = r ? r.paper_exit_count : undefined;
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    count += n;
    const p = r.paper_profit;
    if (typeof p === 'number' && Number.isFinite(p)) amount += p;
    else if (n > 0) amountKnown = false;
  }
  if (count <= 0) return '';
  const money = amountKnown
    ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
    : '';
  return `최근 ${rows.length.toLocaleString()}일 ${WINDOW_PAPER_NOTE_HEAD} ${count.toLocaleString()}건${money} 포함`;
}

// ── 「이번달 실현손익」 에 섞인 «연습으로 낸 돈» ──────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ²)★ 앞 회차까지 갈라 밝힌 칸은 **오늘**
// (`todayPaperNote`)·**최근 N일**(`windowPaperNote`)·**전 기간 카드**
// (`lifetimeRealizedCard.lifetimePaperNote`) 셋이다. 그 사이에 낀 「이번달
// 실현손익」 만 `r.profit` 을 그대로 더해(`monthToDateRealized`) 연습분을 섞은
// 채였다 — 한 화면 안에서 위아래 칸은 갈라 말하는데 가운데 칸만 안 밝히는,
// 앞뒤가 다른 상태다(§178).
//
// ★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙인다★ 그 칸은 사유를 내는 갈래가
// 셋이다(1일 못 덮음 · 창이 통째로 지난달 · 날짜 못 읽음). 거기엔 «그중 얼마» 를
// 말할 숫자 자체가 없으므로 판정을 `monthToDateRealized` 한 곳에 맡긴다 — 타일이
// 수를 내면 붙고, 사유를 내면 안 붙는다. 두 판정이 갈라질 자리가 없다.
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다 — 위 세 벌과 같은
// 길이고 문구도 한 어휘다('… 실현손익 중 모의투자 청산 N건 · ±X원 포함').
//
// ★PC 와 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 이 아래 두
// 선언을 PC 사본(`alpha-desktop/src/lib/realizedProfitSummary.ts`)과 대조한다.
export const MONTH_PAPER_NOTE_HEAD = '이번달 실현손익 중 모의투자 청산';

/**
 * 「이번달 실현손익 중 모의투자 청산 3건 · +500,000원 포함」 한 줄.
 *
 * ★그 달 안의 한 날이라도 «가르지 못했다» 면 아무 말도 안 한다★ 아는 날만 더해
 * 적으면 실제보다 적은 수를 «이번달 전부» 라고 부르게 된다(§178). 구버전 백엔드는
 * 모든 날이 그 경우라 화면이 예전과 한 글자도 같다.
 *
 * ★세는 날은 타일이 더한 날과 같다★ 그 달 1일부터 창의 끝까지 — `monthToDateRealized`
 * 의 합산 조건과 같은 줄이라, 한 칸과 그 아래 줄이 다른 구간을 말할 수 없다.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 붙일 문구. 타일이 숫자를 못 냈거나·연습분이 0건이거나·못 갈랐으면 빈 문자열.
 */
export function monthPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  // 타일이 사유를 내는 갈래면 붙일 숫자가 없다 — 판정을 여기서 다시 하지 않는다.
  if (monthToDateRealized(rows, todayKey).amount === null) return '';
  const monthStart = monthStartKey(todayKey);
  if (!monthStart) return '';
  let count = 0;
  let amount = 0;
  let amountKnown = true;
  for (const r of rows) {
    if (!r || !isIsoDay(r.date) || r.date < monthStart) continue;
    const n = r.paper_exit_count;
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    count += n;
    const p = r.paper_profit;
    if (typeof p === 'number' && Number.isFinite(p)) amount += p;
    else if (n > 0) amountKnown = false;
  }
  if (count <= 0) return '';
  const money = amountKnown
    ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
    : '';
  return `${MONTH_PAPER_NOTE_HEAD} ${count.toLocaleString()}건${money} 포함`;
}

// ── 「최근 N일」·「이번달」 합계가 ⟪확정된 수인가⟫ ────────────────────────────
//
// ★근거(2026-10-08 · 조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ)★ 바로 앞 회차(`dbda0ff2a`)가 이 상자의
// **오늘 한 칸**에 ⚠ 를 세웠다. 그런데 같은 상자의 「최근 N일」·「이번달」 두 칸은
// **같은 창의 같은 행들을 더한 수**인데 0글자였다 — 오늘 섞인 확정 전 청산은 밝히고
// 어제 섞인 것은 안 밝히는, 한 상자 안에서 앞뒤가 다른 상태다(§178).
//
// ★문장은 ⟪서버가 지은 것⟫ 을 그대로 쓴다 — 이 파일의 시험이 그것을 못질한다★
//   「화면이 문장을 짓지 않는다」 는 바로 위 `todayUnconfirmedNote` 가 고른 규약이고
//   `realizedProfitSummary.test.ts` 가 **주석을 걷어낸 코드에 그 문구가 0건** 임을
//   시험한다. 그래서 이 두 줄도 글자를 짓지 않는다 — 백엔드
//   (`profit_aggregator.compute_user_daily_profit`)가 창 합계·이번달 건수를 **제가
//   더해** `window_unconfirmed_notice`·`month_unconfirmed_notice` 로 지어 보낸다.
//   짓는 한 벌은 오늘 칸과 **같은 함수**(`portfolio_pnl_text.today_pnl_unconfirmed_note`)
//   라 위아래 두 줄이 같은 사실을 다른 꼴로 적을 자리가 없다(★새 어휘 0단어★).
// ★왜 ⟪레코드마다⟫ 같은 값이 실리는가★ 이 응답은 `List[ProfitRecord]` **평면
//   배열**이라 ⟪창 수준의 문장⟫ 을 실을 봉투가 없고, 봉투로 감싸면 **지금 고객
//   손에 깔려 있는** 폰(1.0.6 APK)·PC이 수익현황을 통째로 못 읽는다 — 그건
//   고치는 것이 아니라 깨는 것이다. 그래서 창 수준의 문장을 **창의 모든 레코드에
//   같은 값으로** 싣는다(자리와 무관하게 읽을 수 있다 · 아래 함수는 먼저 만나는
//   한 칸을 쓴다).
//
// ★PC 와 폰이 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 아래
// 판정 둘을 PC 사본(`alpha-desktop/src/lib/realizedProfitSummary.ts`)과 대조한다.

/** 창 수준의 고지를 실은 일별 레코드. 구버전 백엔드는 두 칸이 다 없다. */
export interface RealizedWindowUnconfirmedLike {
  date: string;
  window_unconfirmed_notice?: string | null;
  month_unconfirmed_notice?: string | null;
}

/**
 * 창(최근 N일) 합계에 섞인 ⟪확정 전 청산⟫ 을 밝히는 한 줄 — **서버가 지은 문장**.
 *
 * ★글머리 `⚠ ` 는 오늘 칸·전 기간 카드·PC·봇과 같다★ 새 어휘 0단어.
 *
 * @param rows `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @returns 0건·구버전 백엔드(칸 없음)·창이 비었으면 **빈 문자열**(§178).
 */
export function windowUnconfirmedNote(
  rows: readonly RealizedWindowUnconfirmedLike[] | null | undefined,
): string {
  if (!Array.isArray(rows)) return '';
  for (const r of rows) {
    const raw = r ? r.window_unconfirmed_notice : undefined;
    const note = typeof raw === 'string' ? raw.trim() : '';
    if (note) return `⚠ ${note}`;
  }
  return '';
}

/**
 * 이번달(그 달 1일 ~ 창의 끝) 합계에 섞인 ⟪확정 전 청산⟫ 한 줄 — **서버가 지은 문장**.
 *
 * ★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙인다★ 판정을 `monthToDateRealized`
 * 한 곳에 맡긴다 — `monthPaperNote` 와 같은 줄이라 두 판정이 갈라질 자리가 없다.
 *
 * @param rows     `GET /api/account/profit` 의 배열.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 */
export function monthUnconfirmedNote(
  rows: readonly RealizedWindowUnconfirmedLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  if (monthToDateRealized(rows, todayKey).amount === null) return '';
  for (const r of rows) {
    const raw = r ? r.month_unconfirmed_notice : undefined;
    const note = typeof raw === 'string' ? raw.trim() : '';
    if (note) return `⚠ ${note}`;
  }
  return '';
}


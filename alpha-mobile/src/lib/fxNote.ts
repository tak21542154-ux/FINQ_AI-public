// 해외 실현손익 환산 고지 (2026-08-27)
//
// `GET /api/account/profit` 의 일별 레코드는 미국주식·선물처럼 달러로 쌓인
// 실현손익을 백엔드가 원화로 환산해 내려준다. 환산이 **실제로 일어난 날에만**
// `fx_usd_krw` 가 채워진다(`profit_aggregator.compute_user_daily_profit`).
//
// §178: 없는 환산을 밝히지 않는다. 한 건도 없으면 null 을 돌려주고 화면은
// 아무 문구도 붙이지 않는다. 반대로 환산이 있었다면 고객이 원화 숫자를
// 검산할 수 있도록 적용 환율을 드러낸다.
//
// 데스크톱 `ProfitTrendChart` 와 같은 규칙이다 — 두 화면이 같은 날 같은 문구를
// 내야 고객이 앱과 프로그램을 오가며 헷갈리지 않는다.

export interface FxAwareRecord {
  fx_usd_krw?: number | null;
  /**
   * 그 환율이 «시세» 였는지 — `'fallback'` 만 시세가 아니다(백엔드 `ProfitRecord.fx_source`).
   * 구버전 백엔드는 안 싣는다. 그때는 `undefined` 라 종전 그대로 환율을 낸다.
   */
  fx_source?: string | null;
}

export interface FxNote {
  /** 환산이 일어난 날 중 가장 최근 적용 환율 (1 USD = ? 원) */
  rate: number;
  /** 환산이 일어난 날 수 */
  days: number;
  /**
   * `rate` 를 낸 **바로 그 날**의 환율 출처. 다른 날의 것을 섞으면
   * 「상수인데 출처는 live」 짝이 난다 — 그래서 `rate` 와 함께 덮어쓴다.
   */
  source?: string | null;
}

/**
 * 환산이 일어난 레코드만 골라 {가장 최근 환율, 환산 일수} 를 돌려준다.
 * 한 건도 없으면 null — 호출부는 문구를 붙이지 않는다.
 * 레코드는 백엔드가 날짜 오름차순으로 준다(뒤쪽이 최근).
 */
export function pickFxNote(rows: FxAwareRecord[] | null | undefined): FxNote | null {
  if (!rows || rows.length === 0) return null;
  let rate: number | null = null;
  let source: string | null | undefined;
  let days = 0;
  for (const r of rows) {
    const v = r?.fx_usd_krw;
    // 0·음수·NaN 은 환율이 아니다 — 환산이 없었던 것으로 본다.
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      rate = v;
      // ★`rate` 와 같은 줄에서 덮는다★ 출처만 따로 훑으면 환산이 없던 날(환율 null)의
      // 출처가 남아 「이 환율의 출처」가 아닌 것을 말하게 된다.
      source = r?.fx_source;
      days += 1;
    }
  }
  return rate === null ? null : { rate, days, source };
}

/** '1,350' — 소수점은 필요한 만큼만(최대 2자리). */
export function formatFxRate(rate: number): string {
  return rate.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// ── 아래 두 조각은 «환산을 말하는 모든 자리» 가 함께 쓴다 (2026-09-03) ──────────
//
// ★왜 떼어냈나★ 이 파일은 창(최근 N일) 고지 두 개를 만들면서 머리말과 환율 표기를
// 각자 문자열 안에 갖고 있었다. 전 기간 누적 카드(`lifetimeRealizedCard.ts`)가
// 세 번째 자리로 들어오는데, 거기서 또 `1 USD=…원` 을 만들면 폰 안에만 사본이
// 셋이 된다 — 자릿수가 갈리면(한쪽만 `1392.5`, 다른 쪽 `1,392.5`) 같은 화면의
// 두 줄이 다른 환율을 말한다.
//
// ★데스크톱과 한 글자도 다르지 않다★ 둘 다 `alpha-desktop/src/lib/realizedProfitSummary.ts`
// 의 사본이며 `scripts/check_qty_text_parity.py` 가 갈라짐을 막는다.

/** 위 문장의 머리 — 전 기간 카드도 같은 말로 시작한다(두 화면이 다른 말을 하지 않게). */
export const FX_CONVERTED_NOTE_HEAD = '해외 실현손익';

/**
 * 적용 환율 한 조각 — `1 USD=1,392.5원`.
 *
 * ★창 고지와 전 기간 카드가 같은 표기를 쓰게 하는 자리다★ 환율 표기를 두 곳에서
 * 각자 만들면 자릿수가 갈린다(한쪽만 `1392.5`, 다른 쪽은 `1,392.5`).
 *
 * ★`0`·`null` 은 환산이 아니라 **값이 빈 것**이다★ 그것으로 곱셈을 안내하면 거짓이라
 * 빈 문자열을 준다 — 호출부는 줄 자체를 안 그린다(§178).
 */
export function fxRateText(rate: number | null | undefined): string {
  if (!rate || !Number.isFinite(rate)) return '';
  return `1 USD=${rate.toLocaleString(undefined, { maximumFractionDigits: 2 })}원`;
}

// ── 그 환율이 «시세» 였는지 (2026-09-04 조각 ㋿¹⁰⁵) ──────────────────────────
//
// ★왜 여기 있나★ 전 기간 카드(`lifetimeRealizedCard.ts`)가 ㋿¹⁰⁴ 에서 먼저 갖고 있던
// 어휘다. PC 쪽에서 **창 고지**(`realizedProfitSummary.fxConversionNoteText`)도 같은
// 사건을 말하게 되면서 리터럴이 하위 모듈로 내려갔고, 이 파일은 그 사본이라 같이 내린다.
// (`scripts/check_qty_text_parity.py` 가 두 사본의 갈라짐을 막는다.)
//
// ★2026-09-04(㋿¹⁰⁶) — 폰 창 고지도 이 판정을 쓴다★ ㋿¹⁰⁵ 가 백엔드
// `GET /api/account/profit` 일별 레코드에 `fx_source` 를 실으면서 「폰만 고칠 수 없다」던
// 전제가 없어졌다. `pickFxNote` 가 그 출처를 함께 들고 나오고 `fxNoteText`·
// `fxNoteTextToday` 가 여기서 갈린다.
//
// ★2026-09-04(㋿¹⁰⁷) — `app/(tabs)/scheduled.tsx` 의 예약매매 성과 타일도 갈린다★
// ㋿¹⁰⁶ 시점에는 그 재료(`ScheduledPerformance`)에 `fx_source` 가 아예 없어 판정할
// 근거가 없었다. 이 조각이 백엔드
// (`scheduled_strategy.my_scheduled_performance`)에서 `get_usd_krw_with_source()`
// 한 번의 호출로 환율과 출처를 같이 싣게 하면서 그 전제가 없어졌다 — 화면·`pickFxNote`
// 는 **0줄**이고 재료가 갖춰지는 것만으로 갈린다.
export const FX_UNKNOWN_NOTE =
  '환율 시세를 받지 못해 적용 환율을 밝힐 수 없습니다 — 원화 금액은 정확하지 않을 수 있습니다';

/**
 * 백엔드가 싣는 환율 출처. `'fallback'` 만 «시세 아님» 이다.
 *
 * ★구버전 백엔드는 이 값을 안 준다 — 그때는 종전 그대로 환율을 낸다★ 판정할 근거가
 * 없는데 이미 보여 주던 것을 지우면, 그것도 없는 근거로 말하는 것이다.
 */
export function fxIsQuoted(source: string | null | undefined): boolean {
  return source !== 'fallback';
}

/**
 * 문장 꼬리 한 조각 — 시세면 환율, 시세가 아니면 사유.
 *
 * ★환산 사실·일수·금액은 지우지 않는다★ 청산은 실제로 있었고 원화도 실데이터다.
 * 사라져야 할 것은 **상수를 시세라고 부르는 조각**뿐이다(PC `fxConversionNoteText`
 * 와 같은 판단).
 */
function fxAppliedText(note: FxNote): string {
  return fxIsQuoted(note.source) ? fxRateText(note.rate) : FX_UNKNOWN_NOTE;
}

/** 목록 화면용 — "해외 실현손익 3일치를 원화로 환산했습니다 · 1 USD=1,350원" */
export function fxNoteText(note: FxNote): string {
  return `${FX_CONVERTED_NOTE_HEAD} ${note.days}일치를 원화로 환산했습니다 · ${fxAppliedText(note)}`;
}

/** 요약 타일용(하루치) — "해외 실현손익 원화 환산 포함 · 1 USD=1,350원" */
export function fxNoteTextToday(note: FxNote): string {
  return `${FX_CONVERTED_NOTE_HEAD} 원화 환산 포함 · ${fxAppliedText(note)}`;
}

// 폰 전략마켓 상세 — 백테스트 결과를 **앞 구간 / 뒤 구간**으로 갈라 같은 잣대로 다시 재는 한 벌.
//
// ★PC 와 같은 사실, 같은 문구다★ 원본은 `alpha-desktop/src/lib/backtestHoldout.ts`
// (`BacktestPreviewModal`). 폰의 [📊 과거 성과 미리보기](`app/marketplace-detail.tsx`)
// 는 PC 와 **같은 `/api/backtest/simulate` 응답**을 받는다 — `period.start`·`period.end`
// 와 거래마다의 `entry_date`·`pnl_pct` 가 이미 다 실려 온다(`src/api/client.ts` 의
// `BacktestSimResult`). 그래서 **백엔드 0줄 · 새 요청 0건**이고, 다시 돌리지도 않는다.
// (뒤 구간만 엔진에 따로 넣으면 지표 워밍업 봉이 사라져 **다른 이유로** 숫자가 달라진다.)
//
// ★왜 필요한가★ 위 요약 다섯 칸은 전 구간을 뭉친 숫자 하나다. 고객이 기준값을 만지다
// 보면 **과거에만 맞는 규칙**이 나오는데 화면은 그것을 '좋은 전략' 으로 보여 준다 —
// 잘 나온 결과일수록 의심할 근거가 화면에 없다. PC 만 고치면 같은 고객이 폰과 PC 에서
// 다른 말을 듣는다. 잣대·문구가 갈라지지 않게 `scripts/check_qty_text_parity.py` 가
// 두 사본을 대조한다(고칠 때는 두 파일을 같이 고쳐라).
//
// ★비중이나 매매를 권하지 않는다★ 두 구간의 **측정값과 그 차이**를 말하는 데까지다
// (CLAUDE.md 절대 원칙 — 투자자문·일임 표현 금지).
//
// ★이 폴더는 import 0개다★ (`vitest.config.mts` 가 `src/lib/**` 만 노드 환경에서 돌린다.)
// `BacktestSimResult` 를 끌어오지 않고 **읽는 데 필요한 모양만** 아래에 적는다 —
// `backtestPreviewStats.ts` 가 이미 같은 방식이다.

/**
 * 가르는 데 필요한 것은 이 둘뿐이다 — **진입 시점**과 **손익률**.
 * `BacktestSimTrade` 가 이 모양을 만족한다.
 */
export interface HoldoutTradeLike {
  entry_date?: string | null;
  pnl_pct?: number;
}

/** 갈라 재는 데 필요한 것만 — 구버전 백엔드가 `period` 를 빼도 읽힌다. */
export interface HoldoutResultLike {
  status?: string;
  period?: { start?: string | null; end?: string | null } | null;
  trades?: HoldoutTradeLike[] | null;
  /** 백엔드가 자산곡선에서 잰 앞/뒤 MDD·샤프(`engine.holdout_curve_stats`). 없으면 침묵. */
  holdout_curve?: HoldoutCurveLike | null;
}

/** 앞 구간이 차지하는 몫. 뒤 구간은 나머지다. */
export const HOLDOUT_FRONT_RATIO = 0.7;

/** 이 수보다 적은 거래로 낸 승률은 **차이를 말하지 않는다** — 표본이 작다. */
export const HOLDOUT_MIN_TRADES = 5;

/** 승률이 이만큼(%p) 넘게 갈릴 때만 '갈린다' 고 말한다. */
export const HOLDOUT_GAP_PP = 10;

/**
 * 최대낙폭이 이만큼(%p) 넘게 갈릴 때만 '갈린다' 고 말한다.
 * 승률 문턱과 **따로 둔다** — 같은 10 이어도 재는 것이 다르다(한쪽은 맞힌 비율,
 * 한쪽은 고점에서 떨어진 깊이다). 한 칸을 고치다 다른 칸이 조용히 따라 움직이면
 * 두 문장 중 어느 잣대가 바뀐 것인지 고객도 우리도 못 가린다.
 */
export const HOLDOUT_MDD_GAP_PP = 10;

export interface HoldoutSegment {
  label: string
  /** 그 구간에 **진입한** 거래 수. */
  tradeCount: number
  /** 거래가 0건이면 null — 0% 라고 말하지 않는다(§178). */
  winRatePct: number | null
  avgReturnPct: number | null
  /**
   * 그 구간에 **진입한** 거래만 차례로 이어 붙였을 때의 누적 수익률(%).
   * 승률·평균과 달리 **크게 잃은 한 건이 그대로 남는다** — 승률이 높아도 여기서
   * 마이너스면 그 구간에서는 돈을 잃은 것이다. 거래가 0건이면 null.
   */
  cumReturnPct: number | null
  /**
   * 그 구간의 **최대낙폭(%, 양수)**. ★이 두 칸만은 프론트가 재지 않는다★ MDD·샤프는
   * **봉 단위 자산곡선**에서 나오는데(peak 대비 낙폭 · 봉간 수익률의 분산) 그 곡선은
   * 응답에 실리지 않는다 — 백엔드가 같은 자리에서 잘라 재서 내려준 값을 그대로 싣는다
   * (`engine.holdout_curve_stats`). 못 받은 회에는 null 이고 화면은 **입을 다문다**.
   */
  mddPct: number | null
  /** 그 구간의 연율화 샤프. 주기가 불명확하면 백엔드가 null 을 준다(지어내지 않는다). */
  sharpe: number | null
}

export interface HoldoutState {
  /** ok = 두 구간을 다 쟀다 / unmeasurable = 못 갈랐다(사유는 note). */
  kind: 'ok' | 'unmeasurable'
  /** 어디서 잘랐는지 — 고객이 눈으로 확인할 수 있게 날짜를 밝힌다. */
  splitDate: string | null
  front: HoldoutSegment | null
  back: HoldoutSegment | null
  /** 갈린 사실을 말하는 한 문장, 또는 못 잰 사유. 없으면 null. */
  note: string | null
  /**
   * 두 구간의 **누적 수익률 부호가 갈릴 때만** 그 사실을 말하는 한 문장.
   * 갈리지 않으면 null — 숫자 두 칸이 이미 화면에 있어 두 번 말하지 않는다.
   */
  returnNote: string | null
  /**
   * 두 구간의 **최대낙폭 차이가 문턱을 넘을 때만** 그 사실을 말하는 한 문장.
   * ★이 칸은 `withCurveStats` 가 채운다★ 낙폭은 백엔드가 자산곡선에서 잰 값이라
   * 거래 목록만 들고 있는 `holdoutOverPeriod` 에서는 늘 null 이다.
   */
  mddNote: string | null
  /**
   * 두 구간의 **샤프 부호가 갈릴 때만** 그 사실을 말하는 한 문장.
   * ★이 칸도 `withCurveStats` 가 채운다★ 샤프는 낙폭과 같이 백엔드가 자산곡선에서
   * 잰 값이라, 거래 목록만 들고 있는 `holdoutOverPeriod` 에서는 늘 null 이다.
   */
  sharpeNote: string | null
}

const UNMEASURABLE = (note: string | null): HoldoutState =>
  ({ kind: 'unmeasurable', splitDate: null, front: null, back: null, note, returnNote: null, mddNote: null, sharpeNote: null })

/** 'YYYY-MM-DD…' 로 잘라 낸다 — 화면의 다른 날짜 표기와 같은 꼴. */
function dayOf(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  return s ? s.slice(0, 10) : null;
}

function timeOf(raw: unknown): number | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

function segment(label: string, trades: HoldoutTradeLike[]): HoldoutSegment {
  const n = trades.length
  // MDD·샤프는 거래 목록으로 못 잰다 — 여기서는 늘 null 이고, 백엔드가 곡선에서
  // 재서 보낸 값이 있으면 `withCurveStats` 가 **그때만** 채운다(§178).
  if (n === 0) {
    return {
      label, tradeCount: 0, winRatePct: null, avgReturnPct: null, cumReturnPct: null,
      mddPct: null, sharpe: null,
    }
  }
  const wins = trades.filter((t) => (t.pnl_pct ?? 0) > 0).length
  const sum = trades.reduce((a, t) => a + (t.pnl_pct ?? 0), 0)
  // 누적은 **곱**이다(더하기가 아니다). 엔진의 자산곡선이 청산마다
  // `realized *= 1 + pnl_pct/100` 로 쌓는 것과 같은 식이라, 두 구간의 배수를
  // 곱하면 전 구간의 총수익률과 같아진다 — 지어낸 값이 아니다.
  // (화면에 내는 값은 다른 칸과 같이 소수 둘째 자리에서 반올림한 것이라,
  //  되곱해 맞춰 보면 그 반올림만큼만 어긋난다.)
  const mult = trades.reduce((a, t) => a * (1 + (t.pnl_pct ?? 0) / 100), 1)
  return {
    label,
    tradeCount: n,
    winRatePct: Math.round((wins / n) * 1000) / 10,
    avgReturnPct: Math.round((sum / n) * 100) / 100,
    cumReturnPct: Number.isFinite(mult) ? Math.round((mult - 1) * 10000) / 100 : null,
    mddPct: null,
    sharpe: null,
  }
}

/** 백엔드가 곡선에서 재서 보낸 모양. 응답 타입을 import 하지 않으려고 여기 적는다. */
export interface HoldoutCurveLike {
  split_date?: string | null
  front?: { mdd_pct?: number | null; sharpe?: number | null } | null
  back?: { mdd_pct?: number | null; sharpe?: number | null } | null
}

const finite = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

/**
 * 백엔드가 **자산곡선에서** 잰 앞/뒤 MDD·샤프를 얹는다.
 *
 * ★자른 자리가 같을 때만 얹는다★ 승률·누적은 프론트가 자른 값이고 MDD·샤프는
 * 백엔드가 자른 값이다. 두 쪽의 `splitDate` 가 다르면 **같은 상자 안에 서로 다른
 * 자리에서 잘린 숫자**가 나란히 서는데, 고객은 그것을 한 구간의 성적으로 읽는다.
 * 그 회에는 ★두 칸을 비운다★ — 틀린 수를 보여 주는 것보다 침묵이 정직하다(§178).
 *
 * ★모르면 침묵한다★ 구버전 백엔드(칸 없음)·못 가른 회차에는 **0픽셀**이고 종전과
 * 한 글자도 같다. 「낙폭 0%」 로 바꿔 적지 않는다.
 */
export function withCurveStats(
  state: HoldoutState,
  curve: HoldoutCurveLike | null | undefined,
): HoldoutState {
  if (state.kind !== 'ok' || !state.front || !state.back) return state
  if (!curve || !curve.front || !curve.back) return state
  const at = String(curve.split_date ?? '').slice(0, 10)
  if (!at || !state.splitDate || at !== state.splitDate) return state
  const front: HoldoutSegment = {
    ...state.front,
    mddPct: finite(curve.front.mdd_pct),
    sharpe: finite(curve.front.sharpe),
  };
  const back: HoldoutSegment = {
    ...state.back,
    mddPct: finite(curve.back.mdd_pct),
    sharpe: finite(curve.back.sharpe),
  };
  // 낙폭·샤프 두 문장은 **여기서만** 생긴다 — 이 함수가 그 칸들을 채우기 전에는 셀 값이 없다.
  return { ...state, front, back, mddNote: mddNote(front, back), sharpeNote: sharpeNote(front, back) };
}
/**
 * 두 구간을 비교하는 한 문장. ★모르는 것은 말하지 않는다★ 한쪽 표본이 작으면
 * 차이를 단정하지 않고 **표본이 작다는 사실**을 대신 말한다.
 */
function compareNote(front: HoldoutSegment, back: HoldoutSegment): string {
  const a = front.winRatePct;
  const b = back.winRatePct;
  const pct = (v: number) => `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}%`;
  if (a === null || b === null) {
    const empty = a === null ? '앞' : '뒤';
    return `${empty} 구간에는 진입한 거래가 없어 두 구간의 승률을 견줄 수 없습니다.`;
  }
  const thin = front.tradeCount < HOLDOUT_MIN_TRADES || back.tradeCount < HOLDOUT_MIN_TRADES;
  if (thin) {
    return (
      `앞 구간 승률 ${pct(a)}(${front.tradeCount}건) · 뒤 구간 승률 ${pct(b)}(${back.tradeCount}건). ` +
      `한쪽 거래가 ${HOLDOUT_MIN_TRADES}건 미만이라 이 차이는 표본이 작습니다.`
    );
  }
  const gap = Math.round(Math.abs(a - b) * 10) / 10;
  if (gap < HOLDOUT_GAP_PP) {
    return `두 구간의 승률 차이는 ${gap % 1 === 0 ? gap.toFixed(0) : gap.toFixed(1)}%p 입니다(앞 ${pct(a)} · 뒤 ${pct(b)}).`;
  }
  return b < a
    ? `뒤 구간에서는 승률이 ${pct(a)} → ${pct(b)} 로 떨어집니다.`
    : `뒤 구간에서는 승률이 ${pct(a)} → ${pct(b)} 로 올라갑니다.`;
}

/**
 * 누적 수익률의 **부호가 갈릴 때만** 내는 한 문장.
 *
 * ★왜 승률과 따로 말하나★ 승률과 누적은 다른 것을 잰다. 작게 여러 번 벌고 크게 한 번
 * 잃으면 승률은 높은데 누적은 마이너스다 — 과거에만 맞는 규칙이 가장 흔히 남기는 자국이
 * 이것이고, 승률만 보던 고객은 그것을 못 봤다.
 *
 * ★한쪽으로 밀지 않는다★ 뒤 구간이 나빠진 경우만 말하면 그것도 편드는 것이다.
 * 좋아진 경우도 같은 잣대·같은 꼴로 말한다.
 * ★비중이나 매매를 권하지 않는다★ 두 구간의 측정값과 그 차이까지다.
 */
function returnNote(front: HoldoutSegment, back: HoldoutSegment): string | null {
  const a = front.cumReturnPct
  const b = back.cumReturnPct
  // 한쪽이라도 거래가 없으면(=null) 견줄 것이 없다. 위 `compareNote` 가 이미 그 사실을 말한다.
  if (a === null || b === null) return null
  const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`
  // 부호가 같으면 아무 말도 안 한다 — 숫자 두 칸이 이미 화면에 있다.
  if (a >= 0 === b >= 0) return null
  return b < 0
    ? `앞 구간 누적 ${signed(a)} · 뒤 구간 누적 ${signed(b)} — 이 규칙은 뒤 구간에서는 손실이었습니다.`
    : `앞 구간 누적 ${signed(a)} · 뒤 구간 누적 ${signed(b)} — 이 규칙은 뒤 구간에서만 이익이었습니다.`
}

/**
 * 최대낙폭의 **차이가 문턱을 넘을 때만** 내는 한 문장.
 *
 * ★왜 승률·누적과 또 따로 말하나★ 낙폭은 ⟪고객이 그 구간을 버틸 수 있었는가⟫ 를 재는
 * 하나뿐인 칸이다. 승률이 높고 누적이 플러스인데 뒤 구간에서만 낙폭이 깊어지는 규칙은,
 * 두 칸을 나란히 놓고 **빼 보지 않으면** 좋은 전략으로 읽힌다 — 승률은 `compareNote`,
 * 누적은 `returnNote` 가 그 뺄셈을 이미 대신해 주는데 낙폭만 ★0곳★ 이었다.
 *
 * ★한쪽으로 밀지 않는다★ 깊어진 회만 말하면 그것도 편드는 것이다. 얕아진 회도
 * 같은 잣대·같은 꼴로 말한다.
 * ★모르면 말하지 않는다★ 백엔드가 곡선을 안 준 회(둘 중 하나라도 null)·한쪽 표본이
 * 작은 회는 null 이다 — 표본이 작다는 사실은 `compareNote` 가 이미 말한다.
 * ★비중이나 매매를 권하지 않는다★ 두 구간의 측정값과 그 차이까지다.
 */
function mddNote(front: HoldoutSegment, back: HoldoutSegment): string | null {
  const a = front.mddPct;
  const b = back.mddPct;
  if (a === null || b === null) return null;
  if (front.tradeCount < HOLDOUT_MIN_TRADES || back.tradeCount < HOLDOUT_MIN_TRADES) return null;
  const gap = Math.round(Math.abs(b - a) * 100) / 100;
  if (gap < HOLDOUT_MDD_GAP_PP) return null;
  const depth = (v: number) => `-${v.toFixed(2)}%`;
  return b > a
    ? `앞 구간 낙폭 ${depth(a)} · 뒤 구간 낙폭 ${depth(b)} — 뒤 구간에서 낙폭이 ${gap.toFixed(2)}%p 더 깊어집니다.`
    : `앞 구간 낙폭 ${depth(a)} · 뒤 구간 낙폭 ${depth(b)} — 뒤 구간에서 낙폭이 ${gap.toFixed(2)}%p 더 얕아집니다.`;
}

/**
 * 샤프의 **부호가 갈릴 때만** 내는 한 문장.
 *
 * ★왜 또 따로 말하나 — 상자의 네 칸 가운데 샤프만 ⟪뺄셈이 0곳⟫ 이었다★
 * 승률은 `compareNote` · 누적은 `returnNote` · 낙폭은 `mddNote` 가 두 칸의 뺄셈을
 * 화면이 대신 해 주는데, 샤프는 ⟪앞 0.81 · 뒤 -0.44⟫ 가 나란히 서 있을 뿐이어서
 * 고객이 직접 빼 보지 않으면 좋은 전략으로 읽혔다. 샤프는 ⟪위험 한 단위로 얼마를
 * 벌었는가⟫ 라, 누적이 플러스여도 여기서 마이너스면 그 수익은 ★흔들림의 값★ 이다.
 *
 * ★문턱을 ⟪지어내지 않는다⟫ — 부호만 본다(§178)★ 낙폭·승률의 `10%p` 는 ⟪같은
 * 단위(%)의 깊이·비율⟫ 이라 그 수에 뜻이 있지만, 샤프는 ★무차원수★ 다. 「0.5 넘게
 * 갈리면」 같은 문턱은 운영 백테스트들의 ⟪앞/뒤 샤프 차이 분포⟫ 를 세어야 고를 수
 * 있고 ★그 분포를 이 레인은 아직 0회 셌다★ — 그래서 ⟪근거 0건인 수⟫ 를 박는 대신
 * **부호가 뒤집힌 회**만 말한다. 부호 뒤집힘은 재지 않아도 뜻이 분명하다(0 을 넘었다 ↔
 * 못 넘었다). 분포를 세는 날 크기 문턱을 보태는 것이 순서다.
 *
 * ★한쪽으로 밀지 않는다★ 나빠진 회만 말하면 그것도 편드는 것이다. 좋아진 회도
 * 같은 잣대·같은 꼴로 말한다.
 * ★모르면 말하지 않는다★ 백엔드가 곡선을 안 준 회(둘 중 하나라도 null)·한쪽 표본이
 * 작은 회는 null 이다 — 표본이 작다는 사실은 `compareNote` 가 이미 말한다.
 * ★상자에 선 숫자와 ⟪한 글자도 같게⟫ 적는다★ 자릿수는 화면의 「샤프 {toFixed(2)}」
 * 그대로다 — 같은 수를 두 자리가 다르게 적으면 그것이 거짓이다.
 * ★비중이나 매매를 권하지 않는다★ 두 구간의 측정값과 그 차이까지다.
 */
function sharpeNote(front: HoldoutSegment, back: HoldoutSegment): string | null {
  const a = front.sharpe;
  const b = back.sharpe;
  if (a === null || b === null) return null;
  if (front.tradeCount < HOLDOUT_MIN_TRADES || back.tradeCount < HOLDOUT_MIN_TRADES) return null;
  // 부호가 같으면 아무 말도 안 한다 — 숫자 두 칸이 이미 화면에 있다.
  if (a > 0 === b > 0) return null;
  const num = (v: number) => v.toFixed(2);
  return b > 0
    ? `앞 구간 샤프 ${num(a)} · 뒤 구간 샤프 ${num(b)} — 이 규칙은 뒤 구간에서만 위험 대비 수익이 0 을 넘었습니다.`
    : `앞 구간 샤프 ${num(a)} · 뒤 구간 샤프 ${num(b)} — 이 규칙은 뒤 구간에서는 위험 대비 수익이 0 을 넘지 못했습니다.`;
}

/**
 * 결과를 앞 70% · 뒤 30% 로 갈라 다시 잰다.
 *
 * 가르는 기준은 **진입 시점**(`entry_date`)이다 — 그 규칙이 판단을 내린 순간이
 * 어느 구간에 있었는지가 물음이기 때문이다(청산은 구간을 넘어갈 수 있다).
 */
export function backtestHoldout(result: HoldoutResultLike | null | undefined): HoldoutState {
  if (!result || result.status !== 'ok') return UNMEASURABLE(null);
  return withCurveStats(
    holdoutOverPeriod(result.period?.start, result.period?.end, result.trades),
    result.holdout_curve,
  );
}

/**
 * 위 함수의 알맹이. 받는 것은 **전 구간의 시작·끝**과 **진입 시점·손익률을 단 거래
 * 목록**뿐이다. (자른 목록을 넘기지 마라 — 두 구간의 합이 화면의 '거래수' 와 어긋난다.)
 */
export function holdoutOverPeriod(
  periodStart: unknown,
  periodEnd: unknown,
  rawTrades: HoldoutTradeLike[] | null | undefined,
): HoldoutState {
  const start = timeOf(periodStart);
  const end = timeOf(periodEnd);
  if (start === null || end === null || end <= start) {
    return UNMEASURABLE('백테스트 기간을 읽지 못해 앞·뒤 구간을 가르지 못했습니다.');
  }

  const trades = Array.isArray(rawTrades) ? rawTrades : [];
  if (trades.length === 0) {
    // 그 화면은 이미 '거래 0건' 을 말하고 있다 — 두 번 말하지 않는다.
    return UNMEASURABLE(null);
  }

  const splitAt = start + (end - start) * HOLDOUT_FRONT_RATIO;
  const frontTrades: HoldoutTradeLike[] = [];
  const backTrades: HoldoutTradeLike[] = [];
  for (const t of trades) {
    const at = timeOf(t.entry_date);
    // 진입 시각을 못 읽은 거래가 하나라도 있으면 **어느 쪽에도 넣지 않고** 통째로 물러난다 —
    // 남은 것만 세면 두 구간의 합이 위 '거래수' 와 어긋난다.
    if (at === null) return UNMEASURABLE('진입 시각을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.');
    // 손익률이 없는 거래도 마찬가지다 — 0% 로 채우면 그 거래가 '패' 로 세어진다(§178).
    if (typeof t.pnl_pct !== 'number' || !Number.isFinite(t.pnl_pct)) {
      return UNMEASURABLE('손익률을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.');
    }
    (at < splitAt ? frontTrades : backTrades).push(t);
  }

  const front = segment('앞 구간', frontTrades);
  const back = segment('뒤 구간', backTrades);
  return {
    kind: 'ok',
    splitDate: dayOf(new Date(splitAt).toISOString()),
    front,
    back,
    note: compareNote(front, back),
    returnNote: returnNote(front, back),
    // 낙폭·샤프는 거래 목록으로 못 잰다 — `withCurveStats` 가 곡선 값을 얹을 때만 생긴다.
    mddNote: null,
    sharpeNote: null,
  };
}

/** 이 블록이 늘 달고 다니는 한 줄 — 무엇을 잰 값인지. */
export const HOLDOUT_SCOPE_NOTE =
  '같은 기간을 앞 70% · 뒤 30% 로 나눠 같은 규칙 그대로 다시 센 값입니다. ' +
  '규칙을 뒤 구간에 맞춰 다시 고르면 이 비교도 뜻을 잃습니다.';

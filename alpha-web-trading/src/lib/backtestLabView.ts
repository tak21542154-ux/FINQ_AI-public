/**
 * backtestLabView.ts — 백테스트 대시보드의 「최적화」·「분석」 탭이 ⟪잰 값⟫ 과
 * ⟪지어낸 값⟫ 을 구별해서 적게 하는 한 벌.
 *
 * ★왜 있는가(§178)★
 *  · 워크포워드 OOS 검증은 `GET /api/strategy/walk-forward` 를 부르는데 백엔드에
 *    그 라우트가 ★0개★ 다. 그래서 화면은 `generateWalkForward()` 의 ⟪시드 난수⟫
 *    5구간을 ★언제나★ 그려 왔고, 그 막대에 「⚠️ 빨간 막대 = 과최적화」 라는
 *    판정까지 달려 있었다.
 *  · 파라미터 그리드 서치 히트맵도 `generateOptimizeGrid()` 의 시드 난수 180칸이고,
 *    그 위의 KPI 네 장은 그 난수에서 「최적 조합 SL3/TP5 +27.4%」 같은 ★조합 추천★
 *    을 뽑아 적었다. 고객이 그 값을 실제 전략 설정에 옮길 수 있는 자리다.
 *
 * 이 파일은 ⟪못 받았다⟫ 를 ⟪없다⟫ 로도 ⟪0 이다⟫ 로도 적지 않는다 —
 * 값이 없으면 ★사유★ 를 내고, 화면은 그 사유를 그린다.
 */

/** 서버에 물어보는 주소. 백엔드에 아직 없다(이 파일의 시험이 그 사실을 못박는다). */
export const WALK_FORWARD_ROUTE = "/api/strategy/walk-forward";

/** 워크포워드 한 구간 — 서버가 실으면 이 모양이어야 읽는다. */
export interface WalkForwardRow {
  period: string;
  inSample: number;
  outSample: number;
  overfit: boolean;
}

/** 서버에 물어본 결과. `kind` 하나로 ⟪무엇을 못 했는가⟫ 가 갈린다. */
export type WalkForwardFetch =
  | { kind: "loading" }
  | { kind: "network" }
  | { kind: "http"; status: number; body?: unknown };

export interface WalkForwardView {
  /** 그릴 수 있는 실제 구간. 없으면 `null` — ★빈 배열을 내지 않는다★. */
  rows: WalkForwardRow[] | null;
  /** 못 그리는 회에 화면이 적을 사유. 그릴 수 있으면 `null`. */
  reason: string | null;
  /** 아직 기다리는 중인가(사유를 ⟪결론⟫ 으로 읽지 않게 한다). */
  pending: boolean;
}

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/**
 * 한 줄을 읽는다. 칸이 하나라도 모양에 안 맞으면 `null` —
 * `undefined` 를 `0` 으로 바꿔 적는 일이 없게 한다.
 */
export function walkForwardRow(raw: unknown): WalkForwardRow | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const period = o.period;
  const inSample = o.inSample ?? o.in_sample;
  const outSample = o.outSample ?? o.out_sample;
  if (typeof period !== "string" || period.trim() === "") return null;
  if (!isFiniteNumber(inSample) || !isFiniteNumber(outSample)) return null;
  const rawOverfit = o.overfit;
  // ★판정은 서버가 보낸 것만 쓴다★ 안 보내면 ⟪과최적화 아님⟫ 으로 단정하는 대신
  // 「IS 대비 OOS 가 30% 아래」 라는 ★화면이 여태 쓰던 그 식★ 으로만 센다.
  const overfit =
    typeof rawOverfit === "boolean"
      ? rawOverfit
      : inSample > 0 && outSample < inSample * 0.3;
  return { period, inSample, outSample, overfit };
}

/**
 * 응답 본문에서 구간 목록을 읽는다. `{ results: [...] }` 와 맨 배열 둘 다 받는다.
 * 읽을 수 없으면 `null`, ⟪0개를 보낸 회⟫ 는 빈 배열이다(그 둘은 다른 사유다).
 */
export function walkForwardRows(raw: unknown): WalkForwardRow[] | null {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? (raw as Record<string, unknown>).results
      : undefined;
  if (!Array.isArray(list)) return null;
  const rows: WalkForwardRow[] = [];
  for (const item of list) {
    const row = walkForwardRow(item);
    if (!row) return null; // 한 줄이라도 읽을 수 없으면 그 표는 신뢰할 수 없다
    rows.push(row);
  }
  return rows;
}

export const WALK_FORWARD_REASON = {
  loading: "워크포워드 검증 결과를 불러오는 중입니다.",
  absent:
    "이 서버에는 워크포워드 OOS 검증 계산이 아직 없습니다 — 검증을 못 했다는 뜻이고, 과최적화가 없다는 뜻이 아닙니다.",
  unauthorized: "로그인이 필요해 워크포워드 검증 결과를 받지 못했습니다.",
  network: "서버에 연결하지 못해 워크포워드 검증 결과를 받지 못했습니다.",
  unreadable: "서버가 보낸 워크포워드 응답을 읽을 수 없었습니다.",
  empty: "서버가 워크포워드 구간을 0개 보냈습니다 — 아직 검증할 구간이 없습니다.",
} as const;

/** HTTP 상태를 사유로 옮긴다. */
function httpReason(status: number): string {
  if (status === 404 || status === 405) return WALK_FORWARD_REASON.absent;
  if (status === 401 || status === 403) return WALK_FORWARD_REASON.unauthorized;
  return `서버가 워크포워드 검증 결과를 주지 못했습니다 (HTTP ${status}).`;
}

/** 못 받은 회에 ⟪실시간⟫·⟪과최적화 없음⟫ 이라고 적지 않게 하는 한 자리. */
export function walkForwardView(state: WalkForwardFetch): WalkForwardView {
  if (state.kind === "loading") {
    return { rows: null, reason: WALK_FORWARD_REASON.loading, pending: true };
  }
  if (state.kind === "network") {
    return { rows: null, reason: WALK_FORWARD_REASON.network, pending: false };
  }
  if (state.status < 200 || state.status >= 300) {
    return { rows: null, reason: httpReason(state.status), pending: false };
  }
  const rows = walkForwardRows(state.body);
  if (rows === null) {
    return { rows: null, reason: WALK_FORWARD_REASON.unreadable, pending: false };
  }
  if (rows.length === 0) {
    return { rows: null, reason: WALK_FORWARD_REASON.empty, pending: false };
  }
  return { rows, reason: null, pending: false };
}

/**
 * 파라미터 그리드 서치 — ★서버에 계산이 0개다★.
 * 종전에는 시드 난수 180칸으로 히트맵과 「최적 조합」 추천을 그렸다.
 * 라우트가 생기는 회차가 이 상수 대신 실제 응답을 꽂으면 된다.
 */
export const OPTIMIZE_GRID_REASON =
  "이 서버에는 손절% × 목표수익% 조합을 전수로 돌리는 계산이 아직 없습니다 — 조합별 수익률을 지어내지 않고 비웁니다.";

/** 그 자리에서 고객이 지금 할 수 있는 일(지어낸 추천 대신 실제 경로를 적는다). */
export const OPTIMIZE_GRID_HINT =
  "위의 「▶ 새 백테스트」 로 전략을 그대로 돌려 결과를 확인할 수 있습니다. 조합을 한 번에 비교하는 기능은 아직 제공되지 않습니다.";

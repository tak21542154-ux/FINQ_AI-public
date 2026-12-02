/**
 * instanceDashboardView.ts — 왼쪽 기둥 「통합 대시보드」 머리줄이 ★모르는 것을 수로
 * 적지 않는다★ 는 계약(§178).
 *
 * ★왜 한 벌인가★ 판정과 글자·색을 같은 함수에서 낸다. 갈라지면 화면이 또 거짓을 말한다
 * (형제 한 벌 `balanceSummaryView.ts`·`statusBarView.ts`·`multiOrderbookQuote.ts` 와
 * 같은 꼴).
 *
 * ★고친 것 — ⟪받은 적도 없는 0⟫ 을 「전체 자산 0원 · 오늘 수익 +0원 · +0.00%」 라고
 *   단정했다★
 *  ⑴ `MultiInstancePanel.tsx` 는 `useState({ total_asset: 0, total_pnl: 0,
 *    total_pnl_rate: 0, running_instances: 0, total_instances: 0 })` 로 ★씨앗값 0★ 을
 *    세우고 그것을 ⟪조건 없이⟫ 그렸다. 그 씨앗값이 그대로 남는 길이 ★넷★ 이다 ::
 *    ⓐ 미로그인(`if (!loadTokens()) return;` — 두 조회를 아예 안 한다) ·
 *    ⓑ `res.ok` 가 거짓(401·403·5xx → `data = null`) · ⓒ 네트워크 실패(`catch {}`) ·
 *    ⓓ 첫 응답 전(첫 그림). ★넷 다 「전체 자산 0원」 을 적었다★.
 *  ⑵ 그 `0` 이 `0 >= 0` 로 ★상승 빨강(`#FF231F`)★ 에 떨어져, 받은 적도 없는 것을
 *    「오늘 +0원 · +0.00%」 라고 ★색까지 붙여★ 단정했다.
 *  ⑶ 그 옆 ⟪초록 깜빡이는 점⟫(`bg-[#00CC88] animate-pulse`)은 ★조건이 0개★ 였다 —
 *    「0/0 실행」 과 나란히 서서 ⟪살아 돌고 있다⟫ 고 말했다.
 *
 * ★⟪받은 0⟫ 은 삼키지 않는다★ 서버가 답한 `total_asset: 0`(인스턴스가 0개인 고객)은
 * ★참으로 0원★ 이라 종전 그대로 적는다. 가리는 것은 ⟪받지 못한 회⟫ 뿐이다.
 *
 * ★수익률만 따로 가린다★ 전체 자산이 0이면 ⟪비율이 설 기준⟫ 이 없다 — 그 회의
 * `+0.00%` 는 ⟪0% 수익⟫ 이라는 ★없는 주장★ 이다(형제 `balanceSummaryView` 의
 * `BALANCE_RATE_NO_BASIS_NOTE` 와 같은 규칙). 백엔드도 그 자리를 재지 않는다 —
 * `instance_manager.get_dashboard` 는 `if total_asset > 0 and total_pnl != 0` 일
 * 때만 비율을 세고 나머지 회에는 ★그냥 0★ 을 넣는다.
 */

/** 모르는 값 자리에 적는 글자 — 형제 한 벌들과 같다. */
export const INSTANCE_DASH_UNKNOWN_TEXT = "—";

/** 왜 비어 있는지 — ⟪통합 대시보드를 아직 받지 못한⟫ 회. */
export const INSTANCE_DASH_UNMEASURED_NOTE =
  "계좌 통합 대시보드를 아직 받지 못했습니다 — 받기 전까지 값을 적지 않습니다.";

/** 왜 비어 있는지 — ⟪받았으나 비율이 설 기준이 없는⟫ 회(전체 자산 0). */
export const INSTANCE_DASH_RATE_NO_BASIS_NOTE =
  "전체 자산이 0원이어서 비율을 낼 기준이 없습니다 — 값을 적지 않습니다.";

/** 화면이 이미 쓰는 색. 새 색을 짓지 않는다(`MultiInstancePanel.tsx` 의 그 세 벌 그대로). */
export const UP_COLOR = "#FF231F";
export const DOWN_COLOR = "#007AFF";
/** 값이 없을 때 쓰는 중립색 — ⟪상승 빨강⟫ 으로 떨어지지 않게 한다. */
export const NEUTRAL_COLOR = "#9999bb";
/** 전체 자산 칸의 색 — 종전 화면의 `text-white` 와 같은 값이다(새 색 0개). */
export const ASSET_COLOR = "#ffffff";

/** 백엔드 `GET /api/instances/dashboard` 응답에서 이 머리줄이 읽는 칸만. */
export interface InstanceDashboardRaw {
  total_asset?: unknown;
  total_pnl?: unknown;
  total_pnl_rate?: unknown;
  /** 지금 이름 */
  running_count?: unknown;
  instance_count?: unknown;
  /** 구 이름(폴백) */
  running_instances?: unknown;
  total_instances?: unknown;
}

export interface InstanceDashboardView {
  /** 전체 자산을 수로 적어도 되는가. */
  assetKnown: boolean;
  /** 오늘 수익을 수로 적어도 되는가. */
  pnlKnown: boolean;
  /** 수익률을 수로 적어도 되는가(전체 자산이 0이면 거짓 — 기준이 없다). */
  rateKnown: boolean;
  /** 「n/m 실행」 을 적어도 되는가 — 거짓이면 ⟪초록 깜빡임⟫ 도 그리지 않는다. */
  runKnown: boolean;
  assetText: string;
  assetColor: string;
  pnlText: string;
  pnlColor: string;
  rateText: string;
  rateColor: string;
  runText: string;
  /** 모르는 칸이 있는 회에만 사유를 쥔다 — 없으면 `''`. */
  title: string;
}

function measured(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function counted(n: unknown): n is number {
  return measured(n) && n >= 0;
}

function fmtKrw(n: number): string {
  return Math.round(n).toLocaleString("ko-KR");
}

const UNMEASURED: InstanceDashboardView = {
  assetKnown: false,
  pnlKnown: false,
  rateKnown: false,
  runKnown: false,
  assetText: INSTANCE_DASH_UNKNOWN_TEXT,
  assetColor: NEUTRAL_COLOR,
  pnlText: INSTANCE_DASH_UNKNOWN_TEXT,
  pnlColor: NEUTRAL_COLOR,
  rateText: INSTANCE_DASH_UNKNOWN_TEXT,
  rateColor: NEUTRAL_COLOR,
  runText: INSTANCE_DASH_UNKNOWN_TEXT,
  title: INSTANCE_DASH_UNMEASURED_NOTE,
};

/**
 * 「통합 대시보드」 머리줄 네 칸이 함께 읽는 한 벌.
 *
 * @param raw `null`·`undefined` = ★아직 받지 못했다★(수를 0글자 적는다) ·
 *            객체 = 받은 그대로 읽는다. ★칸이 수가 아니면 그 칸만 가린다★ —
 *            한 칸이 없다고 멀쩡히 받은 다른 칸을 버리지 않는다.
 */
export function instanceDashboardView(
  raw: InstanceDashboardRaw | null | undefined,
): InstanceDashboardView {
  if (!raw || typeof raw !== "object") return UNMEASURED;

  const asset = raw.total_asset;
  const pnl = raw.total_pnl;
  const rate = raw.total_pnl_rate;
  const running = counted(raw.running_count) ? raw.running_count : raw.running_instances;
  const total = counted(raw.instance_count) ? raw.instance_count : raw.total_instances;

  const assetKnown = measured(asset);
  const pnlKnown = measured(pnl);
  // 비율은 ⟪받았고⟫ ⟪기준이 서는⟫ 회에만 적는다 — 전체 자산 0원에 `+0.00%` 는
  // ⟪0% 수익⟫ 이라는 없는 주장이다.
  const rateHasBasis = assetKnown && (asset as number) > 0;
  const rateKnown = measured(rate) && rateHasBasis;
  const runKnown = counted(running) && counted(total);

  // ★사유는 ⟪못 받은 것⟫ 과 ⟪기준이 없는 것⟫ 을 갈라 적는다★ 둘이 겹치는 회에는
  // 둘 다 적는다 — 한쪽만 적으면 나머지 칸이 왜 비었는지 영영 모른다.
  const notes: string[] = [];
  if (!assetKnown || !pnlKnown || !runKnown || !measured(rate)) {
    notes.push(INSTANCE_DASH_UNMEASURED_NOTE);
  }
  if (measured(rate) && !rateHasBasis) notes.push(INSTANCE_DASH_RATE_NO_BASIS_NOTE);

  return {
    assetKnown,
    pnlKnown,
    rateKnown,
    runKnown,
    assetText: assetKnown ? fmtKrw(asset as number) : INSTANCE_DASH_UNKNOWN_TEXT,
    assetColor: assetKnown ? ASSET_COLOR : NEUTRAL_COLOR,
    pnlText: pnlKnown
      ? `${(pnl as number) >= 0 ? "+" : ""}${fmtKrw(pnl as number)}`
      : INSTANCE_DASH_UNKNOWN_TEXT,
    pnlColor: pnlKnown ? ((pnl as number) >= 0 ? UP_COLOR : DOWN_COLOR) : NEUTRAL_COLOR,
    rateText: rateKnown
      ? `${(rate as number) >= 0 ? "+" : ""}${(rate as number).toFixed(2)}%`
      : INSTANCE_DASH_UNKNOWN_TEXT,
    rateColor: rateKnown ? ((rate as number) >= 0 ? UP_COLOR : DOWN_COLOR) : NEUTRAL_COLOR,
    runText: runKnown
      ? `${running as number}/${total as number} 실행`
      : INSTANCE_DASH_UNKNOWN_TEXT,
    title: notes.join(" "),
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * 인스턴스 ⟪줄⟫ 한 벌 — 머리줄과 같은 규칙을 ★줄 하나에도★ 쓴다.
 *
 * ★왜 따로 쪼갰는가★ 머리줄 한 벌(`instanceDashboardView`)은 네 칸을 ⟪함께⟫ 낸다 —
 * 줄에는 「실행 수」 칸이 없고 ⟪비율의 기준⟫ 도 전체 자산이 아니라 ★그 계좌의 자산★
 * 이다. BACKLOG(`ᵈʳᵛ-ⁱⁿˢᵗᵈᵃˢʰᶻᵉʳᵒ ㊁`)가 「줄 하나에도 쓸 수 있게 쪼개는 것이 맞다」
 * 고 적어 둔 그 자리다.
 *
 * ★종전 결함 — 쟀다(소스 · 추측 0건)★
 *  ⑴ `GET /api/instances`(`InstanceResponse`·`_to_response`)에 `total_asset`·
 *    `today_pnl`·`today_pnl_rate` 가 ★한 칸도 없다★ ⇒ `normalizeInstance` 의
 *    `raw.total_asset ?? 0` 은 ⟪죽은 문⟫ 이 아니라 ★언제나 타는 문★ 이었다.
 *  ⑵ 그 줄에 수를 넣는 유일한 길은 `GET /api/instances/dashboard` 의 `instances[]`
 *    인데, `instance_manager.get_dashboard` 는 ⟪잔고를 읽지 못한 계좌⟫ 에도
 *    `asset: 0.0`·`pnl: 0.0`·`pnl_rate: 0.0` 을 실었다. 읽지 못하는 길이 ★둘★ 이다 ::
 *    ⓐ `if rt and rt.broker` 가 거짓 — ★중지·일시정지 중인 계좌는 런타임이 없다★ ·
 *    ⓑ `get_balance()` 가 던진 회(`except` 가 경고만 남긴다).
 *    ⓒ 코인 잔고(`CryptoBalance`)는 손익 칸이 아예 없어 `pnl`·`pnl_rate` 가 0 이었다.
 *  ⑶ 그 `0` 이 `0 >= 0` 로 ★상승 빨강(`#FF231F`)★ 에 떨어져, 중지 중인 계좌를
 *    「자산 0원 · 오늘 +0원 (+0.00%)」 로 ★단정★ 했다 — 머리줄이 닫은 ★같은 병★ 이다.
 *
 * ⟹ 백엔드가 이제 ⟪재지 못한 칸⟫ 을 `null` 로 내고, 이 한 벌이 그 칸만 가린다.
 *   ★⟪받은 0⟫ 은 삼키지 않는다★ 잔고를 읽어서 0원인 계좌는 종전 그대로 「0원」 이다.
 */

/** 왜 비어 있는지 — ⟪그 계좌의 잔고를 아직 읽지 못한⟫ 회. */
export const INSTANCE_ROW_UNMEASURED_NOTE =
  "이 계좌의 잔고를 아직 읽지 못했습니다 — 계좌가 중지 중이거나 잔고 조회가 실패하면 값을 적지 않습니다.";

/** 왜 비어 있는지 — ⟪읽었으나 비율이 설 기준이 없는⟫ 회(그 계좌의 자산 0원). */
export const INSTANCE_ROW_RATE_NO_BASIS_NOTE =
  "이 계좌의 자산이 0원이어서 비율을 낼 기준이 없습니다 — 값을 적지 않습니다.";

/** 대시보드 `instances[]` 한 줄에서 이 칸들이 읽는 것만. */
export interface InstanceRowRaw {
  asset?: unknown;
  pnl?: unknown;
  pnlRate?: unknown;
}

export interface InstanceRowView {
  /** 그 계좌의 자산을 수로 적어도 되는가. */
  assetKnown: boolean;
  /** 오늘 수익을 수로 적어도 되는가. */
  pnlKnown: boolean;
  /** 비율을 수로 적어도 되는가(그 계좌의 자산이 0이면 거짓 — 기준이 없다). */
  rateKnown: boolean;
  /** 「1,234,567원」 또는 `—`(단위 글자는 ★수를 적은 회에만★ 붙는다). */
  assetText: string;
  assetColor: string;
  /** 「+1,234원」 또는 `—`. */
  pnlText: string;
  pnlColor: string;
  /** 「(+1.23%)」 또는 「(—)」 — 괄호까지 이 한 벌이 낸다. */
  rateText: string;
  /** 모르는 칸이 있는 회에만 사유를 쥔다 — 없으면 `''`. */
  title: string;
}

/**
 * 인스턴스 한 줄의 ⟪자산 + 수익⟫ 두 칸. 판정·글자·색을 같은 함수에서 낸다.
 *
 * @param raw `null`·`undefined` 또는 칸이 수가 아니면 ★그 칸만★ 가린다 —
 *            한 칸이 없다고 멀쩡히 받은 다른 칸을 버리지 않는다.
 */
export function instanceRowView(
  raw: InstanceRowRaw | null | undefined,
): InstanceRowView {
  const asset = raw && typeof raw === "object" ? raw.asset : undefined;
  const pnl = raw && typeof raw === "object" ? raw.pnl : undefined;
  const rate = raw && typeof raw === "object" ? raw.pnlRate : undefined;

  const assetKnown = measured(asset);
  const pnlKnown = measured(pnl);
  // 비율은 ⟪받았고⟫ ⟪기준이 서는⟫ 회에만 적는다 — 자산 0원에 `+0.00%` 는
  // ⟪0% 수익⟫ 이라는 없는 주장이다(머리줄 한 벌과 같은 규칙).
  const rateHasBasis = assetKnown && (asset as number) > 0;
  const rateKnown = measured(rate) && rateHasBasis;

  const notes: string[] = [];
  if (!assetKnown || !pnlKnown || !measured(rate)) {
    notes.push(INSTANCE_ROW_UNMEASURED_NOTE);
  }
  if (measured(rate) && !rateHasBasis) notes.push(INSTANCE_ROW_RATE_NO_BASIS_NOTE);

  return {
    assetKnown,
    pnlKnown,
    rateKnown,
    assetText: assetKnown
      ? `${fmtKrw(asset as number)}원`
      : INSTANCE_DASH_UNKNOWN_TEXT,
    assetColor: assetKnown ? ASSET_COLOR : NEUTRAL_COLOR,
    pnlText: pnlKnown
      ? `${(pnl as number) >= 0 ? "+" : ""}${fmtKrw(pnl as number)}원`
      : INSTANCE_DASH_UNKNOWN_TEXT,
    pnlColor: pnlKnown ? ((pnl as number) >= 0 ? UP_COLOR : DOWN_COLOR) : NEUTRAL_COLOR,
    rateText: rateKnown
      ? `(${(rate as number) >= 0 ? "+" : ""}${(rate as number).toFixed(2)}%)`
      : `(${INSTANCE_DASH_UNKNOWN_TEXT})`,
    title: notes.join(" "),
  };
}

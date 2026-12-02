/**
 * statusBarView.ts — 하단 상태바가 ★모르는 것을 수로 적지 않는다★ 는 계약(§178).
 *
 * ★왜 한 벌인가★ 판정과 글자를 같은 함수에서 낸다. 갈라지면 화면이 또 거짓을 말한다
 * (바로 앞 조각 `multiOrderbookQuote.ts` 와 같은 꼴).
 *
 * 고친 두 가지 ::
 *  ⑴ ★브리지 점등이 ⟪없는 라우트⟫ 를 두드리고 있었다★ 화면은 `${BRIDGE_URL}/market`
 *    을 불렀는데 브릿지(`broker_bridge/bridge_server.py`)의 GET 갈래에 `/market` 이
 *    ★0건★ 이라 늘 404 였다 ⇒ `res.ok` 가 거짓 ⇒ ★브리지가 멀쩡히 붙어 있어도
 *    「브리지 끊김」★ 이었다. 실재하는 라우트는 `/health` 하나다.
 *  ⑵ ★지수 두 칸이 ⟪잰 적 없는 0⟫ 을 수로 적었다★ 씨앗값
 *    `{value:0,change:0,changeRate:0}` 이 그대로 그려져 `KOSPI 0.00 ▲0.00 (+0.00%)`
 *    가 ★빨간 상승★ 으로 떴다 — 잰 적도 없는 것을 「보합」 이라고 단정했다.
 */

/** 브릿지에서 실재하는 상태 라우트. `/market` 은 ★그 서버에 없다★. */
export const BRIDGE_HEALTH_PATH = "/health";

/** 모르는 값 자리에 적는 글자 — 형제 한 벌(`multiOrderbookQuote`)과 같다. */
export const INDEX_UNKNOWN_TEXT = "—";

/**
 * 왜 비어 있는지.
 *
 * ★이 글자가 ⟪거짓⟫ 이 된 날 고쳤다★ 종전 문장은 「지수를 받는 경로가 이 앱에 0개」
 * 였는데, 백엔드에는 `GET /api/market/indices`(`routes/market.py:189`)가 ★진작부터★
 * 있었다 — 코스피·코스닥 실데이터(FinanceDataReader)를 내고, 못 받은 회는 가짜를
 * 만들지 않고 503 을 던지는 라우트다. 즉 ⟪받을 길이 없다⟫ 가 아니라 ⟪아무도 묻지
 * 않았다⟫ 였다. 그래서 묻는 쪽을 세우고(아래 `MARKET_INDICES_ROUTE`) 이 문장은
 * ⟪아직 못 받았다⟫ 로 좁혔다(§178 — 사유를 지어내지도, 넓히지도 않는다).
 */
export const INDEX_UNMEASURED_NOTE =
  "지수 시세를 아직 받지 못했습니다 — 받기 전까지 값을 적지 않습니다.";

/**
 * 지수를 받는 ★실재하는★ 백엔드 라우트.
 *
 * ★경로를 두 곳에 적지 않는다★ 화면과 시험이 같은 상수를 쓴다 — 손으로 베낀 경로가
 * 없는 주소를 두드리던 선례가 이 파일 머리말(`/market`)에 이미 적혀 있다.
 * ★로그인이 필요하다★ 그 라우트는 `Depends(get_current_user)` 라 토큰을 실어야 한다
 * ⇒ 맨몸 `fetch` 가 아니라 `authFetch` 로 묻는다.
 */
export const MARKET_INDICES_ROUTE = "/api/market/indices";

/** 값이 없을 때 쓰는 중립색. ⟪상승 빨강⟫ 으로 떨어지지 않게 한다. */
export const NEUTRAL_COLOR = "#858b92";
export const UP_COLOR = "#c94060";
export const DOWN_COLOR = "#4a9eff";

export interface MarketIndex {
  value: number;
  change: number;
  changeRate: number;
}

export interface MarketIndexView {
  known: boolean;
  valueText: string;
  /** 모르는 회에는 `''` — 화면이 그 자리를 ★0픽셀★ 로 둔다. */
  changeText: string;
  rateText: string;
  color: string;
  /** 모르는 회에만 사유를 쥔다. */
  title: string;
}

function measured(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/**
 * 지수 한 칸. ★잰 값일 때만 수를 적는다★ — 셋 중 하나라도 수가 아니면 통째로 모른다.
 * ⟪잰 0⟫(보합)은 종전 그대로 `▲0.00 (+0.00%)` 로 적는다 — 삼키지 않는다.
 */
export function marketIndexView(
  idx: MarketIndex | null | undefined,
  note?: string,
): MarketIndexView {
  if (
    !idx ||
    !measured(idx.value) ||
    !measured(idx.change) ||
    !measured(idx.changeRate)
  ) {
    return {
      known: false,
      valueText: INDEX_UNKNOWN_TEXT,
      changeText: "",
      rateText: "",
      color: NEUTRAL_COLOR,
      // ★어떤 사유로 못 받았는가★ 부른 사람이 아는 회엔 그 사유를 그대로 적고,
      //   모를 때만 예전 문장으로 돌아간다 — ★구체적인 쪽이 이긴다★.
      title: note || INDEX_UNMEASURED_NOTE,
    };
  }
  const up = idx.change >= 0;
  return {
    known: true,
    valueText: idx.value.toFixed(2),
    changeText: `${up ? "▲" : "▼"}${Math.abs(idx.change).toFixed(2)}`,
    rateText: `(${idx.changeRate >= 0 ? "+" : ""}${idx.changeRate.toFixed(2)}%)`,
    color: up ? UP_COLOR : DOWN_COLOR,
    // 아는 회에도 쪽지가 붙는 갈래가 하나 있다 — 「stale」(직전 정규장 종가)다.
    title: note || "",
  };
}

// ── 지수를 『묻고 받은 것』 으로 한 벌에서 번역한다 ─────────────

/** 화면이 본 것 그대로. `idle` = 아직 안 물어봤다 · `network` = 답을 0글자 받았다. */
export type MarketIndicesFetch =
  | { kind: "idle" }
  | { kind: "network" }
  | { kind: "http"; status: number; body: unknown };

export interface MarketIndicesView {
  kospi: MarketIndex | null;
  kosdaq: MarketIndex | null;
  /** 그 회에 화면이 쥘 사유·쪽지. `''` = 적을 말이 없다. */
  note: string;
  /** 서버가 `stale:true` 로 답한 회만 참 — 『지금 값』 이 아니다. */
  stale: boolean;
}

const INDICES_UNKNOWN = { kospi: null, kosdaq: null, stale: false } as const;

/**
 * 본문 한 칸을 지수 한 벌로.
 *
 * ★서버의 칸 이름을 그대로 읽는다★ `schemas.IndexData` 는 `change_rate`(뱀 표기)이고
 * 이 집은 `changeRate`(낙타) 다 — 그 한 글자를 여기서 맞춘다.
 * 한 칸이라도 수가 아니면 ★그 칸은 통째 null★ 이다(지어내지 않는다 · §178).
 */
function indexFromBody(raw: unknown): MarketIndex | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const value = d.value;
  const change = d.change;
  const rate = d.change_rate;
  if (!measured(value) || !measured(change) || !measured(rate)) return null;
  return { value, change, changeRate: rate };
}

/**
 * 지수 두 칸·사유를 ★한 벌에서★ 만들어 낸다.
 *
 * ★사유를 갈래마다 다르게 적는다★ 로그인 전·서버가 시세를 못 받은 회·못 닿은 회는
 * 고객이 할 일이 제각각 다르다 — 한 문장으로 뭉개면 무엇을 해야 하는지 모른다.
 * ★『HTTP 200』 을 『받았다』 로 읽지 않는다★ 본문에 수가 없으면 못 받은 회다.
 */
export function marketIndicesView(f: MarketIndicesFetch): MarketIndicesView {
  if (f.kind === "idle") return { ...INDICES_UNKNOWN, note: INDEX_UNMEASURED_NOTE };
  if (f.kind === "network") {
    return {
      ...INDICES_UNKNOWN,
      note: "지수 시세를 물어봤지만 답을 받지 못했습니다 — 인터넷 연결을 확인해 주세요.",
    };
  }
  if (f.status === 401 || f.status === 403) {
    return { ...INDICES_UNKNOWN, note: "지수 시세는 로그인한 뒤에 표시됩니다." };
  }
  if (f.status === 503) {
    return {
      ...INDICES_UNKNOWN,
      note: "지수 시세를 서버가 아직 받지 못했습니다 — 잠시 뒤에 다시 표시됩니다.",
    };
  }
  if (f.status < 200 || f.status >= 300) {
    return { ...INDICES_UNKNOWN, note: `지수 시세를 받지 못했습니다 (HTTP ${f.status}).` };
  }
  const body = (f.body ?? {}) as Record<string, unknown>;
  const kospi = indexFromBody(body.kospi);
  const kosdaq = indexFromBody(body.kosdaq);
  if (!kospi && !kosdaq) {
    return {
      ...INDICES_UNKNOWN,
      note: "지수 시세 응답을 읽지 못했습니다 — 받지 못한 것을 수로 적지 않습니다.",
    };
  }
  const stale = body.stale === true;
  return {
    kospi,
    kosdaq,
    stale,
    note: stale ? "직전 정규장 종가입니다 — 지금 값이 아닙니다." : "",
  };
}

export type BridgeLinkKind = "connected" | "idle" | "unreachable";

export interface BridgeLinkView {
  kind: BridgeLinkKind;
  label: string;
  color: string;
  /** 점을 깜빡일지 — 붙은 회에만 참이다. */
  pulse: boolean;
  title: string;
}

/**
 * 브리지 점등. ★판정 규칙은 이 앱의 한 벌(`bridgeApi.checkBridge`)과 같은
 * `ok && connected`★ 다 — 새 규칙을 짓지 않는다.
 *
 * @param reached 응답을 받아 본문을 읽었는가(그물이 끊기면 거짓)
 * @param body    `/health` 본문. ★브릿지는 실패도 HTTP 200 으로 답하므로★
 *                `res.ok` 만 보면 안 되고 본문의 `ok` 를 읽어야 한다.
 */
export function bridgeLinkView(reached: boolean, body: unknown): BridgeLinkView {
  if (!reached) {
    return {
      kind: "unreachable",
      label: "브리지 끊김",
      color: NEUTRAL_COLOR,
      pulse: false,
      title: "키움 OCX 브리지(고객 PC)에 닿지 못했습니다 — 브리지가 실행 중인지 확인해 주세요.",
    };
  }
  const d = (body ?? {}) as { ok?: unknown; connected?: unknown };
  if (d.ok === true && d.connected === true) {
    return {
      kind: "connected",
      label: "브리지 연결됨",
      color: "#00b43c",
      pulse: true,
      title: "키움 OCX 브리지(고객 PC)가 연결되어 있습니다.",
    };
  }
  return {
    kind: "idle",
    label: "브리지 로그인 전",
    color: NEUTRAL_COLOR,
    pulse: false,
    title: "브리지는 떠 있지만 키움 OCX 로그인이 아직입니다 — 브리지 창에서 로그인해 주세요.",
  };
}

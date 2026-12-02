/**
 * stockSearch.ts — 웹 트레이딩 상단 ⟪종목 검색⟫ 한 벌.
 *
 * ★종전 결함★ `TopToolbar.tsx` 의 검색창이 아는 종목은 그 파일에 손으로 박은
 * `STOCK_MAP` ★24종목(별칭 포함 29줄)★ 뿐이었다. 거기 없는 이름을 치면
 * ⟪후보 0건⟫ 이고 엔터도 아무 일을 하지 않았다 — 화면은 「종목 검색」 이라고
 * 적어 두고 ★사실은 24종목 목록 안에서만 찾았다★(§178).
 * 국내 상장종목은 약 2,900개다.
 *
 * ★서버에 이미 전 종목 검색이 있다★ `GET /api/paper-trading/search?market=kr_stock`
 * (`app/api/routes/paper_trading.py:370` → `app/services/kr_stock_search.py:197`).
 * FinanceDataReader 의 KRX 상장목록으로 전 종목을 찾고, 못 받으면
 * `available:false` + 사유를 준다 — 목록을 지어내지 않는다.
 *
 * ★이 한 벌이 지키는 것★
 *  · ⟪판정⟫ 과 ⟪글자⟫ 를 같은 함수에서 낸다. 갈라지면 화면이 또 거짓을 말한다.
 *  · 서버가 못 답한 회에 ⟪검색 결과가 없다⟫ 고 적지 않는다 — ★사유★ 를 적고,
 *    그 회에 찾은 범위가 ⟪손박음 목록뿐⟫ 이라는 사실까지 적는다.
 *  · 고객이 어제 할 수 있던 것을 하나도 줄이지 않는다 — 손박음 목록 결과는
 *    서버가 답한 회에도 ⟪빠지지 않고⟫ 함께 선다(코드로 중복 제거).
 *  · 순위를 지어내지 않는다. 서버가 준 순서(이름 앞부분 일치 → 시가총액)를
 *    그대로 쓰고 ⟪인기순⟫ 같은 주관적 서열을 붙이지 않는다.
 */

/** 서버 검색 경로(실재하는 라우트 — 시험이 백엔드 소스를 읽어 잠근다). */
export const KR_STOCK_SEARCH_PATH = "/api/paper-trading/search";

/** 그 라우트가 받는 `market` 값. 백엔드 `pattern` 에 들어 있는 글자다. */
export const KR_STOCK_SEARCH_MARKET = "kr_stock";

/** 한 번에 받는 상한. 백엔드 상한은 100 이다. */
export const KR_STOCK_SEARCH_LIMIT = 20;

/** 서버가 사유를 한 글자도 안 준 회에만 쓰는 글자. */
export const SEARCH_UNREACHED_NOTE =
  "거래소 상장목록을 받지 못해 전 종목에서 찾지 못했습니다.";

const CODE_RE = /^\d{6}$/;

export interface StockHit {
  code: string;
  name: string;
  /** KOSPI·KOSDAQ 따위. 모르면 빈 문자열(지어내지 않는다). */
  market: string;
  /** 관리종목·투자주의 따위 거래소가 붙인 주의. 없으면 빈 문자열. */
  caution: string;
  /** `true` = 서버가 아니라 이 앱에 손으로 박힌 목록에서 나온 줄. */
  local: boolean;
}

/** 서버 응답을 읽은 결과. `kind` 가 `ok` 라도 `available` 이 `false` 일 수 있다. */
export interface StockSearchServer {
  kind: "idle" | "loading" | "ok" | "fail";
  items: StockHit[];
  available: boolean;
  reason: string;
}

export const SERVER_IDLE: StockSearchServer = {
  kind: "idle",
  items: [],
  available: false,
  reason: "",
};

/**
 * 검색 경로 한 줄. 질의는 반드시 인코딩한다 — 종목명에 `&`·공백이 들어간다.
 */
export function krStockSearchPath(query: string, limit = KR_STOCK_SEARCH_LIMIT): string {
  const q = (query || "").trim();
  const n = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.trunc(limit))) : KR_STOCK_SEARCH_LIMIT;
  return (
    `${KR_STOCK_SEARCH_PATH}?market=${KR_STOCK_SEARCH_MARKET}` +
    `&q=${encodeURIComponent(q)}&limit=${n}`
  );
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * 서버 응답 → 이 앱이 쓰는 꼴. ★모르는 것은 버린다★ 6자리 코드와 이름이
 * 둘 다 있는 줄만 남긴다(코드 없는 줄을 누르면 아무 일도 안 일어난다).
 */
export function parseStockSearch(body: unknown): StockSearchServer {
  if (!body || typeof body !== "object") {
    return { kind: "fail", items: [], available: false, reason: "" };
  }
  const o = body as Record<string, unknown>;
  const raw = Array.isArray(o.items) ? o.items : [];
  const items: StockHit[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const row = r as Record<string, unknown>;
    const code = str(row.code);
    const name = str(row.name);
    if (!CODE_RE.test(code) || !name) continue;
    if (seen.has(code)) continue;
    seen.add(code);
    items.push({ code, name, market: str(row.market), caution: str(row.caution), local: false });
  }
  return {
    kind: "ok",
    items,
    available: o.available === true,
    reason: str(o.reason),
  };
}

/**
 * 이 앱에 손으로 박힌 목록에서 찾는다 — ★어제와 같은 결과★ 를 그대로 낸다
 * (이름 또는 코드에 질의가 들어 있으면 맞다고 본다 · 별칭은 같은 코드로 접힌다).
 */
export function localStockMatches(
  query: string,
  map: Record<string, string>,
  limit = 8,
): StockHit[] {
  const q = (query || "").trim().toLowerCase();
  if (!q) return [];
  const out: StockHit[] = [];
  const seen = new Set<string>();
  for (const [name, code] of Object.entries(map || {})) {
    if (!CODE_RE.test(code)) continue;
    if (!name.toLowerCase().includes(q) && !code.includes(q)) continue;
    if (seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name, market: "", caution: "", local: true });
    if (out.length >= limit) break;
  }
  return out;
}

export interface StockSearchView {
  /** 화면에 세울 줄. 서버가 준 순서가 먼저고, 손박음 목록은 뒤에 붙는다. */
  rows: StockHit[];
  /** 왜 비었는지 · 어디까지 찾은 것인지. 적을 것이 없으면 빈 문자열(0픽셀). */
  note: string;
  /** `true` = 서버 상장목록까지 찾은 회. `false` = 손박음 목록 안에서만 찾았다. */
  searchedAll: boolean;
}

/**
 * 판정과 글자를 ★한자리에서★ 낸다.
 *
 * · 질의가 비면 아무것도 없다(드롭다운 0픽셀).
 * · 서버가 답한 회 — 그 줄이 먼저고, 손박음 목록에만 있는 줄을 뒤에 붙인다
 *   (고객이 어제 찾을 수 있던 것을 잃지 않는다).
 * · 서버가 못 답한 회 — ★「결과 없음」 이라고 적지 않는다★. 서버 사유(없으면
 *   `SEARCH_UNREACHED_NOTE`)를 적고, 찾은 범위가 손박음 N개뿐임을 함께 적는다.
 * · 아직 묻고 있는 회(`loading`) — 손박음 결과만 먼저 보여 주고 ★아무 말도
 *   안 한다★(타이핑 중에 경고를 띄우지 않는다).
 */
export function stockSearchView(input: {
  query: string;
  local: StockHit[];
  server: StockSearchServer;
  /**
   * 이 화면이 ⟪제 안에 손박음 기본 종목 목록⟫ 을 들고 있는가. 기본값 `true`.
   *
   * ★`false` 를 넘기는 화면은 서버가 못 답한 회에 「기본 종목 안에서만
   * 찾았습니다」 를 ★적지 않는다★★ — 그 화면에 기본 종목이 ⟪0개⟫ 라
   * 그 문장이 거짓이 된다(§178). 사유만 적는다.
   * (`TopToolbar` 는 24종목을 들고 있어 그 문장이 참이다 → 기본값 그대로.)
   */
  localScope?: boolean;
}): StockSearchView {
  const q = (input.query || "").trim();
  if (!q) return { rows: [], note: "", searchedAll: false };

  const local = Array.isArray(input.local) ? input.local : [];
  const server = input.server || SERVER_IDLE;
  const serverAnswered = server.kind === "ok" && server.available === true;

  const rows: StockHit[] = [];
  const seen = new Set<string>();
  if (serverAnswered) {
    for (const h of server.items) {
      if (seen.has(h.code)) continue;
      seen.add(h.code);
      rows.push(h);
    }
  }
  for (const h of local) {
    if (seen.has(h.code)) continue;
    seen.add(h.code);
    rows.push(h);
  }

  if (serverAnswered) {
    // 서버가 0건이라고 답한 회만 그 사유를 적는다. 손박음 목록에서 걸린 줄이
    // 있으면 「결과 없음」 이 거짓이 되므로 아무 말도 안 한다.
    const note = rows.length === 0 ? server.reason : "";
    return { rows, note, searchedAll: true };
  }

  if (server.kind === "loading" || server.kind === "idle") {
    return { rows, note: "", searchedAll: false };
  }

  const why = server.reason || SEARCH_UNREACHED_NOTE;
  // ★찾은 범위를 ⟪실제로 가진 것⟫ 으로만 적는다★ 기본 종목이 0개인 화면에
  //   「기본 종목 안에서만 찾았습니다」 를 적으면 그 문장 자체가 거짓이다.
  const hasScope = input.localScope !== false;
  return {
    rows,
    note: hasScope
      ? `${why} 지금은 이 화면에 들어 있는 기본 종목 안에서만 찾았습니다.`
      : why,
    searchedAll: false,
  };
}

/**
 * 엔터를 눌렀을 때 고를 종목. ★어제 되던 둘을 그대로 둔다★ —
 * ⑴ 6자리 코드 ⑵ 이름이 정확히 같은 줄. 거기에 ⑶ 줄이 하나뿐이면 그 줄을 더한다.
 * 고를 수 없으면 `null` — ★아무 종목도 지어내지 않는다★.
 */
export function resolveStockQuery(query: string, rows: StockHit[]): StockHit | null {
  const q = (query || "").trim();
  if (!q) return null;
  const list = Array.isArray(rows) ? rows : [];
  if (CODE_RE.test(q)) {
    return list.find((r) => r.code === q) ?? { code: q, name: q, market: "", caution: "", local: false };
  }
  const exact = list.find((r) => r.name.toLowerCase() === q.toLowerCase());
  if (exact) return exact;
  if (list.length === 1) return list[0];
  return null;
}

/**
 * aiBriefingBoxView — 「📊 오늘 시장 브리핑」·「📈 AI 분석 종목」 두 상자가
 * ★무슨 말을 할 수 있는가★ 를 정하는 한 벌 (순수 · 웹)
 *
 * ★종전 결함 — 2026-10-17 에 소스로 셌다(§178 · 추측 0건)★
 *  두 상자는 ⟪같은 한 번의 조회⟫(`GET /api/ai/report/morning`)에서 나온다.
 *  그런데 `AIReport.tsx` 의 갈래는 각각 ★둘★ 이었다 ::
 *    브리핑 :: `briefing ? (…내용 또는 "데이터 없음") : !loading ? "데이터 없음" : null`
 *    종목   :: `briefing && recs.length > 0 ? 표 : !loading ? "추천 종목 없음" : null`
 *  ⟪적을 것이 0개⟫ 가 되는 길은 그보다 많고, 그 가운데 ⟪정말 없다⟫ 는 하나뿐이다.
 *
 *  ⑴ ★조회가 실패한 회★ `loadAll` 은 `Promise.allSettled` 로 셋을 부르는데
 *    `if (briefingData.status === "fulfilled")` 일 때만 `setBriefing` 을 부르고
 *    ★`else` 가 0줄★ 이었다 ⇒ 401·500·타임아웃·네트워크 끊김이면 씨앗값 `null` 이
 *    그대로 남아 ⟪데이터 없음⟫ 으로 나갔다. ★빨강 띠도 안 뜬다★ — `error` 를 세우는
 *    자리는 바깥 `catch` 하나인데 `allSettled` 는 ⟪절대 reject 하지 않는다⟫
 *    (그 셋에 대해 그 `catch` 는 죽은 코드다 · 형제 `aiAnomalyBoxView` 가 센 그것).
 *  ⑵ ★서버가 「못 살펴봤다」 고 말한 회(HTTP 200)★ `app/api/routes/ai.py:169~177` 은
 *    FDR 일봉을 한 종목도 못 받으면 `source: "unavailable"` ·
 *    `notice: "시세 실데이터를 가져오지 못했습니다 — 추정치로 대체하지 않습니다."` ·
 *    `top_recommendations: []` 를 보낸다. ⟹ ★한 종목도 살펴보지 않은 응답★ 이
 *    화면에서 ⟪데이터 없음⟫·⟪추천 종목 없음⟫ 과 똑같이 생겼다.
 *  ⑶ ★일부만 살펴본 회★ 같은 라우트가 성공한 회에도 `unavailable: [코드…]` 로
 *    ⟪시세를 못 받아 빠진 종목⟫ 을 적어 보낸다(`:167`·`:220`). 「추천 종목 없음」 은
 *    ★살펴본 종목에 대해서만★ 참인데 상자는 그 범위를 0글자로 말했다.
 *  ⑷ ★본문 꼴을 모르는 200★ (프록시가 HTML 오류쪽을 200 으로 주는 회) 도
 *    ⟪데이터 없음⟫ 이 됐다 — ⟪없다⟫ 가 아니라 ⟪읽지 못했다⟫ 다.
 *
 * ★왜 위험한가★ 「추천 종목 없음」 은 ⟪오늘은 살 만한 것이 없다⟫ 는 ★판단⟫ 으로
 *  읽힌다 — 고객이 그 글자를 보고 매매를 쉰다. 서버가 아무것도 못 본 회와
 *  로그인이 풀린 회를 ⟪오늘의 판단⟫ 으로 읽게 하는 것이 §178 이 금지하는 그것이다.
 *
 * ★새 어휘를 지어내지 않았다★ 갈래·글자꼴은 형제 `aiAnomalyBoxView` 를 그대로
 *  따르고(그쪽이 `instanceListEmptyState` 에서 가져온 꼴이다), ⟪정말 0개⟫ 인 회의
 *  글자(「데이터 없음」·「추천 종목 없음」)는 ★종전 그대로★ 다.
 */

/** 조회가 어떻게 끝났는가 — ⟪0개⟫ 와 ⟪모름⟫ 을 가르는 유일한 근거다. */
export type AiBriefingLoad =
  /** 아직 답을 기다린다. */
  | { kind: "loading" }
  /** 답을 못 받았다(HTTP 실패 · 네트워크 끊김 · 본문이 JSON 이 아님). 모르면 `status: null`. */
  | { kind: "failed"; status?: number | null }
  /** 답을 받았다 — 본문은 `raw` 다. */
  | { kind: "ok"; raw: unknown };

/** 이 한 벌을 쓰는 상자. 글자의 ⟪머리말⟫ 만 다르다. */
export type AiBriefingBoxId = "briefing" | "stocks";

export type AiBriefingBoxKind =
  /** 그릴 것이 있다 — 안내를 그리지 않는다. */
  | "rows"
  /** 받아 오는 중이다. */
  | "loading"
  /** 못 받았다 — ⟪없다⟫ 고 말하지 않는다. */
  | "failed"
  /** 받았는데 ★한 종목도 살펴보지 못한★ 응답이다(`source: "unavailable"`). */
  | "notChecked"
  /** 받았는데 본문 꼴을 모른다 — ⟪없다⟫ 가 아니라 ⟪읽지 못했다⟫ 다. */
  | "shapeUnknown"
  /** 살펴봤고 정말로 적을 것이 0개다. ★종전 글자는 이 회에만★ */
  | "empty";

export interface AiBriefingBoxView {
  kind: AiBriefingBoxKind;
  /** 상자에 찍을 한 줄. `rows` 면 빈 글자(안내를 그리지 않는다). */
  text: string;
  /**
   * ⟪살펴보지 못한 종목⟫ 을 짚는 꼬리말. 서버가 `unavailable` 에 적어 보낸 회에만
   * 길이가 있다 — 지어내지 않는다(§178).
   */
  note: string;
}

/** 상자마다 ⟪무엇을⟫ 못 받았는지 — 머리말은 그 상자의 이름에서 가져온다. */
const HEAD: Record<AiBriefingBoxId, string> = {
  briefing: "시장 브리핑",
  stocks: "분석 종목",
};

/** ★살펴봤고 0개★ 인 회에만 쓰는 종전 글자. 한 글자도 바꾸지 않는다. */
const EMPTY_TEXT: Record<AiBriefingBoxId, string> = {
  briefing: "데이터 없음",
  stocks: "추천 종목 없음",
};

export const briefingNoteLoading = (box: AiBriefingBoxId): string =>
  `${HEAD[box]}을 불러오는 중…`;
export const briefingNoteFailed = (box: AiBriefingBoxId): string =>
  `${HEAD[box]}을 불러오지 못했습니다 — 잠시 후 다시 시도해주세요.`;
/** 서버가 ⟪한 종목도 못 살펴봤다⟫ 고 말한 회(HTTP 200 · `source: "unavailable"`). */
export const briefingNoteNotChecked = (box: AiBriefingBoxId): string =>
  `${HEAD[box]}을 내지 못했습니다 — 시세를 받지 못해 한 종목도 살펴보지 못했습니다.`;
export const briefingNoteShapeUnknown = (box: AiBriefingBoxId): string =>
  `${HEAD[box]}을 읽지 못했습니다 — 서버가 보낸 내용을 표시할 수 없습니다.`;
export const briefingNoteEmpty = (box: AiBriefingBoxId): string => EMPTY_TEXT[box];

const asDict = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;

/** `unavailable` 에 적힌 ⟪살펴보지 못한 종목코드⟫ 만 꺼낸다(글자인 것만). */
export function briefingUncheckedCodes(raw: unknown): string[] {
  const arr = asDict(raw)?.unavailable;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter((c) => c.length > 0);
}

/** 이 응답이 ⟪한 종목도 살펴보지 못한⟫ 것인가 — 서버가 `source` 로 직접 말한다. */
export function briefingNotChecked(raw: unknown): boolean {
  return asDict(raw)?.source === "unavailable";
}

/**
 * 받은 본문이 ⟪브리핑⟫ 꼴인가 — 서버가 두 갈래 모두에 싣는 칸이 하나라도 있으면
 * 참이다(`source` · `top_recommendations` · 구버전 `recommendations`).
 * 그 밖은 ⟪읽지 못했다⟫ 다(0개가 아니다 · §178).
 */
export function briefingShapeKnown(raw: unknown): boolean {
  const d = asDict(raw);
  if (!d) return false;
  return (
    typeof d.source === "string" ||
    Array.isArray(d.top_recommendations) ||
    Array.isArray(d.recommendations)
  );
}

export interface AiBriefingBoxInput {
  /** 이 상자가 지금 그릴 것이 있는가. */
  hasContent: boolean;
  /** 조회가 어떻게 끝났는가. */
  load: AiBriefingLoad;
  /** 어느 상자인가. */
  box: AiBriefingBoxId;
}

export function aiBriefingBoxView(input: AiBriefingBoxInput): AiBriefingBoxView {
  const box = input.box;
  const plain = (kind: AiBriefingBoxKind, text: string, note = ""): AiBriefingBoxView => ({
    kind,
    text,
    note,
  });

  // ★데이터가 플래그보다 먼저다★ 그릴 것이 있으면 안내를 그리지 않는다
  //   (다시 불러오는 중에 ⟪이미 보여 준 브리핑⟫ 을 안내로 덮지 않는다).
  //   다만 ⟪일부만 살펴본⟫ 회의 범위는 꼬리말로 남긴다 — 그 표가 ⟪전부⟫ 가 아니다.
  const load = input.load;
  const unchecked = load && load.kind === "ok" ? briefingUncheckedCodes(load.raw) : [];
  const uncheckedNote =
    unchecked.length > 0
      ? `살펴보지 못한 종목 ${unchecked.length}개: ${unchecked.join(", ")}`
      : "";

  if (input.hasContent) return plain("rows", "", uncheckedNote);

  if (!load || load.kind === "loading") return plain("loading", briefingNoteLoading(box));
  if (load.kind === "failed") {
    // 사유를 지어내지 않는다 — 아는 것이 상태코드뿐이면 그것만 적는다.
    const tail = typeof load.status === "number" ? ` (HTTP ${load.status})` : "";
    return plain("failed", `${briefingNoteFailed(box)}${tail}`);
  }

  if (!briefingShapeKnown(load.raw)) {
    return plain("shapeUnknown", briefingNoteShapeUnknown(box));
  }
  if (briefingNotChecked(load.raw)) {
    return plain("notChecked", briefingNoteNotChecked(box), uncheckedNote);
  }

  // ★여기만 ⟪살펴봤고 0개⟫ 다★ 다만 ⟪일부만 살펴본⟫ 회에는 그 범위를 꼬리말로 적는다.
  return plain("empty", briefingNoteEmpty(box), uncheckedNote);
}

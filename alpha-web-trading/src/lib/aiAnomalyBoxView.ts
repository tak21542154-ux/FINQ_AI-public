/**
 * aiAnomalyBoxView — 「🔍 이상 감지 알림」 상자가 ★무슨 말을 할 수 있는가★ 를 정하는 한 벌
 * (순수 · 웹)
 *
 * ★종전 결함 — 2026-10-17 에 소스로 셌다(§178 · 추측 0건)★
 *  이 상자의 갈래는 `AIReport.tsx` 에서 ★둘★ 이었다 ::
 *    `anomalies.length > 0 ? 상자들 : !loading ? "✓ 현재 이상 감지 없음"(초록) : null`
 *  그런데 ⟪줄이 0개⟫ 가 되는 길은 ★다섯⟫ 이다 — 그 가운데 ⟪정말 이상이 없다⟫ 는
 *  ★하나뿐★ 이고, 나머지 넷에서도 고객은 ★초록 체크의 「이상 감지 없음」★ 을 봤다.
 *
 *  ⑴ ★조회가 실패한 회★ `loadAll` 은 `Promise.allSettled` 로 셋을 부르고
 *    `if (anomalyData.status === "fulfilled")` 일 때만 `setAnomalies` 를 부른다 ⇒
 *    401·500·타임아웃·네트워크 끊김이면 씨앗값 `[]` 가 그대로 남는다. ★그리고
 *    빨강 띠도 안 뜬다★ — `error` 를 세우는 자리는 바깥 `catch` 하나인데
 *    `allSettled` 는 ⟪절대 reject 하지 않는다⟫ (그 셋에 대해 그 `catch` 는 죽은 코드다).
 *  ⑵ ★서버가 「못 살펴봤다」 고 말한 회(HTTP 200)★ `app/api/routes/ai.py:280~332` 의
 *    그 라우트는 FDR 일봉을 못 받으면 `stocks == []` 이라 `detect_batch` 를
 *    ⟪아예 부르지 않고⟫ `source: "unavailable"` · `anomalies: []` 를 보낸다.
 *    ⟹ ★한 종목도 살펴보지 않은 응답⟫ 이 화면에서 ⟪이상 없음⟫ 과 똑같이 생겼다.
 *  ⑶ ★일부만 살펴본 회★ 같은 라우트가 `unavailable: [코드…]` 로 ⟪빠진 종목⟫ 을
 *    적어 보낸다(기본 5종목 중 2종목이 빠질 수 있다). 「이상 없음」 은 ★살펴본
 *    종목에 대해서만★ 참인데 상자는 그 범위를 0글자로 말했다.
 *  ⑷ ★적을 것이 0글자인 원소만 온 회★ `aiAnomalyRows` 가 (옳게) 그 원소를 버리면
 *    `total_anomalies` 가 9건이어도 줄이 0개가 된다 — ⟪이상 없음⟫ 이 아니다.
 *  ⑸ 정말 0건인 회 ← ★여기서만 초록 체크를 쓴다★
 *
 * ★왜 위험한가★ 이 상자의 이름은 「이상 감지 알림」 이다. 초록 ✓ 는 ⟪살펴봤고
 *  괜찮다⟫ 는 ★확언★ 으로 읽힌다 — 2026-10-15 운영에는 이상 9건(HIGH 4건 ·
 *  「005930 가격 급락 — 5봉 내 -19.61%」)이 떠 있었다. 모르는 것을 ⟪없다⟫ 고
 *  말하는 것이 §178 이 금지하는 바로 그것이다.
 *
 * ★새 어휘를 지어내지 않았다★
 *  · ⟪불러오는 중⟫·⟪못 받음⟫ 의 글자꼴은 이 앱이 같은 두 갈래에 이미 쓰는
 *    `instanceListEmptyState.ts`(`…을 불러오는 중…` / `…을 불러오지 못했습니다 —
 *    잠시 후 다시 시도해주세요.`)를 ⟪이상 감지⟫ 로 옮긴 것이다.
 *  · 실패 사유 한 줄은 이 앱의 `apiFailReason` 과 같은 규칙으로 ⟪상태코드를 그대로⟫
 *    적는다 — 없는 사유를 지어내지 않는다.
 */

/** 조회가 어떻게 끝났는가 — ⟪0건⟫ 과 ⟪모름⟫ 을 가르는 유일한 근거다. */
export type AiAnomalyLoad =
  /** 아직 답을 기다린다. */
  | { kind: "loading" }
  /** 답을 못 받았다(HTTP 실패 · 네트워크 끊김 · 본문이 JSON 이 아님). 모르면 `status: null`. */
  | { kind: "failed"; status?: number | null }
  /** 답을 받았다 — 본문은 `raw` 다. */
  | { kind: "ok"; raw: unknown };

export type AiAnomalyBoxKind =
  /** 그릴 줄이 있다 — 안내를 그리지 않는다. */
  | "rows"
  /** 받아 오는 중이다. */
  | "loading"
  /** 못 받았다 — ⟪이상 없음⟫ 이라 말하지 않는다. */
  | "failed"
  /** 받았는데 ★한 종목도 살펴보지 못한⟫ 응답이다(`source: "unavailable"`). */
  | "notChecked"
  /** 받았는데 적을 수 있는 줄이 0개다 — 서버는 이상이 있다고 말했다(칸 이름·본문 문제). */
  | "rowsDropped"
  /** 살펴봤고 정말로 이상이 0건이다. ★초록 체크는 이 회에만★ */
  | "clear";

export interface AiAnomalyBoxView {
  kind: AiAnomalyBoxKind;
  /** 상자에 찍을 한 줄. `rows` 면 빈 글자(안내를 그리지 않는다). */
  text: string;
  /**
   * ⟪살펴보지 못한 종목⟫ 을 짚는 꼬리말. 서버가 `unavailable` 에 적어 보낸 회에만
   * 길이가 있다 — 지어내지 않는다(§178).
   */
  note: string;
  /** 초록 ✓ 를 붙이는가 — ★`clear` 한 회에만 참★ 이다. */
  allClear: boolean;
}

/** 못 받은 회의 글자 — `instanceListEmptyState` 와 같은 꼴이다. */
export const ANOMALY_NOTE_LOADING = "이상 감지 결과를 불러오는 중…";
export const ANOMALY_NOTE_FAILED =
  "이상 감지 결과를 불러오지 못했습니다 — 잠시 후 다시 시도해주세요.";
/** 서버가 ⟪한 종목도 못 살펴봤다⟫ 고 말한 회(HTTP 200 · `source: "unavailable"`). */
export const ANOMALY_NOTE_NOT_CHECKED =
  "이상 감지를 실행하지 못했습니다 — 시세를 받지 못해 한 종목도 살펴보지 못했습니다.";
/** 서버는 이상이 있다는데 적을 수 있는 줄이 0개인 회. */
export const ANOMALY_NOTE_ROWS_DROPPED =
  "이상 감지 결과를 읽지 못했습니다 — 서버가 보낸 내용을 표시할 수 없습니다.";
/** ★살펴봤고 0건★ 인 회에만 쓰는 확언. 종전 글자를 그대로 둔다. */
export const ANOMALY_NOTE_CLEAR = "현재 이상 감지 없음";

const asDict = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;

/** `unavailable` 에 적힌 ⟪살펴보지 못한 종목코드⟫ 만 꺼낸다(글자인 것만). */
export function anomalyUncheckedCodes(raw: unknown): string[] {
  const d = asDict(raw);
  const arr = d?.unavailable;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter((c) => c.length > 0);
}

/** 서버가 센 이상 건수(`total_anomalies`). 모르면 `null` — 0 으로 바꿔 적지 않는다. */
export function anomalyServerTotal(raw: unknown): number | null {
  const v = asDict(raw)?.total_anomalies;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** 이 응답이 ⟪한 종목도 살펴보지 못한⟫ 것인가 — 서버가 `source` 로 직접 말한다. */
export function anomalyNotChecked(raw: unknown): boolean {
  return asDict(raw)?.source === "unavailable";
}

/**
 * 받은 본문이 ⟪이상 목록⟫ 꼴인가 — 배열 그대로이거나, `anomalies` 배열을 품은 사전.
 * 그 밖은 ⟪읽지 못했다⟫ 다(0건이 아니다 · §178).
 */
export function anomalyShapeKnown(raw: unknown): boolean {
  if (Array.isArray(raw)) return true;
  const d = asDict(raw);
  return !!d && Array.isArray(d.anomalies);
}

export interface AiAnomalyBoxInput {
  /** 지금 그릴 수 있는 줄 수(`aiAnomalyRows` 가 낸 것). */
  rowCount: number;
  /** 조회가 어떻게 끝났는가. */
  load: AiAnomalyLoad;
}

export function aiAnomalyBoxView(input: AiAnomalyBoxInput): AiAnomalyBoxView {
  const plain = (kind: AiAnomalyBoxKind, text: string, note = ""): AiAnomalyBoxView => ({
    kind,
    text,
    note,
    allClear: false,
  });

  // ★데이터가 플래그보다 먼저다★ 그릴 줄이 있으면 안내를 그리지 않는다
  //   (다시 불러오는 중에 ⟪이미 보여 준 이상⟫ 을 안내로 덮지 않는다).
  if ((input.rowCount ?? 0) > 0) return plain("rows", "");

  const load = input.load;
  if (!load || load.kind === "loading") return plain("loading", ANOMALY_NOTE_LOADING);
  if (load.kind === "failed") {
    const status = load.status;
    // 사유를 지어내지 않는다 — 아는 것이 상태코드뿐이면 그것만 적는다.
    const tail = typeof status === "number" ? ` (HTTP ${status})` : "";
    return plain("failed", `${ANOMALY_NOTE_FAILED}${tail}`);
  }

  // ★받은 본문이 ⟪이상 목록⟫ 꼴이 아니면 ⟪0건⟫ 이라 단정하지 않는다★
  //   (프록시의 HTML 오류쪽·빈 본문이 200 으로 오는 회가 있다 — 그 회에 초록 체크를
  //    찍으면 ⟪살펴봤다⟫ 는 거짓이 된다).
  if (!anomalyShapeKnown(load.raw)) {
    return plain("rowsDropped", ANOMALY_NOTE_ROWS_DROPPED);
  }

  const unchecked = anomalyUncheckedCodes(load.raw);
  const uncheckedNote =
    unchecked.length > 0
      ? `살펴보지 못한 종목 ${unchecked.length}개: ${unchecked.join(", ")}`
      : "";

  if (anomalyNotChecked(load.raw)) {
    return plain("notChecked", ANOMALY_NOTE_NOT_CHECKED, uncheckedNote);
  }

  // 서버는 이상이 있다는데 적을 줄이 0개다 — ⟪없다⟫ 가 아니다(칸 이름·본문 문제).
  const total = anomalyServerTotal(load.raw);
  if (total !== null && total > 0) {
    return plain("rowsDropped", ANOMALY_NOTE_ROWS_DROPPED, uncheckedNote);
  }

  // ★여기만 ⟪살펴봤고 0건⟫ 이다★ 다만 ⟪일부만 살펴본⟫ 회에는 그 범위를 꼬리말로 적는다.
  return {
    kind: "clear",
    text: ANOMALY_NOTE_CLEAR,
    note: uncheckedNote,
    allClear: true,
  };
}

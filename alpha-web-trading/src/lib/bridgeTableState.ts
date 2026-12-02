/**
 * bridgeTableState — 웹 트레이딩 「잔고」·「체결」·「미체결」 표가 ⟪브릿지에 못 물어본 것⟫ 을
 * 「없습니다」 라고 단정하지 않는다는 판정(§178).
 *
 * ★왜 있나 — 세 표가 ⟪못 받은 것⟫ 과 ⟪받았고 0건⟫ 을 같은 글자로 적었다★
 * `Portfolio.tsx` 는 세 상태를 `BridgeHolding[] | null` 로 들고 `?? []` 로 뭉갰다.
 * 브릿지(키움 OCX, 고객 PC)가 안 떠 있으면 `fetch` 가 `catch` 로 떨어지고(`/chejan` 은
 * 3초 타임아웃), 떠 있어도 키움에 로그인 전이면 본문이 `{"ok":false,"error":"not connected"}`
 * 다(`broker_bridge/bridge_server.py:1075`·`:1100`·`:1108`). 그 세 회 전부 상태가
 * `null` 로 남아 표가 ★「보유 종목이 없습니다」·「체결 내역이 없습니다」·
 * 「미체결 주문이 없습니다」 를 단정★ 했다 — ⟪✅⟫ 아이콘까지 붙여서다.
 * ⇒ 고객은 ⟪진짜로 0건인 계좌⟫ 와 ⟪브릿지가 안 떠서 못 물어본 계좌⟫ 를 구별할 길이 0개였다.
 *
 * ★같은 화면이 스스로와 어긋나 있었다★ 바로 위 요약 두 칸은 `balanceSummaryView` 한 벌이
 * ⟪못 받은 회⟫ 에 `—` 와 사유를 적는다(그 파일 머리말 ⑶ 이 「바로 아래 표는 ⟪비었다⟫ 고
 * 적는다」 고 ★남은 자리로 적어 두었다★). 이 한 벌이 그 표 쪽을 맞춘다.
 *
 * ★⟪잰 0⟫ 은 삼키지 않는다★ 브릿지가 `{"ok":true,"holdings":[]}` 로 답한 회는
 * ★참으로 0건★ 이다 — 종전 글자(아이콘까지) 그대로 적는다.
 *
 * ★`/balance` 캐시 갈래를 ⟪0건⟫ 으로 읽지 않는다★ 그 라우트는 캐시가 비어 있어도
 * `ok` 를 참으로 세워 보낸다(`bridge_server.py:1080~1081` — `bal["ok"] = True`).
 * 배경 갱신이 아직 안 돌았으면 그 본문에 `holdings` 칸이 ★아예 없다★ ⇒ 칸이 없는 회는
 * ⟪0건⟫ 이 아니라 ⟪아직 못 읽었다⟫ 다.
 *
 * ★토큰은 안 붙였다 — 세었다★ 브릿지는 Bearer 를 요구하지 않는다(`bridge_server.py` 의
 * GET 갈래에 인증 의존성이 0건 · `BRIDGE_INTERNAL_TOKEN` 은 ⟪브릿지가 백엔드로 나갈 때⟫
 * 쓰는 `X-Bridge-Token`(`:1274`)이다). 그래서 이 한 벌은 주소·헤더를 ★0글자★ 바꾼다.
 */

/** 모르는 회에 쓰는 아이콘 — 이 앱이 이미 쓰는 경고 글자다(새 아이콘 0개). */
export const BRIDGE_UNKNOWN_ICON = "⚠"

/** 브릿지를 부르는 이름 — `balanceSummaryView` 와 같은 낱말을 쓴다. */
export const BRIDGE_NAME = "키움 OCX 브리지(고객 PC)"

export type BridgeTableKey = "balance" | "executed" | "pending"

/** 표마다 ⟪정말 0건인 회⟫ 에 적는 글자 — 종전 화면의 그 글자 그대로다. */
export const BRIDGE_TABLE_EMPTY: Record<
  BridgeTableKey,
  { icon: string; title: string; hint: string }
> = {
  balance: {
    icon: "📦",
    title: "보유 종목이 없습니다",
    hint: "매수가 체결되면 보유 종목과 실시간 손익이 표시됩니다.",
  },
  executed: {
    icon: "🧾",
    title: "체결 내역이 없습니다",
    hint: "오늘 체결된 주문이 여기에 시간순으로 표시됩니다.",
  },
  pending: {
    icon: "✅",
    title: "미체결 주문이 없습니다",
    hint: "체결 대기 중인 주문이 있으면 여기에 표시됩니다.",
  },
}

/** 표마다 ⟪무엇을⟫ 못 받았는지 — 사유 문장에 쓰는 낱말. */
const SUBJECT: Record<BridgeTableKey, string> = {
  balance: "잔고",
  executed: "체결 내역",
  pending: "미체결 주문",
}

/** 응답 본문에서 목록이 실려 오는 칸 이름(브릿지 라우트와 같다). */
export const BRIDGE_TABLE_FIELD: Record<BridgeTableKey, string> = {
  balance: "holdings",
  executed: "executions",
  pending: "chejan",
}

/**
 * 화면이 손에 쥔 상태. ⟪아직 못 물어봤다⟫·⟪못 닿았다⟫·⟪브릿지가 거절했다⟫·
 * ⟪모양을 못 읽었다⟫·⟪받았다⟫ 가 서로 다른 것이다.
 */
export type BridgeLoad<T> =
  | { kind: "loading" }
  | { kind: "ok"; rows: T[] }
  /** `fetch` 가 터졌다 — 브릿지가 안 떠 있거나 타임아웃이다. */
  | { kind: "offline" }
  /** 본문이 `{"ok":false,…}` — 브릿지가 적어 보낸 사유가 있다. */
  | { kind: "refused"; reason?: string }
  /** `ok` 는 참인데 그 목록 칸을 읽을 수 없다(칸이 없거나 배열이 아니다). */
  | { kind: "unreadable" }

export type BridgeEmpty = { icon: string; title: string; hint: string }

export type BridgeTableView<T> = {
  rows: T[]
  /** 행이 0개일 때 적을 말. 행이 있으면 `null`(아무 말도 안 한다). */
  empty: BridgeEmpty | null
}

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

/**
 * 브릿지 응답 본문 한 개 → 상태. ★`ok` 가 참이고 그 칸이 배열인 회만 ⟪받았다⟫ 다★
 * (종전 화면의 `if (d.ok && d.executions)` 는 ⟪아니었다⟫ 를 전부 `null` 로 뭉갰다).
 */
export function readBridgeTable<T>(raw: unknown, key: BridgeTableKey): BridgeLoad<T> {
  if (!raw || typeof raw !== "object") return { kind: "unreadable" }
  const r = raw as Record<string, unknown>
  if (r.ok !== true) return { kind: "refused", reason: text(r.error) ?? undefined }
  const list = r[BRIDGE_TABLE_FIELD[key]]
  if (!Array.isArray(list)) return { kind: "unreadable" }
  return { kind: "ok", rows: list as T[] }
}

/** 못 받은 회에 적을 사유. ★「없습니다」 라고 단정하지 않는다★ */
function unknownEmpty(key: BridgeTableKey, load: BridgeLoad<unknown>): BridgeEmpty {
  const what = SUBJECT[key]
  const tail = "0건이라는 뜻이 아닙니다."
  if (load.kind === "offline") {
    return {
      icon: BRIDGE_UNKNOWN_ICON,
      title: `${what}을 가져오지 못했습니다`,
      hint: `${BRIDGE_NAME}에 연결되지 않았습니다 — 브릿지를 실행한 뒤 다시 열어 주세요. ${tail}`,
    }
  }
  if (load.kind === "refused") {
    return {
      icon: BRIDGE_UNKNOWN_ICON,
      title: `${what}을 가져오지 못했습니다`,
      // ★사유를 지어내지 않는다★ 브릿지가 적어 보낸 말이 있으면 그것을, 없으면 침묵한다.
      hint: (load.reason ? `브릿지가 답한 사유: ${load.reason}. ` : `${BRIDGE_NAME}가 ${what}을 내주지 않았습니다. `) + tail,
    }
  }
  return {
    icon: BRIDGE_UNKNOWN_ICON,
    title: `${what}을 읽지 못했습니다`,
    hint: `${BRIDGE_NAME}가 답했지만 ${what} 목록 칸이 응답에 없습니다 — 아직 조회되지 않았을 수 있습니다. ${tail}`,
  }
}

/** 표 한 개가 그릴 것. 행이 있으면 사유를 적지 않는다. */
export function bridgeTableView<T>(key: BridgeTableKey, load: BridgeLoad<T>): BridgeTableView<T> {
  if (load.kind === "loading") {
    return {
      rows: [],
      empty: {
        icon: BRIDGE_UNKNOWN_ICON,
        title: `${SUBJECT[key]}을 불러오는 중입니다`,
        hint: `${BRIDGE_NAME}의 응답을 기다리고 있습니다.`,
      },
    }
  }
  if (load.kind !== "ok") return { rows: [], empty: unknownEmpty(key, load) }
  if (load.rows.length === 0) return { rows: load.rows, empty: BRIDGE_TABLE_EMPTY[key] }
  return { rows: load.rows, empty: null }
}

/**
 * 요약 한 벌(`balanceSummaryView`)에 넘길 꼴 — ★`null` = 못 받았다★ 를 그대로 지킨다
 * (그 한 벌이 `null` 과 `[]` 를 다르게 읽는다 · 이 함수가 `?? []` 를 하지 않는 사유다).
 */
export function bridgeRows<T>(load: BridgeLoad<T>): T[] | null {
  return load.kind === "ok" ? load.rows : null
}

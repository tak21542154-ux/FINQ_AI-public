/**
 * themeWatchlist — 웹 트레이딩 「테마」 화면의 ⟪관심테마⟫ 탭이 ★실제로 관심 테마만
 * 보여 준다★ 는 판정과 글자 한 벌.
 *
 * ★왜 있나 — 그 탭은 ⟪버튼만 켜지고 아무것도 안 했다⟫★
 * `grep -n "\btab\b" src/components/ThemeScreen.tsx` 가 ★다섯 줄★ 이었고 그 중
 * 하나가 `useState` 선언, 나머지 ★넷이 전부 ⟪버튼 색칠⟫★ 이었다
 * (`fontWeight`·`backgroundColor`·`color`·`borderBottom`).
 * ⇒ 「관심테마」 를 눌러 그 칸이 빨갛게 켜져도 아래 표는 ★실시간 테마순위 그대로★ 였다 —
 * 화면이 「관심테마」 라고 적어 두고 ★전체 순위를 보여 줬다★.
 * 형제 조각 `candlePeriod`(주봉·월봉 버튼)와 ★같은 병★ 이다.
 *
 * ★서버에 관심테마 칸이 없다 — 그래서 이 기기에 적는다(§178)★
 * `grep -rni "theme.*favorit\|favorit.*theme" alpha-backend/app` 가 ★0건★ 이라
 * 관심 테마를 담을 서버 칸이 없다. 없는 API 를 부르는 대신 ⟪이 브라우저⟫ 에 적고,
 * 화면이 그 사실을 ★숨기지 않는다★(기기마다 따로 쌓인다고 안내 글에 적는다).
 *
 * ★못 받은 회를 ⟪관심 테마가 없다⟫ 고 적지 않는다★ 목록을 못 받은 회
 * (`live === false`)에는 ⟪왜 못 받았는지⟫ 를 그대로 적는다 — 관심 등록이 지워진 것이
 * 아니다. 이 가름이 이 한 벌의 핵심이다.
 */
import type { ThemeNote, ThemeRankRow, ThemeRankView } from "./themeRankShape"

/** 이 브라우저에 관심 테마 ⟪번호⟫ 를 적어 두는 칸. */
export const THEME_FAV_STORAGE_KEY = "alpha_theme_favorites"

export type ThemeTabKey = "realtime" | "watchlist"

/** 탭 글자는 ★한 벌에서만★ 낸다 — 화면에 손박음이 생기면 둘이 갈린다. */
export const THEME_TABS: readonly { key: ThemeTabKey; label: string }[] = [
  { key: "realtime", label: "실시간 테마순위" },
  { key: "watchlist", label: "관심테마" },
]

/** 최소한의 저장소 모양 — 시험이 가짜를 끼울 수 있게 좁게 잡는다. */
export type ThemeFavStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const intOf = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v)
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v)
    if (Number.isFinite(n)) return Math.round(n)
  }
  return null
}

/**
 * 적어 둔 글자 → 번호 목록.
 * ★읽을 수 없는 것은 ⟪버린다⟫ — 지어내지 않는다★ 배열이 아니거나 JSON 이 깨졌으면
 * 빈 목록이다(예외를 던져 화면을 멈추지 않는다).
 */
export function parseThemeFavorites(raw: string | null | undefined): number[] {
  if (typeof raw !== "string" || raw.trim() === "") return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out: number[] = []
  for (const v of parsed) {
    const n = intOf(v)
    if (n === null) continue
    if (!out.includes(n)) out.push(n)
  }
  return out
}

export function serializeThemeFavorites(nos: readonly number[]): string {
  return JSON.stringify([...nos])
}

export function isThemeFavorited(nos: readonly number[], no: number): boolean {
  return nos.includes(no)
}

/** 누르면 켜지고 다시 누르면 꺼진다. ★넣은 순서를 지킨다★ */
export function toggleThemeFavorite(nos: readonly number[], no: number): number[] {
  const n = intOf(no)
  if (n === null) return [...nos]
  return nos.includes(n) ? nos.filter(x => x !== n) : [...nos, n]
}

export function loadThemeFavorites(store: ThemeFavStore | null | undefined): number[] {
  if (!store) return []
  try {
    return parseThemeFavorites(store.getItem(THEME_FAV_STORAGE_KEY))
  } catch {
    return []
  }
}

export function saveThemeFavorites(
  store: ThemeFavStore | null | undefined,
  nos: readonly number[],
): void {
  if (!store) return
  try {
    store.setItem(THEME_FAV_STORAGE_KEY, serializeThemeFavorites(nos))
  } catch {
    /* 사생활 보호 모드 등으로 적을 수 없는 브라우저가 있다 — 화면을 멈추지 않는다. */
  }
}

export type ThemeTabView = {
  rows: ThemeRankRow[]
  /** 행이 0개일 때 적을 말. 행이 있으면 `null`. */
  note: ThemeNote | null
  /** 하단 상태바가 적을 수. ⟪못 받은 회⟫ 는 수를 적지 않는다. */
  countText: string
}

/**
 * 고른 탭 + 받은 순위 + 이 기기의 관심 번호 → ★그 탭이 실제로 보여 줄 것★.
 *
 * ⑴ 「실시간 테마순위」 — 종전과 ★한 픽셀도 다르지 않다★(받은 행을 그대로 낸다).
 * ⑵ 「관심테마」 + 목록을 ★못 받은 회★ — 목록 쪽 사유를 그대로 적는다.
 * ⑶ 「관심테마」 + 관심 ★0개★ — 어떻게 담는지 적는다.
 * ⑷ 「관심테마」 + 관심은 있는데 이번 순위에 ★한 개도 없는 회★ — ⟪지워진 것이
 *    아니다⟫ 라고 적는다.
 */
export function themeTabView(
  tab: ThemeTabKey,
  view: ThemeRankView,
  favNos: readonly number[],
): ThemeTabView {
  if (tab !== "watchlist") {
    return {
      rows: view.rows,
      note: view.note,
      countText: view.live ? `총 ${view.rows.length}개 테마` : "테마 수를 아직 모릅니다",
    }
  }

  if (!view.live) {
    // ★못 받은 회다★ 관심 테마가 없다고 단정하지 않는다.
    return { rows: [], note: view.note, countText: "테마 수를 아직 모릅니다" }
  }

  const rows = view.rows.filter(r => favNos.includes(r.no))
  const countText = `관심 ${rows.length}개 / 받은 순위 ${view.rows.length}개`

  if (favNos.length === 0) {
    return {
      rows: [],
      note: {
        title: "관심 테마가 아직 없습니다",
        hint:
          "「실시간 테마순위」 탭에서 테마 이름 왼쪽의 ☆ 를 누르면 여기에 모입니다. " +
          "이 목록은 지금 쓰는 브라우저에만 저장되며, 다른 기기에는 따로 담아야 합니다.",
      },
      countText,
    }
  }

  if (rows.length === 0) {
    return {
      rows: [],
      note: {
        title: `담아 둔 관심 테마 ${favNos.length}개가 이번 순위에 없습니다`,
        hint:
          `서버가 보낸 이번 순위 ${view.rows.length}개 안에 그 테마가 들어 있지 않습니다 — ` +
          "관심 등록이 지워졌다는 뜻이 아닙니다.",
      },
      countText,
    }
  }

  return { rows, note: null, countText }
}

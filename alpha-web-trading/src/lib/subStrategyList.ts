/**
 * subStrategyList.ts — 「서브전략」 화면 왼쪽 ★전략 목록★ 이 ⟪못 받아 온 회⟫ 를
 * ⟪0건⟫ 이라고 단정하지 않는다는 계약(§178).
 *
 * ★왜 있는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★목록 조회의 실패를 ⟪통째로 버렸다⟫★ `SubStrategy.tsx` 의 `loadList` 는
 *    `catch { …silent… }`(주석 한 줄만 든 빈 catch) 였다 — 401(로그인 만료)·500(서버 조회 실패)·
 *    네트워크 끊김이 ★한 글자도 남기지 않고★ 사라졌다.
 *  ⑵ ★그 자리에 화면은 「전략 없음」 을 적었다★ `list.length === 0` 하나로 갈려 있어
 *    ⟪받아 오는 중⟫·⟪못 받아 왔다⟫·⟪정말 0건⟫ 이 ★모두 같은 글자★ 였다.
 *    ⇒ 고객은 ★제 전략이 사라진 줄 알고 같은 전략을 다시 만든다★ — 서브전략은
 *    [실행] 로 엔진에 걸리는 것이라 ⟪같은 전략 두 벌⟫ 이 될 수 있다.
 *  ⑶ ★서버는 진작부터 사유를 싣는다★ `GET /api/strategy/sub` 는
 *    `get_current_user` 를 끼고(`strategy_main_sub.py:408`) 실패하면
 *    `{"detail":"서브 전략 목록 조회 실패"}` 로 답한다 — 읽는 자리가 0곳이었다.
 *
 * ★어휘를 새로 짓지 않았다★ 글자 꼴은 이 앱이 이미 쓰는 두 벌을 따른다 —
 *  상태 갈래별 사유는 `settingsBridge.settingsLoadFailText` 꼴,
 *  ⟪0건⟫ 글자(「전략 없음」)는 ★종전 화면과 한 글자도 같다★.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·주문 전송·전략 변경이 ★0건★ 이다.
 *  판정과 글자만 낸다.
 */

/** 목록 조회가 지금 어느 회인가. */
export type SubStrategyListLoad =
  /** 아직 받아 오는 중(첫 조회·탭 변경 직후). */
  | { kind: "loading" }
  /** 받아 왔다 — `rows` 는 서버가 준 줄 수다. */
  | { kind: "ok"; rows: number }
  /** 못 받아 왔다. `status` 가 `null` 이면 응답 자체를 못 받았다(네트워크). */
  | { kind: "failed"; status: number | null }
  /** 받았는데 ⟪목록 칸⟫ 이 없었다 — 0건과 ★다르다★(§178). */
  | { kind: "badShape" };

/** 받아 오는 중. */
export const SUB_LIST_NOTE_LOADING = "전략 목록을 불러오는 중…";
/** 정말 0건인 회 — ★종전 화면의 그 글자 그대로★. */
export const SUB_LIST_NOTE_EMPTY = "전략 없음";

/**
 * 못 받아 온 사유. ⟪고객이 할 일⟫ 이 갈래마다 다르므로 갈라 적는다 —
 * 형제 한 벌 `settingsLoadFailText` 와 같은 꼴이다.
 */
export function subStrategyListFailText(status: number | null): string {
  if (status === null) return "서버에 닿지 못해 전략 목록을 불러오지 못했습니다 — 네트워크를 확인해주세요.";
  if (status === 401 || status === 403) return "로그인이 만료되어 전략 목록을 불러오지 못했습니다 — 다시 로그인해주세요.";
  if (status === 404) return "서버에 서브전략 경로가 없습니다(404) — 서버 버전을 확인해주세요.";
  return `서버가 전략 목록을 내주지 못했습니다(HTTP ${status}) — 잠시 후 다시 시도해주세요.`;
}

/** 받았는데 목록 칸이 없던 회 — ⟪0건⟫ 이라 단정하지 않는다. */
export const SUB_LIST_NOTE_BAD_SHAPE =
  "서버 응답에서 전략 목록을 찾지 못했습니다 — 잠시 후 다시 시도해주세요.";

export interface SubStrategyListView {
  /** `"rows"` 면 줄을 그린다. `"note"` 면 ★사유 한 줄★ 만 적는다. */
  kind: "rows" | "note";
  /** `kind === "rows"` 면 빈 글자다. */
  note: string;
  /** 사유가 ⟪고장⟫ 인가 — 색을 고르는 몫이다(⟪0건⟫·⟪받는 중⟫ 은 고장이 아니다). */
  failed: boolean;
}

/** 목록 영역이 그릴 것. ★⟪받는 중⟫·⟪못 받았다⟫·⟪0건⟫ 이 서로 다른 글자다★ */
export function subStrategyListView(load: SubStrategyListLoad): SubStrategyListView {
  if (load.kind === "loading") return { kind: "note", note: SUB_LIST_NOTE_LOADING, failed: false };
  if (load.kind === "failed")
    return { kind: "note", note: subStrategyListFailText(load.status), failed: true };
  if (load.kind === "badShape")
    return { kind: "note", note: SUB_LIST_NOTE_BAD_SHAPE, failed: true };
  if (load.rows <= 0) return { kind: "note", note: SUB_LIST_NOTE_EMPTY, failed: false };
  return { kind: "rows", note: "", failed: false };
}

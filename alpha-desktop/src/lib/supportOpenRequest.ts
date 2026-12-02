/**
 * supportOpenRequest — 「고객 게시판을 열어 달라」는 **한 번 쓰는 쪽지** (2026-09-11, 조각 ⓐ-2)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앱이 멈춘 화면(`AppErrorBoundary`)은 고객에게
 * 「앱의 「고객 게시판」에 붙여 넣어 주세요」라고 **이름만 말하고 끝난다**
 * (`CRASH_REPORT_NOTE`·`CRASH_KEPT_NOTE`). 그런데 그 게시판은 라우트가 아니라
 * 매매 화면 상단줄이 들고 있는 모달이고(`ToolTabsBar` 의 `showSupport`,
 * `SupportBoardPanel` 호출부는 그 1곳뿐 — grep 실측), 그 상단줄은 지금 **언마운트된
 * 트리 안**에 있다. 즉 오류 화면에서 게시판으로 갈 손잡이가 **0개**였다.
 *
 * ★왜 라우터를 안 쓰나★ 이 앱에는 라우터가 없다(`react-router`·`HashRouter` grep 0건).
 * 갈 수 있는 길은 **다시 띄우는 것**뿐이라, 오류 화면이 이 쪽지를 남기고
 * `location.reload()` 를 하면 새로 뜬 상단줄이 그 쪽지를 집어 게시판을 연다.
 *
 * ★§178 — 지어내지 않는다★
 * · 저장소가 막혀 쪽지를 **못 남기면 `false`** 를 돌려준다. 화면은 그때 「열겠다」고
 *   말하지 않고, 다시 뜬 뒤 어느 버튼을 누르면 되는지를 적는다.
 * · 쪽지는 **읽는 즉시 지운다**(한 번 쓰고 버린다). 안 지우면 다음에 앱을 열 때마다
 *   고객이 안 부른 게시판이 튀어나온다.
 * · 쪽지는 **3분**만 유효하다. 다시 뜬 화면이 로그인 화면이면 상단줄이 아직 없으므로
 *   (로그인해야 `TradingScreen` 이 뜬다) 로그인하고 오는 시간만 봐 준다. 그보다 오래된
 *   쪽지는 「아까 그 오류 때문에 눌렀다」고 볼 수 없다.
 * · 담는 것은 **누른 시각**과, 있을 때만 **게시판 글 번호** 둘뿐이다
 *   (2026-09-17, 조각 ⓐ-3‴). 오류 내용·계좌·종목을 여기 담지 않는다.
 */

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 오해하지 않고 그냥 버린다. */
export const SUPPORT_OPEN_REQUEST_KEY = 'finq.supportOpenRequest.v1'

/** 3분. 다시 뜬 앱이 로그인 화면이면 로그인하고 오는 시간까지만 기다린다. */
export const SUPPORT_OPEN_REQUEST_MAX_AGE_MS = 3 * 60 * 1000

/** `localStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/**
 * 저장된 글자 → 「지금 열어야 하는가」. 못 읽거나 오래됐으면 **false**.
 *
 * ★미래 시각은 봐 준다★ 고객이 PC 시계를 바꿨을 수 있다. 누른 것은 누른 것이라,
 * 시계 때문에 방금 누른 쪽지를 버리지 않는다. 반대쪽(오래된 것)만 버린다.
 */
export function parseSupportOpenRequest(
  raw: string | null | undefined,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): boolean {
  const maxAgeMs = opts.maxAgeMs ?? SUPPORT_OPEN_REQUEST_MAX_AGE_MS
  if (!raw) return false
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return false
  }
  if (!parsed || typeof parsed !== 'object') return false
  const atMs = (parsed as Record<string, unknown>).atMs
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false
  return nowMs - atMs <= maxAgeMs
}

/**
 * 「이 글을 펼친 채로 열어 달라」까지 담는다 (2026-09-17, 조각 ⓐ-3‴).
 *
 * ★번호를 지어내지 않는다(§178)★ 양의 정수가 아니면 `postId` 칸을 **아예 안 적는다.**
 * 빈 칸은 「번호를 모른다」는 뜻이고, 받는 쪽은 그때 목록을 연다 — 종전과 같은 동작이다.
 */
export function serializeSupportOpenRequest(nowMs: number, postId?: unknown): string {
  const id = supportOpenPostId(postId)
  return id === null
    ? JSON.stringify({ v: 1, atMs: nowMs })
    : JSON.stringify({ v: 1, atMs: nowMs, postId: id })
}

/** 글 번호로 쓸 수 있는 값인가. 아니면 `null` — 지어내지 않는다. */
export function supportOpenPostId(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return null
  if (!Number.isInteger(n) || n <= 0) return null
  return n
}

/** 집어 든 쪽지가 말하는 것. `open` 이 false 면 `postId` 는 언제나 `null`. */
export interface SupportOpenRequest {
  /** 지금 게시판을 열어야 하는가. */
  open: boolean
  /** 펼친 채로 열 글 번호. **모르면 `null`**(그때는 목록을 연다). */
  postId: number | null
}

/**
 * 저장된 글자 → 「열어야 하는가 · 어느 글을」.
 *
 * ★열 이유가 없으면 번호도 말하지 않는다★ 오래된 쪽지의 번호를 들고 가면, 고객이
 * 부르지도 않은 옛 글이 펼쳐진다.
 */
export function readSupportOpenRequest(
  raw: string | null | undefined,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): SupportOpenRequest {
  if (!parseSupportOpenRequest(raw, nowMs, opts)) return { open: false, postId: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(String(raw))
  } catch {
    return { open: true, postId: null }
  }
  if (!parsed || typeof parsed !== 'object') return { open: true, postId: null }
  return { open: true, postId: supportOpenPostId((parsed as Record<string, unknown>).postId) }
}

/** 브라우저 저장소가 아예 없거나 막힌 환경(스토리지 차단)에서는 `null`. */
function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage
    return s ? (s as unknown as StorageLike) : null
  } catch {
    return null
  }
}

function pick(storage?: StorageLike | null): StorageLike | null {
  return storage !== undefined ? storage : browserStorage()
}

/**
 * 「열어 달라」를 남긴다. **남기지 못하면 `false`** — 부른 쪽이 거짓말을 안 하게.
 */
export function requestSupportBoard(
  nowMs: number,
  storage?: StorageLike | null,
  opts: { postId?: unknown } = {},
): boolean {
  const s = pick(storage)
  if (!s) return false
  try {
    s.setItem(SUPPORT_OPEN_REQUEST_KEY, serializeSupportOpenRequest(nowMs, opts.postId))
    return true
  } catch {
    // 용량 초과·저장 차단.
    return false
  }
}

/**
 * 쪽지를 **집어 가며 지운다**. 오래됐어도 지운다 — 안 지우면 다음에 앱을 열 때마다
 * 고객이 안 부른 게시판이 튀어나온다.
 */
export function takeSupportBoardOpen(
  nowMs: number,
  storage?: StorageLike | null,
  opts: { maxAgeMs?: number } = {},
): SupportOpenRequest {
  const s = pick(storage)
  if (!s) return { open: false, postId: null }
  let raw: string | null = null
  try {
    raw = s.getItem(SUPPORT_OPEN_REQUEST_KEY)
  } catch {
    return { open: false, postId: null }
  }
  if (raw === null) return { open: false, postId: null }
  try {
    s.removeItem(SUPPORT_OPEN_REQUEST_KEY)
  } catch {
    // 못 지워도 판정은 그대로 한다(다음 번에 오래돼서 걸러진다).
  }
  return readSupportOpenRequest(raw, nowMs, opts)
}

/** 번호는 필요 없고 「열까 말까」만 묻는 자리용(로그인 화면). */
export function takeSupportBoardRequest(
  nowMs: number,
  storage?: StorageLike | null,
  opts: { maxAgeMs?: number } = {},
): boolean {
  return takeSupportBoardOpen(nowMs, storage, opts).open
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「어디를 펴고 열 것인가」 — 목록이 아니라 «글쓰기가 열린» 게시판
 * (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ · 폰 `ⓐ-2ᵐᵒᵇ²ᵇ¹` 의 PC 쌍둥이)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 이 쪽지를 남기는 곳은 크래시 화면 하나뿐이고
 * (`AppErrorBoundary.handleOpenBoard`), 로그인 화면은 그것을 들고 있다 다시 놓을 뿐이다
 * (`LoginScreen.enterMain`). 즉 **이 쪽지가 서면 언제나 「방금 앱이 멈췄다」**다.
 * 그런데 번호가 없는 회(= 접수를 안 했거나·실패했거나·서버가 `id` 를 안 준 회)에
 * 게시판은 `mode` 초기값 `{view:'list'}` 그대로 **내 글 목록**을 열었다
 * (`SupportBoardPanel.tsx:103`). 방금 난 오류를 한 번 눌러 글에 붙이는 칸
 * (`appendRecentErrorBlock`)에 닿으려면 거기서 [＋ 오류신고·건의 남기기] 를 **한 번 더**
 * 눌러 `openWrite()` 를 지나야 한다. 앱이 멈춰 화가 난 채로 [다시 시도하고 고객 게시판
 * 열기] 를 누른 고객에게 그 한 번이 더 있을 이유가 없다.
 *
 * ★폰은 이미 이렇게 한다★ `alpha-mobile/src/lib/supportOpenRequest.supportBoardHrefFor`
 * — 번호를 알면 그 글, 모르면 **글쓰기가 열린** 게시판이다. 갈린 것은 «가는 방법»뿐이라
 * (폰은 라우트 파라미터 · PC 는 모달의 prop) 판정을 이쪽에도 같은 모양으로 둔다.
 *
 * ★모르면 종전 그대로가 아니다 — 여기서만 달라진다(§178)★ 손으로 누르는
 * [🛟 오류신고·건의] 는 이 쪽지를 지나지 않으므로 **한 글자도 안 바뀐다**(목록이다).
 * ────────────────────────────────────────────────────────────────────────── */

/** 쪽지를 집었을 때 게시판이 펴 놓을 자리. */
export type SupportBoardOpenTarget =
  /** 접수한 그 글을 펼친 채로. */
  | { view: 'detail'; postId: number }
  /** 번호를 모른다 — 방금 난 오류를 붙일 수 있는 **글쓰기** 칸을 연다. */
  | { view: 'write' }

/**
 * 쪽지가 실어 온 번호 → 게시판이 펴 놓을 자리.
 *
 * ★번호를 지어내지 않는다★ 양의 정수가 아니면 전부 글쓰기다 — 없는 번호를 열려다
 * 「글을 불러오지 못했습니다」를 보여 주지 않는다(`supportOpenPostId` 와 같은 잣대).
 */
export function supportBoardOpenTarget(postId: unknown): SupportBoardOpenTarget {
  const id = supportOpenPostId(postId)
  return id === null ? { view: 'write' } : { view: 'detail', postId: id }
}

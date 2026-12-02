/**
 * supportOpenRequest — 「고객 게시판을 열어 달라」는 **한 번 쓰는 쪽지** · 폰 (2026-09-12, 조각 ⓐ-2)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 폰이 멈춘 화면(`AppErrorBoundary`)은 고객에게
 * 「설정 › 고객 지원 › 「오류신고·건의」에 붙여 넣어 주세요」라고 **이름만 말하고 끝난다**
 * (`CRASH_REPORT_NOTE`). 그 화면에서 게시판으로 갈 손잡이는 **0개**였다.
 * 그런데 게시판(`app/support.tsx`)은 방금 난 오류를 **한 번 눌러 글에 붙이는 칸**을
 * 이미 들고 있고(`appendRecentErrorBlock`, `support.tsx:195`), 크래시 화면은 그 오류를
 * 이미 `recentErrors` 에 담아 둔다. 즉 **뒤는 다 돼 있고 갈 길만 없었다.**
 *
 * ★왜 그 자리에서 바로 `router.push` 하지 않나★ 이 화면이 뜬 시점에 `<Stack>` 은
 * **언마운트된 상태**다 — expo-router 는 루트 레이아웃 라우트를 `Try` 로 감싸고
 * (`node_modules/expo-router/build/useScreens.js:74`), 오류가 잡히면 자식(= `RootLayout`,
 * 곧 네비게이터 전체) 대신 이 화면을 그린다(`views/Try.js`). 네비게이터가 없는데
 * 이동을 시키면 아무 일도 안 일어나거나 또 던진다. 그래서 **쪽지를 남기고 `retry()`**
 * 하고, 다시 뜬 트리가 그 쪽지를 집어 이동한다.
 *
 * ★왜 저장소가 아니라 메모리인가★ `retry()` 는 자바스크립트 문맥을 다시 시작하지
 * 않는다(`Try.retry` 는 `setState` 한 번이다 — 읽고 확인했다). 같은 프로세스 안에서
 * 몇 밀리초 뒤에 집어 갈 쪽지라 저장소가 필요 없고, 저장소를 쓰면 **앱을 완전히
 * 껐다 켠 다음에도** 안 부른 게시판이 튀어나올 길이 생긴다.
 * (PC 는 사정이 다르다 — 그쪽은 `location.reload()` 로 문맥이 통째로 다시 뜨므로
 * `localStorage` 를 쓴다: `alpha-desktop/src/lib/supportOpenRequest.ts`.)
 *
 * ★§178 — 지어내지 않는다★
 * · 쪽지는 **집는 즉시 지운다**(한 번 쓰고 버린다).
 * · 쪽지는 **3분**만 유효하다. 다시 뜬 화면이 또 같은 오류로 멈추면 이동이 일어나지
 *   않는데, 한참 뒤에 그 쪽지가 살아나 엉뚱한 때에 게시판이 열리면 안 된다.
 * · 담는 것은 **누른 시각**과, 있을 때만 **게시판 글 번호** 둘뿐이다
 *   (2026-09-17, 조각 ⓐ-3⁴). 오류 내용·계좌·종목을 여기 담지 않는다.
 */

/** 3분. 다시 뜬 트리가 이 안에 집어 가지 못하면 「아까 그 오류 때문에 눌렀다」로 보지 않는다. */
export const SUPPORT_OPEN_REQUEST_MAX_AGE_MS = 3 * 60 * 1000;

/** 남긴 쪽지. 시각과, **알 때만** 글 번호. 없으면 `null` — 쪽지가 없다는 뜻이다. */
let pending: { atMs: number; postId: number | null } | null = null;

/**
 * 글 번호로 쓸 수 있는 값인가. 아니면 `null` — **지어내지 않는다**.
 *
 * ★PC 와 같은 규칙이다★ `alpha-desktop/src/lib/supportOpenRequest.supportOpenPostId`
 * 와 글자까지 같다. 두 앱이 같은 서버(`POST /api/support/posts`)의 `id` 를 받으므로
 * 판정이 갈리면 한쪽에서만 글이 펴진다.
 */
export function supportOpenPostId(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

/** 집어 든 쪽지가 말하는 것. `open` 이 false 면 `postId` 는 언제나 `null`. */
export interface SupportOpenRequest {
  /** 지금 게시판을 열어야 하는가. */
  open: boolean;
  /** 펼친 채로 열 글 번호. **모르면 `null`**(그때는 종전대로 글쓰기가 열린다). */
  postId: number | null;
}

/**
 * 「열어 달라」를 남긴다.
 *
 * ★메모리라 실패할 자리가 없다★ 그래도 부른 쪽이 「열린다」고 단정하지 않게,
 * 이 함수는 아무것도 돌려주지 않는다 — 실제로 열리는지는 다시 뜬 트리가 정한다.
 *
 * ★번호를 지어내지 않는다(§178)★ 양의 정수가 아니면 번호 칸을 **아예 안 적는다.**
 * 빈 칸은 「번호를 모른다」는 뜻이고, 받는 쪽은 그때 종전 그대로 글쓰기를 연다.
 */
export function requestSupportBoard(nowMs: number, opts: { postId?: unknown } = {}): void {
  pending = { atMs: nowMs, postId: supportOpenPostId(opts.postId) };
}

/**
 * 쪽지를 **집어 가며 지운다**. 오래됐어도 지운다 — 안 지우면 뒤늦게 살아난다.
 *
 * ★미래 시각은 봐 준다★ 폰 시계가 앞서 있을 수 있다. 누른 것은 누른 것이라
 * 시계 때문에 방금 남긴 쪽지를 버리지 않는다. 오래된 쪽 하나만 버린다.
 *
 * ★열 이유가 없으면 번호도 말하지 않는다★ 오래된 쪽지의 번호를 들고 가면 고객이
 * 부르지도 않은 옛 글이 펼쳐진다.
 */
export function takeSupportBoardOpen(
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): SupportOpenRequest {
  const maxAgeMs = opts.maxAgeMs ?? SUPPORT_OPEN_REQUEST_MAX_AGE_MS;
  const note = pending;
  pending = null;
  if (note === null) return { open: false, postId: null };
  if (nowMs - note.atMs > maxAgeMs) return { open: false, postId: null };
  return { open: true, postId: note.postId };
}

/** 번호는 필요 없고 「열까 말까」만 묻는 자리용. */
export function takeSupportBoardRequest(
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): boolean {
  return takeSupportBoardOpen(nowMs, opts).open;
}

/** 남긴 쪽지가 있는가 — **지우지 않는다**. 테스트·진단용. */
export function hasPendingSupportBoardRequest(): boolean {
  return pending !== null;
}

/** 쪽지를 버린다. 테스트가 앞 사건을 끌고 가지 않게 한다. */
export function clearSupportBoardRequest(): void {
  pending = null;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「어디로 보낼 것인가」 — 목록이 아니라 «글쓰기가 열린» 게시판 (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 지금까지 이 쪽지는 `/support` 로만 보냈고
 * (`hooks/useSupportBoardRequest.ts`), 그 화면은 `mode` 초기값이 `'list'` 라
 * (`app/support.tsx`) 고객은 **내 글 목록**에 떨어졌다. 방금 난 오류를 붙일 칸
 * (`appendRecentErrorBlock`)에 닿으려면 거기서 [＋ 오류신고·건의 남기기] 를 **한 번
 * 더** 눌러 `openWrite()` 를 지나야 한다. 앱이 멈춰 화가 난 채로 [다시 시도하고
 * 고객 게시판 열기] 를 누른 고객에게 그 한 번이 더 있을 이유가 없다.
 *
 * ★칸 하나로 말한다★ 「크래시에서 왔다」를 화면에 전하는 길은 라우트 파라미터뿐이다
 * (쪽지는 이동을 시키는 쪽에서 이미 소모됐다). 값은 **한 글자**만 참으로 보고,
 * 못 알아보는 값은 전부 종전 그대로 목록이다 — 링크 한 줄로 아무 때나 글쓰기 칸이
 * 열리지 않게 한다(§178: 실려 온 글자를 그대로 믿지 않는다).
 * ────────────────────────────────────────────────────────────────────────── */

/** 게시판 라우트. `app/support.tsx` — `pushRoute.ts` 의 `support_reply` 와 같은 경로다. */
export const SUPPORT_BOARD_PATH = '/support';

/** 「글쓰기를 열어 달라」를 싣는 칸 이름. */
export const SUPPORT_WRITE_PARAM = 'write';

/** 그 칸에 싣는 값. **이 글자 하나만** 참으로 본다. */
export const SUPPORT_WRITE_VALUE = '1';

/**
 * 쪽지를 집었을 때 보낼 곳. 목록이 아니라 **글쓰기가 열린** 게시판이다.
 * (`useSupportBoardRequest` 가 그대로 `router.push` 한다.)
 */
export const SUPPORT_BOARD_WRITE_HREF = {
  pathname: SUPPORT_BOARD_PATH,
  params: { [SUPPORT_WRITE_PARAM]: SUPPORT_WRITE_VALUE },
} as const;

/**
 * 실려 온 칸이 「글쓰기를 열어 달라」인가.
 *
 * expo-router 는 같은 키가 여러 번이면 배열을 준다 — **마지막 것**이 이번 이동의 값이다
 * (`supportDeepLinkPostId` 와 같은 규칙). 문자열이 아니거나 값이 다르면 전부 `false`.
 */
export function supportOpensWrite(raw: unknown): boolean {
  const one = Array.isArray(raw) ? raw[raw.length - 1] : raw;
  return typeof one === 'string' && one.trim() === SUPPORT_WRITE_VALUE;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「접수한 그 글로 바로」 — 번호를 알 때만 (2026-09-17, 조각 ⓐ-3⁴)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ `ui/AppErrorBoundary` 의 [오류 바로 접수]
 * 는 서버가 준 번호를 받아 화면에 적는다(`crashSubmittedText(resp?.data?.id)`).
 * 그런데 바로 그 아래 [다시 시도하고 고객 게시판 열기] 는 번호를 버리고 늘
 * `SUPPORT_BOARD_WRITE_HREF`(= 빈 글쓰기 칸)로 보냈다. 방금 접수를 마친 고객에게
 * **빈 글쓰기 칸**을 열어 주면, 같은 오류를 두 번 접수하기 딱 좋다.
 * 받을 준비는 게시판에 이미 돼 있었다 — `app/support.tsx:108` 이 `postId` 칸을
 * 읽어 그 글을 편다(답변 푸시가 쓰던 바로 그 길, `supportDeepLinkPostId`).
 * 없던 것은 **번호를 실어 보내는 한 칸**이었다. (PC 는 `d4e9b40bc` 에서 먼저 닫혔다.)
 *
 * ★모르면 종전 그대로★ 번호가 없으면(접수를 안 했거나·실패했거나·서버가 `id` 를
 * 안 줬거나) 글쓰기가 열린다 — 한 글자도 달라지지 않는다.
 * ────────────────────────────────────────────────────────────────────────── */

/** 「이 글을 펴 달라」를 싣는 칸 이름. `app/support.tsx` 의 `postId` 와 같은 이름이다. */
export const SUPPORT_POST_PARAM = 'postId';

/** `router.push` 에 그대로 넘기는 꼴. */
export interface SupportBoardHref {
  pathname: string;
  params: Record<string, string>;
}

/**
 * 쪽지를 집었을 때 보낼 곳 — 번호를 알면 **그 글**, 모르면 종전대로 **글쓰기**.
 *
 * ★숫자를 글자로 싣는다★ expo-router 의 파라미터는 글자로 오가고, 받는 쪽
 * (`supportDeepLinkPostId`)은 `^[0-9]{1,15}$` 만 받는다. 여기서 그 꼴로 맞춰 둔다.
 * ★두 칸을 함께 싣지 않는다★ `write` 까지 실으면 게시판이 글을 펴면서 빈 글쓰기
 * 칸도 연다 — 고객이 부르지 않은 두 번째 접수 창이다.
 */
export function supportBoardHrefFor(postId: unknown): SupportBoardHref {
  const id = supportOpenPostId(postId);
  if (id === null) {
    return {
      pathname: SUPPORT_BOARD_PATH,
      params: { [SUPPORT_WRITE_PARAM]: SUPPORT_WRITE_VALUE },
    };
  }
  return {
    pathname: SUPPORT_BOARD_PATH,
    params: { [SUPPORT_POST_PARAM]: String(id) },
  };
}

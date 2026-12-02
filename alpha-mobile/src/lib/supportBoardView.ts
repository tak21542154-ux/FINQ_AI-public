// 고객 게시판(오류신고·건의) — 폰 화면 규칙 (2026-09-06, 조각 ③)
//
// ★PC(`alpha-desktop/src/lib/supportBoardView.ts`)와 같은 규칙이다★ 두 앱이 같은
// 서버(`app/api/routes/support.py`)를 쓰므로 길이·유형 검사와 문구 규칙이 갈리면
// 한쪽에서 통과한 글이 다른 쪽에서 막히거나, 같은 상태를 두 이름으로 부르게 된다.
// 폰에만 있는 것은 맨 아래 `supportVersionNote` 하나다(폰은 버전을 읽는 방법이 다르다).
//
// ★서버가 문구의 주인이다★ `app/api/routes/support.py` 가 `kind_label`·`status_label`·
// `author_label` 을 같이 내려 준다. 화면에서 어휘를 새로 지으면 두 벌이 되어, 서버가
// 유형이나 상태를 하나 늘리는 날 PC 만 옛말을 하게 된다. 그래서 이 파일은 **말을 짓지
// 않고** 서버가 준 말을 쓰되, 서버가 못 준 자리에서 무엇을 할지만 정한다.
//
// ★들어가기 전에 막는 것과, 서버만 아는 것을 가른다★ 아래 길이·유형 검사는
// `support.py:47~50`(TITLE_MIN/CONTENT_MIN…) 과 **같은 값**이다. 여기서 한 번 걸러
// 주는 이유는 하나다 — 다 적은 글을 서버까지 보내 놓고 400 으로 돌려받으면 고객은
// 무엇이 모자랐는지 오류창에서 읽어야 한다. 반대로 여기서 통과했다고 서버가 통과시킨
// 척하지는 않는다(등록의 성패는 서버 응답으로만 말한다).

// 「글쓰기를 열어 달라」의 칸 이름·값은 **보내는 쪽**이 주인이다 — 여기서 다시 적으면
// 두 벌이 되어 조용히 어긋난다(2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ).
import { SUPPORT_POST_PARAM, SUPPORT_WRITE_PARAM, SUPPORT_WRITE_VALUE } from './supportOpenRequest'

/**
 * 폰 화면에 **실제로 서 있는** 이 게시판의 이름 — 한 벌이다.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조)★
 * 고객이 누르는 자리 둘이 이 게시판을 **「고객 게시판」** 이라고 불렀다 —
 * `appCrashNotice.CRASH_BOARD_BUTTON`(오류 화면의 버튼 · `ui/AppErrorBoundary.tsx:263`) ·
 * `signupResultNotice` 의 도착 버튼. 그 글자가 적힌 버튼·탭·머리글은 폰 화면에
 * **0곳**이다(`alpha-mobile/app/**` 주석 뺀 grep — 걸린 것은 주석과 이 두 문구뿐).
 * 실제로 서 있는 글자는 **「오류신고·건의」** 셋이다 —
 * 설정의 줄 이름(`app/settings.tsx:1380`) · 게시판 화면 제목(`app/support.tsx:364`·
 * `:414`·`:524`) · 글쓰기 버튼(`:531`).
 * 같은 화면이 한쪽에서는 「설정 › 고객 지원 › 「오류신고·건의」」라고 **제대로** 적고
 * (`appCrashNotice.CRASH_REPORT_NOTE`) 바로 아래 버튼은 없는 이름을 불렀다 —
 * 앱이 멈춘 것을 방금 본 고객이 그 이름을 찾아다닌다.
 *
 * ★규약은 이미 정해져 있었다★ 「같은 사실이라도 **기기마다 실재하는 이름**으로
 * 적는다」(`licensePurchaseGuide.ts` 머리말). PC 는 2026-09-20(조각 `ᵈʳᵛ-n`)에 같은
 * 병을 고치며 이 상수를 게시판 제 파일로 옮겼다(`alpha-desktop/src/lib/supportBoardView.ts`
 * — 값은 PC 상단줄의 `🛟 오류신고·건의`). 폰 값은 **다르다** — 여기는 상단줄이 아니라
 * 라우트라서 아이콘이 붙지 않는다.
 *
 * ★길과 이름을 가른다★ `licensePurchaseGuide.SUPPORT_BOARD_NAME`(= `설정 › 고객 지원`)은
 * **거기까지 가는 길**이고, 이 값은 **도착해서 읽는 이름**이다. 버튼에는 이쪽을 쓴다 —
 * 누르면 길을 지나지 않고 그 화면이 바로 열리기 때문이다.
 */
export const SUPPORT_BOARD_NAME = '오류신고·건의'

/** 서버와 같은 값. 어긋나면 고객이 여기서 통과하고 서버에서 막힌다. */
export const SUPPORT_TITLE_MIN = 2
export const SUPPORT_TITLE_MAX = 200
export const SUPPORT_CONTENT_MIN = 5
export const SUPPORT_CONTENT_MAX = 5000
export const SUPPORT_REPLY_MAX = 5000

/** 유형 — 값은 서버 `KIND_LABELS` 의 키다. 화면 문구는 목록에서 서버 값을 쓴다. */
export const SUPPORT_KINDS: { value: string; label: string }[] = [
  { value: 'bug', label: '오류 신고' },
  { value: 'suggestion', label: '건의' },
  { value: 'other', label: '기타' },
]

/**
 * 서버가 준 문구를 쓴다. 비어 있으면 **저장값 그대로** 낸다.
 *
 * ★모르는 값에 이름을 지어 주지 않는다(§178)★ 서버가 유형·상태를 하나 늘렸는데
 * 옛 PC 가 그것을 '기타' 라고 부르면, 고객은 자기 글이 다른 종류로 접수된 줄 안다.
 * 저장값이 그대로 보이는 편이 낫다 — 최소한 틀리지는 않는다.
 */
export function supportLabel(serverLabel: unknown, raw: unknown): string {
  const s = typeof serverLabel === 'string' ? serverLabel.trim() : ''
  if (s) return s
  return typeof raw === 'string' ? raw.trim() : ''
}

export interface ComposeCheck {
  ok: boolean
  /** 못 보내는 이유. 통과면 null. */
  reason: string | null
}

/** 보내기 전에 걸러 준다 — 서버 `create_post` 와 같은 규칙(같은 값)이다. */
export function supportComposeCheck(input: {
  kind: string
  title: string
  content: string
}): ComposeCheck {
  const kind = (input.kind || '').trim().toLowerCase()
  if (!SUPPORT_KINDS.some((k) => k.value === kind)) {
    return { ok: false, reason: '유형을 골라 주세요' }
  }
  const title = (input.title || '').trim()
  const content = (input.content || '').trim()
  if (title.length < SUPPORT_TITLE_MIN) {
    return { ok: false, reason: `제목을 ${SUPPORT_TITLE_MIN}자 이상 적어 주세요` }
  }
  if (title.length > SUPPORT_TITLE_MAX) {
    return { ok: false, reason: `제목은 ${SUPPORT_TITLE_MAX}자까지 적을 수 있습니다` }
  }
  if (content.length < SUPPORT_CONTENT_MIN) {
    return { ok: false, reason: `내용을 ${SUPPORT_CONTENT_MIN}자 이상 적어 주세요` }
  }
  if (content.length > SUPPORT_CONTENT_MAX) {
    return { ok: false, reason: `내용은 ${SUPPORT_CONTENT_MAX}자까지 적을 수 있습니다` }
  }
  return { ok: true, reason: null }
}

/** 답글도 같은 방식 — 서버 `add_reply` 는 1자 이상만 받는다. */
export function supportReplyCheck(content: string): ComposeCheck {
  const c = (content || '').trim()
  if (!c) return { ok: false, reason: '내용을 적어 주세요' }
  if (c.length > SUPPORT_REPLY_MAX) {
    return { ok: false, reason: `${SUPPORT_REPLY_MAX}자까지 적을 수 있습니다` }
  }
  return { ok: true, reason: null }
}

/**
 * 목록에 붙는 답글 수 문구.
 *
 * ★「답변 n」이라고 쓰지 않는다(§178)★ 서버 `reply_count` 는 **운영자 답변과 내가
 * 덧붙인 설명을 합한 수**다(`support.py` 의 `add_reply` 가 둘을 같은 표에 넣고 세므로).
 * 내가 두 번 덧붙인 글에 「답변 2」가 뜨면, 고객은 답이 온 줄 알고 열었다가 자기 글만
 * 본다. 목록이 정직하게 말할 수 있는 것은 **글타래에 몇 개가 달렸는가**까지다.
 * 누가 썼는지는 상세의 `author_label` 이 말하고, 목록에서 **운영자가 답했는지**는
 * 아래 `supportStaffReplyText`(서버 `staff_reply_count`)가 따로 말한다.
 */
export function supportReplyCountText(count: unknown): string | null {
  const n = typeof count === 'number' && Number.isFinite(count) ? Math.trunc(count) : 0
  if (n <= 0) return null
  return `답글 ${n}`
}

/**
 * 「운영자가 답했는가」를 목록에서 말하는 유일한 값.
 *
 * ★위 `supportReplyCountText` 가 못 하던 일이다★ 서버 `reply_count` 는 운영자 답변과
 * 내가 덧붙인 설명의 **합**이라, 그것만으로는 답이 왔는지 알 수 없었다. 그래서
 * 지금까지 고객은 **글을 하나씩 열어 봐야** 답이 달렸는지 알았다. 서버가
 * `staff_reply_count`(운영자 답변만 실제로 센 수)를 따로 주므로 이제 목록이 말할 수 있다.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★ 이 값을 안 주는 서버(그 필드가 생기기 전 빌드)에
 * 붙었을 때 0 으로 읽어 「답변 없음」이라 적으면, 답이 와 있는 글을 안 왔다고 말하는
 * 셈이다. 숫자가 아니면 **아무 표시도 하지 않는다** — 예전처럼 열어 보면 된다.
 *
 * ★답이 없다고 적지 않는다★ 0 도 null 을 낸다. 답을 기다리는 것은 접수된 글의 기본
 * 상태이고, 모든 줄에 「답변 없음」을 달면 정작 답이 온 줄이 묻힌다.
 */
export function supportStaffReplyText(count: unknown): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null
  const n = Math.trunc(count)
  if (n <= 0) return null
  return `운영자 답변 ${n}`
}

/** 목록의 답변 배지 — 답이 온 글인지, 다시 여쭤보고 기다리는 중인지. */
export type SupportAnswerTone = 'answered' | 'reasked'

export interface SupportAnswerBadge {
  /** 배지에 적을 말. */
  text: string
  /** 'answered' = 운영자 답변이 마지막 · 'reasked' = 그 뒤 내가 다시 물었다. */
  tone: SupportAnswerTone
  /**
   * 왜 그렇게 적었는지의 설명. 없으면 빈 문자열.
   * ★PC 와 다른 것은 어디에 그리는가 하나다★ PC 는 마우스를 올렸을 때 뜨지만
   * 폰에는 그럴 자리가 없어 카드 안에 한 줄로 적는다(규칙은 같은 한 벌이다).
   */
  title: string
}

/**
 * 목록 한 줄의 답변 배지.
 *
 * ★`supportStaffReplyText` 만으로는 못 말하던 것이다★ 그 값은 「운영자 답변이 몇 번
 * 갔는가」다. 운영자가 답한 뒤 **내가 다시 물은 글**은 답변 수가 1 이상이라 초록색
 * 「↩ 운영자 답변 1」이 그대로 서 있었다 — 목록만 보면 내 추가 질문에도 답이 온 것처럼
 * 보여서, 고객은 글을 하나씩 열어 봐야 누구 차례인지 알 수 있었다. 서버가
 * `awaiting_reply`(마지막으로 말을 건 쪽이 고객인가)를 주므로 이제 목록이 갈라 말한다.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★ 이 필드가 없는 서버(그 필드가 생기기 전 빌드)에
 * 붙었을 때 `undefined` 를 「답이 갔다」로 읽으면, 답을 기다리는 글에 초록 배지를 달아
 * 주는 셈이다. 불리언이 아니면 **판정하지 않고** 예전 그대로 답변 수만 적는다.
 *
 * ★답이 없다고 적지 않는다★ 운영자 답변이 0 이면 여기서도 null 이다(`supportStaffReplyText`
 * 와 같은 규칙). 답을 기다리는 것은 접수된 글의 기본 상태이고, 모든 줄에 「기다리는 중」을
 * 달면 정작 갈라 말해야 할 «다시 물은» 줄이 묻힌다.
 */
export function supportAnswerBadge(input: {
  staffReplyCount: unknown
  awaitingReply: unknown
}): SupportAnswerBadge | null {
  const base = supportStaffReplyText(input.staffReplyCount)
  if (!base) return null
  // 서버가 이 값을 안 주면 예전 그대로 — 없는 판정을 지어내지 않는다.
  if (typeof input.awaitingReply !== 'boolean') {
    return { text: base, tone: 'answered', title: '' }
  }
  if (input.awaitingReply) {
    return {
      text: `${base} · 답변 기다리는 중`,
      tone: 'reasked',
      title: '운영자 답변 뒤에 다시 여쭤보셨습니다 — 그 질문에는 아직 답이 오지 않았습니다.',
    }
  }
  return { text: base, tone: 'answered', title: '운영자 답변이 마지막입니다.' }
}

export type SupportListKind = 'need-login' | 'loading' | 'error' | 'empty' | 'list'

/**
 * 그 자리에서 고객이 **실제로 누를 수 있는** 손잡이. 없으면 `null`.
 *
 * ★말만 하고 손잡이를 안 주지 않는다★ 비로그인 자리는 지금까지 「로그인하면 …볼 수
 * 있습니다」 한 문장뿐이었다 — 그 화면 안에 로그인으로 가는 길이 **0개**여서, 고객은
 * 스스로 설정 › 로그아웃/로그인 을 찾아 들어가야 했다. 크래시 화면의 [고객 게시판 열기]
 * 로 막 들어온 고객에게는 그것이 **막다른 길**이다(`supportOpenRequest`).
 *
 * ★§178 — 이제는 **정말로 돌아온다**★ 앞 회차(`a66f8faed`)는 「로그인하러 **간다**」
 * 까지만 적었다 — 그때는 로그인 화면이 성공하면 무조건 첫 화면으로 보냈기 때문이다.
 * 지금은 `params.next` 를 실어 보내고 로그인 화면이 그 길로 돌려보낸다
 * (`lib/loginRedirect.loginReturnTarget` — 미리 적어 둔 목록 안에서만). 그래서
 * 「로그인하고 **돌아오기**」라고 적어도 거짓말이 아니다. 테스트가 둘을 함께 못박는다.
 */
export interface SupportListAction {
  /** 버튼에 적을 말. */
  label: string
  /** expo-router / 라우터 경로. */
  route: string
  /** 그 경로에 함께 실어 보낼 값. 없으면 null. */
  params: Record<string, string> | null
}

export interface SupportListView {
  kind: SupportListKind
  /** 목록 자리에 대신 그릴 말. `list` 면 null. */
  note: string | null
  /** 그 말 아래 붙일 손잡이. 없으면 null. */
  action: SupportListAction | null
}

/**
 * 비로그인 자리에서 내미는 손잡이. 경로는 `app/login.tsx` 의 라우트 그대로다.
 *
 * `next` 는 **돌아올 곳**이다 — 로그인 화면이 이 값을 제 목록(`LOGIN_RETURN_ROUTES`)과
 * 대조한 뒤에만 따른다. 여기서 정하는 것은 「어디서 왔는가」 하나뿐이다.
 */
const NEED_LOGIN_ACTION: SupportListAction = {
  label: '로그인하고 돌아오기',
  route: '/login',
  params: { next: '/support' },
}

/**
 * 크래시 화면에서 온 고객은 **글쓰기가 열린** 자리로 돌려보낸다. (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ)
 *
 * ★왜★ 앞 회차(`81eec1c34`)가 연 것은 **이미 로그인한** 고객의 길이다. 같은 버튼을
 * 누르고도 로그아웃 상태면 로그인을 마치고 **목록**에 떨어져, 방금 난 오류를 붙일 칸에
 * 닿으려고 [＋ 오류신고·건의 남기기] 를 한 번 더 눌러야 했다 — 크래시에서 온 길인데
 * 로그인 여부로 도착지가 갈렸다.
 *
 * ★칸 이름·값을 여기서 새로 만들지 않는다★ 보내는 쪽(`supportOpenRequest`)이 쓰는 그
 * 이름과 그 한 글자를 그대로 싣는다. 두 벌이 되면 조용히 어긋난다.
 * 넘겨주는 것은 로그인 화면의 몫이고(`loginRedirect.LOGIN_RETURN_PARAM_KEYS`),
 * 값이 옳은지는 게시판이 제 규칙으로 다시 본다(`supportOpensWrite`).
 */
/**
 * 알림에서 온 고객은 **그 글이 열린** 자리로 돌려보낸다. (2026-09-24, 조각 ⓐ-3⁴ᵇ)
 *
 * ★왜★ 운영자 답변 푸시는 글 번호를 싣고(`support_push.py:50` → `lib/pushRoute`)
 * 게시판이 그 글을 편다(`app/support.tsx`). 그런데 로그인 유지 기간이 끝난 뒤
 * 그 알림을 누르면 이 손잡이가 `next` 만 실어, 로그인을 마친 자리가 **목록**이었다 —
 * 「답변이 도착했습니다」를 누르고 들어왔는데 어느 글인지를 다시 찾아야 했다.
 * ★두 칸을 함께 싣지 않는다★ 번호가 있으면 그쪽이 먼저다 — 답변을 읽으러 온 고객을
 * 빈 글쓰기 칸에 떨어뜨리지 않는다(`app/support.tsx` 의 `linkedPostId` 우선 규칙과
 * 같은 뜻이고, `supportOpenRequest.supportBoardHrefFor` 도 같은 한 벌이다).
 * ★번호를 여기서 만들지 않는다★ 화면이 이미 다듬어 둔 값(`supportDeepLinkPostId`)만
 * 받는다. 못 알아보는 값이면 종전 그대로다.
 */
function needLoginAction(wantsWrite: boolean, postId: number | null): SupportListAction {
  if (postId !== null && Number.isSafeInteger(postId) && postId > 0) {
    return {
      ...NEED_LOGIN_ACTION,
      params: { ...NEED_LOGIN_ACTION.params, [SUPPORT_POST_PARAM]: String(postId) },
    }
  }
  if (!wantsWrite) return NEED_LOGIN_ACTION
  return {
    ...NEED_LOGIN_ACTION,
    params: { ...NEED_LOGIN_ACTION.params, [SUPPORT_WRITE_PARAM]: SUPPORT_WRITE_VALUE },
  }
}

/**
 * 목록 자리에 무엇을 그릴지.
 *
 * ★한 번이라도 읽은 뒤의 실패는 목록을 지우지 않는다★ 폴링·새로고침이 실패했다고
 * 읽고 있던 내 글이 화면에서 사라지면, 고객은 글이 지워진 줄 안다. 그때는 목록을
 * 그대로 두고 사유만 위에 붙인다(`staleNote`).
 */
export function supportListView(input: {
  loggedIn: boolean
  loadedOnce: boolean
  loading: boolean
  error: string | null
  count: number
  /** 크래시 화면에서 «글쓰기를 열어 달라»며 온 회인가. 없으면 종전 그대로다. */
  wantsWrite?: boolean
  /** 알림에서 «이 글을 펴 달라»며 온 회의 글 번호(`supportDeepLinkPostId` 가 다듬은 값). */
  postId?: number | null
}): SupportListView {
  if (!input.loggedIn) {
    return {
      kind: 'need-login',
      note: '로그인하면 오류신고·건의를 남기고 답변을 볼 수 있습니다.',
      action: needLoginAction(input.wantsWrite === true, input.postId ?? null),
    }
  }
  if (!input.loadedOnce) {
    if (input.loading) return { kind: 'loading', note: '불러오는 중…', action: null }
    if (input.error) return { kind: 'error', note: input.error, action: null }
  }
  if (input.error && input.loadedOnce) {
    // 목록은 그대로 그린다 — 사유는 `supportStaleNote` 가 낸다.
    return input.count > 0
      ? { kind: 'list', note: null, action: null }
      : { kind: 'empty', note: '아직 남긴 글이 없습니다.', action: null }
  }
  if (input.count > 0) return { kind: 'list', note: null, action: null }
  if (input.loading) return { kind: 'loading', note: '불러오는 중…', action: null }
  return { kind: 'empty', note: '아직 남긴 글이 없습니다.', action: null }
}

/** 이미 읽어 둔 목록 위에 붙일 「지금 값이 아니다」 표시. 없으면 null. */
export function supportStaleNote(input: {
  loadedOnce: boolean
  error: string | null
}): string | null {
  if (!input.loadedOnce || !input.error) return null
  return `새로고침 실패 — 아래는 마지막으로 읽은 목록입니다. (${input.error})`
}

/**
 * 작성 화면 아래에 적는 「무엇이 같이 전송되는가」.
 *
 * ★버전을 못 읽으면 지어내지 않는다(§178)★ 틀린 버전은 CS 를 엉뚱한 빌드로 보낸다.
 * 그때는 「버전 없이 접수된다」고 그대로 적는다 — 무엇이 같이 가는지 숨기지 않는다.
 * (서버로도 빈 값을 보낸다 — `api/client.ts` 의 `createSupportPost`.)
 */
export function supportVersionNote(version: unknown, platformLabel: string): string {
  const v = typeof version === 'string' ? version.trim() : ''
  const p = (platformLabel || '').trim()
  const where = p ? `폰 앱 정보(${p})` : '폰 앱 정보'
  if (!v) return `앱 버전을 읽지 못해 버전 없이 접수됩니다. (${where}는 함께 전송됩니다)`
  return `앱 버전 v${v} · ${where}가 함께 전송됩니다.`
}

export interface SupportMoreView {
  /** 지금 [더 보기] 를 눌러 다음 장을 읽을 수 있는가. */
  canLoadMore: boolean
  /** 목록 맨 아래에 적을 말. 없으면 null. */
  note: string | null
}

/**
 * 「아래에 더 있는가」 — PC(`alpha-desktop/src/lib/supportBoardView.ts`)와 같은 한 벌.
 *
 * ★종전에는 «말만» 했다★ 폰은 `page:1, size:50` 한 장만 읽고 「내 글 62건 중 최근
 * 50건입니다 — 나머지는 아직 폰에서 볼 수 없습니다」라고 적었다. 정직하기는 했지만
 * 고객은 51번째보다 오래된 제 글을 **폰에서 영영 볼 수 없었다.** PC 는 같은 자리를
 * 「더 보기」로 열었다(조각 ⓧ) — 두 앱이 같은 글을 같은 만큼 보여 줘야 한다.
 *
 * ★모르면 「더 있다」고 하지 않는다(§178)★ `total` 을 숫자로 못 읽은 서버(그 필드가
 * 생기기 전 빌드)에서는 **아무 말도 하지 않고 단추도 그리지 않는다.** 없는 다음 장을
 * 권하면 눌러도 아무것도 늘지 않아, 고객은 앱이 고장 난 줄 안다.
 *
 * ★다 보고 있으면 잠잠하다★ `total <= shown` 이면 null 이다. 머리글이 이미 건수를
 * 말하고 있으므로 같은 말을 두 번 하지 않는다.
 */
export function supportMoreView(input: {
  shown: number
  total: unknown
  loading: boolean
}): SupportMoreView {
  const shown = Number.isFinite(input.shown) ? Math.trunc(input.shown) : 0
  if (shown <= 0) return { canLoadMore: false, note: null }
  if (typeof input.total !== 'number' || !Number.isFinite(input.total)) {
    return { canLoadMore: false, note: null }
  }
  const total = Math.trunc(input.total)
  if (total <= shown) return { canLoadMore: false, note: null }
  return {
    canLoadMore: !input.loading,
    note: `${total}건 중 ${shown}건 보는 중`,
  }
}

/**
 * 여러 장을 이어 붙일 때 같은 글이 두 번 들어가지 않게 한다.
 *
 * ★왜 필요한가★ 「더 보기」로 2장을 읽는 사이에 내가 새 글을 하나 쓰면, 목록이 최신순
 * 이라 한 칸씩 밀려 1장 끝의 글이 2장 머리에 다시 나온다. 그대로 이으면 **같은 글이
 * 두 줄**이 되고, React `key` 도 겹친다. 먼저 읽은 쪽을 남긴다(보고 있던 줄이 갑자기
 * 바뀌지 않는다).
 */
export function supportMergePosts<T extends { id: number }>(prev: T[], next: T[]): T[] {
  const seen = new Set<number>()
  const out: T[] = []
  for (const p of [...prev, ...next]) {
    if (!p || typeof p.id !== 'number' || seen.has(p.id)) continue
    seen.add(p.id)
    out.push(p)
  }
  return out
}

// 마이페이지 '내 정보' 를 **읽었는지 못 읽었는지**의 판정 — 화면과 분리한 순수 함수.
//
// ★고치기 전에 있던 것★ `components/modals/MyPageModal.tsx`
//  · `api/backend.ts:599~606` — `fetchMyInfo()` 가 `catch { return null }` 로 실패를 삼켰다.
//  · `MyPageModal.tsx:31` — `.then((i) => { if (alive && i) {...} })` 라 **null 이면 아무것도
//    안 한다.** 로딩·실패·성공이 화면에서 전부 같은 모습이었다.
//  · `Row`(`:63~66`) 가 `{value || '-'}` 라 조회가 막히면 아이디·이름이 **`-`** 로 굳고,
//    이메일 입력칸(`:92`)은 **빈칸**으로 남았다.
// 즉 고객은 「내 계정에 이름·이메일이 등록돼 있지 않다」로 읽는다. 실제로는 서버에
// 값이 멀쩡히 있는데 못 물어본 것뿐이다 — 없는 것을 없다고 말한 게 아니라 **모르는 것을
// 없다고 말한 것**이다(§178). 폰 쪽 화면㉕(`aadfe293`)·㉖(`1fe951c3`)와 같은 병이다.
//
// ★이 화면에서는 그게 '읽기' 로 안 끝난다★ 바로 아래가 **이메일 변경** 칸이다. 현재
// 이메일이 빈칸이면 고객은 그 위에 새 주소를 쳐 넣고 [변경] 을 누른다 — 자기 계정에
// 지금 어떤 주소가 걸려 있는지 못 본 채로 바꾸는 것이다. 중복 가드
// (`e === info?.email`, `:36`) 도 `info` 가 null 이면 통과한다. 그래서 못 읽은 상태에서는
// **값을 모른다고 말하고 변경 칸을 잠근다.**

/** `-` 는 '읽었는데 값이 비어 있다', `—` 는 '아직 모른다'. 둘을 같은 글자로 쓰면 안 된다. */
export const MYPAGE_UNKNOWN = '—'
export const MYPAGE_EMPTY = '-'

export type MyPageLoadStatus = 'loading' | 'ok' | 'unauthed' | 'error'

export interface MyPageInfoInput {
  status: MyPageLoadStatus
  username?: string | null
  fullName?: string | null
  email?: string | null
}

export interface MyPageInfoView {
  /** '아이디' 줄에 그릴 글자. */
  usernameText: string
  /** '이름' 줄에 그릴 글자. */
  fullNameText: string
  /** 이메일 입력칸의 초기값. 못 읽었으면 빈 문자열이지만 칸 자체를 잠근다. */
  emailValue: string
  /** 이메일 변경 칸을 쓸 수 있는지. 지금 걸린 주소를 못 보는 채로 바꾸게 두지 않는다. */
  emailEditable: boolean
  /** [다시 시도] 를 붙일지. 로딩 중이거나 이미 읽었으면 붙이지 않는다. */
  showRetry: boolean
  /** 못 읽은 사정 한 줄. 읽었으면 null. */
  note: string | null
}

const NOTE: Record<Exclude<MyPageLoadStatus, 'ok'>, string> = {
  loading: '내 정보를 불러오는 중입니다.',
  // ★'없다' 가 아니라 '모른다' 라고 말한다★ 이 한 줄이 이 조각의 전부다.
  error: '내 정보를 불러오지 못했습니다 — 아이디·이름·이메일이 비어 있다는 뜻이 아닙니다. 잠시 후 다시 시도해주세요.',
  unauthed: '로그인이 만료되어 내 정보를 불러오지 못했습니다 — 다시 로그인한 뒤 열어주세요.',
}

function text(v: unknown, unknown: boolean): string {
  if (unknown) return MYPAGE_UNKNOWN
  const s = typeof v === 'string' ? v.trim() : ''
  return s || MYPAGE_EMPTY
}

/**
 * ★모르는 것을 비어 있다고 말하지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * `ok` 일 때만 서버가 준 값을 그대로 쓴다. 그때 값이 정말 비어 있으면 종전대로 `-` 다
 * — 그건 서버가 '없다' 고 답한 것이라 사실이다.
 */
export function myPageInfoView(input: MyPageInfoInput): MyPageInfoView {
  const unknown = input.status !== 'ok'
  return {
    usernameText: text(input.username, unknown),
    fullNameText: text(input.fullName, unknown),
    emailValue: unknown ? '' : (input.email ?? '').trim(),
    emailEditable: !unknown,
    showRetry: input.status === 'error' || input.status === 'unauthed',
    note: unknown ? NOTE[input.status as Exclude<MyPageLoadStatus, 'ok'>] : null,
  }
}

/**
 * ★이메일 변경 뒤 화면이 들고 있어야 할 주소★ 서버가 저장한 값이 진실원본이다.
 *
 * 백엔드(`api/routes/auth.py:400`)는 받은 주소를 `strip().lower()` 로 **정규화해서**
 * 저장하고 응답 `{ok, email}` 로 그 저장값을 돌려준다. 화면이 그 응답을 버리고 고객이
 * 친 글자를 그대로 들고 있으면, `Hong@Naver.com` 으로 바꾼 뒤 창을 닫았다 다시 열 때
 * `hong@naver.com` 이 뜬다 — 같은 자리가 두 값을 말한다(§178). 중복 가드
 * (`e === info.email`) 도 저장값이 아닌 글자와 비교하게 된다.
 *
 * 응답에 `email` 이 없는 낡은 서버에서는 입력값으로 떨어진다(종전 동작).
 */
export function savedEmailText(serverEmail: unknown, typed: string): string {
  const s = typeof serverEmail === 'string' ? serverEmail.trim() : ''
  return s || (typed ?? '').trim()
}

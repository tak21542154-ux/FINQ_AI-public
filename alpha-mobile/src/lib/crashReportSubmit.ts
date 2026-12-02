// 폰이 멈춘 그 화면에서 **오류를 바로 접수**하는 규칙 (2026-09-16)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · 폰 오류 화면(`ui/AppErrorBoundary.tsx`)이 여태 고객에게 시킨 일은 셋이다:
//   [다시 시도] · [다시 시도하고 고객 게시판 열기] · 아래 칸의 원문을 **길게 눌러**
//   고르기. 어느 것도 **보내지 않는다.**
// · 폰은 PC 보다 걸음이 더 많다 — 클립보드 패키지가 없어(`appCrashNotice.ts` 실측:
//   `expo-clipboard`·`@react-native-clipboard/clipboard` 둘 다 미설치) **복사부터
//   손으로** 한다. 그래서 `CRASH_REPORT_NOTE` 는 「자동으로 접수되지 않습니다」라고
//   정직하게 적고, 방금 앱이 멈춘 사람에게 길게 눌러 고르기 → 복사 → 다시 시도 →
//   게시판 열기 → 글쓰기 → 붙여 넣기를 시켰다.
// · 그런데 보낼 곳은 **이미 있다** — `POST /api/support/posts`
//   (`api/client.ts` `createSupportPost`, 백엔드 `app/api/routes/support.py`).
//   폰 게시판 화면(`app/support.tsx`)이 쓰는 바로 그 경로이고, 답변도 거기서 받는다.
//   즉 없던 것은 서버도 본문도 아니고 **이 화면에서 누를 자리** 하나였다.
//
// ★PC 와 같은 규칙 한 벌이다★ 이 파일은 `alpha-desktop/src/lib/crashReportSubmit.ts`
// 와 같은 함수·같은 판정을 쓴다(두 앱이 같은 서버를 쓰므로 규칙이 갈리면 한쪽에서
// 통과한 글이 다른 쪽에서 400 이 된다). 폰에서만 다른 것은 **실패했을 때 가리키는
// 길**뿐이다 — PC 는 [오류 내용 복사] 버튼이 있고 폰은 없다.
//
// ★§178 — 지어내지 않는다★
// · **누르기 전에는 한 글자도 보내지 않는다.** 본문에는 오류 원문이 들어간다.
// · 로그인 토큰이 없으면 **버튼을 내놓지 않는다.** 이 경로는 전부 인증 경로라
//   (`support.py`) 눌러도 401 이다. 못 할 일을 손잡이로 보여 주지 않는다.
// · 서버가 받았다고 답하기 «전에» 「접수했습니다」라고 말하지 않는다.
// · 글 번호를 못 읽으면 **번호를 적지 않는다**(있는 척하지 않는다).
// · 실패하면 실패라고 적고, 여태 쓰던 «길게 눌러 고르기 → 게시판» 길을 그대로 남긴다.

// 버튼을 이름으로 가리키는 자리가 아래에 있다 — 그 이름을 다시 적지 않는다
// (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`). 버튼이 바뀌면 이 문장도 같이 바뀌어야 한다.
import { CRASH_BOARD_BUTTON, crashCopyText, crashReason, type CrashDetail } from './appCrashNotice'
import { supportComposeCheck, SUPPORT_TITLE_MAX } from './supportBoardView'
import { supportOpenPostId } from './supportOpenRequest'

export const CRASH_SUBMIT_BUTTON = '오류 바로 접수'

/** 접수 진행 상태. `idle` = 아직 안 눌렀다. */
export type CrashSubmitStage = 'idle' | 'sending' | 'done' | 'failed'

/** 보내는 동안 버튼 자리에 적는 말. */
export const CRASH_SUBMIT_SENDING = '접수 중…'

/**
 * 화면 안내 한 줄.
 *
 * ★보낼 수 있을 때와 없을 때가 **다른 사실**이다★ 종전 문장(`CRASH_REPORT_NOTE`)은
 * 「자동으로 접수되지 않습니다」인데, 접수 버튼이 있는 고객에게 그대로 두면 바로 위에
 * 있는 손잡이를 없는 것처럼 말하는 셈이다. 반대로 로그인하지 않은 고객에게 접수
 * 이야기를 하면 **못 하는 일**을 시키는 것이다.
 *
 * @param canSubmit 지금 이 고객이 실제로 보낼 수 있는가(로그인 토큰이 있는가).
 */
export function crashReportNote(canSubmit: boolean, fallback: string): string {
  if (!canSubmit) return fallback
  return (
    `위 [${CRASH_SUBMIT_BUTTON}] 를 누르면 이 오류의 내용이 앱 안 「오류신고·건의」에 ` +
    '글로 접수되고, 답변도 거기서 받으실 수 있습니다. ' +
    '누르기 전에는 아무것도 전송되지 않습니다.'
  )
}

/** 게시판에 올릴 글. 보낼 수 없으면 `null`(사유는 {@link crashPostBlockedReason}). */
export interface CrashReportPost {
  kind: string
  title: string
  content: string
  appVersion: string
  platform: string
}

/**
 * 제목 한 줄.
 *
 * ★모르면 오류 이름을 지어내지 않는다★ 이름·메시지를 못 뽑았으면 「화면이 멈췄습니다」
 * 라고만 적는다 — 그것은 **실제로 일어난 일**이라 지어낸 말이 아니다.
 * ★서버 한도(`SUPPORT_TITLE_MAX`)를 넘기지 않는다★ 넘겨 보내면 400 으로 거절당하는데,
 * 고객은 앱이 멈춘 화면에서 그 사유를 읽게 된다.
 */
export function crashReportTitle(d: CrashDetail): string {
  const head = '[앱 오류] '
  const body = [d?.name, d?.message]
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean)
    .join(': ')
  const text = head + (body || '화면이 멈췄습니다')
  if (text.length <= SUPPORT_TITLE_MAX) return text
  const tail = '…'
  return text.slice(0, SUPPORT_TITLE_MAX - tail.length) + tail
}

/**
 * 오류 한 건 → 게시판 글.
 *
 * 본문은 고객이 여태 아래 칸에서 길게 눌러 고르던 **그 원문 그대로**다
 * (`crashCopyText` — 서버 본문 한도에 맞춰 이미 잘려 있고, 잘랐으면 잘랐다고
 * 적혀 있다). 새 포맷을 만들지 않는다 — 두 벌이 되면 CS 가 받는 글이 갈린다.
 *
 * ★서버가 거절할 글은 여기서 먼저 막는다★ 게시판 글쓰기 화면과 **같은 규칙 한 벌**
 * (`supportComposeCheck`)을 쓴다. 통과했다고 서버가 받은 척하지는 않는다.
 *
 * @param platform 이 폰이 무엇인지(`Platform.OS` — `ios`·`android`). 게시판 글쓰기
 *   화면(`app/support.tsx`)이 보내는 값과 **같은 값**이어야 CS 가 한 고객의 글 둘을
 *   다른 기기로 읽지 않는다. ★못 읽으면 지어내지 않는다★ 안 넘기면 `mobile` 이다 —
 *   그것은 «이 앱이 폰 앱이다» 라는 **아는 사실**이지 추측한 기종이 아니다.
 */
export function crashReportPost(d: CrashDetail, platform?: string): CrashReportPost | null {
  const title = crashReportTitle(d)
  const content = crashCopyText(d)
  if (!supportComposeCheck({ kind: 'bug', title, content }).ok) return null
  return {
    kind: 'bug',
    title,
    content,
    // 버전을 못 읽었으면 **빈 값**으로 보낸다 — 틀린 버전을 적으면 CS 가 엉뚱한
    // 빌드를 확인한다(`createSupportPost` 와 같은 원칙).
    appVersion: typeof d?.appVersion === 'string' ? d.appVersion : '',
    platform: (typeof platform === 'string' ? platform.trim() : '') || 'mobile',
  }
}

/**
 * 접수가 끝난 뒤 적는 말.
 *
 * ★번호를 모르면 번호를 적지 않는다(§178)★ 서버가 `id` 를 안 줬거나 숫자가 아니면
 * 「N번 글」을 지어내지 않는다 — 고객이 그 번호로 글을 찾다가 없는 것을 겪는다.
 *
 * ★번호의 기준을 PC 와 한 벌로 둔다★ `AppErrorBoundary.tsx` 는 바로 이 번호로
 * `supportOpenPostId` 를 또 불러 「접수한 글을 펼쳐서 연다」를 결정한다
 * (`setSubmittedPostId(supportOpenPostId(resp?.data?.id))`). 이 문장이 제 손으로
 * 느슨한 잣대(`Number.isFinite && > 0`)를 쓰면, 정수가 아닌 값에서 문장은
 * 「N번 글로 남았습니다」라고 적고 버튼은 번호 없이(목록만) 열리는 — 적은 번호와
 * 열리는 번호가 갈리는 — 그 사고가 다시 난다(PC 가 2026-09-17 조각 ⓐ-3‴ 에서
 * 이미 고친 바로 그 자리).
 */
export function crashSubmittedText(postId: unknown): string {
  const id = supportOpenPostId(postId)
  const head = '접수했습니다 — '
  const tail =
    ` 답변이 달리면 「오류신고·건의」에서 확인하실 수 있습니다(위 [${CRASH_BOARD_BUTTON}]).`
  if (id !== null) {
    return `${head}「오류신고·건의」에 ${id}번 글로 남았습니다.${tail}`
  }
  return `${head}「오류신고·건의」에 글로 남았습니다.${tail}`
}

/**
 * 접수가 실패했을 때 적는 말.
 *
 * ★실패를 성공으로 뭉개지 않고, 여태 쓰던 길을 그대로 남긴다★ 사유를 못 뽑아도
 * 「접수하지 못했습니다」는 **일어난 사실**이라 적는다.
 * ★폰에는 복사 버튼이 없다★ 그래서 PC 처럼 「[오류 내용 복사] 를 누른 뒤」라고
 * 하지 않고, 실제로 할 수 있는 일(아래 칸을 길게 눌러 고르기)을 가리킨다.
 *
 * ★사유는 `crashReason` 한 벌로 뽑는다 (조각 ⓐ-1ᵃ¹″ᶜ)★ 종전에는 여기서 직접
 * `apiErrorText(err, '')` 를 불렀다 — 빈 `fallback` 이라 그 함수의 ② 갈래(상태코드는
 * 있는데 본문에 사유가 없는 실패)가 `` ` (500)` `` 를 돌려주고, 고객은 접수가 실패한
 * 이 화면에서 「접수하지 못했습니다 —  (500)」 를 읽었다. 괄호친 숫자 하나가 사유란에
 * 들어앉은 것이고, 앞에는 빈 `fallback` 자리의 공백까지 남았다.
 * 멈춘 화면(`crashReason`)과 「최근 오류」 목록(`recentErrors`)은 조각 ⓐ-1ᵃ¹″ 에서
 * 이미 그 꼴을 갈아냈는데 **이 한 자리만 안 지나고 있었다.**
 * ★PC 와 한 벌★ `alpha-desktop` 의 같은 이름 함수와 같은 규칙을 지난다.
 */
export function crashSubmitFailText(err: unknown): string {
  const why = crashReason(err)
  const head = why ? `접수하지 못했습니다 — ${why}` : '접수하지 못했습니다.'
  return `${head} 아래 내용을 길게 눌러 복사한 뒤 「오류신고·건의」에 직접 남겨 주시면 저희가 이 화면을 보고 고치겠습니다.`
}

/**
 * 글을 만들지 못했을 때(= 보낼 내용이 서버 규칙에 안 맞을 때) 적는 말.
 * 실제로 걸리는 자리는 거의 없지만, 걸리면 **버튼을 눌러 놓고 아무 일도 안 나는 것**이
 * 제일 나쁘다.
 */
export function crashPostBlockedReason(): string {
  return '이 오류는 게시판 글로 옮길 내용이 모자랍니다 — 아래 내용을 길게 눌러 복사한 뒤 직접 남겨 주세요.'
}

// 렌더러가 통째로 죽었을 때 **고객이 읽을 화면**의 규칙 (2026-09-10)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · `src/main.tsx` 는 `<App/>` 을 그대로 그린다. 에러 경계가 **앱 전체에 0개**다
//   (`componentDidCatch` · `getDerivedStateFromError` · `react-error-boundary` grep 0건).
//   React 18 은 잡히지 않은 렌더 오류를 만나면 **트리 전체를 언마운트한다** — 화면이
//   흰 종이가 된다.
// · `window.onerror` · `unhandledrejection` 을 듣는 곳도 **0곳**이다.
// · 이 앱에는 주소창이 없다(`components/TitleBar.tsx` 로 창틀을 직접 그린다).
//   흰 화면이 되면 고객이 새로고침할 손잡이조차 화면에 없다.
//
// ★이 파일이 하는 일★ 「무엇을 말할지」만 정한다. 그리기는 `AppErrorBoundary` 가 한다.
// 순수 함수라 화면 없이 테스트로 못박을 수 있다.
//
// ★§178 — 모르는 것은 적지 않는다★
// · 사유를 못 뽑으면 그 줄을 **null 로 돌려준다**(화면이 안 그린다). "알 수 없는
//   오류가 발생했습니다" 같은 말로 빈칸을 채우지 않는다.
// · **접수되었다고 말하지 않는다.** 이 앱은 오류를 서버로 보내지 않는다
//   (`sendBeacon`·`/api/track` 호출부 0건, 실측). 그래서 화면은 「자동으로 접수되지
//   않는다」는 **사실**을 적고, 고객이 직접 붙여 넣을 원문을 손에 쥐여 준다.
// · 매매가 멈췄는지 이어지는지를 **단정하지 않는다.** 이 화면이 아는 것은
//   「여기서 그려지는 것이 멈췄다」 하나다(아래 `CRASH_TRADING_NOTE` 참조).

import { apiErrorText } from './apiErrorText'
import { SUPPORT_BOARD_NAME, SUPPORT_CONTENT_MAX } from './supportBoardView'

export const CRASH_TITLE = '화면을 그리다가 오류가 나서 멈췄습니다'

/**
 * ★단정하지 않는다★ 렌더러에서 매매를 돌리는 자리는 없다 — 주문은
 * `api/backend.ts:1225`(`/api/instances/{id}/order`)로 **서버에** 요청하고, 예약매매·
 * 인스턴스 엔진도 서버에서 돈다(렌더러의 `setInterval` 중 주문을 내는 것은 0건,
 * 실측). 그러니 「전부 멈췄으니 안심하라」고 말하면 **거짓**이고, 반대로 「아무 일도
 * 없다」고 말할 근거도 이 화면에는 없다. 그래서 아는 것만 적는다.
 */
export const CRASH_TRADING_NOTE =
  '멈춘 것은 이 화면입니다 — 매매 판단과 주문은 서버에서 이뤄지므로, 예약매매·인스턴스가 이 화면과 함께 멈추지는 않습니다. 보유 중인 포지션은 앱을 다시 연 뒤 확인해 주세요.'

/**
 * ★"접수되었습니다" 라고 하지 않는다★ 보내는 코드가 없다(§178).
 * 대신 고객이 실제로 할 수 있는 일을 적는다 — 앱 안에 「고객 게시판」이 이미 있다.
 */
export const CRASH_REPORT_NOTE =
  `이 오류는 자동으로 접수되지 않습니다. 아래 [오류 내용 복사] 를 누른 뒤 앱의 「${SUPPORT_BOARD_NAME}」에 붙여 넣어 주시면 원인을 찾을 수 있습니다.`

/**
 * ★「고객 게시판」이라고 이름만 말하고 끝냈다(조각 ⓐ-2)★
 *
 * 그 게시판은 라우트가 아니라 매매 화면 상단줄이 들고 있는 모달이고
 * (`ToolTabsBar` 의 `showSupport` — `SupportBoardPanel` 호출부는 그 1곳뿐, grep 실측),
 * 그 상단줄은 지금 **언마운트된 트리 안**에 있다. 이 앱에는 라우터도 없다
 * (`react-router`·`HashRouter` grep 0건). 그래서 오류 화면에서 게시판으로 갈 손잡이가
 * **0개**였다 — 고객은 이름만 듣고 스스로 찾아야 했다.
 *
 * 가는 길은 **다시 띄우는 것** 하나다(`lib/supportOpenRequest` 에 쪽지를 남기고
 * `location.reload()`). 그래서 버튼 이름에 「새로고침」이 들어간다 — 앱이 다시 뜨는 것을
 * **먼저 알리고** 누르게 한다(§178: 조용히 재시작시키지 않는다).
 */
export const CRASH_BOARD_BUTTON = `앱 새로고침 후 ${SUPPORT_BOARD_NAME} 열기`

/**
 * ★못 열었으면 열었다고 하지 않는다(§178)★ 저장소가 막힌 PC 에서는 쪽지를 못 남긴다.
 * 그때는 새로고침도 하지 않고(해 봐야 게시판이 안 열린다) 손으로 갈 길을 적는다.
 */
export const CRASH_BOARD_FAILED_NOTE =
  '이 PC 에서는 바로 열지 못했습니다 — [앱 새로고침] 을 누른 뒤 화면 위쪽 줄의 [🛟 오류신고·건의] 를 눌러 주세요.'

/**
 * ★로그인 화면이 뜰 수 있다는 것을 미리 적는다★ 게시판을 들고 있는 상단줄은 로그인한
 * 뒤에만 뜬다(`App.tsx` — `screen === 'login'` 이면 `TradingScreen` 자체가 없다).
 * 그래서 「열립니다」라고 단정하지 않고, 로그인 화면이 나오면 어떻게 되는지를 적는다.
 */
export const CRASH_BOARD_PENDING_NOTE =
  '앱을 다시 띄우는 중입니다. 로그인 화면이 나오면 로그인해 주세요 — 게시판이 이어서 열립니다.'

export type CrashDetail = {
  /** 오류 이름(`TypeError` 등). 없으면 null. */
  name?: string | null
  /** 오류 메시지 원문. 없으면 null. */
  message?: string | null
  /** 자바스크립트 스택. 없으면 null. */
  stack?: string | null
  /** React 가 준 컴포넌트 스택. 없으면 null. */
  componentStack?: string | null
  /** 앱 버전(`electronAPI.getAppInfo()`). 못 읽었으면 null. */
  appVersion?: string | null
  /** 오류가 난 시각(ISO). 없으면 null. */
  at?: string | null
}

function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null
  let s: string
  try {
    s = String(v).trim()
  } catch {
    return null
  }
  if (!s || s === '[object Object]' || s === 'undefined' || s === 'null') return null
  return s
}

/**
 * 사유가 **상태코드 하나뿐**일 때 그 앞에 세우는 말 (조각 ⓐ-1ᵃ¹″).
 *
 * ★지어낸 문제가 아니다★ 이 파일은 `apiErrorText(err, '')` 로 부른다 — 화면이 줄
 * `fallback` 이 **빈 문자열**이다. 그런데 그 함수의 ② 갈래(상태코드는 있는데 본문에
 * 사유가 없는 실패)는 `` `${fallback} (${status})` `` 를 돌려주므로, 비워 두면 사유가
 * 글자 그대로 **`(500)`** 이 된다. 그래서 멈춘 화면과 배너가
 * 「… — (500)」 이라고 떴다 — 괄호 안의 세 자리 숫자 하나가 사유란 자리에
 * 들어앉은 것이라, 고객은 무슨 일이 난 것인지도 읽을 수 없다.
 *
 * ★§178 — 아는 것만 적는다★ 이 갈래에서 우리가 아는 것은 「오류 상태코드가 달린
 * 응답이 돌아왔고, 그 본문에는 고객에게 옮길 사유가 없었다」 하나뿐이다. 서버가
 * 왜 그랬는지를 고르지 않는다. ★상태코드는 그대로 남긴다★ 고객이 문의할 때
 * 그 숫자가 유일한 단서다(`apiErrorText` ② 가 적어 둔 그대로).
 *
 * ★폰과 한 벌★ `alpha-mobile/src/lib/appCrashNotice.ts` 의 같은 이름 상수와
 * **글자가 같다** — 같은 실패를 두 기기가 다르게 말하지 않는다.
 */
export const CRASH_STATUS_ONLY_REASON = '서버에서 오류가 돌아왔습니다'

/**
 * 사유가 `(500)` 처럼 **상태코드만** 남은 꼴. `apiErrorText` 의 ② 갈래에서
 * `fallback` 이 빈 문자열이라 남는 것이다(`.trim()` 후).
 * ★오로지 이 꼴만 갈아낸다★ 서버가 준 사유에 괄호가 들어 있는 것(예:
 * `한도 초과 (일일 100건)`)은 전체가 이 꼴이 아니므로 안 걸린다.
 */
const STATUS_ONLY_REASON = /^\((\d{3})\)$/

/**
 * 오류 → 고객이 읽을 사유 한 줄. **모르면 `null`**(화면이 그 줄을 안 그린다).
 *
 * API 실패가 렌더 중에 던져진 경우까지 생각해 `apiErrorText` 를 거친다 —
 * 내부 경로(`/api/…`)와 JSON 껍데기를 고객에게 보이지 않기 위해서다.
 * 그 함수가 아무 말도 못 만들면 **원문 메시지 그대로** 쓴다(있는 것을 버리지 않는다).
 */
export function crashReason(err: unknown): string | null {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = clean(raw)
  if (!msg) return null
  const cleaned = apiErrorText(err, '').trim()
  // 상태코드 하나만 남은 사유는 고객이 읽을 문장이 아니다 — 숫자는 그대로 두고
  // 그것이 무엇인지만 앞에 적는다(조각 ⓐ-1ᵃ¹″).
  const only = STATUS_ONLY_REASON.exec(cleaned)
  if (only) return `${CRASH_STATUS_ONLY_REASON} (${only[1]})`
  return cleaned || msg
}

/** 오류 객체 → `CrashDetail`. React 가 주는 두 조각을 한 자리에 모은다. */
export function crashDetail(
  err: unknown,
  componentStack?: string | null,
  appVersion?: string | null,
  at?: string | null,
): CrashDetail {
  const anyErr = err as { name?: unknown; message?: unknown; stack?: unknown } | null | undefined
  const isObj = anyErr !== null && typeof anyErr === 'object'
  return {
    name: isObj ? clean(anyErr?.name) : null,
    message: isObj ? clean(anyErr?.message) : clean(err),
    stack: isObj ? clean(anyErr?.stack) : null,
    componentStack: clean(componentStack),
    appVersion: clean(appVersion),
    at: clean(at),
  }
}

/**
 * 게시판에 붙여 넣을 원문.
 *
 * ★모르는 줄은 아예 안 적는다★ `앱 버전: 알 수 없음` 같은 줄은 정보가 아니라 잡음이다.
 * ★길이를 자른다★ 「고객 게시판」 본문 한도가 {@link SUPPORT_CONTENT_MAX} 자다
 *   (`lib/supportBoardView.ts`). 넘겨서 붙여 넣으면 고객이 다 적은 글을 거절당한다 —
 *   그래서 여기서 미리 맞추고, **잘랐다는 사실을 마지막 줄에 적는다**(조용히 버리면
 *   개발자가 잘린 스택을 온전한 것으로 읽는다).
 */
export function crashCopyText(d: CrashDetail): string {
  const lines: string[] = ['[핀큐AI 앱 오류 보고]']
  if (d.at) lines.push(`시각: ${d.at}`)
  if (d.appVersion) lines.push(`앱 버전: ${d.appVersion}`)
  if (d.name) lines.push(`오류: ${d.name}`)
  if (d.message) lines.push(`메시지: ${d.message}`)
  if (d.stack) lines.push('', '--- 스택 ---', d.stack)
  if (d.componentStack) lines.push('', '--- 컴포넌트 ---', d.componentStack)
  const text = lines.join('\n')
  if (text.length <= SUPPORT_CONTENT_MAX) return text

  const tail = '\n… (길어서 이 아래는 잘렸습니다)'
  return text.slice(0, SUPPORT_CONTENT_MAX - tail.length) + tail
}

/**
 * ★[다시 시도] 로 돌아간 뒤에도 무슨 일이었는지 말할 수 있어야 한다★
 *
 * 여기까지 온 오류는 지금까지 **아무 데도 안 담겼다**(실측: 이 줄이 생기기 전
 * `components/common/` 안에 `recentErrors` grep 0건). 고객이 [오류 내용 복사] 를
 * 누르지 않고 [다시 시도] 를 누르면, 게시판에 가서 적을 수 있는 것이 「그냥
 * 안 됩니다」뿐이었다 — 전역 토스트 쪽은 `lib/recentErrors` 에 담기는데
 * (커밋 `5452ef245`) 정작 **앱이 통째로 멈춘 쪽**이 안 담겼다.
 *
 * ★없는 것을 약속하지 않는다(§178)★ 담기는 것은 **이 한 줄**이지 스택이 아니다.
 * 이제는 이 PC 에 담아 두므로 [앱 새로고침]·앱 종료로 **안 사라진다**(조각 ⓑ-2‴,
 * `lib/recentErrorsStore` — 7일이 지나면 버린다). 스택은 여전히 [오류 내용 복사]
 * 에만 있고, 서버로 **보내지 않는다.** 아래 문구가 그것을 그대로 적는다.
 */
export const CRASH_KEPT_NOTE =
  `[다시 시도] 로 돌아가도, 앱을 껐다 켜도 「${SUPPORT_BOARD_NAME}」 글쓰기에서 이 오류를 한 줄로 다시 꺼낼 수 있습니다(이 PC 에만 7일간 남습니다). 스택 같은 자세한 내용은 [오류 내용 복사] 에만 있습니다.`

/** 「최근 오류」 목록에 담을 한 줄. */
export type CrashLogEntry = {
  /** 같은 사고를 묶는 열쇠. 시각·앱 버전은 넣지 않는다 — 넣으면 같은 사고가 매번 새 줄이 된다. */
  key: string
  /** 고객이 게시판에 옮겨 적을 문장. 화면에 뜬 사유와 **같은 글자**다. */
  text: string
}

/**
 * 오류 → 「최근 오류」 한 줄.
 *
 * ★사유를 몰라도 담는다★ 토스트 쪽(`globalErrorNotice`)은 할 말이 없으면 `null` 을
 * 돌려주고 아무것도 안 띄우지만, 여기는 다르다 — 경계가 잡았다는 것 자체가 「화면이
 * 멈췄다」는 **일어난 사실**이다. 사유를 못 뽑았다고 그 사실까지 지우면, 고객은
 * 앱이 통째로 멈춘 일을 게시판에 적을 수단이 없다.
 *
 * ★열쇠는 원문으로 묶는다★ 화면에 적는 문장(`crashReason`)은 `apiErrorText` 를
 * 거쳐 다듬어지므로 서로 다른 오류가 같은 문장이 될 수 있다. 묶는 기준은 다듬기 전
 * 이름·메시지다.
 */
export function crashLogEntry(err: unknown): CrashLogEntry {
  const d = crashDetail(err)
  const raw = [d.name, d.message].filter(Boolean).join(': ')
  const reason = crashReason(err)
  return {
    key: raw ? `crash:${raw}` : 'crash',
    text: reason ? `${CRASH_TITLE} — ${reason}` : CRASH_TITLE,
  }
}

/**
 * ★「N번째」가 화면에 뜬 사유와 **다른 것**을 세고 있었다 (조각 ⓐ-1ᵃ¹)★
 *
 * ★실측 — 추측 0건, `apiErrorText` 의 분기를 셌다★ 담는 열쇠는 다듬기 전 이름·메시지
 * (`crashLogEntry.key`)인데 화면이 적는 사유는 다듬은 문장(`crashReason` → `apiErrorText`)
 * 이다. 그 함수의 갈래 **넷 중 셋이 정보를 버린다**:
 *  ① `NETWORK_FAIL` — `Failed to fetch` · `TypeError: Failed to fetch` ·
 *     `NetworkError when attempting to fetch resource(.)` · `Load failed` 를 **하나의**
 *     {@link NETWORK_FAIL_TEXT} 로 모은다(대소문자 무시라 실제로는 더 많다).
 *  ② 사유가 있는 API 실패 — 경로와 상태코드를 **버리고** `detail` 만 남긴다. 그래서
 *     `/api/instances → 500: {"detail":"서버 오류"}` 와
 *     `/api/portfolio → 500: {"detail":"서버 오류"}` 가 같은 한 문장이 된다.
 *  ③ 사유가 없는 API 실패 — 경로를 버리고 `(500)` 만 남긴다(이 화면은 `fallback` 이
 *     빈 문자열이다). 경로만 다른 두 실패가 같은 글자가 된다.
 * 즉 **서로 다른 열쇠가 같은 문장으로 화면에 뜨는 일은 실제로 일어난다.**
 *
 * ★그래서 고객이 무엇을 못 받았나★ `crashRepeatNote` 는 `count < 2` 면 **아무 말도
 * 하지 않는다**. 같은 문장을 두 번 본 고객도 열쇠가 갈리면 양쪽이 1 이라, 되풀이 줄이
 * 아예 안 뜬다 — [앱 새로고침]·「고객 게시판」으로 가는 안내를 **한 줄도 못 받는다.**
 * 세 번째로 보면서 「2번째입니다」를 읽는 일도 같은 자리다.
 *
 * ★열쇠 규칙은 **안 건드린다**★ 열쇠를 다듬은 문장으로 바꾸면 이 PC 에 이미 담긴
 * 7일치(`recentErrorsStore`)가 통째로 딴 줄이 되고 폰과도 갈린다. 고칠 자리는 담는
 * 쪽이 아니라 **되읽는 쪽**이다 — 화면이 「이 오류」라고 부르는 것은 고객이 읽는
 * 그 문장이므로, 같은 문장인 줄을 모아 센다.
 *
 * ★배너 쪽 기록과 섞이지 않는다(조각 ⓐ-1ᵇ 가 걱정한 자리)★ 같은 `recentErrors` 를
 * 배너(`installGlobalErrorNotice`)도 쓰지만 그쪽 문장은 `GLOBAL_ERROR_TITLE` 로
 * 시작한다 — {@link CRASH_TITLE} 로 시작하는 이 줄과 **글자가 같아질 수 없다.**
 * 열쇠 앞글자(`crash:`)로 가리는 것보다 오히려 안전하다.
 *
 * ★§178 — 지어내지 않는다★
 * · 같은 문장이 **한 줄도 없으면 `null`** 이다(화면이 그 줄을 안 그린다). 0 이라고
 *   우기지 않는다.
 * · 횟수가 숫자가 아닌 줄은 **더하지 않는다** — 모르는 값을 1로 세면 없던 되풀이가
 *   생긴다.
 */
export function crashRepeatCount(
  items: readonly { text: string; count: number }[] | null | undefined,
  text: string,
): number | null {
  if (!items) return null
  let total = 0
  let matched = false
  for (const it of items) {
    if (!it || it.text !== text) continue
    matched = true
    const n = it.count
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) total += Math.floor(n)
  }
  return matched ? total : null
}

/**
 * ★[다시 시도] 가 안 통하는 고객에게 할 말이 0줄이었다(조각 ⓐ-1ᵃ)★
 *
 * 이 화면의 [다시 시도] 는 상태만 비우고 다시 그린다(`AppErrorBoundary.handleRetry`)
 * — 같은 오류가 곧바로 다시 나면 **같은 화면이 그대로 돌아온다.** 그때 화면은 처음과
 * 한 글자도 다르지 않아서, 고객은 자기가 잘못 눌렀나 싶어 같은 버튼만 계속 누른다.
 * 세어 둔 값은 이미 있다 — 경계가 담을 때 `recentErrors` 가 같은 열쇠의 **횟수를
 * 실제로 센다**(`RecentError.count`, 조각 ⓑ-2‴ 로 [앱 새로고침]·앱 종료에도 남는다).
 * 없던 것은 세는 코드가 아니라 **되읽는 한 줄**이었다.
 *
 * ★폰과 갈리는 자리 — 손잡이 이름★ 폰판(`alpha-mobile/src/lib/appCrashNotice.ts`)은
 * 「앱을 완전히 껐다 다시 열어」라고 적는다. 폰에는 [앱 새로고침]·[오류 내용 복사]
 * 버튼이 **없기 때문**이다. PC 에는 둘 다 실제로 있으므로(`AppErrorBoundary.render`)
 * 그 이름을 가리킨다 — `CRASH_KEPT_NOTE`·`CRASH_REPORT_NOTE` 가 이미 갈려 있는 것과
 * 같은 규칙이다. 폰 문구를 그대로 옮기면 **없는 손잡이**를 가리키게 된다.
 *
 * ★§178 — 지어내지 않는다★
 * · 처음이면(`count < 2`) `null` 이다. **한 번 난 것을 「반복됩니다」라고 하지 않는다.**
 * · 「[다시 시도] 로는 안 풀립니다」라고 **단정하지 않는다.** 이 횟수는 최근 7일치라
 *   (`RECENT_ERRORS_MAX_AGE_MS`) 어제 한 번·오늘 한 번이어도 2가 된다. 그래서
 *   「돌아온다면」이라는 **조건**으로만 적는다.
 * · 「이 PC 에서」라고 적는다 — 담아 두는 곳은 이 PC 의 `localStorage` 뿐이고 서버로
 *   보내지 않는다. 「N번째 신고」처럼 남에게 닿은 것처럼 들리게 하지 않는다.
 * · 값을 못 읽었으면(`null`) 화면이 이 줄을 안 그린다 — 모르는 것을 1번이라고
 *   우기지 않는다.
 */
export function crashRepeatNote(
  count: number | null | undefined,
  opts: { reloadFailed?: boolean; restartFailed?: boolean } = {},
): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null
  const n = Math.floor(count)
  if (n < 2) return null
  // ★이미 해 본 것을 다시 시키지 않는다(조각 ⓐ-1ᵃ²)★ [앱 새로고침] 을 누르고 온
  //   고객에게 「[앱 새로고침] 을 눌러 주세요」라고 적으면, 화면이 고객이 방금 한
  //   일을 모른다는 뜻이 된다. 그 경우 이 줄은 **횟수만** 말하고, 무엇을 하면
  //   되는지는 `crashReloadFailedNote` 한 줄이 이어서 말한다(말을 두 번 하지 않는다).
  //   ★앱이 통째로 다시 뜬 뒤인 것도 같다(조각 ⓐ-1ᵃ²′)★ 새로고침보다 센 것을 이미
  //   해 본 고객이라, 그때는 `crashRestartFailedNote` 가 다음 손잡이를 가리킨다.
  if (opts.reloadFailed || opts.restartFailed) {
    return `이 오류는 이 PC 에서 최근 7일 동안 ${n}번째입니다.`
  }
  return `이 오류는 이 PC 에서 최근 7일 동안 ${n}번째입니다. [다시 시도] 를 눌러도 같은 화면이 돌아온다면 [앱 새로고침] 을 눌러 주세요. 그래도 같으면 [오류 내용 복사] 를 눌러 「${SUPPORT_BOARD_NAME}」에 남겨 주세요.`
}

/**
 * ★시킨 대로 [앱 새로고침] 을 눌렀는데 또 터진 고객에게 할 말이 0줄이었다
 *  (조각 ⓐ-1ᵃ²)★
 *
 * 실측 — `handleReload` 는 `window.location.reload()` 다. 렌더러가 통째로 다시 뜨므로
 * 다시 뜬 경계의 `state.repeatCount` 는 `null` 이고, 같은 오류가 또 나야 그때 다시
 * 센다. 그 화면은 처음과 **한 글자도 다르지 않아서**, 방금 새로고침을 해 본 고객에게
 * 또 「[앱 새로고침] 을 눌러 주세요」라고 적었다. 누른 사실 자체를 아무도 안 담고
 * 있었기 때문이다(`crashReloadMark` 가 그것만 담는다).
 *
 * ★§178 — 지어내지 않는다★
 * · **눌렀다는 쪽지를 실제로 집어 든 경우에만** 뜬다. 저장소가 막혀 못 담았으면
 *   이 줄은 없다 — 안 한 일을 했다고 적지 않는다.
 * · 「고쳐지지 않는 오류입니다」라고 **단정하지 않는다.** 새로고침 한 번으로는 안
 *   풀렸다는 **일어난 사실**만 적고, 다음 손잡이를 가리킨다.
 * · 「접수됐다」고 하지 않는다 — 이 앱에는 오류를 보내는 코드가 없다. 고객이 직접
 *   게시판에 남기는 길만 적는다(`CRASH_REPORT_NOTE` 와 같은 규칙).
 */
export const CRASH_RELOAD_FAILED_NOTE =
  `[앱 새로고침] 을 누르셨는데 같은 오류가 다시 났습니다 — 새로고침으로는 풀리지 않았습니다. [오류 내용 복사] 를 누른 뒤 「${SUPPORT_BOARD_NAME}」에 남겨 주시면 저희가 이 화면을 보고 고치겠습니다.`

export function crashReloadFailedNote(reloadFailed: boolean | null | undefined): string | null {
  return reloadFailed === true ? CRASH_RELOAD_FAILED_NOTE : null
}

/**
 * ★창을 직접 닫고 다시 연 고객에게는 할 말이 0줄이었다 (조각 ⓐ-1ᵃ²′)★
 *
 * ★실측 — 추측 0건, 소스로 셌다★ 「새로고침해도 안 풀렸다」(`CRASH_RELOAD_FAILED_NOTE`)
 * 는 쪽지가 [앱 새로고침] 의 `onClick` 에만 붙어 있어서 뜬다(`markCrashReload` 호출부
 * 1곳). 그런데 이 화면은 바로 아래에서 「앱을 껐다 켜도 … 다시 꺼낼 수 있습니다」
 * (`CRASH_KEPT_NOTE`)라고 **먼저 그 길을 말하고**, 창 닫기 버튼은 늘 떠 있다
 * (`components/TitleBar.tsx` — 이 앱은 창틀을 직접 그린다). 그 길로 돌아온 고객에게는
 * 눌린 버튼이 없어 쪽지도 없었고, 화면은 처음과 한 글자도 다르지 않게 또
 * 「[앱 새로고침] 을 눌러 주세요」라고 적었다 — 방금 그보다 센 것을 해 본 사람에게다.
 *
 * ★§178 — 아는 것만 적는다★
 * · 「껐다 켰다」고 **단정하지 않는다.** 우리가 아는 것은 「이 오류 화면을 본 판과
 *   **다른 판**에서 같은 오류가 또 났다」 하나다 — 창을 닫고 다시 연 것일 수도,
 *   [앱 새로고침 후 고객 게시판 열기] 로 다시 뜬 것일 수도 있다(그쪽은 새로고침
 *   쪽지를 일부러 안 남긴다). 그래서 「앱이 다시 뜬 뒤에도」라고 적는다.
 * · 「고쳐지지 않는 오류입니다」라고 **단정하지 않는다.** 다시 열어도 그 한 번은
 *   안 풀렸다는 **일어난 사실**만 적고, 다음 손잡이를 가리킨다.
 * · 「접수됐다」고 하지 않는다 — 고객이 직접 남기는 길만 적는다.
 * · **[앱 새로고침] 을 누르고 온 회에는 뜨지 않는다.** 그때는 고객이 실제로 누른
 *   그 버튼을 가리키는 `CRASH_RELOAD_FAILED_NOTE` 가 더 정확하고, 두 줄이 같은 말을
 *   나란히 하면 화면이 무엇을 시키는지 흐려진다.
 */
export const CRASH_RESTART_FAILED_NOTE =
  `앱이 다시 뜬 뒤에도 같은 오류가 또 났습니다 — 앱을 다시 여는 것으로는 풀리지 않았습니다. [오류 내용 복사] 를 누른 뒤 「${SUPPORT_BOARD_NAME}」에 남겨 주시면 저희가 이 화면을 보고 고치겠습니다.`

export function crashRestartFailedNote(
  restartFailed: boolean | null | undefined,
  reloadFailed?: boolean | null,
): string | null {
  if (reloadFailed === true) return null
  return restartFailed === true ? CRASH_RESTART_FAILED_NOTE : null
}

/**
 * ★부른 게시판이 «로그인하는 사이에» 조용히 사라지던 자리 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ)★
 *
 * 실측 — 쪽지(`lib/supportOpenRequest`)는 **누른 시각부터 3분**이다. 그런데 다시 뜬
 * 앱이 로그인 화면이면 매매 화면까지 가는 길이 한 걸음이 아니다:
 * 로그인 → (계정이 없으면) [7일 무료체험 시작] → 가입 → 증권사 연동(Step2) →
 * 계좌 설정(Step3) → 그제서야 `setScreen('main')`(`screens/LoginScreen.tsx` 두 곳,
 * grep 실측 — 메인으로 가는 자리는 이 화면 안의 그 둘뿐이다). 가입 한 단계만 해도
 * 3분을 넘기므로 쪽지가 죽고, 도착한 고객은 **게시판이 안 열린 이유를 들을 곳도 없다**.
 * 오류 화면이 「게시판이 이어서 열립니다」(`CRASH_BOARD_PENDING_NOTE`)라고 이미 약속한
 * 뒤라 더 나쁘다.
 *
 * 그래서 로그인 화면이 쪽지를 **집어 들고 있다가**(`supportBoardPending`) 매매 화면
 * 바로 앞에서 다시 놓는다 — 시계는 그 마지막 한 걸음에만 흐른다. 이 줄은 그 사실을
 * 고객에게 적는다.
 *
 * ★§178 — 지어내지 않는다★ 이 줄은 쪽지를 **실제로 집어 든 경우에만** 뜬다.
 * 저장소가 막혀 못 집었으면 `takeSupportBoardRequest` 가 false 이므로 안 뜬다 —
 * 열어 주겠다고 말해 놓고 안 여는 일이 없다.
 */
export const CRASH_BOARD_LOGIN_WAIT_NOTE =
  `「${SUPPORT_BOARD_NAME}」을 열려고 앱을 다시 띄웠습니다. 로그인을 마치시면 — 회원가입·증권사 연동을 이어서 하시더라도 — 게시판이 그때 열립니다.`

/**
 * ★같은 줄이 «이미 로그인한» 고객에게는 조건을 틀리게 말하던 자리
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹)★
 *
 * 실측 — 1단계로 돌아오는 길이 둘 있고, **둘 다 로그인을 이미 마친 고객**이다.
 *  ① 2단계(증권사 연동)의 [뒤로] → `setLoginStep(1)`(`screens/LoginScreen.tsx`).
 *  ② 연동 조회가 실패해 뜨는 「연동 상태를 확인하지 못했습니다」 칸 — 이것도
 *     `loginStep === 1` 이라 이 줄이 그 위에 같이 그려진다.
 * 2단계에 가려면 백엔드 로그인이 성공해 토큰이 저장돼야 하므로
 * (`components/login/Step1Login.tsx` — `onNext` 는 성공한 뒤에만 불린다),
 * 이 두 자리의 고객에게 「로그인을 마치시면」이라고 말하는 것은 **조건이 틀렸다**.
 * 게시판은 실제로 열리므로 거짓말은 아니지만, 이미 한 일을 또 하라고 들린다.
 *
 * ★§178 — 지어내지 않는다★
 * · 게시판이 열리는 문은 여전히 하나뿐이다 — `LoginScreen.enterMain()`. 그래서
 *   「매매 화면에 들어가시면 그때」라고 적는다. 「연결을 마치면」이라고 좁히지
 *   않는다 — ② 의 [다시 시도] 가 성공하고 연동 계좌가 이미 있으면 연동 없이
 *   바로 매매 화면이라(`loginOnboardDecision`) 그때 더 일찍 열린다.
 * · 「로그인은 이미 마치셨습니다」는 추측이 아니다 — 위 두 길 말고 `loggedIn`
 *   이 켜지는 자리가 없다.
 * · 다음에 무엇을 누르라고 적지 않는다 — ① 은 로그인 폼이, ② 는 [다시 시도] 가
 *   떠 있어 화면이 서로 다르다. 없는 손잡이를 가리키지 않는다.
 * · 아직 로그인 전이면 **글자 한 자 바뀌지 않는다** — 위 상수 그대로다.
 *
 * ★3단계(계좌 설정)에서는 줄 자체가 없었다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵇ)★
 * 실측 — 국내주식 실연동 고객은 2단계 뒤에 Step3 가 한 단계 더 있다
 * (`LoginScreen.handleBrokerNext` — `assetClass === 'stock'` 이고 건너뛰지
 * 않은 갈래만 `goStep3()`). 그런데 이 줄의 그리는 조건이 `loginStep === 1`
 * 하나여서, 2단계에서 「연결을 마치시면 게시판이 그때 함께 열립니다」
 * (`lib/signupDoneNote`)를 읽고 연결을 마친 고객이 **계좌비밀번호 화면에
 * 도착하는 순간 그 약속이 화면에서 사라졌다.** 쪽지는 그대로 살아 있고
 * 게시판도 실제로 열리는데, 고객 쪽에서는 잘못 온 것처럼 보인다.
 * ★2단계를 못 그린 이유는 여기에 해당하지 않는다★ 그쪽은 카드 칸에 스크롤이
 * 안 걸린 자리라 높이를 더하면 1280×720 에서 본문이 잘렸다. 3단계는
 * `loginStep !== 2` 갈래라 카드 칸이 `max-h-[calc(100%_-_12rem)]
 * overflow-y-auto` 다(`screens/LoginScreen.tsx`) — 1단계와 같은 조건이다.
 *
 * ★§178 — 3단계 문장도 아는 것만 적는다★
 * · 「증권사 연동까지 마치셨습니다」는 추측이 아니다 — 이 단계는 2단계에서
 *   실제로 연결에 성공한 국내주식 고객에게만 뜬다(위 `handleBrokerNext`).
 * · 「이 단계를 마치거나」라고 적는다. [확인 및 시작] 은 키움 OCX 잔고 검증이
 *   실패하면 **넘어가지 않으므로**(`Step3AccountPwd.handleConfirm`) 누르면
 *   반드시 열린다고 말하지 않는다.
 * · 「[나중에 입력하기]」는 그 화면에 실제로 있는 버튼 이름 그대로다
 *   (`Step3AccountPwd.tsx` 맨 아래) — 그 길은 `onNext()` 하나라 언제나 열린다.
 * · 문은 여전히 `enterMain()` 하나뿐이라 「그때 열립니다」로 끝난다.
 */
export function crashBoardLoginWaitNote(opts: {
  loggedIn: boolean
  /** 지금 3단계(계좌 설정)인가. 1·2단계는 종전 그대로다. */
  atAccountSetup?: boolean
}): string {
  if (opts.atAccountSetup) {
    return (
      `「${SUPPORT_BOARD_NAME}」을 열려고 앱을 다시 띄웠습니다.` +
      ' 증권사 연동까지 마치셨습니다 — 이 단계를 마치거나 아래' +
      ' [나중에 입력하기] 를 고르시면 매매 화면으로 들어가고,' +
      ' 게시판이 그때 열립니다.'
    )
  }
  if (!opts.loggedIn) return CRASH_BOARD_LOGIN_WAIT_NOTE
  return (
    `「${SUPPORT_BOARD_NAME}」을 열려고 앱을 다시 띄웠습니다.` +
    ' 로그인은 이미 마치셨습니다 — 증권사 연동을 이어서 하시더라도' +
    ' 매매 화면에 들어가시면 게시판이 그때 열립니다.'
  )
}

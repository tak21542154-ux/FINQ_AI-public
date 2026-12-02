import { describe, it, expect } from 'vitest'
import {
  CRASH_TITLE,
  CRASH_TRADING_NOTE,
  CRASH_REPORT_NOTE,
  CRASH_KEPT_NOTE,
  CRASH_BOARD_BUTTON,
  CRASH_BOARD_FAILED_NOTE,
  CRASH_BOARD_PENDING_NOTE,
  CRASH_RELOAD_FAILED_NOTE,
  CRASH_RESTART_FAILED_NOTE,
  crashRestartFailedNote,
  crashReloadFailedNote,
  crashReason,
  CRASH_STATUS_ONLY_REASON,
  crashDetail,
  crashCopyText,
  crashLogEntry,
  crashRepeatNote,
  crashRepeatCount,
  CRASH_BOARD_LOGIN_WAIT_NOTE,
  crashBoardLoginWaitNote,
} from './appCrashNotice'
import { SUPPORT_BOARD_NAME, SUPPORT_CONTENT_MAX } from './supportBoardView'
import { GLOBAL_ERROR_REPORT_NOTE } from './globalErrorNotice'
import { crashReportNote, crashSubmittedText, crashSubmitFailText } from './crashReportSubmit'
import { signupDoneNote } from './signupDoneNote'
import { apiErrorText } from './apiErrorText'

describe('crashReason — 모르면 null(§178)', () => {
  it('보통 오류는 메시지를 그대로 준다', () => {
    expect(crashReason(new TypeError("Cannot read properties of undefined (reading 'map')")))
      .toBe("Cannot read properties of undefined (reading 'map')")
  })

  it('메시지가 없으면 null — "알 수 없는 오류" 같은 말을 지어내지 않는다', () => {
    expect(crashReason(new Error(''))).toBeNull()
    expect(crashReason(null)).toBeNull()
    expect(crashReason(undefined)).toBeNull()
    expect(crashReason({})).toBeNull()
  })

  it('쓰레기 문자열도 null 로 본다', () => {
    expect(crashReason('[object Object]')).toBeNull()
    expect(crashReason('undefined')).toBeNull()
    expect(crashReason('   ')).toBeNull()
  })

  it('렌더 중에 던져진 API 실패는 내부 경로·JSON 껍데기를 벗겨 준다', () => {
    const e = new Error('/api/instances/3 → 500: {"detail":"전략 설정이 비어 있습니다"}')
    expect(crashReason(e)).toBe('전략 설정이 비어 있습니다')
  })

  it('문자열을 그대로 던진 경우도 읽는다', () => {
    expect(crashReason('boom')).toBe('boom')
  })
})

describe('crashDetail', () => {
  it('오류의 조각들을 한 자리에 모은다', () => {
    const e = new Error('터졌다')
    e.stack = 'Error: 터졌다\n    at X'
    const d = crashDetail(e, '\n    in Foo', '1.0.35', '2026-09-10T00:00:00.000Z')
    expect(d.name).toBe('Error')
    expect(d.message).toBe('터졌다')
    expect(d.stack).toContain('at X')
    expect(d.componentStack).toBe('in Foo')
    expect(d.appVersion).toBe('1.0.35')
    expect(d.at).toBe('2026-09-10T00:00:00.000Z')
  })

  it('없는 것은 null 이다 — 버전을 못 읽었다고 지어내지 않는다', () => {
    const d = crashDetail(new Error('x'), null, null, null)
    expect(d.appVersion).toBeNull()
    expect(d.componentStack).toBeNull()
    expect(d.at).toBeNull()
  })
})

describe('crashCopyText — 게시판에 붙여 넣을 원문', () => {
  it('아는 줄만 적는다', () => {
    const t = crashCopyText({ name: 'TypeError', message: '터졌다' })
    expect(t).toContain('오류: TypeError')
    expect(t).toContain('메시지: 터졌다')
    expect(t).not.toContain('앱 버전')
    expect(t).not.toContain('시각')
    expect(t).not.toContain('스택')
  })

  it('있는 줄은 다 적는다', () => {
    const t = crashCopyText({
      name: 'Error', message: 'm', stack: 's-line', componentStack: 'c-line',
      appVersion: '1.0.35', at: '2026-09-10T00:00:00.000Z',
    })
    expect(t).toContain('앱 버전: 1.0.35')
    expect(t).toContain('시각: 2026-09-10T00:00:00.000Z')
    expect(t).toContain('s-line')
    expect(t).toContain('c-line')
  })

  it('★게시판 본문 한도를 넘지 않는다★ 넘겼으면 고객이 다 적은 글이 거절당한다', () => {
    const t = crashCopyText({ message: 'm', stack: 'x'.repeat(SUPPORT_CONTENT_MAX * 2) })
    expect(t.length).toBeLessThanOrEqual(SUPPORT_CONTENT_MAX)
  })

  it('★잘랐으면 잘랐다고 적는다★ 조용히 버리면 잘린 스택을 온전한 것으로 읽는다', () => {
    const t = crashCopyText({ message: 'm', stack: 'x'.repeat(SUPPORT_CONTENT_MAX * 2) })
    expect(t).toContain('잘렸습니다')
  })

  it('아무것도 모르면 머리말만 남는다(빈 줄을 지어내지 않는다)', () => {
    expect(crashCopyText({})).toBe('[핀큐AI 앱 오류 보고]')
  })
})

describe('문구 — 하지 않은 일을 했다고 말하지 않는다(§178)', () => {
  it('접수됐다고 하지 않는다 — 이 앱은 오류를 서버로 보내지 않는다', () => {
    expect(CRASH_REPORT_NOTE).toContain('자동으로 접수되지 않습니다')
    expect(CRASH_REPORT_NOTE).not.toContain('접수되었습니다')
    expect(CRASH_REPORT_NOTE).not.toContain('전송')
  })

  it('매매가 전부 멈췄다고 단정하지 않는다 — 엔진은 서버에서 돈다', () => {
    expect(CRASH_TRADING_NOTE).toContain('서버에서')
    expect(CRASH_TRADING_NOTE).not.toContain('안심')
    expect(CRASH_TRADING_NOTE).not.toContain('모두 중지')
  })

  it('제목은 무슨 일이 났는지 말한다', () => {
    expect(CRASH_TITLE).toContain('멈췄습니다')
  })
})

describe('crashLogEntry — 「최근 오류」에 담을 한 줄', () => {
  it('사유가 있으면 화면에 뜬 것과 같은 글자를 적는다', () => {
    const e = crashLogEntry(new TypeError('x is not a function'))
    expect(e.text).toBe(`${CRASH_TITLE} — x is not a function`)
  })

  it('사유를 몰라도 담는다 — 경계가 잡았다는 것 자체가 일어난 사실이다', () => {
    expect(crashLogEntry(null).text).toBe(CRASH_TITLE)
    expect(crashLogEntry(undefined).text).toBe(CRASH_TITLE)
    expect(crashLogEntry({}).text).toBe(CRASH_TITLE)
  })

  it('열쇠는 다듬기 전 이름·메시지로 묶는다 — 같은 사고가 매번 새 줄이 되면 안 된다', () => {
    const a = crashLogEntry(new TypeError('boom'))
    const b = crashLogEntry(new TypeError('boom'))
    expect(a.key).toBe(b.key)
    expect(a.key).toContain('TypeError')
    expect(crashLogEntry(new RangeError('boom')).key).not.toBe(a.key)
  })

  it('사유를 모를 때도 열쇠는 있다(빈 문자열이 되지 않는다)', () => {
    expect(crashLogEntry(null).key).toBe('crash')
  })
})

// ★조각 ⓐ-1ᵃ★ [다시 시도] 를 눌러도 같은 화면이 돌아오는 고객에게 할 말이 0줄이었다.
describe('crashRepeatNote — 두 번째부터만, 그리고 단정하지 않는다(§178)', () => {
  it('처음 난 오류에는 아무 말도 하지 않는다 — 「반복됩니다」가 아니다', () => {
    expect(crashRepeatNote(0)).toBeNull()
    expect(crashRepeatNote(1)).toBeNull()
  })

  it('두 번째부터 몇 번째인지 적는다', () => {
    expect(crashRepeatNote(2)).toContain('2번째')
    expect(crashRepeatNote(5)).toContain('5번째')
  })

  it('세어 둔 값을 못 읽었으면 1번이라고 우기지 않는다', () => {
    expect(crashRepeatNote(null)).toBeNull()
    expect(crashRepeatNote(undefined)).toBeNull()
    expect(crashRepeatNote(Number.NaN)).toBeNull()
    expect(crashRepeatNote(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('「[다시 시도] 로는 안 풀린다」고 단정하지 않는다 — 조건으로만 적는다', () => {
    const s = crashRepeatNote(3) as string
    expect(s).toContain('돌아온다면')
    expect(s).not.toContain('안 풀립니다')
  })

  it('담아 둔 곳을 속이지 않는다 — 이 PC, 7일, 접수 아님', () => {
    const s = crashRepeatNote(3) as string
    expect(s).toContain('이 PC')
    expect(s).toContain('7일')
    expect(s).not.toContain('접수')
    expect(s).not.toContain('전송')
  })

  // ★폰과 갈리는 자리★ PC 에는 [앱 새로고침]·[오류 내용 복사] 버튼이 실제로 있다
  // (`AppErrorBoundary.render`). 폰 문구를 그대로 옮기면 없는 손잡이를 가리키게 된다.
  it('PC 에 실제로 있는 버튼을 가리킨다 — 폰 문구를 그대로 옮기지 않았다', () => {
    const s = crashRepeatNote(2) as string
    expect(s).toContain('[앱 새로고침]')
    expect(s).toContain('[오류 내용 복사]')
    expect(s).toContain(`「${SUPPORT_BOARD_NAME}」`)
    // 폰에만 맞는 말(폰에는 그 버튼이 없어서 「껐다 다시 열어」라고 적는다)
    expect(s).not.toContain('이 폰')
    expect(s).not.toContain('앱을 완전히 껐다')
    // ★이름은 «PC 에 실재하는 그 글자» 다(2026-09-20, 조각 `ᵈʳᵛ-n`)★ 종전에는 여기서
    // 「오류신고·건의」가 들어오면 깨졌는데, 그것이 바로 PC 상단 도구줄 탭의 이름이다
    // (`ToolTabsBar.tsx:272`). 막아야 하는 것은 그 이름이 아니라 **폰의 가는 길**이다 —
    // PC 에 「설정 › 고객 지원」은 없다(`CRASH_BOARD_FAILED_NOTE` 시험과 같은 규약).
    expect(s).not.toContain('설정 › 고객 지원')
  })
})

/**
 * ★게시판으로 «가는» 손잡이의 문구(조각 ⓐ-2)★
 *
 * 이 버튼은 누르면 **앱이 다시 뜬다**(`lib/supportOpenRequest` 에 쪽지를 남기고
 * `location.reload()`). 그래서 이름이 그 사실을 먼저 말해야 하고, 열렸다고 미리
 * 말해서는 안 된다 — 다시 뜬 화면이 로그인 화면일 수 있다(`App.tsx`).
 */
describe('게시판 손잡이 문구 — 먼저 알리고, 미리 열었다고 하지 않는다(§178)', () => {
  it('버튼 이름이 「앱이 다시 뜬다」는 사실을 먼저 말한다', () => {
    expect(CRASH_BOARD_BUTTON).toContain('새로고침')
    expect(CRASH_BOARD_BUTTON).toContain(SUPPORT_BOARD_NAME)
  })

  it('누른 뒤 문구가 열렸다고 단정하지 않고, 로그인 화면이 나올 수 있다고 적는다', () => {
    expect(CRASH_BOARD_PENDING_NOTE).toContain('로그인')
    expect(CRASH_BOARD_PENDING_NOTE).not.toContain('열렸습니다')
    // 「접수」·「전송」은 이 앱에 코드가 0건이다.
    expect(CRASH_BOARD_PENDING_NOTE).not.toContain('접수')
    expect(CRASH_BOARD_PENDING_NOTE).not.toContain('전송')
  })

  it('못 열었을 때는 PC 에 실제로 있는 손잡이 이름을 가리킨다', () => {
    expect(CRASH_BOARD_FAILED_NOTE).toContain('[앱 새로고침]')
    expect(CRASH_BOARD_FAILED_NOTE).toContain('오류신고·건의')
    expect(CRASH_BOARD_FAILED_NOTE).not.toContain('열렸습니다')
    // 폰 문구가 섞여 들어오면 깨진다(폰에는 이 버튼들이 없다).
    expect(CRASH_BOARD_FAILED_NOTE).not.toContain('이 폰')
    expect(CRASH_BOARD_FAILED_NOTE).not.toContain('설정 › 고객 지원')
  })
})

/**
 * ★로그인 화면이 게시판을 «들고 있는 동안» 하는 말 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹)★
 *
 * 1단계에 있는 고객이 «아직 로그인 전» 인 경우와 «2단계에서 [뒤로] 로 돌아온
 * (= 이미 로그인을 마친)» 경우를 같은 문장으로 대하면, 뒤쪽 고객은 이미 한 일을
 * 또 하라는 말을 듣는다. 게시판이 열리는 문은 `enterMain()` 하나뿐이라는 사실만
 * 두 경우에 공통이다.
 */
describe('게시판 대기 안내 — 이미 로그인한 고객에게 조건을 틀리게 말하지 않는다', () => {
  it('아직 로그인 전이면 종전 문장 그대로다(글자 한 자 안 바뀐다)', () => {
    expect(crashBoardLoginWaitNote({ loggedIn: false })).toBe(CRASH_BOARD_LOGIN_WAIT_NOTE)
    expect(crashBoardLoginWaitNote({ loggedIn: false })).toContain('로그인을 마치시면')
  })

  it('이미 로그인했으면 「로그인을 마치시면」이라고 다시 말하지 않는다', () => {
    const note = crashBoardLoginWaitNote({ loggedIn: true })
    expect(note).not.toContain('로그인을 마치시면')
    expect(note).toContain('로그인은 이미 마치셨습니다')
  })

  it('두 경우 모두 «왜 이 화면이 떴는지» 와 «언제 열리는지» 를 말한다', () => {
    for (const loggedIn of [false, true]) {
      const note = crashBoardLoginWaitNote({ loggedIn })
      expect(note).toContain(`「${SUPPORT_BOARD_NAME}」`)
      expect(note).toContain('그때 열립니다')
      // 이미 열렸다고 우기지 않는다(§178) — 문은 `enterMain()` 하나뿐이다.
      expect(note).not.toContain('열렸습니다')
    }
  })

  it('이미 로그인한 고객에게 «연결을 마쳐야만» 열린다고 좁히지 않는다', () => {
    // 조회가 성공하고 연동 계좌가 이미 있으면 연동 없이 바로 매매 화면이다.
    const note = crashBoardLoginWaitNote({ loggedIn: true })
    expect(note).toContain('매매 화면')
    expect(note).not.toContain('연결을 마치')
  })

  /* ★3단계(계좌 설정)에 도착한 고객 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵇ)★
     2단계에서 「연결을 마치시면 게시판이 그때 함께 열립니다」를 읽고 연결을 마친
     국내주식 고객은 계좌비밀번호 화면으로 간다. 그 화면에서 같은 약속을 다시
     말하지 않으면, 고객은 약속이 깨진 것으로 읽는다. */
  it('3단계에서는 «연동을 이어서 하라»고 말하지 않는다 — 이미 끝난 일이다', () => {
    const note = crashBoardLoginWaitNote({ loggedIn: true, atAccountSetup: true })
    expect(note).toContain('증권사 연동까지 마치셨습니다')
    expect(note).not.toContain('증권사 연동을 이어서')
    expect(note).not.toContain('로그인을 마치시면')
  })

  it('3단계 문장은 «이 화면에 실제로 있는» 손잡이만 가리킨다', () => {
    const note = crashBoardLoginWaitNote({ loggedIn: true, atAccountSetup: true })
    // `Step3AccountPwd.tsx` 맨 아래 버튼 이름 그대로. 그 길은 `onNext()` 하나다.
    expect(note).toContain('[나중에 입력하기]')
    // [확인 및 시작] 은 키움 OCX 잔고 검증이 실패하면 안 넘어간다 —
    // 누르면 반드시 열린다고 말하지 않는다(§178).
    expect(note).not.toContain('[확인 및 시작]')
    expect(note).toContain('그때 열립니다')
    expect(note).not.toContain('열렸습니다')
  })

  it('3단계 칸이 없으면(1·2단계) 문장은 글자 한 자 안 바뀐다', () => {
    expect(crashBoardLoginWaitNote({ loggedIn: false, atAccountSetup: false })).toBe(
      crashBoardLoginWaitNote({ loggedIn: false }),
    )
    expect(crashBoardLoginWaitNote({ loggedIn: true, atAccountSetup: false })).toBe(
      crashBoardLoginWaitNote({ loggedIn: true }),
    )
  })
})


// ★시킨 대로 [앱 새로고침] 을 눌렀는데 또 터진 고객(조각 ⓐ-1ᵃ²)★
describe('crashReloadFailedNote — 방금 해 본 것을 또 시키지 않는다', () => {
  it('누른 쪽지를 실제로 집었을 때만 뜬다', () => {
    expect(crashReloadFailedNote(true)).toBe(CRASH_RELOAD_FAILED_NOTE)
    expect(crashReloadFailedNote(false)).toBeNull()
    expect(crashReloadFailedNote(null)).toBeNull()
    expect(crashReloadFailedNote(undefined)).toBeNull()
  })

  it('일어난 사실만 적고 「고쳐지지 않는다」고 단정하지 않는다', () => {
    expect(CRASH_RELOAD_FAILED_NOTE).toContain('[앱 새로고침]')
    expect(CRASH_RELOAD_FAILED_NOTE).toContain('다시 났습니다')
    expect(CRASH_RELOAD_FAILED_NOTE).not.toContain('고쳐지지')
  })

  it('접수됐다고 하지 않는다 — 이 앱에는 오류를 보내는 코드가 없다', () => {
    expect(CRASH_RELOAD_FAILED_NOTE).not.toContain('접수')
    expect(CRASH_RELOAD_FAILED_NOTE).toContain(SUPPORT_BOARD_NAME)
  })

  it('다음 손잡이를 실제로 있는 이름으로 가리킨다', () => {
    expect(CRASH_RELOAD_FAILED_NOTE).toContain('[오류 내용 복사]')
  })
})

describe('crashRepeatNote — 새로고침을 누르고 온 고객에게는 그 권유를 뺀다', () => {
  it('종전 줄은 한 글자도 안 달라진다(옵션을 안 주면)', () => {
    expect(crashRepeatNote(3)).toBe(crashRepeatNote(3, {}))
    expect(crashRepeatNote(3)).toContain('[앱 새로고침] 을 눌러 주세요')
  })

  it('새로고침이 안 통한 고객에게는 횟수만 말한다 — 같은 말을 두 번 하지 않는다', () => {
    const n = crashRepeatNote(3, { reloadFailed: true })
    expect(n).toContain('3번째입니다')
    expect(n).not.toContain('[앱 새로고침]')
    expect(n).not.toContain('[오류 내용 복사]')
  })

  it('처음이면 여전히 없다 — 새로고침 여부와 무관하다', () => {
    expect(crashRepeatNote(1, { reloadFailed: true })).toBeNull()
    expect(crashRepeatNote(null, { reloadFailed: true })).toBeNull()
  })
})

describe('crashRepeatCount — 화면에 뜬 문장으로 모아 센다(조각 ⓐ-1ᵃ¹)', () => {
  const row = (text: string, count: number) => ({ key: `k${count}:${text}`, text, count })

  it('★실측 ①★ 네트워크 실패는 서로 다른 원문이 같은 열쇠가 아니면서 같은 문장이 된다', () => {
    const a = crashLogEntry(new TypeError('Failed to fetch'))
    const b = crashLogEntry(new Error('Load failed'))
    expect(a.key).not.toBe(b.key)
    expect(a.text).toBe(b.text)
  })

  it('★실측 ②★ 경로만 다른 API 실패도 같은 문장이 된다(경로·상태코드를 버린다)', () => {
    const a = crashLogEntry(new Error('/api/instances → 500: {"detail":"서버 오류"}'))
    const b = crashLogEntry(new Error('/api/portfolio → 500: {"detail":"서버 오류"}'))
    expect(a.key).not.toBe(b.key)
    expect(a.text).toBe(b.text)
  })

  it('★실측 ③★ 사유가 없는 API 실패도 경로를 버려 같은 문장이 된다', () => {
    const a = crashLogEntry(new Error('/api/a → 503: '))
    const b = crashLogEntry(new Error('/api/b → 503: '))
    expect(a.key).not.toBe(b.key)
    expect(a.text).toBe(b.text)
  })

  it('그래서 열쇠가 갈린 두 줄을 모아 센다 — 예전에는 1 이라 되풀이 줄이 안 떴다', () => {
    const t = crashLogEntry(new TypeError('Failed to fetch')).text
    const items = [row(t, 1), row(t, 1)]
    expect(crashRepeatCount(items, t)).toBe(2)
    // 예전 방식(열쇠 하나만 집기)이면 1 이고, 그러면 안내가 한 줄도 안 뜬다.
    expect(crashRepeatNote(1)).toBeNull()
    expect(crashRepeatNote(crashRepeatCount(items, t))).toContain('2번째')
  })

  it('한 줄뿐이면 종전과 같은 값이다', () => {
    const t = `${CRASH_TITLE} — 무슨 일`
    expect(crashRepeatCount([row(t, 4)], t)).toBe(4)
  })

  it('같은 문장이 한 줄도 없으면 null — 0 이라고 우기지 않는다(§178)', () => {
    expect(crashRepeatCount([row(`${CRASH_TITLE} — 다른 일`, 3)], `${CRASH_TITLE} — 무슨 일`)).toBeNull()
    expect(crashRepeatCount([], 'x')).toBeNull()
    expect(crashRepeatCount(null, 'x')).toBeNull()
    expect(crashRepeatCount(undefined, 'x')).toBeNull()
  })

  it('배너 쪽 기록과는 섞이지 않는다 — 이 줄은 오류 화면 제목으로 시작한다', () => {
    const mine = crashLogEntry(new Error('같은 사유')).text
    expect(mine.startsWith(CRASH_TITLE)).toBe(true)
    const banner = { key: '같은 사유', text: '알림 — 같은 사유', count: 9 }
    expect(crashRepeatCount([banner, row(mine, 2)], mine)).toBe(2)
  })

  it('횟수가 숫자가 아닌 줄은 더하지 않는다 — 모르는 값을 1로 세지 않는다', () => {
    const t = `${CRASH_TITLE} — 무슨 일`
    const bad = [
      { key: 'a', text: t, count: Number.NaN },
      { key: 'b', text: t, count: 2 },
    ] as { key: string; text: string; count: number }[]
    expect(crashRepeatCount(bad, t)).toBe(2)
  })
})

describe('crashReason — 상태코드만 남은 사유 (조각 ⓐ-1ᵃ¹″)', () => {
  // 이 파일이 넘기는 `fallback` 은 빈 문자열이라, 그 갈래의 결과는 괄호
  // 하나뿐이다 — 고치기 전 화면에 뜨던 그 글자를 먼저 못박는다.
  it('빈 fallback 으로 부른 `apiErrorText` ② 갈래는 진짜로 `(500)` 하나를 내놓는다', () => {
    expect(apiErrorText(new Error('/api/instances → 500: '), '').trim()).toBe('(500)')
  })

  it('사유란 자리에 숫자만 남지 않는다 — 무엇인지를 앞에 적고 숫자는 지키는다', () => {
    const r = crashReason(new Error('/api/instances → 500: '))
    expect(r).toBe(`${CRASH_STATUS_ONLY_REASON} (500)`)
    expect(r).not.toBe('(500)')
  })

  it('경로 없는 꼴(`503: `)도 같은 꼴이 된다', () => {
    expect(crashReason(new Error('503: '))).toBe(`${CRASH_STATUS_ONLY_REASON} (503)`)
  })

  it('멈춘 화면 한 줄도 그 문장을 그대로 실는다', () => {
    expect(crashLogEntry(new Error('/api/portfolio → 502: ')).text)
      .toBe(`${CRASH_TITLE} — ${CRASH_STATUS_ONLY_REASON} (502)`)
  })

  it('서버가 준 사유는 한 글자도 안 바뀐다 — 괄호가 들어 있어도', () => {
    expect(crashReason(new Error('/api/orders → 400: {"detail":"한도 초과 (일일 100건)"}')))
      .toBe('한도 초과 (일일 100건)')
  })

  it('상태코드가 아닌 원문은 종전 그대로다', () => {
    expect(crashReason(new Error('인증 만료'))).toBe('인증 만료')
  })
})

describe('crashRestartFailedNote — 창을 닫고 다시 연 고객 (조각 ⓐ-1ᵃ²′)', () => {
  it('다른 판에서 같은 오류를 또 만나면 그 사실을 적는다', () => {
    expect(crashRestartFailedNote(true)).toBe(CRASH_RESTART_FAILED_NOTE)
  })

  it('★[앱 새로고침] 을 누르고 온 회에는 뜨지 않는다★ 그 줄이 더 정확하다', () => {
    expect(crashRestartFailedNote(true, true)).toBeNull()
  })

  it('처음이면 null — 화면이 그 줄을 안 그린다', () => {
    expect(crashRestartFailedNote(false)).toBeNull()
    expect(crashRestartFailedNote(null)).toBeNull()
    expect(crashRestartFailedNote(undefined)).toBeNull()
  })

  it('★단정하지 않는다★ 「껐다 켰다」·「고쳐지지 않는다」·「접수」를 적지 않는다', () => {
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('껐다')
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('고쳐지지')
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('접수')
    // 이미 해 본 것을 또 시키지 않는다 — 다음 손잡이는 복사·게시판이다.
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('[앱 새로고침]')
    expect(CRASH_RESTART_FAILED_NOTE).toContain('[오류 내용 복사]')
    expect(CRASH_RESTART_FAILED_NOTE).toContain(SUPPORT_BOARD_NAME)
  })

  it('새로고침 줄과 같은 글자가 아니다 — 두 줄이 서로 다른 일을 말한다', () => {
    expect(CRASH_RESTART_FAILED_NOTE).not.toBe(CRASH_RELOAD_FAILED_NOTE)
  })
})

describe('crashRepeatNote — 앱이 다시 뜬 뒤에는 횟수만 말한다 (조각 ⓐ-1ᵃ²′)', () => {
  it('restartFailed 면 [앱 새로고침] 을 또 시키지 않는다', () => {
    const note = crashRepeatNote(3, { restartFailed: true })
    expect(note).toBe('이 오류는 이 PC 에서 최근 7일 동안 3번째입니다.')
    expect(note).not.toContain('[앱 새로고침]')
  })

  it('둘 다 참이어도 횟수만 말한다', () => {
    expect(crashRepeatNote(4, { reloadFailed: true, restartFailed: true }))
      .toBe('이 오류는 이 PC 에서 최근 7일 동안 4번째입니다.')
  })

  it('★불변★ 둘 다 아니면 여태 쓰던 줄 그대로다', () => {
    expect(crashRepeatNote(2, { restartFailed: false })).toContain('[앱 새로고침]')
    expect(crashRepeatNote(2)).toContain('[앱 새로고침]')
  })

  it('★불변★ 처음이면 restartFailed 여도 null 이다 — 「반복됩니다」를 지어내지 않는다', () => {
    expect(crashRepeatNote(1, { restartFailed: true })).toBeNull()
  })
})

/**
 * ★안내하는 이름이 화면에 «실재하는지» 를 못 박는다 (2026-09-20, 조각 `ᵈʳᵛ-n`)★
 *
 * 종전에 PC 는 같은 자리를 두 이름으로 불렀다 — 상단 도구줄 탭과 패널 머리글은
 * 「🛟 오류신고·건의」(`ToolTabsBar.tsx:272` · `SupportBoardPanel.tsx:354`)인데,
 * 오류·크래시 안내는 **「고객 게시판」** 으로 가라고 했다. 그 글자가 적힌 버튼·탭·
 * 머리글은 PC 화면에 **0곳**이라, 오류를 만난 고객이 없는 이름을 찾아다녔다.
 * 아래가 그 이름이 다시 새는지를 본다 — 한 자리만 되돌아가도 깨진다.
 */
describe('오류 안내는 PC 화면에 실재하는 이름만 가리킨다', () => {
  /** 화면에 없는 이름. 어느 안내에도 다시 들어오면 안 된다. */
  const PHANTOM = '고객 게시판'

  const lines: [string, string][] = [
    ['CRASH_REPORT_NOTE', CRASH_REPORT_NOTE],
    ['CRASH_BOARD_BUTTON', CRASH_BOARD_BUTTON],
    ['CRASH_KEPT_NOTE', CRASH_KEPT_NOTE],
    ['CRASH_RELOAD_FAILED_NOTE', CRASH_RELOAD_FAILED_NOTE],
    ['CRASH_RESTART_FAILED_NOTE', CRASH_RESTART_FAILED_NOTE],
    ['CRASH_BOARD_LOGIN_WAIT_NOTE', CRASH_BOARD_LOGIN_WAIT_NOTE],
    ['crashBoardLoginWaitNote(로그인 전)', crashBoardLoginWaitNote({ loggedIn: false })],
    ['crashBoardLoginWaitNote(로그인 후)', crashBoardLoginWaitNote({ loggedIn: true })],
    ['crashBoardLoginWaitNote(3단계)', crashBoardLoginWaitNote({ loggedIn: true, atAccountSetup: true })],
    ['crashRepeatNote(2)', crashRepeatNote(2) as string],
    ['GLOBAL_ERROR_REPORT_NOTE', GLOBAL_ERROR_REPORT_NOTE],
    ['crashReportNote(보낼 수 있음)', crashReportNote(true, '')],
    ['crashSubmittedText(번호 있음)', crashSubmittedText(7)],
    ['crashSubmittedText(번호 모름)', crashSubmittedText(null)],
    ['crashSubmitFailText', crashSubmitFailText(new Error('x'))],
    ['signupDoneNote(가입+쪽지)', signupDoneNote({ justSignedUp: true, boardPending: true }) as string],
    ['signupDoneNote(로그인+쪽지)', signupDoneNote({ justSignedUp: false, boardPending: true }) as string],
  ]

  for (const [name, text] of lines) {
    it(`${name} 는 화면에 없는 이름을 말하지 않는다`, () => {
      expect(text).not.toContain(PHANTOM)
      expect(text).toContain(SUPPORT_BOARD_NAME)
    })
  }

  // ★폰의 길을 PC 에 적지 않는다★ 폰은 「설정 › 고객 지원 › 오류신고·건의」지만
  //   PC 에는 그 메뉴가 없다(`licensePurchaseGuide` 머리말이 못박은 규약).
  it('폰의 가는 길을 PC 안내에 섞지 않는다', () => {
    for (const [, text] of lines) expect(text).not.toContain('설정 › 고객 지원')
  })
})

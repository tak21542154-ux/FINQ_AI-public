import { describe, it, expect } from 'vitest'
import {
  CRASH_SUBMIT_BUTTON,
  crashReportNote,
  crashReportPost,
  crashReportTitle,
  crashSubmittedText,
  crashSubmitFailText,
  crashPostBlockedReason,
} from './crashReportSubmit'
import { CRASH_BOARD_BUTTON, CRASH_REPORT_NOTE, CRASH_STATUS_ONLY_REASON, crashDetail, crashCopyText } from './appCrashNotice'
import { supportOpenPostId } from './supportOpenRequest'
import { SUPPORT_TITLE_MAX, SUPPORT_CONTENT_MAX, supportComposeCheck } from './supportBoardView'

describe('crashReportNote — 보낼 수 있는가에 따라 다른 사실을 말한다', () => {
  it('못 보내는 고객에게는 종전 문장 그대로다 — 없는 손잡이를 가리키지 않는다', () => {
    expect(crashReportNote(false, CRASH_REPORT_NOTE)).toBe(CRASH_REPORT_NOTE)
  })

  it('보낼 수 있는 고객에게는 「자동으로 접수되지 않습니다」라고 하지 않는다', () => {
    const t = crashReportNote(true, CRASH_REPORT_NOTE)
    expect(t).not.toContain('자동으로 접수되지 않습니다')
    expect(t).toContain(CRASH_SUBMIT_BUTTON)
    // 누르기 전에는 안 보낸다는 사실도 같이 적는다(스택이 실린다).
    expect(t).toContain('누르기 전에는 아무것도 전송되지 않습니다')
  })
})

describe('crashReportTitle — 모르면 지어내지 않고, 서버 한도를 넘기지 않는다', () => {
  it('오류 이름·메시지를 그대로 쓴다', () => {
    const d = crashDetail(new TypeError('x is not a function'))
    expect(crashReportTitle(d)).toBe('[앱 오류] TypeError: x is not a function')
  })

  it('아무것도 못 뽑으면 «일어난 사실»만 적는다', () => {
    expect(crashReportTitle(crashDetail(null))).toBe('[앱 오류] 화면이 멈췄습니다')
  })

  it('서버 제목 한도를 넘기지 않는다 — 넘겨 보내면 400 이다', () => {
    const d = crashDetail(new Error('가'.repeat(SUPPORT_TITLE_MAX * 2)))
    const t = crashReportTitle(d)
    expect(t.length).toBeLessThanOrEqual(SUPPORT_TITLE_MAX)
    expect(t.endsWith('…')).toBe(true)
  })
})

describe('crashReportPost — 고객이 복사하던 그 원문 그대로 보낸다', () => {
  it('본문은 [오류 내용 복사] 와 한 글자도 다르지 않다', () => {
    const d = crashDetail(new TypeError('boom'), 'at <App>', '1.2.3', '2026-09-16T00:00:00.000Z')
    const post = crashReportPost(d)
    expect(post).not.toBeNull()
    expect(post!.content).toBe(crashCopyText(d))
    expect(post!.kind).toBe('bug')
    expect(post!.platform).toBe('desktop')
    expect(post!.appVersion).toBe('1.2.3')
  })

  it('버전을 못 읽었으면 빈 값으로 보낸다 — 틀린 버전을 적지 않는다', () => {
    const post = crashReportPost(crashDetail(new Error('boom')))
    expect(post!.appVersion).toBe('')
  })

  it('만든 글은 게시판 글쓰기와 같은 규칙을 통과한다(서버가 거절할 글을 안 보낸다)', () => {
    for (const err of [new TypeError('boom'), new Error(''), null, undefined, 'plain string']) {
      const post = crashReportPost(crashDetail(err))
      expect(post).not.toBeNull()
      expect(supportComposeCheck({ kind: post!.kind, title: post!.title, content: post!.content }).ok).toBe(true)
      expect(post!.content.length).toBeLessThanOrEqual(SUPPORT_CONTENT_MAX)
    }
  })
})

describe('crashSubmittedText — 번호를 모르면 번호를 적지 않는다(§178)', () => {
  it('서버가 준 글 번호를 적는다', () => {
    expect(crashSubmittedText(42)).toContain('42번 글')
  })

  it('번호가 없으면 지어내지 않는다', () => {
    for (const bad of [undefined, null, 0, -1, NaN, 'abc']) {
      const t = crashSubmittedText(bad)
      expect(t).toContain('접수했습니다')
      expect(t).not.toMatch(/\d+번 글/)
    }
  })

  /**
   * ★짝 맞춤 — 적은 번호와 열리는 번호가 같아야 한다 (2026-09-17, 조각 ⓐ-3‴)★
   *
   * 이 문구가 「N번 글」이라 적으면, 바로 아래 버튼은 쪽지에 그 번호를 실어
   * 게시판이 **그 글을 펼친 채** 뜨게 한다. 두 판정이 갈라지면 화면은 번호를
   * 읽어 주고도 목록을 열거나(고치기 전 동작), 반대로 적지도 않은 번호로 글을 열게
   * 된다. 그래서 기준을 `supportOpenPostId` 한 벌로 두고, 여기서 맞대는다.
   */
  it('적은 번호와 쪽지가 실을 번호가 항상 같다', () => {
    for (const v of [42, '7', 1, 0, -1, 1.5, NaN, null, undefined, 'abc', {}]) {
      const id = supportOpenPostId(v)
      const t = crashSubmittedText(v)
      const shown = t.match(/(\d+)번 글/)
      if (id === null) expect(shown).toBeNull()
      else expect(shown?.[1]).toBe(String(id))
    }
  })

  it('번호를 알 때만 「바로 그 글이 열린다」고 말한다(§178)', () => {
    expect(crashSubmittedText(42)).toContain('바로 그 글이 열리고')
    expect(crashSubmittedText(null)).not.toContain('바로 그 글이 열리고')
  })

  it('어느 버튼을 누르라는 것인지 둘 다 적는다 — 이름을 손으로 적지 않는다', () => {
    expect(crashSubmittedText(42)).toContain(CRASH_BOARD_BUTTON)
    expect(crashSubmittedText(null)).toContain(CRASH_BOARD_BUTTON)
  })
})

describe('crashSubmitFailText — 실패를 성공으로 뭉개지 않고 옛 길을 남긴다', () => {
  it('사유를 못 뽑아도 실패했다는 사실은 적는다', () => {
    const t = crashSubmitFailText(null)
    expect(t).toContain('접수하지 못했습니다')
    expect(t).toContain('오류 내용 복사')
  })

  it('사유가 있으면 그대로 옮긴다', () => {
    expect(crashSubmitFailText(new Error('서버가 응답하지 않습니다'))).toContain('서버가 응답하지 않습니다')
  })

  // ★조각 ⓐ-1ᵃ¹″ᶜ★ 이 함수도 `apiErrorText(err, '')` 를 부른다 — 빈 `fallback` 이라
  // 사유가 없는 상태코드 응답에서 사유란이 글자 그대로 `(500)` 이 됐다.
  // `crashReason` 이 이미 그 꼴을 갈아내는데 여기만 안 지나고 있었다.
  it('사유가 상태코드 하나뿐이면 그것이 무엇인지 먼저 적는다 — 괄호친 숫자만 던지지 않는다', () => {
    const t = crashSubmitFailText(new Error('/api/support/posts → 500: '))
    expect(t).toContain(`접수하지 못했습니다 — ${CRASH_STATUS_ONLY_REASON} (500)`)
    expect(t).not.toContain('— (500)')
  })

  it('경로 없는 꼴에서도 같다', () => {
    expect(crashSubmitFailText(new Error('503: '))).toContain(
      `접수하지 못했습니다 — ${CRASH_STATUS_ONLY_REASON} (503)`,
    )
  })

  // 빈 `fallback` 이 앞에 붙어 `` ` (500)` `` 처럼 «공백으로 시작하는» 사유가 되던 것.
  it('사유 앞뒤 공백이 문장에 섞이지 않는다', () => {
    expect(crashSubmitFailText(new Error('/api/support/posts → 500: '))).not.toContain('—  ')
  })

  it('서버가 준 사유에 괄호가 있어도 갈아내지 않는다', () => {
    const t = crashSubmitFailText(new Error('/api/support/posts → 429: {"detail":"한도 초과 (일일 100건)"}'))
    expect(t).toContain('한도 초과 (일일 100건)')
    expect(t).not.toContain(CRASH_STATUS_ONLY_REASON)
  })
})

describe('crashPostBlockedReason — 눌렀는데 아무 일도 안 나는 것을 막는다', () => {
  it('왜 못 보내는지와 대신 할 일을 적는다', () => {
    expect(crashPostBlockedReason()).toContain('오류 내용 복사')
  })
})

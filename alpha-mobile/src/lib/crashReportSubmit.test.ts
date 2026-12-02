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
import { CRASH_REPORT_NOTE, CRASH_STATUS_ONLY_REASON, crashDetail, crashCopyText } from './appCrashNotice'
import { SUPPORT_TITLE_MAX, SUPPORT_CONTENT_MAX, supportComposeCheck } from './supportBoardView'
import { supportOpenPostId } from './supportOpenRequest'

describe('crashReportNote — 보낼 수 있는가에 따라 다른 사실을 말한다', () => {
  it('못 보내는 고객에게는 종전 문장 그대로다 — 없는 손잡이를 가리키지 않는다', () => {
    expect(crashReportNote(false, CRASH_REPORT_NOTE)).toBe(CRASH_REPORT_NOTE)
  })

  it('보낼 수 있는 고객에게는 「자동으로 접수되지 않습니다」라고 하지 않는다', () => {
    const t = crashReportNote(true, CRASH_REPORT_NOTE)
    expect(t).not.toContain('자동으로 접수되지 않습니다')
    expect(t).toContain(CRASH_SUBMIT_BUTTON)
    // 누르기 전에는 안 보낸다는 사실도 같이 적는다(오류 원문이 실린다).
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

describe('crashReportPost — 고객이 길게 눌러 고르던 그 원문 그대로 보낸다', () => {
  it('본문은 화면 아래 칸의 원문과 한 글자도 다르지 않다', () => {
    const d = crashDetail(new TypeError('boom'), null, '1.2.3', '2026-09-16T00:00:00.000Z')
    const post = crashReportPost(d)
    expect(post).not.toBeNull()
    expect(post!.content).toBe(crashCopyText(d))
    expect(post!.kind).toBe('bug')
    expect(post!.appVersion).toBe('1.2.3')
  })

  it('플랫폼을 PC 라고 하지 않는다 — CS 가 엉뚱한 빌드를 확인한다', () => {
    expect(crashReportPost(crashDetail(new Error('boom')))!.platform).toBe('mobile')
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
    for (const bad of [undefined, null, 0, -1, NaN, 'abc', 1.5]) {
      const t = crashSubmittedText(bad)
      expect(t).toContain('접수했습니다')
      expect(t).not.toMatch(/\d+번 글/)
    }
  })

  /**
   * ★짝 맞춤 — 적은 번호와 열리는 번호가 같아야 한다 (PC 조각 ⓐ-3‴ 와 같은 잣대)★
   * `AppErrorBoundary.tsx` 는 같은 원값으로 `supportOpenPostId` 를 또 불러 「접수한
   * 글을 펼쳐서 연다」를 정한다. 이 문장이 번호를 적었는데 그 판정이 `null` 이면
   * 버튼은 목록만 열어 — 번호가 갈린 채로 화면에 선다.
   */
  it('문장이 적는 번호와 supportOpenPostId 판정이 갈리지 않는다', () => {
    for (const v of [42, '7', 1, 0, -1, 1.5, NaN, null, undefined, 'abc', {}]) {
      const id = supportOpenPostId(v)
      const t = crashSubmittedText(v)
      const shown = t.match(/(\d+)번 글/)
      if (id === null) expect(shown).toBeNull()
      else expect(shown?.[1]).toBe(String(id))
    }
  })
})

describe('crashSubmitFailText — 실패를 성공으로 뭉개지 않고 옛 길을 남긴다', () => {
  it('사유를 못 뽑아도 실패했다는 사실은 적는다', () => {
    const t = crashSubmitFailText(null)
    expect(t).toContain('접수하지 못했습니다')
    // ★폰에는 복사 버튼이 없다★ 없는 버튼을 가리키지 않는다.
    expect(t).toContain('길게 눌러')
    expect(t).not.toContain('오류 내용 복사')
  })

  it('사유가 있으면 그대로 옮긴다', () => {
    expect(crashSubmitFailText(new Error('서버가 응답하지 않습니다'))).toContain('서버가 응답하지 않습니다')
  })

  // ★조각 ⓐ-1ᵃ¹″ᶜ★ 이 함수도 `apiErrorText(err, '')` 를 부르고 있었다 — 빈 `fallback`
  // 이라 사유가 없는 상태코드 응답에서 사유란이 글자 그대로 `(500)` 이 됐다.
  it('사유가 상태코드 하나뿐이면 그것이 무엇인지 먼저 적는다 — 괄호친 숫자만 던지지 않는다', () => {
    const t = crashSubmitFailText(new Error('API Error: 500'))
    expect(t).toContain(`접수하지 못했습니다 — ${CRASH_STATUS_ONLY_REASON} (500)`)
    expect(t).not.toContain('— (500)')
  })

  // 빈 `fallback` 이 앞에 붙어 `` ` (500)` `` 처럼 «공백으로 시작하는» 사유가 되던 것.
  it('사유 앞뒤 공백이 문장에 섞이지 않는다', () => {
    expect(crashSubmitFailText(new Error('API Error: 503'))).not.toContain('—  ')
  })

  it('서버가 준 사유에 괄호가 있어도 갈아내지 않는다', () => {
    const t = crashSubmitFailText(new Error('API Error: 429 — 한도 초과 (일일 100건)'))
    expect(t).toContain('한도 초과 (일일 100건)')
    expect(t).not.toContain(CRASH_STATUS_ONLY_REASON)
  })

  // ★PC 와 같은 말을 한다★ 같은 실패를 두 기기가 다르게 말하지 않는다.
  it('PC 와 같은 사유 문장을 쓴다', () => {
    expect(CRASH_STATUS_ONLY_REASON).toBe('서버에서 오류가 돌아왔습니다')
  })
})

describe('crashPostBlockedReason — 눌렀는데 아무 일도 안 나는 것을 막는다', () => {
  it('왜 못 보내는지와 «폰에서 실제로 할 수 있는» 일을 적는다', () => {
    const t = crashPostBlockedReason()
    expect(t).toContain('모자랍니다')
    expect(t).toContain('길게 눌러')
    expect(t).not.toContain('오류 내용 복사')
  })
})

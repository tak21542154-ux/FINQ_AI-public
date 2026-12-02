// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  telegramLinkView,
  telegramSettingsForm,
  telegramManualChatIdView,
  TELEGRAM_LINK_UNKNOWN_NOTE,
  TELEGRAM_MANUAL_UNLINKED_NOTE,
  TELEGRAM_MANUAL_LINKED_NOTE,
  TELEGRAM_MANUAL_CLEARING_NOTE,
  TELEGRAM_TEST_UNLINKED_MSG,
} from './telegramSettingsState'

describe('telegramLinkView — 못 읽은 것을 "미연동" 으로 말하지 않는다', () => {
  it('조회 실패는 unknown 이다 (종전에는 미연동 화면이 그려졌다)', () => {
    const v = telegramLinkView({ authed: true, status: 'error', linked: false, hasCode: false })
    expect(v.kind).toBe('unknown')
    expect(v).toHaveProperty('note', TELEGRAM_LINK_UNKNOWN_NOTE)
  })

  it('아직 불러오는 중도 미연동이 아니다', () => {
    expect(telegramLinkView({ authed: true, status: 'loading', linked: false, hasCode: false }).kind)
      .toBe('unknown')
  })

  it('읽었고 정말 연동이 없으면 종전대로 미연동 안내다', () => {
    expect(telegramLinkView({ authed: true, status: 'ok', linked: false, hasCode: false }).kind)
      .toBe('unlinked')
  })

  it('연동 확인이 되면 상태와 무관하게 linked 가 먼저다', () => {
    expect(telegramLinkView({ authed: true, status: 'error', linked: true, hasCode: true }).kind)
      .toBe('linked')
  })

  it('코드 발급 중에는 폴링이 한 번 실패해도 코드 화면이 유지된다', () => {
    expect(telegramLinkView({ authed: true, status: 'error', linked: false, hasCode: true }).kind)
      .toBe('code')
  })

  it('비로그인은 로그인 안내가 먼저다', () => {
    expect(telegramLinkView({ authed: false, status: 'error', linked: false, hasCode: false }).kind)
      .toBe('unauthed')
  })
})

describe('telegramSettingsForm — 모르는 값을 저장으로 덮어쓰지 못하게 한다', () => {
  it('불러오지 못했으면 저장·수정이 잠기고 사유가 나온다', () => {
    const f = telegramSettingsForm('error')
    expect(f.editable).toBe(false)
    expect(f.canSave).toBe(false)
    expect(f.showRetry).toBe(true)
    expect(f.note).toContain('덮어쓰게')
  })

  it('로딩 중에도 저장은 막지만 [다시 시도] 는 붙이지 않는다', () => {
    const f = telegramSettingsForm('loading')
    expect(f.canSave).toBe(false)
    expect(f.showRetry).toBe(false)
    expect(f.note).not.toBeNull()
  })

  it('읽었으면 종전대로 전부 열린다', () => {
    expect(telegramSettingsForm('ok')).toEqual({
      editable: true,
      canSave: true,
      showRetry: false,
      note: null,
    })
  })

  it('로그인 만료는 다시 로그인하라고 말한다', () => {
    expect(telegramSettingsForm('unauthed').note).toContain('다시 로그인')
  })
})

describe('telegramManualChatIdView — 막힐 길로 안내하지 않는다', () => {
  it('연결 전에는 「직접 입력」이 아니라 [연동 코드 받기] 를 가리킨다', () => {
    const v = telegramManualChatIdView({ savedChatId: null, draftChatId: '', loaded: true })
    expect(v.kind).toBe('unlinked')
    expect(v.note).toBe(TELEGRAM_MANUAL_UNLINKED_NOTE)
    expect(v.note).toContain('연동 코드 받기')
    // 서버가 100% 거절하는 길을 다시 적지 않는다.
    expect(v.note).not.toContain('userinfobot')
    expect(v.note).not.toContain('입력 → 테스트')
  })

  it('연결돼 있으면 보기 전용 + [연결 해제] 다 — 바꾸는 길은 재연동뿐이라고 적는다', () => {
    const v = telegramManualChatIdView({ savedChatId: '123456789', draftChatId: '123456789', loaded: true })
    expect(v.kind).toBe('linked')
    expect(v.showDisconnect).toBe(true)
    expect(v.showUndo).toBe(false)
    expect(v.pendingDisconnect).toBe(false)
    expect(v.note).toBe(TELEGRAM_MANUAL_LINKED_NOTE)
    expect(v.note).toContain('연동 코드 받기')
  })

  it('★고객이 할 수 있던 «연결 해제» 는 그대로 남는다★ 비우면 저장이 해제라고 말한다', () => {
    const v = telegramManualChatIdView({ savedChatId: '123456789', draftChatId: '', loaded: true })
    expect(v.kind).toBe('clearing')
    expect(v.pendingDisconnect).toBe(true)
    expect(v.showUndo).toBe(true)
    expect(v.note).toBe(TELEGRAM_MANUAL_CLEARING_NOTE)
    expect(v.note).toContain('되돌리기')
  })

  it('못 읽었으면 이 칸은 한 글자도 말하지 않는다 (연결 여부를 모른다 · §178)', () => {
    for (const draft of ['', '123456789']) {
      const v = telegramManualChatIdView({ savedChatId: null, draftChatId: draft, loaded: false })
      expect(v.kind).toBe('unknown')
      expect(v.note).toBeNull()
      expect(v.showDisconnect).toBe(false)
      expect(v.showUndo).toBe(false)
      expect(v.pendingDisconnect).toBe(false)
    }
  })

  it('공백뿐인 값은 없는 것으로 친다 — 공백 저장으로 해제를 유도하지 않는다', () => {
    expect(telegramManualChatIdView({ savedChatId: '   ', draftChatId: '   ', loaded: true }).kind)
      .toBe('unlinked')
    expect(telegramManualChatIdView({ savedChatId: '123456789', draftChatId: '  ', loaded: true }).kind)
      .toBe('clearing')
  })

  // ★위 두 시험은 상수와 견주므로 상수 자체가 영문으로 되돌아가도 초록이다★
  //   그래서 «그려지는 글자» 를 직접 센다 (조각 ᵈʳᵛ-ᵖᶜᶜʰᵃᵗⁱᵈ).
  it('이 칸의 안내 세 줄에 서버 칸 이름이 0글자다', () => {
    for (const note of [
      TELEGRAM_MANUAL_UNLINKED_NOTE,
      TELEGRAM_MANUAL_LINKED_NOTE,
      TELEGRAM_MANUAL_CLEARING_NOTE,
    ]) {
      expect(note).not.toContain('chat_id')
      expect(note).not.toContain('telegram_chat_id')
      expect(note).not.toContain('chatId')
    }
  })

  it('가리키는 이름은 같은 상자에 실재하는 말이다 — 「연결된 텔레그램」', () => {
    // placeholder 는 '연결된 텔레그램 없음' 이다(`TelegramModal.tsx`) — 한 몸으로 읽힌다.
    expect(TELEGRAM_MANUAL_LINKED_NOTE).toContain('연결된 텔레그램')
    const src = readFileSync(
      resolve(__dirname, '../components/modals/TelegramModal.tsx'),
      'utf-8',
    )
    expect(src).toContain('연결된 텔레그램 없음')
  })

  it('[테스트 메시지] 안내도 할 수 있는 일을 시킨다', () => {
    expect(TELEGRAM_TEST_UNLINKED_MSG).toContain('연동 코드 받기')
    expect(TELEGRAM_TEST_UNLINKED_MSG).not.toContain('입력하고 저장')
  })
})

// ★배선이 조용히 빠지지 않게 못을 박는다★ 위 판정이 아무리 맞아도 화면이 옛 상자를
// 다시 그리면 고객은 또 막힌 길로 간다. 소스를 읽어 그 상자의 부재를 잰다.
describe('TelegramModal 소스 — 성공할 수 없는 길이 화면에 남아 있지 않다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/modals/TelegramModal.tsx'),
    'utf-8',
  )

  it('「@userinfobot 으로 chat_id 조회 → 아래에 입력」 3단계가 없다', () => {
    expect(src).not.toContain('userinfobot')
    expect(src).not.toContain('chat_id 입력')
  })

  it('chat_id 칸은 타자할 수 없다 (onChange 자유 입력이 없다)', () => {
    expect(src).not.toContain('onChange={(e) => setChatId(e.target.value)}')
    expect(src).toContain('readOnly')
  })

  it('판정은 순수함수 한 벌에서 온다 — 화면이 따로 문구를 짓지 않는다', () => {
    expect(src).toContain('telegramManualChatIdView(')
    expect(src).toContain('TELEGRAM_TEST_UNLINKED_MSG')
  })
})

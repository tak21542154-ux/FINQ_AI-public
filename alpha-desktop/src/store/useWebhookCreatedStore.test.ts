/**
 * 조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ — 「웹훅 생성 완료」 화면이 ★웹훅 창을 닫기만 해도★ [완료] 를
 *   한 번도 누르지 않았는데 영영 사라졌다 — ★URL(토큰)과 메시지 본문을 둘 다★
 *   잃는다. 바로 그 화면 코드에 「모달은 **[완료] 로만 닫힘**」 이라고 적혀 있는데도.
 *
 * ★근거(전부 소스다 · 추측 0건)★
 *  ⑴ 그 자리는 `WebhookCreateModal` 의 `useState<WebhookDto | null>` 이었고, 모달을
 *     그리는 주체는 `WebhookPanel` 의 `createOpen` 이다 — 패널이 언마운트되면 둘이
 *     ★함께★ 사라진다.
 *  ⑵ 언마운트되는 길이 셋이고 전부 고객이 평범하게 하는 일이다 :: 창 닫기 ·
 *     다른 부가서비스로 갈아타기(`ToolWindowHost` 는 `openTool` 이 null 이면
 *     `return null`) · 매매 화면 탭(`TradingScreen`)과 플로팅 창 오가기.
 *  ⑶ 되찾을 자리가 ★0곳★ 이다 — 목록/토글 응답의 `url_token` 은 앞 6자+`***`
 *     마스킹이고(`api/backend.WebhookDto` 주석), passphrase 는 어떤 응답에도 없다
 *     (`webhooks.py` `_to_dict` 는 `has_passphrase` 불리언만).
 *  ⑷ 남는 길은 ‹삭제›+재등록 하나인데 그러면 ⒜ 토큰이 새로 발급돼 트레이딩뷰 얼럿을
 *     전부 고쳐야 하고 ⒝ 삭제해도 그 웹훅이 만든 전략은 그대로 돈다
 *     (`lib/webhookDeleteWarn`).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { useWebhookCreatedStore } from './useWebhookCreatedStore'
import { webhookFireBody } from '../lib/webhookFireBody'
import { webhookCreatedCopyPendingNote } from '../lib/webhookCreatedCopy'
import type { WebhookDto } from '../api/backend'

const panel = () =>
  readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8')
const store = () => readFileSync(resolve(__dirname, 'useWebhookCreatedStore.ts'), 'utf8')
const host = () =>
  readFileSync(resolve(__dirname, '../components/system/ToolWindowHost.tsx'), 'utf8')

const DTO = {
  id: 7, name: 'TV 롱', instance_id: 3,
  url_token: 'abcdef0123456789',
  strategy_config: {} as WebhookDto['strategy_config'],
  has_passphrase: true, is_active: true, fire_count: 0,
  last_fired_at: null, created_at: null,
} as WebhookDto

/** 따옴표가 든 값 — 이어 붙이면 깨진 JSON 이 되는 그 값이다. */
const PASS = 'a"b\c-pass3'

const st = () => useWebhookCreatedStore.getState()

beforeEach(() => st().clearReveal())

describe('창을 닫아도 1회 노출 화면이 그 자리에 남는다', () => {
  it('★고친 것★ 노출을 담은 뒤 모달·패널이 언마운트돼도(= 스토어만 남아도) 글자 하나 다르지 않다', () => {
    st().setReveal(DTO, PASS)
    // 언마운트는 컴포넌트가 사라지는 것이지 스토어가 사라지는 것이 아니다.
    expect(st().reveal!.webhook.url_token).toBe('abcdef0123456789')
    expect(st().reveal!.passphrase).toBe(PASS)
  })

  it('★본문이 다시 지어진다★ 폼의 입력 칸이 비어도 같은 한 벌이 같은 문자열을 낸다', () => {
    st().setReveal(DTO, PASS)
    // 이어 붙이지 않고 `JSON.stringify` 가 짓는다 — 따옴표·역슬래시가 깨지지 않는다.
    expect(webhookFireBody(st().reveal!.passphrase)).toBe(webhookFireBody(PASS))
    expect(JSON.parse(webhookFireBody(PASS)!).passphrase).toBe(PASS)
  })

  it('★언마운트로 사라지던 자리가 모달에 0개다★ `useState` 로 담지 않는다', () => {
    const src = panel()
    expect(src).not.toContain('useState<WebhookDto | null>(null)')
    expect(src).toContain('useWebhookCreatedStore((s) => s.reveal)')
    expect(src).toContain('useWebhookCreatedStore((s) => s.setReveal)')
    expect(src).toContain('const created: WebhookDto | null = reveal?.webhook ?? null')
  })

  it('★`createOpen` 하나로는 못 연다 — 노출이 남아 있으면 모달을 다시 세운다★', () => {
    const src = panel()
    expect(src).toContain('{(createOpen || pendingReveal) && (')
    expect(src).toContain('const pendingReveal = useWebhookCreatedStore((s) => s.reveal)')
  })

  it('★근거 ⑵★ 창을 닫으면 패널이 통째로 빠진다 — 그래서 `useState` 로는 못 지킨다', () => {
    const src = host()
    expect(src).toContain('if (!openTool) return null')
    expect(src).toContain('<WebhookPanel />')
  })

  it('★근거 ⑶★ 되찾을 자리가 0곳이다 — 목록의 토큰은 마스킹이다(그 사실이 소스에 있다)', () => {
    const dto = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf8')
    expect(dto).toContain("앞 6자+'***' 마스킹")
  })
})

describe('노출을 끝내는 길은 늘지 않았다', () => {
  it('[완료] 가 ★스토어를 비운 뒤★ 창을 닫는다 — 그 한 곳뿐이다', () => {
    const src = panel()
    // ★앞에 선 `keepDraftRef` 는 초안을 버리는 플래그다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)★
    //   노출을 끝내는 순서(비운 뒤 닫는다)는 0줄 바뀌지 않았다.
    expect(src).toContain('clearReveal(); onCreated(); onClose() }}')
    expect(src.split('clearReveal()').length - 1).toBe(1)
  })

  it('`clearReveal` 뒤에는 0픽셀이다', () => {
    st().setReveal(DTO, PASS)
    st().clearReveal()
    expect(st().reveal).toBeNull()
  })

  it('이미 빈 회에 `clearReveal` 은 상태를 건드리지 않는다(헛되이 다시 그리지 않는다)', () => {
    const before = st().reveal
    st().clearReveal()
    expect(st().reveal).toBe(before)
  })
})

describe('[복사] 를 눌렀는지도 같이 남는다', () => {
  it('★다시 그린 화면이 「아직 복사 전」 이라고 거짓말하지 않는다★', () => {
    st().setReveal(DTO, PASS)
    st().markCopied('url')
    st().markCopied('body')
    const s = st().reveal!
    expect(webhookCreatedCopyPendingNote({
      hasPassphrase: s.webhook.has_passphrase,
      bodyAvailable: true,
      urlCopied: s.urlCopied,
      bodyCopied: s.bodyCopied,
    })).toBeNull()
  })

  it('처음에는 둘 다 false 다 — 누르지 않은 것을 눌렀다고 말하지 않는다(§178)', () => {
    st().setReveal(DTO, PASS)
    expect(st().reveal!.urlCopied).toBe(false)
    expect(st().reveal!.bodyCopied).toBe(false)
  })

  it('같은 버튼을 두 번 눌러도 ★상태 객체가 그대로★ 다', () => {
    st().setReveal(DTO, PASS)
    st().markCopied('url')
    const before = st().reveal
    st().markCopied('url')
    expect(st().reveal).toBe(before)
  })

  it('노출이 끝난 뒤 늦게 들어온 [복사] 는 아무것도 되살리지 않는다', () => {
    st().markCopied('url')
    expect(st().reveal).toBeNull()
  })
})

describe('§178 — 글자가 사실과 맞다', () => {
  it('★「창을 닫으면 잃는다」 고 말하지 않는다★ (이제 사실이 아니다)', () => {
    const note = webhookCreatedCopyPendingNote({
      hasPassphrase: true, bodyAvailable: true, urlCopied: false, bodyCopied: false,
    })!
    expect(note).not.toContain('창을 닫으면 다시 볼 수 없습니다')
    expect(note).toContain('창을 닫았다 다시 열어도')
  })

  it('★정작 잃는 길 둘(로그아웃·앱 끄기)을 적는다★ — 종전에는 0글자였다', () => {
    const note = webhookCreatedCopyPendingNote({
      hasPassphrase: true, bodyAvailable: true, urlCopied: false, bodyCopied: false,
    })!
    expect(note).toContain('로그아웃')
    expect(note).toContain('앱을 끄면')
    expect(note).toContain('다시 볼 수 없습니다')
  })
})

describe('비밀을 남기지 않는다', () => {
  it('★디스크에 0바이트★ `persist`·localStorage 를 쓰지 않는다 — URL 토큰과 passphrase 원문이다', () => {
    const src = store()
    expect(src).not.toContain('persist(')
    expect(src).not.toContain('localStorage.')
    expect(src).not.toContain('sessionStorage.')
    expect(src).not.toContain('zustand/middleware')
  })

  it('★세션이 끝나면 버린다★ `alpha:auth-changed` 한 번에 0픽셀이 된다', () => {
    st().setReveal(DTO, PASS)
    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))
    expect(st().reveal).toBeNull()
  })

  it('토큰 **갱신**으로는 안 버린다 — 그 이벤트는 듣지 않는다', () => {
    st().setReveal(DTO, PASS)
    window.dispatchEvent(new CustomEvent('alpha:auth-token-changed'))
    expect(st().reveal!.passphrase).toBe(PASS)
  })

  it('★주문·전송에 끼어들지 않는다★ 스토어는 api 를 0개 부른다', () => {
    const src = store()
    expect(src).not.toContain('fetch(')
    expect(src).not.toContain('createWebhook')
  })
})

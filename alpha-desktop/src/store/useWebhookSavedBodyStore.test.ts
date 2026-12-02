/**
 * 조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ — 🔒 passphrase 를 저장한 뒤 선 **발화 본문**이
 *   ★웹훅 창을 닫기만 해도★ 한 글자도 묻지 않고 사라졌다.
 *
 * ★근거(전부 소스다 · 추측 0건)★
 *  ⑴ 그 자리는 `WebhookPanel` 의 `useState` 였다 — 패널이 언마운트되면 통째로 사라진다.
 *  ⑵ 언마운트되는 길이 셋이고 전부 고객이 평범하게 하는 일이다 ::
 *     창 닫기·다른 부가서비스로 갈아타기(`ToolWindowHost` 는 `openTool` 이 null 이면
 *     `return null`) · 매매 화면 탭(`TradingScreen`)과 플로팅 창 오가기.
 *  ⑶ 그런데 그 블록 맨 윗줄은 「이 본문은 **[닫기] 뒤에는** 다시 볼 수 없습니다」 다 —
 *     ★[닫기] 까지는 남는다고 약속한다★.
 *  ⑷ 되찾을 자리는 0곳이다 — passphrase 는 어떤 응답에도 없다(`_to_dict` 는
 *     `has_passphrase` 불리언만).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { useWebhookSavedBodyStore } from './useWebhookSavedBodyStore'
import { webhookFireBodySlotsAfter, WEBHOOK_FIRE_BODY_SAVED_LABEL } from '../lib/webhookFireBody'

const panel = () =>
  readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8')
const store = () => readFileSync(resolve(__dirname, 'useWebhookSavedBodyStore.ts'), 'utf8')
const host = () =>
  readFileSync(resolve(__dirname, '../components/system/ToolWindowHost.tsx'), 'utf8')

type Slot = { body: string; note: string | null }
const A: Slot = { body: '{"passphrase":"a-1"}', note: null }
const B: Slot = { body: '{"passphrase":"b-2"}', note: '한 줄' }

/** 화면이 쓰는 그 길 그대로 — `setSavedBodyFor(id, v)` 가 하는 일이다. */
const setFor = (id: number, v: Slot | null) =>
  useWebhookSavedBodyStore.getState().setSavedBodies((prev) =>
    webhookFireBodySlotsAfter(prev, id, v),
  )

beforeEach(() => useWebhookSavedBodyStore.getState().clearSavedBodies())

describe('창을 닫아도 본문이 그 자리에 남는다', () => {
  it('★고친 것★ 본문을 담은 뒤 패널이 언마운트돼도(= 스토어만 남아도) 글자 하나 다르지 않다', () => {
    setFor(7, A)
    // 언마운트는 컴포넌트가 사라지는 것이지 스토어가 사라지는 것이 아니다.
    expect(useWebhookSavedBodyStore.getState().savedBodies[7]).toEqual(A)
  })

  it('★언마운트로 사라지던 자리가 패널에 0개다★ `useState` 로 담지 않는다', () => {
    const src = panel()
    expect(src).not.toContain('useState<WebhookFireBodySlots>')
    expect(src).toContain("useWebhookSavedBodyStore((s) => s.savedBodies)")
    expect(src).toContain("useWebhookSavedBodyStore((s) => s.setSavedBodies)")
  })

  it('★근거 ⑵★ 창을 닫으면 패널이 통째로 빠진다 — 그래서 `useState` 로는 못 지킨다', () => {
    const src = host()
    expect(src).toContain('if (!openTool) return null')
    expect(src).toContain('<WebhookPanel />')
  })

  it('★근거 ⑶★ 화면이 이제 ★창을 닫았다 열면 남는다★ 고 적는다 — 그 약속이 참이다', () => {
    // 조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈˡᵒˢᵗ :: 종전 이 줄은 「[닫기] 뒤에는 다시 볼 수 없습니다」 하나라
    // ★이 스토어가 지켜 주는 길(창 닫기)을 잃는다고 읽히게★ 했다. 이제 남는 길을
    // 적고, 잃는 길은 [닫기]·로그아웃·앱 끄기 셋으로 갈라 적는다.
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('창을 닫았다 다시 열어도')
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('[닫기] 를 누르거나')
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).not.toContain('[닫기] 뒤에는 다시 볼 수 없습니다')
  })

  it('카드마다 갈려 담긴다 — A 가 선 채 B 를 담아도 A 는 그대로다', () => {
    setFor(1, A)
    setFor(2, B)
    expect(useWebhookSavedBodyStore.getState().savedBodies).toEqual({ 1: A, 2: B })
  })
})

describe('비우는 길은 늘지 않았다', () => {
  it('슬롯을 직접 대입하는 자리는 패널에 ★한 곳★ 뿐이다(`setSavedBodyFor` 안)', () => {
    expect(panel().split('setSavedBodies(').length - 1).toBe(1)
  })

  it('`setSavedBodyFor(id, null)` 은 그 카드만 비운다 — 다른 카드는 0건', () => {
    setFor(1, A)
    setFor(2, B)
    setFor(2, null)
    expect(useWebhookSavedBodyStore.getState().savedBodies).toEqual({ 1: A })
  })

  it('비울 열쇠가 애초에 없는 회에는 ★상태 객체가 그대로★ 다(헛되이 다시 그리지 않는다)', () => {
    setFor(1, A)
    const before = useWebhookSavedBodyStore.getState().savedBodies
    setFor(99, null)
    expect(useWebhookSavedBodyStore.getState().savedBodies).toBe(before)
  })

  it('이미 빈 회에 `clearSavedBodies` 도 상태를 건드리지 않는다', () => {
    const before = useWebhookSavedBodyStore.getState().savedBodies
    useWebhookSavedBodyStore.getState().clearSavedBodies()
    expect(useWebhookSavedBodyStore.getState().savedBodies).toBe(before)
  })
})

describe('비밀을 남기지 않는다', () => {
  it('★디스크에 0바이트★ `persist`·localStorage 를 쓰지 않는다 — 본문에 passphrase 가 들어 있다', () => {
    const src = store()
    expect(src).not.toContain('persist(')          // zustand/middleware
    expect(src).not.toContain('localStorage.')
    expect(src).not.toContain('sessionStorage.')
    expect(src).not.toContain('zustand/middleware')
  })

  it('★세션이 끝나면 전부 버린다★ `alpha:auth-changed` 한 번에 0개가 된다', () => {
    setFor(1, A)
    setFor(2, B)
    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))
    expect(useWebhookSavedBodyStore.getState().savedBodies).toEqual({})
  })

  it('토큰 **갱신**으로는 안 버린다 — 그 이벤트는 듣지 않는다', () => {
    setFor(1, A)
    window.dispatchEvent(new CustomEvent('alpha:auth-token-changed'))
    expect(useWebhookSavedBodyStore.getState().savedBodies).toEqual({ 1: A })
  })
})

describe('판정은 한 벌이다', () => {
  it('슬롯을 고치는 함수를 스토어가 새로 짓지 않는다 — `lib/webhookFireBody` 를 부른다', () => {
    const src = store()
    expect(src).toContain("from '../lib/webhookFireBody'")
    expect(src).toContain('webhookFireBodySlotsAfter')
  })

  it('★주문·전송에 끼어들지 않는다★ 스토어는 api 를 0개 부른다', () => {
    const src = store()
    expect(src).not.toContain(`from '${'../api/'}`)
    expect(src).not.toContain('fetch(')
  })
})

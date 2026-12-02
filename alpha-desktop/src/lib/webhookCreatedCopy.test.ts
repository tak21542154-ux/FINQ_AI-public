/**
 * ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵗᵈᵒⁿᵉ — 「웹훅 생성 완료」 가 ★다시 볼 수 없는 것 둘★ 을 빠짐없이 세는가.
 *
 * ★무엇이 깨져 있었나(§178 — 전부 소스다 · 추측 0건)★
 *  ⑴ 빨간 상자는 「이 URL은 다시 볼 수 없습니다」 ★하나만★ 셌다. passphrase 를
 *     걸고 만든 회원에게는 ★메시지 본문★ 도 이 화면 1회뿐이다 — 서버는
 *     passphrase 를 어떤 응답에도 담지 않는다(`webhooks.py` `_to_dict`).
 *  ⑵ 완료 버튼 글자가 「URL을 복사했습니다 — 완료」 라 ★[복사] 를 한 번도 누르지
 *     않은 회에도★ 똑같이 섰다(안 한 일을 했다고 말한 것이다).
 *  ⑶ 그 아래 「분실 시 웹훅을 삭제하고 다시 만들어야 합니다」 는 ★본문에는
 *     틀리다★ — 「🔒 passphrase 변경」 이 `url_token` 을 그대로 둔 채 새 본문을
 *     세운다. 그 줄을 읽고 삭제한 회원은 얼럿 URL 을 전부 고쳐야 했다.
 *
 * 아래 단정은 ★한 벌을 실제로 돌려★ 센다(소스 글자 대조가 아니다). 화면 배선만
 * 마지막 묶음에서 센다 — 그게 끊기면 글자가 아무 데도 안 선다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  webhookCreatedOnceItems, webhookCreatedOnceWarn, webhookCreatedCopyPending,
  webhookCreatedCopyPendingNote, webhookCreatedDoneLabel, webhookCreatedBodyLostNote,
} from './webhookCreatedCopy'
import type { WebhookCreatedCopyState } from './webhookCreatedCopy'
import { webhookPassphraseButtonLabel } from './webhookPassphraseEdit'

const BACKEND = resolve(__dirname, '../../../alpha-backend')
const hooks = readFileSync(resolve(BACKEND, 'app/api/routes/webhooks.py'), 'utf8')
const panel = () => readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8')

/** 네 상태를 한 줄로 짓는 꼬마. */
const st = (o: Partial<WebhookCreatedCopyState> = {}): WebhookCreatedCopyState => ({
  hasPassphrase: false, bodyAvailable: false, urlCopied: false, bodyCopied: false, ...o,
})
const WITH_BODY = { hasPassphrase: true, bodyAvailable: true } as const

describe('★근거★ 서버는 passphrase 를 돌려주지 않는다 — 그래서 본문도 1회뿐이다', () => {
  it('`_to_dict` 가 싣는 것은 `has_passphrase` 불리언 하나다', () => {
    expect(hooks).toContain('"has_passphrase": bool(w.passphrase)')
    expect(hooks).not.toContain('"passphrase": w.passphrase')
  })
})

describe('다시 볼 수 없는 것을 ★빠짐없이★ 센다', () => {
  it('passphrase 가 없으면 URL 하나다', () => {
    expect(webhookCreatedOnceItems(st())).toEqual(['URL'])
  })

  it('passphrase 를 걸고 본문이 실제로 서면 ★둘★ 이다', () => {
    expect(webhookCreatedOnceItems(st(WITH_BODY))).toEqual(['URL', '메시지 본문'])
  })

  it('★본문을 못 지은 회에는 세지 않는다★ — [복사] 버튼이 없는 것을 누르라고 말하지 않는다', () => {
    expect(webhookCreatedOnceItems(st({ hasPassphrase: true, bodyAvailable: false })))
      .toEqual(['URL'])
    // 자리표시자만 선 회이므로 「놓쳐도 삭제하지 마세요」 도 서지 않는다.
    expect(webhookCreatedBodyLostNote(st({ hasPassphrase: true, bodyAvailable: false }))).toBeNull()
  })
})

describe('빨간 상자 — ★passphrase 가 없는 회의 글자는 0글자 바뀌지 않는다★', () => {
  it('종전 문장 그대로다', () => {
    expect(webhookCreatedOnceWarn(st())).toBe('이 URL은 다시 볼 수 없습니다 — 지금 복사하세요.')
  })

  it('둘인 회에만 ★둘 다★ 를 말하고 「하나라도 어긋나면 발화되지 않는다」 를 적는다', () => {
    const w = webhookCreatedOnceWarn(st(WITH_BODY))
    expect(w).toContain('메시지 본문')
    expect(w).toContain('둘 다')
    expect(w).toContain('발화되지 않습니다')
  })
})

describe('아직 [복사] 를 누르지 않은 것 — ★그 이름을 적는다★', () => {
  it('passphrase 가 없으면 URL 하나만 남는다', () => {
    expect(webhookCreatedCopyPending(st())).toEqual(['URL'])
    expect(webhookCreatedCopyPending(st({ urlCopied: true }))).toEqual([])
    expect(webhookCreatedCopyPendingNote(st({ urlCopied: true }))).toBeNull()
  })

  it('★URL 만 복사한 회에 본문이 남는다★ — 이게 이 조각의 본체다', () => {
    const s = st({ ...WITH_BODY, urlCopied: true })
    expect(webhookCreatedCopyPending(s)).toEqual(['메시지 본문'])
    expect(webhookCreatedCopyPendingNote(s)).toContain('메시지 본문')
    expect(webhookCreatedCopyPendingNote(s)).toContain('다시 볼 수 없습니다')
  })

  it('본문만 복사한 회에는 URL 이 남는다', () => {
    expect(webhookCreatedCopyPending(st({ ...WITH_BODY, bodyCopied: true }))).toEqual(['URL'])
  })

  it('둘 다 눌렀으면 남는 것이 0개이고 줄도 ★0픽셀★ 이다', () => {
    const s = st({ ...WITH_BODY, urlCopied: true, bodyCopied: true })
    expect(webhookCreatedCopyPending(s)).toEqual([])
    expect(webhookCreatedCopyPendingNote(s)).toBeNull()
  })

  it('★본문이 없는 회에 `bodyCopied` 는 아무 뜻이 없다★ (버튼이 아예 없다)', () => {
    expect(webhookCreatedCopyPending(st({ urlCopied: true, bodyCopied: true }))).toEqual([])
    expect(webhookCreatedCopyPending(st({ bodyCopied: true }))).toEqual(['URL'])
  })
})

describe('완료 버튼 — ★눌렀다고 말하지 않는다★', () => {
  it('[복사] 를 한 번도 누르지 않은 회에 「복사했습니다」 라고 하지 않는다', () => {
    const label = webhookCreatedDoneLabel(st())
    expect(label).not.toContain('복사했습니다')
    expect(label).toContain('URL')
    expect(label).toContain('그래도 닫기')
  })

  it('URL 만 누른 회에 ★남은 것의 이름★ 이 선다', () => {
    const label = webhookCreatedDoneLabel(st({ ...WITH_BODY, urlCopied: true }))
    expect(label).toContain('메시지 본문')
    expect(label).toContain('그래도 닫기')
    expect(label).not.toContain('복사했습니다')
  })

  it('둘 다 눌렀으면 ★둘을 이름으로★ 말한다', () => {
    expect(webhookCreatedDoneLabel(st({ ...WITH_BODY, urlCopied: true, bodyCopied: true })))
      .toBe('URL과 메시지 본문을 복사했습니다 — 완료')
  })

  it('passphrase 가 없고 URL 을 누른 회의 글자는 ★종전 그대로★ 다', () => {
    expect(webhookCreatedDoneLabel(st({ urlCopied: true }))).toBe('URL을 복사했습니다 — 완료')
  })

  it('★막지 않는다★ — 남은 것이 있어도 닫을 수 있다고 말한다(드래그로 복사한 회가 있다)', () => {
    for (const s of [st(), st({ urlCopied: true, ...WITH_BODY }), st(WITH_BODY)]) {
      if (webhookCreatedCopyPending(s).length > 0) {
        expect(webhookCreatedDoneLabel(s)).toContain('닫기')
      }
    }
  })
})

describe('★놓쳐도 삭제하지 마세요★ — ‹삭제› 로 보내던 줄의 반대편', () => {
  it('passphrase 가 없는 회에는 `null` 이라 0픽셀이다', () => {
    expect(webhookCreatedBodyLostNote(st())).toBeNull()
  })

  it('URL(토큰)은 그대로라는 것과 ★다시 정하는 길★ 을 적는다', () => {
    const note = webhookCreatedBodyLostNote(st(WITH_BODY))!
    expect(note).toContain('삭제하지 마세요')
    expect(note).toContain('URL(토큰)은 그대로')
    // ★이름표는 목록 버튼과 ★같은 한 벌★ 에서 온다 — 글자가 갈라지지 않는다.
    expect(note).toContain(webhookPassphraseButtonLabel({ hasPassphrase: true }))
  })

  it('§178 — 「지금 이 본문을 다시 볼 수 있다」 고 말하지 않는다', () => {
    expect(webhookCreatedBodyLostNote(st(WITH_BODY))!).toContain('다시 보는 길은 없습니다')
  })
})

describe('화면 배선 — ★글자가 실제로 이 한 벌에서 온다★', () => {
  it('빨간 상자·완료 버튼·두 안내가 모두 한 벌을 부른다', () => {
    const src = panel()
    for (const fn of [
      'webhookCreatedOnceWarn(', 'webhookCreatedDoneLabel(',
      'webhookCreatedCopyPendingNote(', 'webhookCreatedBodyLostNote(',
    ]) expect(src, fn).toContain(fn)
  })

  it('★종전 하드코딩 글자가 화면에서 사라졌다★ (두 벌로 갈리면 한쪽만 고쳐진다)', () => {
    const src = panel()
    expect(src).not.toContain('이 URL은 다시 볼 수 없습니다 — 지금 복사하세요')
    expect(src).not.toContain('URL을 복사했습니다 — 완료')
  })

  it('★전송값·토큰·발화 경로는 0줄 바뀌지 않았다★', () => {
    const src = panel()
    expect(src).toContain('const fullUrl = created ? webhookFireUrl(created.url_token) : \'\'')
    // ★본문을 짓는 한 벌은 그대로다★ 읽는 자리만 폼의 입력 칸 → 스토어에 눌러
    //   담은 값으로 바뀌었다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ — 언마운트로 입력 칸이 비기 때문).
    expect(src).toContain('const passphraseBody = created?.has_passphrase ? webhookFireBody(revealPassphrase) : null')
    expect(src).toContain("const revealPassphrase = reveal?.passphrase ?? ''")
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
  })
})

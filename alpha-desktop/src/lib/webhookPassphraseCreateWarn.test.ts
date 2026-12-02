/**
 * ᵈʳᵛ-ʷʰᵏᵖᵃˢᶜʳᵗ — 「만들기」 화면의 passphrase 칸이 ★서버가 거절할 값·눈에 안 보이는
 * 공백★ 을 그 자리에서 말하는가.
 *
 * ★무엇이 깨져 있었나(소스 근거 · 추측 0건)★
 *  ⑴ 만들기 쪽 검증은 ★자기 줄★ 이었고 「4자 이상」 만 봤다 — 상한 0회.
 *  ⑵ 칸에 `maxLength={200}` 이 붙어 있어 붙여넣기가 ★조용히 잘렸다★.
 *  ⑶ 발화 비교는 `hmac.compare_digest` 라 앞뒤 공백 한 칸까지 다른 값이고,
 *     틀리면 매번 403 인데 `fire_count`·`last_fired_at` 은 그 분기 ★뒤★ 라
 *     늘지 않는다 — 카드는 「발화 0회 · 활성」 으로 멀쩡해 보인다.
 *  ⑷ 두 칸 다 `type="password"` 이고 성공 화면의 JSON 에서도 공백은 안 보인다.
 *
 * 단정은 전부 소스로 대조한다 — 뒤에 바뀌면 이 파일이 빨개진다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  WEBHOOK_PASSPHRASE_CREATE_LABEL, webhookPassphraseCreateWarn, webhookPassphraseError,
} from './webhookPassphraseEdit'

const BACKEND = resolve(__dirname, '../../../alpha-backend')
const hooks = readFileSync(resolve(BACKEND, 'app/api/routes/webhooks.py'), 'utf8')
const panel = () => readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8')

describe('webhookPassphraseCreateWarn — 말할 것이 없으면 0픽셀', () => {
  it('문자열이 아닌 값·빈 칸에는 아무 말도 하지 않는다', () => {
    for (const v of [undefined, null, 0, 1, NaN, Infinity, -1, true, false, {}, [], '']) {
      expect(webhookPassphraseCreateWarn(v as unknown), String(v)).toBeNull()
    }
  })

  it('깨끗한 값에는 `null` 이다 — 4자·200자 경계 포함', () => {
    for (const v of ['abcd', 'a'.repeat(200), '내비밀번호', 'A1!@bc', 'a b c d']) {
      expect(webhookPassphraseCreateWarn(v), v.slice(0, 12)).toBeNull()
    }
  })

  it('적는 중(1~3자)에는 잔소리하지 않는다 — 제출 때 사유가 뜬다', () => {
    for (const v of ['a', 'ab', 'abc']) expect(webhookPassphraseCreateWarn(v)).toBeNull()
    expect(webhookPassphraseError('abc')).toBe('passphrase 는 4자 이상이어야 합니다.')
  })
})

describe('상한 — 서버가 거절할 값을 먼저 말한다', () => {
  it('201자부터 ★지금 몇 자인지★ 를 세어 말한다(지어낸 수 0개)', () => {
    const w = webhookPassphraseCreateWarn('a'.repeat(201))
    expect(w).toContain('지금 201자')
    expect(w).toContain('200자')
    expect(webhookPassphraseCreateWarn('a'.repeat(512))).toContain('지금 512자')
  })

  it('상한은 ★서버와 같은 값★ 이다 — 백엔드 파일을 읽어 대조한다', () => {
    expect(hooks).toContain('min_length=4, max_length=200')
    expect(webhookPassphraseError('a'.repeat(201))).toBe('passphrase 는 200자 이하여야 합니다.')
    expect(webhookPassphraseError('a'.repeat(200))).toBeNull()
  })
})

describe('공백 — 가린 칸이 보여주지 않는 것', () => {
  it('앞·뒤·양쪽을 가려 세어 말한다', () => {
    expect(webhookPassphraseCreateWarn('  abcd')).toContain('앞 2자')
    expect(webhookPassphraseCreateWarn('  abcd')).not.toContain('뒤 ')
    expect(webhookPassphraseCreateWarn('abcd ')).toContain('뒤 1자')
    expect(webhookPassphraseCreateWarn('abcd ')).not.toContain('앞 ')
    expect(webhookPassphraseCreateWarn(' abcd  ')).toContain('앞 1자 · 뒤 2자')
  })

  it('개행·탭·전각공백·NBSP 도 글자다 — `trim` 이 떼는 것 전부', () => {
    for (const ws of ['\n', '\t', '\r', '　', ' ', ' ']) {
      expect(webhookPassphraseCreateWarn(`abcd${ws}`), JSON.stringify(ws)).toContain('뒤 1자')
    }
  })

  it('★전부 공백인 값은 두 번 세지 않는다★', () => {
    const w = webhookPassphraseCreateWarn('    ')
    expect(w).toContain('적은 4자가 전부 공백')
    expect(w).not.toContain('앞 4자 · 뒤 4자')
  })

  it('가운데 공백은 건드리지 않는다 — 회원이 고른 값이다', () => {
    expect(webhookPassphraseCreateWarn('내 비밀 문장')).toBeNull()
  })

  it('공백이 든 값을 앱이 몰래 고치지 않는다 — 만들기 경로에 `trim` 0회', () => {
    const s = panel()
    expect(s).toContain('...(passphrase ? { passphrase } : {})')
    expect(s).not.toContain('passphrase.trim()')
  })

  it('왜 치명적인가 — 403 분기가 두 숫자 대입보다 ★앞★ 이다(백엔드로 대조)', () => {
    const at403 = hooks.indexOf('passphrase 가 일치하지 않습니다.')
    const atCount = hooks.indexOf('w.fire_count = (w.fire_count or 0) + 1')
    const atLast = hooks.indexOf('w.last_fired_at = now')
    expect(at403).toBeGreaterThan(0)
    expect(atCount).toBeGreaterThan(at403)
    expect(atLast).toBeGreaterThan(at403)
    expect(hooks).toContain('hmac.compare_digest(w.passphrase, supplied)')
  })
})

describe('라벨 — 종전보다 길지 않다(모달이 길어지면 안 된다)', () => {
  const OLD = 'passphrase (선택, 4자 이상) — 설정 시 외부 신호 본문에 동일 값이 있어야 발화'

  it('상한과 공백을 둘 다 말하면서 종전 길이 이하다', () => {
    expect(WEBHOOK_PASSPHRASE_CREATE_LABEL).toContain('4~200자')
    expect(WEBHOOK_PASSPHRASE_CREATE_LABEL).toContain('공백')
    expect(WEBHOOK_PASSPHRASE_CREATE_LABEL.length).toBeLessThanOrEqual(OLD.length)
  })

  it('내부 영문·금지어가 새지 않는다', () => {
    const all = [
      WEBHOOK_PASSPHRASE_CREATE_LABEL,
      webhookPassphraseCreateWarn('a'.repeat(201)) ?? '',
      webhookPassphraseCreateWarn(' abcd ') ?? '',
      webhookPassphraseCreateWarn('   ') ?? '',
    ].join(' ')
    for (const k of ['max_length', 'min_length', 'maxLength', 'compare_digest', 'fire_count',
      'url_token', '422', 'ValidationError', 'String should have']) {
      expect(all, k).not.toContain(k)
    }
    for (const k of ['자동매매', '수익보장', '원금보장', '투자자문', '일임', '확정수익']) {
      expect(all, k).not.toContain(k)
    }
  })
})

describe('배선 — 빠지면 빨개진다', () => {
  it('만들기 라벨은 한 벌에서 온다(고정 글자 0개)', () => {
    const s = panel()
    expect(s).toContain('{WEBHOOK_PASSPHRASE_CREATE_LABEL}')
    expect(s).not.toContain('passphrase (선택, 4자 이상)')
  })

  it('★칸의 `maxLength` 가 사라졌다★ — 붙여넣기를 조용히 자르지 않는다', () => {
    const s = panel()
    const at = s.indexOf('{WEBHOOK_PASSPHRASE_CREATE_LABEL}')
    expect(at).toBeGreaterThan(0)
    expect(s.slice(at, at + 1400)).not.toContain('maxLength={200}')
  })

  it('만들기 검증이 ★고치기와 같은 한 벌★ 을 쓴다', () => {
    const s = panel()
    expect(s).toContain('const passErr = webhookPassphraseError(passphrase)')
    expect(s).not.toContain('passphrase.length < 4')
  })

  it('두 칸 모두 경고 줄을 낸다 — 만들기·고치기 (막으면 빨개진다)', () => {
    const s = panel()
    // ★판정 결과 그대로가 유일한 조건이다★ `false &&` 같은 것으로 막으면 빨개진다.
    expect(s).toContain('{webhookPassphraseCreateWarn(passphrase) && (')
    expect(s).toContain('{webhookPassphraseCreateWarn(passInput) && (')
    // 그리고 그 줄이 실제로 글자를 그린다.
    expect(s).toContain('⚠️ {webhookPassphraseCreateWarn(passphrase)}')
    expect(s).toContain('⚠️ {webhookPassphraseCreateWarn(passInput)}')
  })

  it('이름 칸의 `maxLength` 는 그대로다 — 서버와 같은 100', () => {
    expect(panel()).toContain('maxLength={100}')
    expect(hooks).toContain('name: str = Field(min_length=1, max_length=100)')
  })

  it('★발화 URL(토큰)을 건드리는 줄이 0개다★ — 이 조각은 글자와 검증만 바꿨다', () => {
    const s = panel()
    // 토큰은 생성 응답을 ★읽는★ 자리에만 있다(1회 노출). 보내는 본문에는 0개다.
    expect(s).not.toContain('url_token:')
    expect(s).toContain('webhookFireUrl(created.url_token)')
    // 서버로 가는 본문은 종전 그대로 — passphrase 는 빈 칸이면 아예 안 보낸다.
    expect(s).toContain('...(passphrase ? { passphrase } : {})')
  })
})

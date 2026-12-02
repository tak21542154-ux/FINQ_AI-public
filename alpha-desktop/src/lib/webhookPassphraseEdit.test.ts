/**
 * ᵈʳᵛ-ʷʰᵏᵖᵃˢˢ — «passphrase 를 잊으면 되찾을 길이 0개였다» 를 닫는가.
 *
 * ★단정은 전부 소스로 대조한다★ 백엔드 파일을 직접 읽어 센다 — 머리주석이 적은
 *  근거가 뒤에 바뀌면 이 파일이 빨개진다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  webhookPassphraseButtonLabel, webhookPassphraseButtonTitle, webhookPassphraseCanClear,
  webhookPassphraseClearWarn, webhookPassphraseError, webhookPassphraseFormNote,
  webhookPassphraseKind, webhookPassphraseSavedToast,
} from './webhookPassphraseEdit'

const BACKEND = resolve(__dirname, '../../../alpha-backend')
const hooks = readFileSync(resolve(BACKEND, 'app/api/routes/webhooks.py'), 'utf8')
const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const API = resolve(__dirname, '../api/backend.ts')
const panel = () => readFileSync(PANEL, 'utf8')

/** 함수 몸통만 잘라 낸다 — 같은 파일의 다른 함수에 걸리지 않게. */
function pyFunctionBody(src: string, header: string): string {
  const at = src.indexOf(header)
  expect(at, `${header} 를 찾지 못했다`).toBeGreaterThanOrEqual(0)
  const rest = src.slice(at + header.length)
  const m = rest.match(/\n(?=(?:@|def |class |async def ))/)
  return m ? rest.slice(0, m.index) : rest
}

describe('ⓐ 근거 — 종전엔 되찾을 길이 0개였다', () => {
  it('어떤 응답에도 평문이 담기지 않는다 — `_to_dict` 는 불리언만 싣는다', () => {
    const body = pyFunctionBody(hooks, 'def _to_dict(')
    expect(body).toContain('"has_passphrase": bool(w.passphrase)')
    expect(body).not.toMatch(/"passphrase":/)
  })

  it('틀린 값으로 오는 발화는 매번 403 이다', () => {
    const body = pyFunctionBody(hooks, 'def fire_webhook(')
    expect(body).toContain('hmac.compare_digest')
    expect(body).toMatch(/403,\s*"passphrase/)
  })

  it('★거절된 회에는 발화 횟수·시각이 늘지 않는다★ — 둘 다 성공 뒤에만 있다', () => {
    const body = pyFunctionBody(hooks, 'def fire_webhook(')
    const guard = body.indexOf('hmac.compare_digest')
    expect(guard).toBeGreaterThanOrEqual(0)
    expect(body.indexOf('w.fire_count = ')).toBeGreaterThan(guard)
    expect(body.indexOf('w.last_fired_at = now')).toBeGreaterThan(guard)
  })

  it('삭제·재등록은 ★토큰이 새로 발급되는★ 길이다 — 그래서 URL 보존이 핵심이다', () => {
    const del = pyFunctionBody(hooks, 'def delete_webhook(')
    expect(del).toContain('db.delete(w)')
    expect(hooks).toMatch(/url_token\s*=/)
  })
})

describe('ⓑ 이 조각이 연 길 — 서버가 실제로 받는다', () => {
  const patchSchema = () => {
    const at = hooks.indexOf('class WebhookPatch(BaseModel):')
    expect(at).toBeGreaterThan(0)
    const after = hooks.slice(at)
    return after.slice(0, after.indexOf('\nclass '))
  }

  it('PATCH 스키마에 passphrase·clear_passphrase 가 있고 셋 다 선택이다', () => {
    const schema = patchSchema()
    expect(schema).toContain('is_active: Optional[bool] = None')
    expect(schema).toContain('passphrase: Optional[str] = Field(default=None, min_length=4, max_length=200)')
    expect(schema).toContain('clear_passphrase: bool = False')
  })

  it('길이 기준이 ★생성과 같은 값★ 이다 — 화면의 검증도 같은 4~200 이다', () => {
    const at = hooks.indexOf('class WebhookCreate(BaseModel):')
    expect(at).toBeGreaterThan(0)
    const create = hooks.slice(at, hooks.indexOf('\nclass ', at + 1))
    expect(create).toContain('min_length=4, max_length=200')
    expect(webhookPassphraseError('abc')).toContain('4자 이상')
    expect(webhookPassphraseError('a'.repeat(201))).toContain('200자 이하')
    expect(webhookPassphraseError('abcd')).toBeNull()
    expect(webhookPassphraseError('a'.repeat(200))).toBeNull()
  })

  it('★보낸 칸만 바뀐다★ — 셋 다 비면 조용한 200 이 아니라 400 이다', () => {
    const body = pyFunctionBody(hooks, 'def patch_webhook(')
    expect(body).toContain('if body.is_active is not None:')
    expect(body).toContain('w.is_active = body.is_active')
    expect(body).toMatch(/400,\s*"바꿀 내용이 없습니다/)
    expect(body).toMatch(/400,\s*"passphrase 를 바꾸면서/)
  })

  it('★토큰을 건드리는 줄이 0개다★ — URL 이 그대로라는 약속의 근거', () => {
    const body = pyFunctionBody(hooks, 'def patch_webhook(')
    expect(body).not.toMatch(/url_token\s*=/)
  })

  it('소유권 검사는 종전 그대로다 — 남의 웹훅은 404', () => {
    const body = pyFunctionBody(hooks, 'def patch_webhook(')
    expect(body).toContain('WebhookTrigger.user_id == current_user.id')
    expect(body).toMatch(/404,\s*"웹훅을 찾을 수 없습니다/)
  })

  it('주문 경로·전략을 건드리는 줄이 0개다', () => {
    const body = pyFunctionBody(hooks, 'def patch_webhook(')
    expect(body).not.toContain('ScheduledStrategy')
    expect(body).not.toContain('_LIVE_ORDER_ENABLED')
  })
})

describe('ⓒ 판정 — 모르는 것은 말하지 않는다(§178)', () => {
  it('불리언이 아닌 값은 전부 unknown 이다', () => {
    for (const v of [undefined, null, 0, 1, '', 'true', NaN, {}, []]) {
      expect(webhookPassphraseKind({ hasPassphrase: v })).toBe('unknown')
    }
    expect(webhookPassphraseKind({})).toBe('unknown')
    expect(webhookPassphraseKind({ hasPassphrase: true })).toBe('set')
    expect(webhookPassphraseKind({ hasPassphrase: false })).toBe('none')
  })

  it('unknown 인 회에는 「없애기」가 서지 않고 경고도 null 이다', () => {
    for (const v of [undefined, null, 0, '', 'true', NaN, {}]) {
      expect(webhookPassphraseCanClear({ hasPassphrase: v })).toBe(false)
      expect(webhookPassphraseClearWarn({ hasPassphrase: v })).toBeNull()
    }
    expect(webhookPassphraseCanClear({ hasPassphrase: false })).toBe(false)
    expect(webhookPassphraseClearWarn({ hasPassphrase: false })).toBeNull()
    expect(webhookPassphraseCanClear({ hasPassphrase: true })).toBe(true)
  })

  it('버튼 글자가 세 갈래로 갈린다 — 없는 회에 「변경」이라 말하지 않는다', () => {
    expect(webhookPassphraseButtonLabel({ hasPassphrase: true })).toBe('🔒 passphrase 변경')
    expect(webhookPassphraseButtonLabel({ hasPassphrase: false })).toBe('🔒 passphrase 걸기')
    expect(webhookPassphraseButtonLabel({})).toBe('🔒 passphrase')
  })

  it('★URL 이 그대로★ 를 세 자리가 모두 말한다', () => {
    for (const v of [true, false, undefined]) {
      expect(webhookPassphraseButtonTitle({ hasPassphrase: v })).toContain('URL(토큰)은 그대로')
    }
    expect(webhookPassphraseSavedToast('TV 돌파', { cleared: false })).toContain('URL 은 그대로')
    expect(webhookPassphraseSavedToast('TV 돌파', { cleared: true })).toContain('URL 은 그대로')
  })

  it('없애기 경고는 ★보안이 내려간다★ 는 사실을 적는다', () => {
    const warn = webhookPassphraseClearWarn({ hasPassphrase: true })
    expect(warn).toContain('URL 을 아는 누구든 발화할 수 있습니다')
  })

  it('걸려 있는 회에만 「옛 값은 그때부터 거절」 을 적는다', () => {
    expect(webhookPassphraseFormNote({ hasPassphrase: true })).toContain('옛 값으로 오는 발화는 그때부터 거절')
    expect(webhookPassphraseFormNote({ hasPassphrase: false })).not.toContain('옛 값')
    expect(webhookPassphraseFormNote({})).not.toContain('옛 값')
  })

  it('이름이 빈 회에도 토스트가 깨지지 않는다', () => {
    expect(webhookPassphraseSavedToast('', { cleared: false })).toContain('웹훅')
  })

  it('입력이 문자열이 아니면 서버로 보내기 전에 막는다', () => {
    for (const v of [undefined, null, 0, 1234, {}, [], NaN]) {
      expect(webhookPassphraseError(v)).toBe('passphrase 를 입력하세요.')
    }
    expect(webhookPassphraseError('')).toBe('passphrase 를 입력하세요.')
  })
})

describe('ⓓ 샐 수 있는 글자 — 내부값·금지어 0건', () => {
  const all = [
    webhookPassphraseButtonLabel({ hasPassphrase: true }),
    webhookPassphraseButtonLabel({ hasPassphrase: false }),
    webhookPassphraseButtonLabel({}),
    webhookPassphraseButtonTitle({ hasPassphrase: true }),
    webhookPassphraseButtonTitle({ hasPassphrase: false }),
    webhookPassphraseButtonTitle({}),
    webhookPassphraseFormNote({ hasPassphrase: true }),
    webhookPassphraseFormNote({ hasPassphrase: false }),
    webhookPassphraseClearWarn({ hasPassphrase: true }) ?? '',
    webhookPassphraseSavedToast('TV 돌파', { cleared: true }),
    webhookPassphraseSavedToast('TV 돌파', { cleared: false }),
    webhookPassphraseError('abc') ?? '',
    webhookPassphraseError('') ?? '',
  ]

  it('컴플라이언스 금지어가 0건이다', () => {
    for (const s of all) {
      for (const bad of ['자동매매', '수익보장', '수익 보장', '일임', '투자자문', '원금보장']) {
        expect(s).not.toContain(bad)
      }
    }
  })

  it('백엔드 내부 식별자가 고객 글자로 새지 않는다', () => {
    // `passphrase` 는 ★고객이 트레이딩뷰 본문에 직접 적는 키★ 라 그대로 둔다
    // (카드의 「🔒 passphrase」 뱃지가 이미 쓰는 낱말).
    for (const s of all) {
      for (const bad of [
        'has_passphrase', 'clear_passphrase', 'is_active', 'url_token', 'instance_id',
        'WebhookPatch', 'fire_count', 'last_fired_at', 'strategy_config', 'HTTPException',
        '403', '422', '400',
      ]) {
        expect(s).not.toContain(bad)
      }
    }
  })
})

describe('ⓔ 배선 — 화면이 이 한 벌을 쓰는가', () => {
  it('카드가 버튼·입력칸·경고를 전부 이 파일에서 가져온다', () => {
    const s = panel()
    expect(s).toMatch(/from '\.\.\/\.\.\/lib\/webhookPassphraseEdit'/)
    expect(s).toContain('webhookPassphraseButtonLabel({ hasPassphrase: w.has_passphrase })')
    expect(s).toContain('webhookPassphraseButtonTitle({ hasPassphrase: w.has_passphrase })')
    expect(s).toContain('webhookPassphraseFormNote({ hasPassphrase: w.has_passphrase })')
    expect(s).toContain('webhookPassphraseCanClear({ hasPassphrase: w.has_passphrase })')
    expect(s).toContain('webhookPassphraseClearWarn({ hasPassphrase: w.has_passphrase })')
    expect(s).toContain('webhookPassphraseSavedToast(w.name, { cleared: clear })')
  })

  it('★열린 행에만 선다★ — 평상시 카드에 0픽셀이다', () => {
    expect(panel()).toContain('{passEditId === w.id && (')
  })

  it('저장 전에 화면이 먼저 검증한다 — 422 원문을 읽게 두지 않는다', () => {
    const s = panel()
    expect(s).toContain('const err = webhookPassphraseError(passInput)')
    expect(s).toContain('if (err) { toastError(err); return }')
  })

  it('입력 칸은 가려진다 — 어깨 뒤로 읽히지 않게', () => {
    const s = panel()
    const at = s.indexOf('{passEditId === w.id && (')
    expect(at).toBeGreaterThan(0)
    expect(s.slice(at, at + 1200)).toContain('type="password"')
  })

  it('없애기는 `null` 로 보내고, 그때만 clear_passphrase 가 간다', () => {
    const api = readFileSync(API, 'utf8')
    expect(api).toContain('export async function patchWebhookPassphrase(id: number, passphrase: string | null)')
    expect(api).toContain('passphrase === null ? { clear_passphrase: true } : { passphrase }')
  })

  it('종전 토글 호출은 한 글자도 달라지지 않았다', () => {
    expect(panel()).toContain('patchWebhook(w.id, !w.is_active)')
  })

  it('카드에 ‹수정›은 여전히 0개다 — 이 버튼은 passphrase 하나만 바꾼다', () => {
    const s = panel()
    expect(s).not.toContain('수정</button>')
    expect(s).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
  })
})

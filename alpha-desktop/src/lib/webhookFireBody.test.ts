/**
 * ᵈʳᵛ-ʷʰᵏʲˢⁿᵉˢᶜ — 생성 성공 화면이 주는 「메시지(Message) 본문」이 ★실제로 파싱되는
 * JSON★ 인가. 그리고 그 본문이 내가 적은 값과 글자가 다를 때 그 까닭을 말하는가.
 *
 * ★무엇이 깨져 있었나(근거 · 추측 0건)★
 *  ⑴ 종전 본문은 ★이어 붙인 문자열★ 이었다 — `{"passphrase":"` + 값 + `"}`.
 *     값에 따옴표(`"`)나 역슬래시(`\`)가 섞이면 그 즉시 ★JSON 이 깨진다★.
 *  ⑵ 서버는 그런 값을 ★정상으로 받는다★ — 글자 수(4~200)만 본다. 즉 비밀번호
 *     관리자가 만든 값으로 웹훅을 만드는 길이 열려 있다.
 *  ⑶ 깨진 본문은 본문 파싱에서 거절되고(422) 그 회에는 `fire_count` ·
 *     `last_fired_at` 이 늘지 않는다 — 카드는 「발화 0회 · 활성」 으로 멀쩡하다.
 *     ★영원히 발화 0회★ 인데 앱이 한 글자도 말하지 않았다.
 *  ⑷ 그 깨진 문자열을 [복사] 버튼이 클립보드에까지 담았다.
 *
 * ⑴~⑶ 은 백엔드 테스트가 실제로 쏴서 확인했다 —
 * `tests/test_webhook_triggers.py::test_passphrase_with_quote_needs_escaped_json_body`.
 * 아래 단정은 전부 소스/파싱으로 대조한다 — 뒤에 바뀌면 이 파일이 빨개진다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  webhookFireBody, webhookFireBodyEscapeNote,
  webhookFireBodyEditPreview, webhookFireBodySlotsAfter, WEBHOOK_FIRE_BODY_EDIT_LABEL,
  WEBHOOK_FIRE_BODY_SAVED_LABEL,
  WEBHOOK_FIRE_BODY_NAME, webhookSavedBodyPendingNote, webhookSavedBodyCloseLabel,
  webhookSavedBodyHiddenNote,
} from './webhookFireBody'
import { webhookCreatedCopyPendingNote, webhookCreatedDoneLabel } from './webhookCreatedCopy'

const BACKEND = resolve(__dirname, '../../../alpha-backend')
const hooks = readFileSync(resolve(BACKEND, 'app/api/routes/webhooks.py'), 'utf8')
const beTest = readFileSync(resolve(BACKEND, 'tests/test_webhook_triggers.py'), 'utf8')
const panel = () => readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8')

const QUOTE = '"'
const BSLASH = String.fromCharCode(92)

describe('webhookFireBody — 값이 없으면 본문도 없다(0픽셀 · 복사 버튼도 안 난다)', () => {
  it('문자열이 아닌 값·빈 칸에는 `null` 이다', () => {
    for (const v of [undefined, null, 0, 1, NaN, Infinity, -1, true, false, {}, [], '']) {
      expect(webhookFireBody(v as unknown), String(v)).toBeNull()
    }
  })
})

describe('본문은 ★반드시 파싱되는★ JSON 이다', () => {
  // 서버가 받아 주는 값들 — 따옴표·역슬래시·개행·탭·전각·이모지·중괄호까지.
  const cases = [
    'secret1234',
    `a${QUOTE}b-pass`,
    `a${BSLASH}b-pass`,
    `${QUOTE}${QUOTE}${QUOTE}${QUOTE}`,
    `${BSLASH}${BSLASH}${BSLASH}${BSLASH}`,
    `pa${QUOTE}ss${BSLASH}word`,
    'tab\there',
    'line\nbreak',
    'cr\rhere',
    'null' + String.fromCharCode(0) + 'byte',
    '{"passphrase":"nested"}',
    '내 비밀번호 1234',
    '🔒🔑pass',
    'a'.repeat(200),
  ]

  it('어떤 값이든 다시 파싱해 ★적은 값 그대로★ 돌아온다', () => {
    for (const v of cases) {
      const body = webhookFireBody(v)
      expect(body, v.slice(0, 16)).not.toBeNull()
      const parsed = JSON.parse(body as string)
      expect(Object.keys(parsed)).toEqual(['passphrase'])
      expect(parsed.passphrase, v.slice(0, 16)).toBe(v)
    }
  })

  it('★종전 방식은 같은 값에서 깨진다★ — 이어 붙인 문자열을 파싱해 본다', () => {
    const broken: string[] = []
    for (const v of cases) {
      const naive = `{"passphrase":"${v}"}`
      let ok = true
      try {
        const parsed = JSON.parse(naive)
        ok = parsed?.passphrase === v
      } catch {
        ok = false
      }
      if (!ok) broken.push(v)
    }
    // ★열넷 중 열이 깨졌다★ 따옴표 섞인 값 4건(중첩 JSON 포함) · 역슬래시 2건 ·
    //   눈에 안 보이는 제어문자 4건. 나머지 넷(평범한 값 · 한글 · 이모지 · 200자)은
    //   종전 방식으로도 멀쩡했다 — 그래서 이 결함이 아무 눈에도 띄지 않았다.
    expect(broken.length).toBe(10)
    // 같은 값 전부 새 한 벌에서는 깨지지 않는다.
    for (const v of broken) {
      expect(JSON.parse(webhookFireBody(v) as string).passphrase, v.slice(0, 16)).toBe(v)
    }
  })

  it('깨끗한 값에서는 ★종전과 한 글자도 같다★ — 평상시 화면이 안 바뀐다', () => {
    for (const v of ['secret1234', '내 비밀번호 1234', 'A1!@bc-pass']) {
      expect(webhookFireBody(v)).toBe(`{"passphrase":"${v}"}`)
    }
  })
})

describe('escape note — 글자가 달라 보이는 까닭을 말한다', () => {
  it('말할 것이 없으면 `null` 이다(평상시 0픽셀)', () => {
    for (const v of [undefined, null, 0, NaN, {}, [], '', 'secret1234', '내 비밀번호', 'a b c d', '🔒pass']) {
      expect(webhookFireBodyEscapeNote(v as unknown), String(v)).toBeNull()
    }
  })

  it('따옴표·역슬래시·보이지 않는 글자를 ★세어서★ 말한다(지어낸 수 0개)', () => {
    expect(webhookFireBodyEscapeNote(`a${QUOTE}b${QUOTE}c`)).toContain('따옴표 2개')
    expect(webhookFireBodyEscapeNote(`a${BSLASH}b`)).toContain('역슬래시 1개')
    expect(webhookFireBodyEscapeNote('a\nb\tc')).toContain('개행·탭 2자')
    const both = webhookFireBodyEscapeNote(`a${QUOTE}b${BSLASH}c\nd`) as string
    expect(both).toContain('따옴표 1개')
    expect(both).toContain('역슬래시 1개')
    expect(both).toContain('개행·탭 1자')
  })

  it('★손으로 고쳐 적지 말라★ 고 말한다 — 그게 다시 깨지는 길이다', () => {
    const note = webhookFireBodyEscapeNote(`a${QUOTE}b`) as string
    expect(note).toContain('그대로 복사해 넣으세요')
    expect(note).toContain('고쳐 적으면')
  })

  it('내부 영문·금지어가 고객 글자로 새지 않는다', () => {
    const notes = [
      webhookFireBodyEscapeNote(`a${QUOTE}b`),
      webhookFireBodyEscapeNote(`a${BSLASH}b`),
      webhookFireBodyEscapeNote('a\nb'),
    ].join(' ')
    for (const w of ['JSON.stringify', 'escape', 'Escape', 'backslash', 'stringify',
      'control', 'char', 'null', 'undefined', 'passphrase']) {
      expect(notes, w).not.toContain(w)
    }
    for (const w of ['자동매매', '수익보장', '원금보장', '투자자문', '일임', '수익공증']) {
      expect(notes, w).not.toContain(w)
    }
  })
})

describe('배선 — 화면이 이 한 벌만 쓴다(막으면 빨개진다)', () => {
  it('★이어 붙이는 줄이 0개다★', () => {
    const s = panel()
    expect(s).not.toContain('`{"passphrase":"${passphrase}"}`')
    // ★읽는 자리만 바뀌었다★ 폼의 입력 칸은 패널 언마운트로 비므로 노출 스토어에
    //   눌러 담은 값을 읽는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ) — 본문을 짓는 한 벌은 그대로다.
    expect(s).toContain('webhookFireBody(revealPassphrase)')
    expect(s).toContain("const revealPassphrase = reveal?.passphrase ?? ''")
  })

  it('복사 버튼이 담는 것도 ★같은 문자열★ 이다 — 두 벌로 갈리지 않는다', () => {
    const s = panel()
    expect(s).toContain('const passphraseBody = created?.has_passphrase ? webhookFireBody(revealPassphrase) : null')
    expect(s).toContain('navigator.clipboard.writeText(passphraseBody)')
  })

  it('escape 줄이 실제로 글자를 그린다', () => {
    const s = panel()
    expect(s).toContain('{passphraseEscapeNote && (')
    expect(s).toContain('⚠️ {passphraseEscapeNote}')
    // ★판정 결과 그대로가 유일한 조건이다★ `false &&` 같은 것으로 막으면 빨개진다.
    expect(s).toContain(
      'const passphraseEscapeNote = created?.has_passphrase ? webhookFireBodyEscapeNote(revealPassphrase) : null',
    )
  })

  it('값이 없는 회엔 자리표시자 그대로 — 복사 버튼은 안 난다(§178)', () => {
    const s = panel()
    expect(s).toContain('{passphraseBody ?? `{"passphrase":"설정한 값"}`}')
    expect(s).toContain('{passphraseBody && (')
  })

  it('서버로 가는 본문·발화 경로는 0줄 바뀌었다', () => {
    const s = panel()
    expect(s).toContain('...(passphrase ? { passphrase } : {})')
    expect(s).not.toContain('url_token:')
    expect(s).toContain('webhookFireUrl(created.url_token)')
  })
})

describe('서버 쪽 사실 — 소스로 대조한다', () => {
  it('서버는 글자 수만 본다 — 따옴표·역슬래시를 막는 줄이 0개다', () => {
    expect(hooks).toContain('min_length=4, max_length=200')
    // 문자 종류를 거르는 패턴이 passphrase 쪽에 0건이다.
    expect(hooks).not.toContain('passphrase.isalnum')
    expect(hooks).not.toContain('pattern=')
  })

  it('발화 거절은 ★두 숫자 대입보다 앞★ 이다 — 그래서 카드가 멀쩡해 보인다', () => {
    const reject = hooks.indexOf('passphrase 가 일치하지 않습니다.')
    const fired = hooks.indexOf('last_fired_at =')
    expect(reject).toBeGreaterThan(0)
    expect(fired).toBeGreaterThan(0)
    expect(reject).toBeLessThan(fired)
  })

  it('이 조각의 근거를 ★실제로 쏴 본★ 백엔드 테스트가 있다', () => {
    expect(beTest).toContain('def test_passphrase_with_quote_needs_escaped_json_body')
    expect(beTest).toContain('json.dumps({"passphrase": raw})')
  })
})

/**
 * ᵈʳᵛ-ʷʰᵏʲˢⁿᵉˢᶜ ㊂ — ★고치기 행으로 passphrase 를 바꾼 뒤 본문을 볼 자리가 0곳이었다★
 *
 * 성공 화면은 ★생성 1회★ 에만 뜬다. 🔒 passphrase ‹변경› 으로 따옴표가 든 값으로
 * 바꾼 회원은 새 본문을 ★어디에서도 못 봤다★ — passphrase 는 어떤 응답에도 담기지
 * 않으므로(`_to_dict` 는 `has_passphrase` 불리언만) 서버가 지어 줄 수도 없다. 그래서
 * 본문을 손으로 이어 붙이면 그 즉시 깨진 JSON(422)이고, 발화는 영원히 0회인데
 * 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡했다.
 */
describe('webhookFireBodyEditPreview — 고치기 행이 그 자리에서 주는 새 발화 본문', () => {
  it('서버가 받는 값이면 ★반드시 파싱되는★ 본문을 낸다', () => {
    const got = webhookFireBodyEditPreview('secret1234')
    expect(got).not.toBeNull()
    expect(JSON.parse(got!.body)).toEqual({ passphrase: 'secret1234' })
    // 깨끗한 값에는 경고줄이 없다 → 행 세로가 늘지 않는다.
    expect(got!.note).toBeNull()
  })

  it('★생성 성공 화면과 한 글자도 다르지 않다★ (두 벌로 갈리지 않는다)', () => {
    for (const v of ['secret1234', `a${QUOTE}b-pass1`, `c${BSLASH}d-pass1`, '한글암호1234', 'x'.repeat(200)]) {
      expect(webhookFireBodyEditPreview(v)!.body).toBe(webhookFireBody(v))
      expect(webhookFireBodyEditPreview(v)!.note).toBe(webhookFireBodyEscapeNote(v))
    }
  })

  it('따옴표·역슬래시·개행이 든 값도 ★파싱되고★ 그 까닭을 한 줄로 말한다', () => {
    for (const v of [`a${QUOTE}b-pass1`, `c${BSLASH}d-pass1`, 'e-pass1\n', `${QUOTE}${BSLASH}\t-pass1`]) {
      const got = webhookFireBodyEditPreview(v)
      expect(got).not.toBeNull()
      // ★이어 붙인 종전 방식은 여기서 깨졌다★ — 대조로 같이 센다.
      expect(() => JSON.parse(`{"passphrase":"${v}"}`)).toThrow()
      expect(JSON.parse(got!.body)).toEqual({ passphrase: v })
      expect(got!.note).toContain('그대로 복사해 넣으세요')
    }
  })

  it('★서버가 거절할 값에는 본문도 복사 버튼도 내지 않는다★ (저장되지 않을 것을 복사시키지 않는다)', () => {
    for (const v of ['', 'abc', '   ', 'x'.repeat(201), null, undefined, 1234]) {
      expect(webhookFireBodyEditPreview(v as unknown)).toBeNull()
    }
    // 경계는 서버와 같다 — 4자·200자는 내고, 3자·201자는 안 낸다.
    expect(webhookFireBodyEditPreview('abcd')).not.toBeNull()
    expect(webhookFireBodyEditPreview('x'.repeat(200))).not.toBeNull()
  })

  it('길이 기준을 ★자기 줄로 들지 않는다★ — 서버 소스의 4~200 과 같다', () => {
    expect(hooks).toContain('min_length=4')
    expect(hooks).toContain('max_length=200')
  })

  it('안내 한 줄은 ★저장과 본문 교체 둘 다★ 를 말한다 (하나만 하면 403/422)', () => {
    expect(WEBHOOK_FIRE_BODY_EDIT_LABEL).toContain('저장 뒤')
    expect(WEBHOOK_FIRE_BODY_EDIT_LABEL).toContain('메시지(Message)')
    expect(WEBHOOK_FIRE_BODY_EDIT_LABEL).toContain('URL 은 그대로')
    // 컴플라이언스 — '자동매매' 금지.
    expect(WEBHOOK_FIRE_BODY_EDIT_LABEL).not.toContain('자동매매')
  })

  it('고치기 행이 ★이 한 벌★ 을 쓰고, 본문을 손으로 이어 붙이지 않는다', () => {
    const src = panel()
    expect(src).toContain('webhookFireBodyEditPreview(passInput)')
    expect(src).toContain('WEBHOOK_FIRE_BODY_EDIT_LABEL')
    // `<pre>` 와 [복사] 버튼이 ★같은 문자열★ 을 쓴다.
    expect(src).toContain('{passEditPreview.body}')
    expect(src).toContain('handleCopyEditBody(passEditPreview.body)')
    // ★열린 행에만 선다★ — 미리보기는 passEditId 블록 안이다.
    const open = src.indexOf('{passEditId === w.id && (')
    expect(open).toBeGreaterThan(-1)
    expect(src.indexOf('{passEditPreview && (')).toBeGreaterThan(open)
  })

  it('★서버로 가는 값은 0줄 바뀌지 않았다★ — 저장은 여전히 적은 값 그대로다', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    // 미리보기가 저장 경로에 끼어들지 않는다.
    expect(src).not.toContain('patchWebhookPassphrase(w.id, passEditPreview')
  })
})

/**
 * ᵈʳᵛ-ʷʰᵏˢᵛᵈᵇᵒᵈʸ — ★저장한 순간 본문이 사라졌다★
 *
 * 고치기 행은 ‹저장› 이 성공하면 `setPassEditId(null)` · `setPassInput('')` 로
 * ★닫히고 비워진다★ — 미리보기는 그 두 값에 달려 있으므로 같이 사라진다. 그런데
 *  ⑴ 성공 토스트는 「트레이딩뷰 얼럿 본문의 값을 새 값으로 고치세요」 라고 말하고
 *  ⑵ 본문 위 안내는 「★저장 뒤★ … 아래 본문으로 바꿔야 발화됩니다」 라고 적는다.
 * 즉 ★하라고 시킨 다음 보여 주던 것을 치웠다★. passphrase 는 어떤 응답에도 담기지
 * 않아 서버가 다시 지어 줄 수도 없으니(`_to_dict` 는 `has_passphrase` 불리언만),
 * [복사] 를 저장 ★전★ 에 누르지 않은 회원이 본문을 되찾는 길은 ★같은 값을 처음부터
 * 다시 적는 것★ 하나였다. 손으로 이어 붙이면 깨진 JSON(422)이고 그 회에는
 * `fire_count` 가 늘지 않아 카드는 「발화 0회 · 활성」 으로 멀쩡하다.
 */
describe('WEBHOOK_FIRE_BODY_SAVED_LABEL — 저장된 뒤 본문 위에 서는 한 줄', () => {
  it('★무엇을 해야 발화하는지★ 를 말한다 (본문만 바꾸거나 저장만 하면 거절된다)', () => {
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('메시지(Message)')
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('URL 은 그대로')
  })

  it('★잃는 회가 있다★ 를 적는다 (§178 — 언제나 다시 볼 수 있는 척하지 않는다)', () => {
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('다시 볼 수 없')
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('닫기')
  })

  it('고객 글자에 ★내부 영문·금지 낱말★ 이 0건이다', () => {
    for (const w of ['자동매매', '수익보장', '원금', '일임', '투자자문']) {
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).not.toContain(w)
    }
    for (const w of ['passEditId', 'setPassInput', 'has_passphrase', '_to_dict', 'url_token', '422', '403']) {
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).not.toContain(w)
    }
  })

  /**
   * ᵈʳᵛ-ʷʰᵏˢᵛᵈˡᵒˢᵗ — 이 줄이 ★잃는 길을 전부★ 적고 ★남는 길을 잃었다고 하지★ 않는가.
   *
   * ★무엇이 어긋나 있었나(전부 소스 · 추측 0건)★ 종전 이 줄은 잃는 길을
   * ★[닫기] 하나★ 로만 말했다. 자리를 `store/useWebhookSavedBodyStore` 로 옮긴 뒤
   * (조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ · `d192f15a1`) 실제 사실은 이렇게 갈린다 ::
   *   · 창을 닫았다 열기 · 부가서비스 갈아타기 · 매매 탭↔플로팅 오가기 → ★남는다★
   *   · [닫기] · ★로그아웃★(`alpha:auth-changed`) · ★앱 끄기★(`persist` 0줄) → 잃는다
   * 그런데 뒤의 둘은 고객이 읽는 글자가 ★0글자★ 였고(저장만 해 두고 앱을 끈 고객에게
   * 경고가 없었다), 앞의 셋은 「[닫기] 뒤에는 다시 볼 수 없습니다」 로 ★잃은 줄 알게★
   * 했다. 잃은 줄 안 고객이 하는 일은 ★같은 passphrase 를 처음부터 다시 적기★ 인데,
   * 그 회에 트레이딩뷰 얼럿까지 같이 고치지 않으면 발화마다 거절이고 거절 분기가
   * `fire_count` 대입보다 앞이라 카드는 「⚡ 발화 0회 · 활성」 이다(아래가 실제로 센다).
   */
  describe('ᵈʳᵛ-ʷʰᵏˢᵛᵈˡᵒˢᵗ — 잃는 길을 전부 적고, 남는 길을 잃었다고 하지 않는다', () => {
    it('★남는 길★ 을 적는다 — 창을 닫았다 열어도 그 자리에 선다(스토어로 옮긴 뒤의 사실)', () => {
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('창을 닫았다 다시 열어도')
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('그 자리에 그대로 섭니다')
    })

    it('★잃는 길 셋★ 을 전부 적는다 ([닫기] · 로그아웃 · 앱 끄기)', () => {
      for (const w of ['[닫기]', '로그아웃', '앱을 끄면']) {
        expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain(w)
      }
    })

    it('잃기 전에 ★할 일★ 을 말한다 ([복사] — 되찾는 길이 그것뿐이다)', () => {
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('[복사] 해 두세요')
    })

    it('★창을 닫으면 잃는다고 말하지 않는다★ (§178 — 이제 사실이 아니다)', () => {
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).not.toContain('[닫기] 뒤에는 다시 볼 수 없습니다')
      expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).not.toContain('창을 닫으면 다시 볼 수 없')
    })

    it('★적은 세 길이 정말로 비운다★ — 글자가 아니라 소스가 근거다', () => {
      // [닫기] — 그 카드의 자리만 비운다.
      expect(panel()).toContain('onClick={() => setSavedBodyFor(w.id, null)}')
      const store = readFileSync(resolve(__dirname, '../store/useWebhookSavedBodyStore.ts'), 'utf8')
      // 로그아웃 — 익명↔인증 플립 이벤트를 듣고 통째로 비운다.
      expect(store).toContain("'alpha:auth-changed'")
      expect(store).toContain('clearSavedBodies()')
      // 앱 끄기 — 디스크에 0바이트라 다시 켜면 비어 있다.
      expect(store).not.toContain('persist(')
      expect(store).not.toContain('zustand/middleware')
    })

    it('★잃은 줄 알고 다시 적어도 카드는 멀쩡하다★ (경고가 필요한 까닭 · 백엔드 소스)', () => {
      const rejectAt = hooks.indexOf('passphrase 가 일치하지 않습니다')
      const countAt = hooks.indexOf('w.fire_count = (w.fire_count or 0) + 1')
      expect(rejectAt).toBeGreaterThan(-1)
      expect(countAt).toBeGreaterThan(-1)
      expect(rejectAt).toBeLessThan(countAt)
      expect(hooks).toContain('"has_passphrase": bool(w.passphrase)')
    })
  })
})

describe('ᵈʳᵛ-ʷʰᵏˢᵛᵈᵇᵒᵈʸ — 저장된 뒤에도 본문을 볼 자리가 있다', () => {
  it('저장 성공 분기가 ★본문을 남긴다★ — 그리고 미리보기와 같은 한 벌이 짓는다', () => {
    const src = panel()
    // 저장 성공 분기에서 같은 한 벌(`webhookFireBodyEditPreview`)로 본문을 짓는다.
    expect(src).toContain('const savedPreview = clear ? null : webhookFireBodyEditPreview(passInput)')
    expect(src).toContain('setSavedBodyFor(w.id, savedPreview)')
    // ★본문을 손으로 이어 붙이는 줄이 0개다★
    expect(src).not.toContain('`{"passphrase":"${passInput}"}`')
  })

  it('행이 닫혀도 본문이 선다 — ★`passEditId` 블록 밖★ 이다 (안이면 같이 사라진다)', () => {
    const src = panel()
    const editOpen = src.indexOf('{passEditId === w.id && (')
    const savedOpen = src.indexOf('{saved && passEditId !== w.id && (')
    expect(editOpen).toBeGreaterThan(-1)
    expect(savedOpen).toBeGreaterThan(editOpen)
    // 고치기 행 블록은 버튼줄 주석보다 앞에서 닫힌다 — 저장 블록은 그 사이에 선다.
    const btnRow = src.indexOf('★버튼은 줄을 바꿔도 되지만 글자는 쪼개지면 안 된다★')
    expect(btnRow).toBeGreaterThan(savedOpen)
    // 미리보기 블록(행 안)은 저장 블록보다 앞이다 — 둘이 섞이지 않았다.
    expect(src.indexOf('{passEditPreview && (')).toBeLessThan(savedOpen)
  })

  it('★방금 저장한 그 카드에만★ 선다 (다른 카드 세로는 0픽셀)', () => {
    const src = panel()
    // 판정은 ★이 카드가 든 것★ 하나다 — 전역 슬롯을 읽는 줄이 0개다.
    expect(src).toContain('const saved = savedBodies[w.id] ?? null')
    expect(src).toContain('{saved && passEditId !== w.id && (')
    expect(src).not.toContain('savedBody?.id === w.id')
  })

  it('`<pre>` 와 [복사] 가 ★같은 문자열★ 을 쓴다 (클립보드와 눈이 갈리지 않는다)', () => {
    const src = panel()
    expect(src).toContain('{saved.body}')
    expect(src).toContain('handleCopyEditBody(saved.body)')
  })

  it('[닫기] 만 그 자리를 비운다 — ‹변경› 은 ★가리기만 한다★ (두 본문이 겹쳐 서지 않는다)', () => {
    const src = panel()
    expect(src).toContain('onClick={() => setSavedBodyFor(w.id, null)}')
    // 겹치지 않는 까닭은 ★렌더 판정★ 이다 — 열린 카드에서는 저장 블록이 서지 않는다.
    expect(src).toContain('{saved && passEditId !== w.id && (')
    // ‹변경› 토글은 그 자리를 ★비우지 않는다★ (조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈᵉᵈᵏᵉᵉᵖ — 아래가 센다).
  })

  it('★없앤 회에는 서지 않는다★ — 발화에 본문이 필요 없다', () => {
    // `clear ? null : …` 이라 없애기 경로에서는 본문이 지어지지 않는다(위 단정과 같은 줄).
    expect(panel()).toContain('clear ? null : webhookFireBodyEditPreview(passInput)')
    // 한 벌 자체도 서버가 거절할 값에는 `null` 이다.
    expect(webhookFireBodyEditPreview('')).toBeNull()
  })

  it('★전송값·토큰·발화 경로는 0줄 바뀌지 않았다★', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    expect(src).not.toContain('patchWebhookPassphrase(w.id, saved')
    // 토큰 재발급에 손대지 않았다 — 저장 블록은 `url_token` 을 한 번도 읽지 않는다.
    expect(src).not.toContain('saved.url_token')
  })

  it('저장된 본문도 ★반드시 파싱된다★ — 따옴표가 든 값으로 세어 본다', () => {
    const v = `a${QUOTE}b-pass2`
    const got = webhookFireBodyEditPreview(v)
    expect(got).not.toBeNull()
    expect(JSON.parse(got!.body)).toEqual({ passphrase: v })
    // 이어 붙인 종전 방식은 여기서 깨진다 — 대조로 같이 센다.
    expect(() => JSON.parse(`{"passphrase":"${v}"}`)).toThrow()
    expect(got!.note).toContain('그대로 복사해 넣으세요')
  })
})


describe('ᵈʳᵛ-ʷʰᵏˢᵛᵈᵏᵉᵉᵖ — 다른 카드를 건드려도 저장된 본문을 잃지 않는다', () => {
  /**
   * ★무엇이 깨져 있었나(근거 · 추측 0건)★ ‹변경› 토글의 `onClick` 이
   * `setSavedBody(null)` 이었다 — ★어느 카드의 토글이든★ 전역으로 비웠다.
   * 그래서 카드 A 의 비밀을 바꿔 저장한 회원이 ★카드 B 의 ‹변경› 을 누르는 것만으로★
   * A 의 새 발화 본문을 잃었다. passphrase 는 어떤 응답에도 담기지 않으므로
   * (`webhooks.py` `_to_dict` 는 `has_passphrase` 불리언만) 서버가 다시 지어 줄 수
   * 없고, 되찾는 길은 ★같은 값을 처음부터 다시 적는 것★ 하나였다. 웹훅이 여럿인
   * 회원이 비밀을 차례로 바꾸면 정확히 이 길을 걷는다 — 본문을 못 바꾼 웹훅은
   * 발화마다 403 이고, 거절 분기가 `fire_count`·`last_fired_at` 대입보다 앞이라
   * 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡해 보인다.
   */
  it('‹변경› 토글에 ★전역 비우기가 0개★ 다 (그리고 이제 비우기 자체가 0개 — 아래 describe)', () => {
    const src = panel()
    const toggle = src.indexOf('setPassEditId(passEditId === w.id ? null : w.id)')
    expect(toggle).toBeGreaterThan(-1)
    const body = src.slice(toggle - 1400, toggle + 400)
    // 토글 안에 전역 비우기가 ★도는 줄로★ 남아 있으면 같은 길이 다시 열린다.
    //   («종전은 …» 을 적는 주석 줄은 센 것에서 뺀다 — 주석은 돌지 않는다.)
    const LF = String.fromCharCode(10)
    const runs = body.split(LF).filter((l) => !l.trim().startsWith('//')).join(LF)
    expect(runs).not.toContain('setSavedBody(null)')
    expect(runs).not.toContain('setSavedBodies(')
  })

  it('[닫기] 는 여전히 그 자리를 비운다 (내가 누른 카드다)', () => {
    expect(panel()).toContain('onClick={() => setSavedBodyFor(w.id, null)}')
  })

  /**
   * ★토글을 고치면 드러나는 두 번째 거짓★ 이제 저장된 본문 블록(카드 A)과 다른
   * 카드의 고치기 미리보기(카드 B)가 ★한 화면에 같이 선다★. 눌림 표시가 불리언
   * 하나였으면 B 의 [복사] 를 누른 순간 ★누른 적 없는 A 의 버튼까지★ 「복사됨 ✓」
   * 가 된다 — 그걸 읽고 넘어간 회원의 얼럿은 옛 본문 그대로라 발화마다 403 이다.
   * §178 — 안 한 일을 했다고 말하지 않는다. 그래서 ★무엇이 클립보드에 들었는지★
   * 를 문자열로 담는다.
   */
  it('[복사] 눌림 표시는 ★클립보드에 든 문자열★ 로 잰다 (불리언 0개)', () => {
    const src = panel()
    expect(src).toContain('const [copiedFireBody, setCopiedFireBody] = useState<string | null>(null)')
    // 복사한 ★그 문자열★ 을 담는다 — 참·거짓이 아니다.
    expect(src).toContain('setCopiedFireBody(body)')
    expect(src).not.toContain('setCopiedFireBody(true)')
    // 종전 불리언은 패널에서 한 글자도 남지 않았다.
    expect(src).not.toContain('passBodyCopied')
  })

  it('두 [복사] 버튼이 ★각자 자기 본문★ 으로 잰다 (서로 물들지 않는다)', () => {
    const src = panel()
    expect(src).toContain("{copiedFireBody === passEditPreview.body ? '복사됨 ✓' : '복사'}")
    expect(src).toContain("{copiedFireBody === saved.body ? '복사됨 ✓' : '복사'}")
  })

  it('키가 실제로 갈린다 — 값이 다르면 본문 문자열도 다르다', () => {
    const a = webhookFireBodyEditPreview('a-pass-1')
    const b = webhookFireBodyEditPreview('b-pass-2')
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
    expect(a!.body).not.toBe(b!.body)
    // 같은 값이면 같은 문자열이다 — 그 회에 둘 다 「복사됨 ✓」 인 것은 ★사실★ 이다
    // (그 문자열이 클립보드에 들어 있다).
    expect(webhookFireBodyEditPreview('a-pass-1')!.body).toBe(a!.body)
  })

  it('★전송값·토큰·발화 경로는 0줄 바뀌지 않았다★', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    expect(src).not.toContain('setCopiedFireBody(saved')
    expect(src).not.toContain('saved.url_token')
    // 저장 블록이 서는 판정도 그대로다 — 방금 저장한 그 카드 하나다.
    expect(src).toContain('{saved && passEditId !== w.id && (')
  })
})

describe('ᵈʳᵛ-ʷʰᵏˢᵛᵈᵉᵃᶜʰ — 웹훅 둘의 비밀을 ★차례로★ 바꿔도 각 카드가 자기 본문을 든다', () => {
  /**
   * ★무엇이 깨져 있었나(근거 · 추측 0건 · 소스로 셌다)★ 저장된 본문이 ★슬롯 하나★
   * (`savedBody: { id, body, note } | null`)에 담겼다. 그래서
   *  ⑴ 카드 A 를 저장해 본문을 받은 뒤 ★카드 B 를 저장하면★ 대입 한 줄
   *     (`setSavedBody(savedPreview ? … : null)`)이 A 의 본문을 밀어냈고,
   *  ⑵ 카드 B 에서 ★‹없애기› 를 누르기만 해도★ 그 회의 `savedPreview` 가 `null`
   *     이라 ★A 의 본문까지★ 지워졌다.
   * passphrase 는 어떤 응답에도 담기지 않으므로(`webhooks.py` `_to_dict` 는
   * `has_passphrase` 불리언만) 서버가 다시 지어 줄 수 없고, 되찾는 길은 ★같은 값을
   * 처음부터 다시 적는 것★ 하나였다. 그 사이 A 의 얼럿은 옛 본문 그대로라
   * ★발화마다 403★ 인데 거절 분기가 `fire_count`·`last_fired_at` 대입보다 앞이라
   * 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡해 보인다 — ★조용히 영원히 0회★ 다.
   *
   * 아래는 ★실제로 돌려서★ 센다(소스 글자 대조가 아니다).
   */
  const A = { body: '{"passphrase":"aaaa"}', note: null }
  const B = { body: '{"passphrase":"bbbb"}', note: '따옴표 …' }

  it('카드 B 를 저장해도 ★카드 A 의 본문이 그대로 남는다★ (종전엔 밀려났다)', () => {
    const after = webhookFireBodySlotsAfter({ 1: A }, 2, B)
    expect(after[1]).toEqual(A)
    expect(after[2]).toEqual(B)
  })

  it('카드 B 의 ‹없애기›(본문 `null`)가 ★카드 A 를 건드리지 않는다★', () => {
    const after = webhookFireBodySlotsAfter({ 1: A, 2: B }, 2, null)
    expect(after[1]).toEqual(A)
    expect(2 in after).toBe(false)
  })

  it('카드 B 의 [닫기]·‹변경› 도 ★그 카드만★ 비운다 (셋이 같은 한 벌을 쓴다)', () => {
    // 세 자리 모두 `setSavedBodyFor(id, null)` 한 길이다 — 위 단정과 같은 함수다.
    const only = webhookFireBodySlotsAfter({ 1: A, 2: B }, 1, null)
    expect(1 in only).toBe(false)
    expect(only[2]).toEqual(B)
  })

  it('같은 카드를 다시 저장하면 ★그 카드의 것만★ 새 본문으로 바뀐다', () => {
    const after = webhookFireBodySlotsAfter({ 1: A, 2: B }, 1, B)
    expect(after[1]).toEqual(B)
    expect(after[2]).toEqual(B)
  })

  it('★받은 상태를 고치지 않는다★ (리액트 상태를 제자리에서 바꾸면 다시 그리지 않는다)', () => {
    const prev = { 1: A, 2: B }
    webhookFireBodySlotsAfter(prev, 2, null)
    webhookFireBodySlotsAfter(prev, 3, A)
    expect(prev).toEqual({ 1: A, 2: B })
  })

  it('★없는 자리를 비우면 같은 객체★ 를 돌려준다 (안 한 일로 다시 그리지 않는다)', () => {
    const prev = { 1: A }
    expect(webhookFireBodySlotsAfter(prev, 99, null)).toBe(prev)
    expect(webhookFireBodySlotsAfter({}, 1, null)).toEqual({})
  })

  it('★본문은 여전히 반드시 파싱되는 JSON★ 이다 — 담는 자리만 갈라졌다', () => {
    const v = `pa${QUOTE}ss${BSLASH}word`
    const got = webhookFireBodyEditPreview(v)
    expect(got).not.toBeNull()
    const slots = webhookFireBodySlotsAfter({}, 7, got!)
    expect(JSON.parse(slots[7].body)).toEqual({ passphrase: v })
  })

  it('★전송값·토큰·발화 경로는 0줄 바뀌지 않았다★ (담는 자리만 갈라졌다)', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    expect(src).not.toContain('savedBodies[w.id].body')  // 전송에 끼어들지 않는다
    expect(src).not.toContain('url_token: saved')
    // 슬롯을 직접 대입하는 자리가 ★한 곳★ 뿐이다 — `setSavedBodyFor` 안이다.
    expect(src.split('setSavedBodies(').length - 1).toBe(1)
  })
})

/**
 * ᵈʳᵛ-ʷʰᵏˢᵛᵈᶜˡᵒˢᵉ — 저장된 본문 블록의 [닫기] 가 ★다시 볼 수 없다는 것★ 을 묻는가.
 *
 * ★무엇이 깨져 있었나(전부 소스 · 추측 0건)★
 *  ⑴ 이 블록의 안내 한 줄(`WEBHOOK_FIRE_BODY_SAVED_LABEL`)이 스스로 「이 본문은
 *     [닫기] 뒤에는 다시 볼 수 없습니다」 라고 말한다 — 아래 단정이 센다.
 *  ⑵ 그런데 종전 [닫기] 는 글자가 언제나 「닫기」 · 색도 중립 · 남은 것을 적는
 *     줄 0개였다. ★같은 본문★ 을 주는 생성 성공 화면은 이미 묻는다
 *     (`webhookCreatedCopyPendingNote` · `webhookCreatedDoneLabel`).
 *  ⑶ ★여기가 생성 화면보다 나쁘다★ 이 블록은 `patchWebhookPassphrase` 성공
 *     꼬리에서만 서므로, 서는 순간 passphrase 는 ★이미 서버에 저장됐다★ —
 *     고객의 트레이딩뷰 얼럿은 그 순간부터 옛 본문이고 발화마다 403 이다
 *     (`webhooks.py` 의 passphrase 분기는 `fire_count` 대입보다 ★앞★ 이다 —
 *     아래가 백엔드 소스에서 줄 순서를 실제로 센다). 카드는 「발화 0회 · 활성」 이다.
 */
describe('webhookSavedBody — [닫기] 가 되돌릴 수 없다는 것을 묻는다', () => {
  it('아직 [복사] 를 안 누른 회에는 한 줄이 서고, 누른 회에는 `null`(0픽셀) 이다', () => {
    expect(webhookSavedBodyPendingNote({ copied: false })).not.toBeNull()
    expect(webhookSavedBodyPendingNote({ copied: true })).toBeNull()
  })

  it('그 한 줄은 ★본문의 이름★ 과 ★[닫기] 뒤에는 자리가 없다★ 를 둘 다 적는다', () => {
    const note = webhookSavedBodyPendingNote({ copied: false })!
    expect(note).toContain(WEBHOOK_FIRE_BODY_NAME)
    expect(note).toContain('[닫기]')
    expect(note).toContain('다시 볼 자리는 없습니다')
  })

  it('§178 — 「복사하지 않았다」 고 단정하지 않는다 (아는 것은 [복사] 를 눌렀는지 하나다)', () => {
    const note = webhookSavedBodyPendingNote({ copied: false })!
    expect(note).toContain('[복사] 를 누르지 않았습니다')
    expect(note).not.toContain('복사하지 않았습니다')
  })

  it('★눌렀다고 말하지 않는다★ 안 누른 회의 버튼 글자가 「닫기」 하나가 아니다', () => {
    const pending = webhookSavedBodyCloseLabel({ copied: false })
    expect(pending).not.toBe('닫기')
    expect(pending).toContain('아직 복사 전입니다')
    expect(pending).toContain(WEBHOOK_FIRE_BODY_NAME)
    expect(pending).toContain('그래도 닫기')
  })

  it('누른 회에만 「복사했습니다」 라고 말한다 (안 한 일을 했다고 하지 않는다)', () => {
    expect(webhookSavedBodyCloseLabel({ copied: true })).toContain('복사했습니다')
    expect(webhookSavedBodyCloseLabel({ copied: false })).not.toContain('복사했습니다 —')
  })

  it('두 회의 글자가 ★서로 다르다★ (색만 바뀌고 글자가 같으면 못 읽는다)', () => {
    expect(webhookSavedBodyCloseLabel({ copied: true }))
      .not.toBe(webhookSavedBodyCloseLabel({ copied: false }))
  })

  it('★막지 않는다★ — 안 누른 회에도 닫는 길이 그 버튼 하나로 남는다(글자에 「닫기」가 있다)', () => {
    for (const copied of [true, false]) {
      expect(webhookSavedBodyCloseLabel({ copied })).toContain('닫기')
    }
  })

  it('★본문의 이름이 생성 성공 화면과 같은 한 벌★ 이다 (두 이름으로 갈리지 않는다)', () => {
    // 생성 화면이 세는 이름을 ★실제로 돌려★ 꺼낸다 — 소스 글자 대조가 아니다.
    const createdNote = webhookCreatedCopyPendingNote({
      hasPassphrase: true, bodyAvailable: true, urlCopied: true, bodyCopied: false,
    })!
    expect(createdNote).toContain(WEBHOOK_FIRE_BODY_NAME)
    expect(webhookCreatedDoneLabel({
      hasPassphrase: true, bodyAvailable: true, urlCopied: false, bodyCopied: false,
    })).toContain(WEBHOOK_FIRE_BODY_NAME)
    expect(webhookSavedBodyCloseLabel({ copied: false })).toContain(WEBHOOK_FIRE_BODY_NAME)
  })

  it('안내 한 줄이 「[닫기] 를 누르면 다시 볼 수 없다」 고 말한다 — 묻는 근거다', () => {
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('[닫기] 를 누르거나')
    expect(WEBHOOK_FIRE_BODY_SAVED_LABEL).toContain('다시 볼 수 없으니')
  })

  it('★백엔드: passphrase 거절이 `fire_count` 대입보다 앞이다★ (카드가 멀쩡해 보이는 까닭)', () => {
    const rejectAt = hooks.indexOf('passphrase 가 일치하지 않습니다')
    const countAt = hooks.indexOf('w.fire_count = (w.fire_count or 0) + 1')
    expect(rejectAt).toBeGreaterThan(-1)
    expect(countAt).toBeGreaterThan(-1)
    expect(rejectAt).toBeLessThan(countAt)
    // 서버는 passphrase 를 어떤 응답에도 담지 않는다 — 되살리는 길이 없는 근거.
    expect(hooks).toContain('"has_passphrase": bool(w.passphrase)')
  })

  it('★배선★ 블록이 이 한 벌을 쓰고, 판정 근거는 [복사] 버튼과 ★같은 식★ 이다', () => {
    const src = panel()
    // ★여는 중괄호까지 센다★ 앞에 죽은 가드(`false &&`)를 끼우면 이 단정이 빨개진다 —
    //   한 줄이 조용히 0픽셀이 되는 길을 막는다.
    expect(src).toContain('{webhookSavedBodyPendingNote({ copied: copiedFireBody === saved.body }) && (')
    expect(src).toContain('{webhookSavedBodyCloseLabel({ copied: copiedFireBody === saved.body })}')
    // 버튼 글자를 손으로 적은 자리가 ★0곳★ 이다(종전 `>닫기<`).
    expect(src).not.toContain('>\n                        닫기\n')
  })

  it('★전송값·발화 경로·토큰은 0줄 바뀌지 않았다★ (글자와 셈만 바뀌었다)', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    expect(src).toContain('webhookFireUrl(created.url_token)')
    // 치우는 길은 여전히 ★그 카드의 자리만★ 비우는 한 벌 하나다.
    expect(src.split('setSavedBodies(').length - 1).toBe(1)
  })
})

/**
 * ᵈʳᵛ-ʷʰᵏˢᵛᵈᵉᵈᵏᵉᵉᵖ — ‹변경› 을 한 번 누른 것만으로 ★저장된 발화 본문을 잃지 않는다★.
 *
 * ★무엇이 깨져 있었나(전부 소스 · 추측 0건 · 2026-10-03)★
 *  ⑴ 목록의 「🔒 passphrase 변경」 버튼 `onClick` 이 `setSavedBodyFor(w.id, null)` 을
 *     ★무조건★ 불렀다 — 그 카드가 아직 [복사] 를 누르지 않은 본문을 들고 있어도다.
 *  ⑵ 그래서 ‹변경› 을 눌러 본 뒤 ‹취소› 로 닫으면 그 본문을 되찾을 자리가 ★0곳★
 *     이었다. passphrase 는 어떤 응답에도 담기지 않으므로(`webhooks.py` `_to_dict` 는
 *     `has_passphrase` 불리언만) 서버가 다시 지어 줄 수 없고, 되찾는 길은 ★같은 값을
 *     처음부터 다시 적는 것★ 하나였다.
 *  ⑶ 그 사이 고객의 트레이딩뷰 얼럿은 옛 본문 그대로라 ★발화마다 403★ 인데, 거절
 *     분기가 `fire_count`·`last_fired_at` 대입보다 앞이라 카드는 「⚡ 발화 0회 ·
 *     활성」 으로 멀쩡해 보인다 — ★조용히 영원히 0회★ 다.
 *  ⑷ ★바로 옆 [닫기] 는 이미 묻는데 이 길은 0글자였다★ — 같은 것을 잃는 길이 둘인데
 *     한쪽만 지켰다(`webhookSavedBodyPendingNote` · `webhookSavedBodyCloseLabel`).
 *
 * ★이제 ‹변경› 은 가리기만 한다★ 지우는 자리는 [닫기]·‹없애기›·저장 하나다.
 */
describe('webhookSavedBodyHiddenNote — ‹변경› 은 가리기만 한다(지우지 않는다)', () => {
  it('들고 있는 본문이 없는 회에는 `null`(0픽셀) 이다 — 평상시다', () => {
    expect(webhookSavedBodyHiddenNote({ hasSaved: false, copied: false })).toBeNull()
    expect(webhookSavedBodyHiddenNote({ hasSaved: false, copied: true })).toBeNull()
  })

  it('아직 [복사] 를 안 누른 회에만 한 줄이 서고, 누른 회에는 `null`(0픽셀) 이다', () => {
    expect(webhookSavedBodyHiddenNote({ hasSaved: true, copied: false })).not.toBeNull()
    expect(webhookSavedBodyHiddenNote({ hasSaved: true, copied: true })).toBeNull()
  })

  it('★지워지지 않았다는 것★ 과 ★되돌리는 길★ 을 둘 다 적는다 (§178 — 되는 척도, 잃은 척도 안 한다)', () => {
    const note = webhookSavedBodyHiddenNote({ hasSaved: true, copied: false })!
    expect(note).toContain('지워지지 않았고')
    expect(note).toContain('가려집니다')
    expect(note).toContain('[취소]')
    // 새 값을 저장하면 그 본문으로 바뀐다는 것도 적는다 — 저장 성공 분기의 실제 동작이다.
    expect(note).toContain('새 값을 저장하면')
  })

  it('본문의 이름이 ★[닫기] 한 줄과 같은 낱말★ 이다 (두 이름으로 부르지 않는다)', () => {
    const hidden = webhookSavedBodyHiddenNote({ hasSaved: true, copied: false })!
    const pending = webhookSavedBodyPendingNote({ copied: false })!
    expect(hidden).toContain(WEBHOOK_FIRE_BODY_NAME)
    expect(pending).toContain(WEBHOOK_FIRE_BODY_NAME)
  })

  it('고객 글자에 ★내부 영문·금지 낱말★ 이 0건이다', () => {
    const note = webhookSavedBodyHiddenNote({ hasSaved: true, copied: false })!
    for (const w of ['자동매매', '수익보장', '원금', '일임', '투자자문']) {
      expect(note).not.toContain(w)
    }
    for (const w of ['passEditId', 'savedBodies', 'has_passphrase', '_to_dict', 'url_token', '403', '422']) {
      expect(note).not.toContain(w)
    }
  })

  it('★‹변경› 토글이 저장된 본문을 비우는 줄이 0개★ 다 (주석은 센 것에서 뺀다)', () => {
    const src = panel()
    const toggle = src.indexOf('setPassEditId(passEditId === w.id ? null : w.id)')
    expect(toggle).toBeGreaterThan(-1)
    // 토글 `onClick` 몸통 — 여는 중괄호부터 닫는 `}}` 까지.
    const open = src.lastIndexOf('onClick={() => {', toggle)
    expect(open).toBeGreaterThan(-1)
    const close = src.indexOf('}}', toggle)
    expect(close).toBeGreaterThan(open)
    const LF = String.fromCharCode(10)
    const runs = src.slice(open, close).split(LF).filter((l) => !l.trim().startsWith('//')).join(LF)
    expect(runs).toContain('setPassEditId(')
    expect(runs).toContain("setPassInput('')")
    // ★이 세 꼴 전부 0개다★ — 어느 꼴로든 비우면 같은 길이 다시 열린다.
    expect(runs).not.toContain('setSavedBodyFor(')
    expect(runs).not.toContain('setSavedBodies(')
    expect(runs).not.toContain('setSavedBody(')
  })

  it('가리는 것은 ★렌더 판정★ 이다 — 열린 카드에서만 가려지고 다른 카드는 그대로 선다', () => {
    const src = panel()
    expect(src).toContain('{saved && passEditId !== w.id && (')
    // 가리는 판정이 `saved` 를 ★읽기만★ 한다 — 상태를 바꾸는 줄이 아니다.
    expect(src).toContain('const saved = savedBodies[w.id] ?? null')
  })

  it('한 줄이 ★열린 칸 안★ 에 선다 — 가려지는 바로 그 회에만 읽힌다', () => {
    const src = panel()
    const editOpen = src.indexOf('{passEditId === w.id && (')
    const hidden = src.indexOf('webhookSavedBodyHiddenNote({')
    const savedOpen = src.indexOf('{saved && passEditId !== w.id && (')
    expect(editOpen).toBeGreaterThan(-1)
    expect(hidden).toBeGreaterThan(editOpen)
    // 저장 블록보다 ★앞★ 이다 — 즉 열린 행 안이고, 블록 안이 아니다.
    expect(hidden).toBeLessThan(savedOpen)
    // 두 번 부르는 자리(판정·본문)가 ★같은 입력★ 을 쓴다 — 글자와 서는 판정이 갈리지 않는다.
    expect(src.split('webhookSavedBodyHiddenNote({').length - 1).toBe(2)
    expect(src.split('hasSaved: saved !== null,').length - 1).toBe(2)
  })

  it('★비우는 자리는 여전히 셋뿐★ 이다 ([닫기]·저장·‹없애기›) — 슬롯 대입은 한 곳이다', () => {
    const src = panel()
    expect(src).toContain('onClick={() => setSavedBodyFor(w.id, null)}')
    expect(src).toContain('setSavedBodyFor(w.id, savedPreview)')
    expect(src).toContain('const savedPreview = clear ? null : webhookFireBodyEditPreview(passInput)')
    expect(src.split('setSavedBodies(').length - 1).toBe(1)
  })

  it('★전송값·토큰·발화 경로는 0줄 바뀌지 않았다★ (가리기만 했다)', () => {
    const src = panel()
    expect(src).toContain('patchWebhookPassphrase(w.id, clear ? null : passInput)')
    expect(src).not.toContain('patchWebhookPassphrase(w.id, saved')
    expect(src).not.toContain('saved.url_token')
    expect(src).not.toContain('savedBodies[w.id].body')
  })
})

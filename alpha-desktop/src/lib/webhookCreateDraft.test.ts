import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WEBHOOK_CREATE_DEFAULTS } from './webhookCreateDiscard'
import {
  webhookCreateDraftAfterAssetClear,
  webhookCreateDraftFilled,
  webhookCreateDraftOf,
  webhookCreateDraftRestore,
  webhookCreateDraftRestoreNotice,
  webhookCreateDraftUnmountAction,
  type WebhookCreateDraft,
} from './webhookCreateDraft'
import { useWebhookCreateDraftStore } from '../store/useWebhookCreateDraftStore'

// ★줄바꿈 꼴은 판정 대상이 아니다★ 패널 파일은 CRLF 다 — 읽을 때 한 꼴로 맞춘다.
const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
).replace(/\r\n/g, '\n')

/** 폼이 막 열렸을 때의 한 벌 — 여기서 ★초안이 지어지지 않아야★ 한다. */
const pristine = {
  instId: 'inst-1',
  name: '',
  symbol: '',
  symbolName: '',
  entryType: 'market' as const,
  entryValue: '',
  sizeType: 'krw',
  sizeValue: '',
  takeProfit: WEBHOOK_CREATE_DEFAULTS.takeProfit,
  stopLoss: WEBHOOK_CREATE_DEFAULTS.stopLoss,
  useDca: false,
  dcaTiers: WEBHOOK_CREATE_DEFAULTS.dcaTiers,
  dcaDrop: WEBHOOK_CREATE_DEFAULTS.dcaDrop,
  dcaMulti: WEBHOOK_CREATE_DEFAULTS.dcaMulti,
  passphrase: '',
  consent: false,
}

describe('webhookCreateDraftOf — 적어 둘 것이 0곳이면 초안이 없다', () => {
  it('막 연 폼은 초안을 짓지 않는다 — 다시 열어도 종전처럼 빈 폼이다', () => {
    expect(webhookCreateDraftOf(pristine)).toBeNull()
  })

  it('★passphrase 만 적은 회도 초안이 없다★ — 그 값은 들고 가지 않으므로 돌려줄 것이 0곳이다', () => {
    expect(webhookCreateDraftOf({ ...pristine, passphrase: 'a-pass-1' })).toBeNull()
  })

  it('★사전 동의만 켠 회도 초안이 없다★ — 동의는 고객이 직접 켜야 한다', () => {
    expect(webhookCreateDraftOf({ ...pristine, consent: true })).toBeNull()
  })

  it('공백만 적은 칸은 「적은 것」 이 아니다 — 제출 때 trim() 되는 칸들이다', () => {
    expect(webhookCreateDraftOf({ ...pristine, name: '   ', symbol: ' ' })).toBeNull()
  })

  it('이름 한 글자만 적어도 초안이 선다 — 그 한 글자가 되살아난다', () => {
    const d = webhookCreateDraftOf({ ...pristine, name: 'T' })
    expect(d?.name).toBe('T')
    expect(webhookCreateDraftFilled(d!)).toEqual(['웹훅 이름'])
  })
})

describe('webhookCreateDraftOf — ★담지 않는 둘★', () => {
  const d = webhookCreateDraftOf({
    ...pristine, name: 'TV 골든크로스', passphrase: 'secret-value-1', consent: true,
  })!

  it('passphrase 원문을 ★한 글자도★ 담지 않는다 — 참·거짓만 센다', () => {
    expect(JSON.stringify(d)).not.toContain('secret-value-1')
    expect(d.hadPassphrase).toBe(true)
  })

  it('사전 동의도 값이 아니라 ★켜 뒀었다는 사실★ 만 담는다', () => {
    expect(d.hadConsent).toBe(true)
    expect(Object.keys(d)).not.toContain('consent')
    expect(Object.keys(d)).not.toContain('passphrase')
  })

  it('계좌·단위는 담는다 — 금액 칸의 ★뜻★ 이 거기 매여 있다', () => {
    const x = webhookCreateDraftOf({
      ...pristine, instId: 'inst-7', sizeType: 'usdt', sizeValue: '500000',
    })!
    expect(x.instId).toBe('inst-7')
    expect(x.sizeType).toBe('usdt')
    expect(x.sizeValue).toBe('500000')
  })
})

describe('webhookCreateDraftRestoreNotice — 되살린 것을 말한다', () => {
  const base = webhookCreateDraftOf({
    ...pristine, name: 'TV 골든크로스', symbol: '005930', symbolName: '삼성전자',
  })!

  it('세 곳까지는 이름을 그대로 적는다(화면 라벨 · 화면 순서)', () => {
    expect(webhookCreateDraftRestoreNotice(base))
      .toBe('앞서 적던 내용 3곳(웹훅 이름·종목 코드·종목명)을 그대로 되살렸습니다.')
  })

  it('넷을 넘으면 ★전체 수★ 와 「외 N곳」 을 함께 센다', () => {
    const d = webhookCreateDraftOf({
      ...pristine, name: 'n', symbol: 's', symbolName: 'sn', entryValue: '70000', sizeValue: '500000',
    })!
    const note = webhookCreateDraftRestoreNotice(d)!
    expect(note).toContain('5곳')
    expect(note).toContain('외 2곳')
  })

  it('★되살리지 않은 둘을 말한다★ — 가린 칸이라 비어 있는 것이 눈에 띄지 않는다', () => {
    const d = webhookCreateDraftOf({
      ...pristine, name: 'n', passphrase: ' pass ', consent: true,
    })!
    const note = webhookCreateDraftRestoreNotice(d)!
    expect(note).toContain('passphrase·사전 동의는 되살리지 않았습니다')
    expect(note).toContain('다시 적어 주세요')
  })

  it('둘 다 없던 회에는 그 꼬리가 ★0글자★ 다', () => {
    expect(webhookCreateDraftRestoreNotice(base)).not.toContain('되살리지 않았습니다')
  })

  it('passphrase 만 켜 뒀던 회에는 그 하나만 적는다', () => {
    const d = webhookCreateDraftOf({ ...pristine, name: 'n', passphrase: 'x' })!
    expect(webhookCreateDraftRestoreNotice(d)).toContain('passphrase는 되살리지 않았습니다')
  })
})

describe('webhookCreateDraftRestore — 반만 되살리지 않는다', () => {
  const d = webhookCreateDraftOf({
    ...pristine, instId: 'inst-1', symbol: '005930', sizeValue: '500000',
  })!

  it('초안이 0개면 종전과 같은 빈 폼이다', () => {
    expect(webhookCreateDraftRestore(null, ['inst-1'])).toBeNull()
  })

  it('저장해 둔 계좌가 그대로 있으면 되살리고 한 줄을 돌려준다', () => {
    const r = webhookCreateDraftRestore(d, ['inst-9', 'inst-1'])
    expect(r?.draft).toBe(d)
    expect(r?.notice).toContain('되살렸습니다')
  })

  it('★그 계좌가 더 이상 없으면 초안 전체를 버린다★ — 국내주식 「500000」 을 해외주식 칸에 두지 않는다', () => {
    expect(webhookCreateDraftRestore(d, ['inst-9'])).toBeNull()
  })

  it('고를 수 있는 계좌가 0개인 회에도 되살리지 않는다', () => {
    expect(webhookCreateDraftRestore(d, [])).toBeNull()
  })

  it('계좌를 고르지 않은 채 적어 둔 초안은 ★자산군을 모르는 회에는★ 되살리지 않는다', () => {
    const noInst = { ...d, instId: '' } as WebhookCreateDraft
    expect(webhookCreateDraftRestore(noInst, ['inst-1'])).toBeNull()
  })
})

/* ★계좌를 «고를 수 없던» 회에 적은 초안 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ)★
   목록 조회가 실패하면 `instances` 는 빈 채로 굳고(재시도 소진) 그 사이에도 「+ 웹훅
   만들기」 는 열린다 — 그 회에 적은 초안은 `instId` 가 빈 값이다. 종전에는 ★무조건★
   버렸다. */
describe('webhookCreateDraftRestore — 계좌를 고를 것이 0개였던 회의 초안', () => {
  const noInst = webhookCreateDraftOf({
    ...pristine, instId: '', symbol: '005930', sizeValue: '500000',
  })!

  it('적던 회의 자산군은 ★기본값★ 으로 담긴다 — 라벨이 그 꼴이었다', () => {
    expect(noInst.assetClass).toBe('stock')
  })

  it('★폼이 세울 자산군이 그 회와 같으면 되살린다★ — 종전에는 한 글자도 서지 않았다', () => {
    const r = webhookCreateDraftRestore(noInst, ['inst-1'], { formAssetClass: 'stock' })
    expect(r?.draft).toBe(noInst)
    expect(r?.notice).toContain('되살렸습니다')
  })

  it('★자산군이 다르면 종전처럼 통째로 버린다★ — 「500000」 을 미국주식 칸에 두지 않는다', () => {
    expect(webhookCreateDraftRestore(noInst, ['inst-1'], { formAssetClass: 'us_stock' })).toBeNull()
  })

  it('고를 수 있는 계좌가 아직 0개인 회에는 되살리지 않는다 — 새로 적을 수도 없는 상태다', () => {
    expect(webhookCreateDraftRestore(noInst, [], { formAssetClass: 'stock' })).toBeNull()
  })

  it('★골라 둔 계좌가 없어진 길은 0줄 바뀌지 않았다★ — 자산군이 같아도 버린다', () => {
    const gone = { ...noInst, instId: 'inst-gone' } as WebhookCreateDraft
    expect(webhookCreateDraftRestore(gone, ['inst-1'], { formAssetClass: 'stock' })).toBeNull()
  })
})

/* ★언마운트되는 회에 스토어를 어떻게 할지 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ)★ */
describe('webhookCreateDraftUnmountAction — 빈 폼이 멀쩡한 초안을 지우지 않는다', () => {
  const snap = webhookCreateDraftOf({ ...pristine, name: 'TV 골든크로스' })!

  it('고객이 버리는 길을 골랐으면 버린다 — 적던 것이 남아 있어도', () => {
    expect(webhookCreateDraftUnmountAction({ discarded: true, restored: true, snapshot: snap }))
      .toBe('clear')
  })

  it('적어 둘 것이 있으면 적는다', () => {
    expect(webhookCreateDraftUnmountAction({ discarded: false, restored: false, snapshot: snap }))
      .toBe('write')
  })

  it('★되살려 준 칸을 고객이 손으로 전부 비웠으면 버린다★ — 고객이 지운 것이다', () => {
    expect(webhookCreateDraftUnmountAction({ discarded: false, restored: true, snapshot: null }))
      .toBe('clear')
  })

  it('★되살리지 못한 회에 새로 적은 것도 0곳이면 스토어를 건드리지 않는다★', () => {
    expect(webhookCreateDraftUnmountAction({ discarded: false, restored: false, snapshot: null }))
      .toBe('keep-stored')
  })
})

describe('스토어 — 자리는 패널 밖에 있고, 세션이 끝나면 버린다', () => {
  const st = () => useWebhookCreateDraftStore.getState()
  const sample = webhookCreateDraftOf({ ...pristine, name: 'TV 골든크로스' })!

  it('적어 두면 ★패널이 언마운트돼도★ 그 자리에 남는다(= 컴포넌트 밖)', () => {
    st().clearDraft()
    st().setDraft(sample)
    expect(st().draft?.name).toBe('TV 골든크로스')
  })

  it('★빈 초안으로 멀쩡한 초안을 밀어내지 않는다★ — `null` 은 비우는 것과 같다', () => {
    st().setDraft(sample)
    st().setDraft(null)
    expect(st().draft).toBeNull()
  })

  it('★세션이 끝나면 버린다★ — 같은 PC 의 다음 사람이 앞 사람의 초안을 열지 않는다', () => {
    st().setDraft(sample)
    window.dispatchEvent(new Event('alpha:auth-changed'))
    expect(st().draft).toBeNull()
  })

  it('디스크에 0바이트 — `persist` 를 쓰지 않는다(종목·금액은 고객의 매매 계획이다)', () => {
    const src = readFileSync(
      join(__dirname, '../store/useWebhookCreateDraftStore.ts'),
      'utf-8',
    )
    // 주석에는 「`persist` 를 쓰지 않는다」 가 적혀 있다 — 재는 것은 ★import★ 다.
    expect(src).not.toContain('zustand/middleware')
    expect(src).not.toContain('localStorage')
    expect(src).toContain('alpha:auth-changed')
  })
})

describe('배선 — 패널이 실제로 이 한 벌을 쓴다', () => {
  it('모달이 ★열리는 회에 한 번★ 초안을 읽는다(`useState` 초기값)', () => {
    expect(panelSrc).toContain('webhookCreateDraftRestore(')
    expect(panelSrc).toMatch(/const \[restored\] = useState\(\(\) =>/)
  })

  it('칸 초기값이 ★초안에서★ 온다 — 되살릴 칸 전부', () => {
    for (const line of [
      // ★`||` 다★ 빈 `instId`(계좌 0개였던 회)가 기본 계좌로 떨어져야 한다.
      "useState<string>(draft?.instId || defaultInst?.id || '')",
      "useState(draft?.name ?? '')",
      "useState(draft?.symbol ?? '')",
      "useState(draft?.symbolName ?? '')",
      "useState(draft?.entryValue ?? '')",
      "useState(draft?.sizeValue ?? '')",
      "useState(draft?.takeProfit ?? '5')",
      "useState(draft?.stopLoss ?? '7')",
      'useState(draft?.useDca ?? false)',
      "useState(draft?.dcaTiers ?? '3')",
      "useState(draft?.dcaDrop ?? '5')",
      "useState(draft?.dcaMulti ?? '1')",
    ]) expect(panelSrc).toContain(line)
    expect(panelSrc).toContain("draft?.entryType ?? 'market'")
  })

  it('★언마운트되는 회에 적어 둔다★ — cleanup 이 `setDraft` 를 부른다', () => {
    expect(panelSrc).toContain('webhookCreateDraftOf({')
    expect(panelSrc).toMatch(/useEffect\(\(\) => \(\) => \{[\s\S]{0,300}?useWebhookCreateDraftStore\.getState\(\)/)
    // ★무엇을 할지는 한 벌이 정한다★ — 플래그·되살림·지금 폼 셋을 그대로 넘긴다.
    expect(panelSrc).toContain('webhookCreateDraftUnmountAction({')
    expect(panelSrc).toContain('discarded: !keepDraftRef.current')
    expect(panelSrc).toContain('restored: restored !== null')
    expect(panelSrc).toContain('snapshot: draftSnapRef.current')
    expect(panelSrc).toContain("if (action === 'write') store.setDraft(draftSnapRef.current)")
    expect(panelSrc).toContain("else if (action === 'clear') store.clearDraft()")
  })

  it('★되살릴 회에 폼이 세울 자산군을 넘긴다★ — 계좌 0개였던 회의 초안을 가르는 값', () => {
    expect(panelSrc).toContain("{ formAssetClass: activeAssetClassOf(defaultInst) ?? 'stock' }")
    // 적어 둘 때도 같은 것을 담는다 — 가르는 두 값이 한 벌이어야 한다.
    expect(panelSrc).toMatch(/webhookCreateDraftOf\(\{[\s\S]{0,400}?assetClass,/)
  })

  it('★버리는 길 셋에서만 버린다★ [취소] · 생성 성공 · [완료]', () => {
    // [취소]
    expect(panelSrc).toContain('onClick={() => { keepDraftRef.current = false; onClose() }}')
    // [완료](1회 노출 끝)
    expect(panelSrc).toContain('keepDraftRef.current = false; clearReveal(); onCreated(); onClose()')
    // 생성 성공 꼬리
    expect(panelSrc).toMatch(/setReveal\(resp, passphrase\)[\s\S]{0,300}?clearDraft\(\)/)
  })

  it('★배경 클릭은 버리는 길이 아니다★ — 그 핸들러에 플래그가 0건이다', () => {
    const at = panelSrc.indexOf('const handleBackdrop')
    expect(at).toBeGreaterThan(0)
    const backdrop = panelSrc.slice(at, at + 600)
    expect(backdrop).toContain('webhookCreateBackdropKeepToast')
    expect(backdrop).not.toContain('keepDraftRef')
  })

  it('되살린 회에만 한 줄이 선다 — 평상시 0픽셀', () => {
    expect(panelSrc).toContain('{restoreNotice && (')
    expect(panelSrc).toContain('{restoreNotice}')
  })
})

/*
 * 조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳˢʷ — 계좌를 바꿔 ★앱이 비운 칸★ 을 ✎ 줄이 아직 「그대로 되살렸습니다」
 *   라고 세던 것. ↺ 줄과 ★같은 칸 이름을 두고★ 서로 어긋났다.
 */
describe('webhookCreateDraftAfterAssetClear — 비워진 칸을 ✎ 셈에서 뺀다', () => {
  const d = webhookCreateDraftOf({
    ...pristine,
    name: 'TV 골든크로스',
    symbol: '005930',
    symbolName: '삼성전자',
    entryType: 'price_below',
    entryValue: '70000',
    sizeValue: '500000',
  })!

  it('비울 것이 0개면 ★같은 객체★ 를 돌려준다 — 상태가 헛되이 바뀌지 않는다', () => {
    expect(webhookCreateDraftAfterAssetClear(d, {})).toBe(d)
    expect(webhookCreateDraftAfterAssetClear(d, {
      clearSymbol: false, clearSymbolName: false, clearEntryValue: false, clearSizeValue: false,
    })).toBe(d)
  })

  it('비워진 칸 이름이 ✎ 줄에서 사라진다 — 남은 것만 센다', () => {
    const before = webhookCreateDraftRestoreNotice(d, { max: 9 })!
    expect(before).toContain('종목 코드')
    expect(before).toContain('1회 투입 사이즈')

    const next = webhookCreateDraftAfterAssetClear(d, { clearSymbol: true, clearSizeValue: true })
    expect(next.symbol).toBe('')
    expect(next.sizeValue).toBe('')
    const after = webhookCreateDraftRestoreNotice(next, { max: 9 })!
    expect(after).not.toContain('종목 코드')
    expect(after).not.toContain('1회 투입 사이즈')
    // 비우지 않은 칸은 그대로 센다.
    expect(after).toContain('웹훅 이름')
    expect(after).toContain('종목명')
    expect(after).toContain('진입 가격')
  })

  it('비운 것을 또 비운다 — 두 번 바꿔도 셈이 누적된다', () => {
    const once = webhookCreateDraftAfterAssetClear(d, { clearSymbol: true })
    const twice = webhookCreateDraftAfterAssetClear(once, { clearSizeValue: true })
    expect(twice.symbol).toBe('')
    expect(twice.sizeValue).toBe('')
    expect(twice.symbolName).toBe('삼성전자')
  })

  it('되살린 것이 0곳이 되면 ✎ 줄은 ★0픽셀★ 이다 — ↺ 줄이 이미 말한다', () => {
    const only = webhookCreateDraftOf({ ...pristine, symbol: '005930', sizeValue: '500000' })!
    expect(webhookCreateDraftRestoreNotice(only)).not.toBeNull()
    const next = webhookCreateDraftAfterAssetClear(only, { clearSymbol: true, clearSizeValue: true })
    expect(webhookCreateDraftRestoreNotice(next)).toBeNull()
  })

  it('★passphrase·사전 동의는 0줄 건드리지 않는다★ — 계좌 바꾸기가 비우는 칸이 아니다', () => {
    const withSecret = { ...d, hadPassphrase: true, hadConsent: true }
    const next = webhookCreateDraftAfterAssetClear(withSecret, { clearSymbol: true })
    expect(next.hadPassphrase).toBe(true)
    expect(next.hadConsent).toBe(true)
    expect(webhookCreateDraftRestoreNotice(next)).toContain('passphrase·사전 동의는 되살리지 않았습니다')
  })

  it('★계좌를 바꾸는 그 자리에서 불린다★ — 패널 배선', () => {
    const at = panelSrc.indexOf('const changeInstance')
    expect(at).toBeGreaterThan(0)
    const body = panelSrc.slice(at, at + 1200)
    expect(body).toMatch(/setSwitchNotice\(plan\.notice\)[\s\S]{0,400}?webhookCreateDraftAfterAssetClear\(d, plan\)/)
  })
})

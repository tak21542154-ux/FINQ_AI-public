import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WEBHOOK_CREATE_DEFAULTS,
  WEBHOOK_CREATE_KEEP_NAME_MAX,
  webhookCreateBackdropKeepToast,
  webhookCreateFormDirty,
  webhookCreateFormFilled,
} from './webhookCreateDiscard'

// ★줄바꿈 꼴은 판정 대상이 아니다★ 패널 파일은 CRLF 다 — 읽을 때 한 꼴로 맞춘다.
const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
).replace(/\r\n/g, '\n')

/** 폼이 막 열렸을 때의 한 벌 — 여기서 ★한 칸도 세지 않아야★ 한다. */
const pristine = {
  name: '',
  symbol: '',
  symbolName: '',
  entryType: 'market' as const,
  entryValue: '',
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

describe('webhookCreateFormFilled — 빈 폼은 0곳', () => {
  it('막 연 폼은 한 칸도 세지 않는다 — 그 회는 종전처럼 배경 클릭으로 닫힌다', () => {
    expect(webhookCreateFormFilled(pristine)).toEqual([])
    expect(webhookCreateFormDirty(pristine)).toBe(false)
    expect(webhookCreateBackdropKeepToast(pristine)).toBeNull()
  })

  it('아무것도 넘기지 않아도(=undefined) 0곳이다', () => {
    expect(webhookCreateFormFilled({})).toEqual([])
    expect(webhookCreateBackdropKeepToast({})).toBeNull()
  })

  it('공백만 적은 칸은 「적은 것」 이 아니다 — 제출도 trim() 한다', () => {
    expect(webhookCreateFormFilled({ ...pristine, name: '   ', symbol: '\t\n' })).toEqual([])
  })

  it('기본값 그대로의 익절·손절·DCA 세 칸은 세지 않는다', () => {
    expect(
      webhookCreateFormFilled({ ...pristine, takeProfit: '5', stopLoss: '7', dcaTiers: '3', dcaDrop: '5', dcaMulti: '1' }),
    ).toEqual([])
  })

  it('단위(sizeType)·연결 인스턴스(instId)는 스냅샷에 0개다 — 고객이 ★적은 글자★ 가 아니다', () => {
    const keys = Object.keys(pristine)
    expect(keys).not.toContain('sizeType')
    expect(keys).not.toContain('instId')
  })
})

describe('webhookCreateFormFilled — 손댄 칸을 화면 라벨 그대로 센다', () => {
  it('칸마다 제 이름을 돌려준다', () => {
    expect(webhookCreateFormFilled({ ...pristine, name: '내 웹훅' })).toEqual(['웹훅 이름'])
    expect(webhookCreateFormFilled({ ...pristine, symbol: '005930' })).toEqual(['종목 코드'])
    expect(webhookCreateFormFilled({ ...pristine, symbolName: '삼성전자' })).toEqual(['종목명'])
    expect(webhookCreateFormFilled({ ...pristine, entryType: 'price_below' })).toEqual(['진입 조건'])
    expect(webhookCreateFormFilled({ ...pristine, entryValue: '70000' })).toEqual(['진입 가격'])
    expect(webhookCreateFormFilled({ ...pristine, sizeValue: '500000' })).toEqual(['1회 투입 사이즈'])
    expect(webhookCreateFormFilled({ ...pristine, takeProfit: '9' })).toEqual(['익절 (목표선) %'])
    expect(webhookCreateFormFilled({ ...pristine, stopLoss: '2' })).toEqual(['손절선 %'])
    expect(webhookCreateFormFilled({ ...pristine, consent: true })).toEqual(['사전 동의'])
  })

  it('★passphrase 는 앞뒤 공백도 값이다★ — 공백 한 칸만 적어도 센다', () => {
    // 「앞뒤 공백까지 같아야 발화」 하므로 trim() 으로 지우면 안 된다.
    expect(webhookCreateFormFilled({ ...pristine, passphrase: ' ' })).toEqual(['passphrase'])
  })

  it('DCA 는 켠 회에만 센다 — 끈 회의 세 칸은 생성 본문에 담기지도 않는다', () => {
    expect(webhookCreateFormFilled({ ...pristine, useDca: false, dcaTiers: '7' })).toEqual([])
    expect(webhookCreateFormFilled({ ...pristine, useDca: true })).toEqual(['차수 물타기(DCA)'])
    expect(webhookCreateFormFilled({ ...pristine, useDca: true, dcaTiers: '7', dcaDrop: '9', dcaMulti: '2' })).toEqual([
      '차수 물타기(DCA)', '차수', '하락 %', '배수',
    ])
  })

  it('이름은 ★화면 순서★ 대로 나온다', () => {
    expect(
      webhookCreateFormFilled({ ...pristine, consent: true, sizeValue: '1', name: '내 웹훅', passphrase: 'x' }),
    ).toEqual(['웹훅 이름', '1회 투입 사이즈', 'passphrase', '사전 동의'])
  })
})

describe('webhookCreateBackdropKeepToast — 왜 닫지 않았는지 말한다', () => {
  it('한 곳이면 그 이름 하나와 「[취소]」 를 적는다', () => {
    const msg = webhookCreateBackdropKeepToast({ ...pristine, name: '내 웹훅' })
    expect(msg).toBe('적은 내용 1곳(웹훅 이름)이 있어 배경 클릭으로는 닫지 않았습니다 — 닫으려면 아래 [취소] 를 누르세요.')
  })

  it('세 곳까지는 전부 적는다', () => {
    const msg = webhookCreateBackdropKeepToast({ ...pristine, name: 'n', symbol: 's', symbolName: 'x' })
    expect(msg).toContain('적은 내용 3곳(웹훅 이름·종목 코드·종목명)')
    expect(msg).not.toContain('외 ')
  })

  it('넷째부터는 「외 N곳」 으로 센다 — 전체 수는 그대로 말한다', () => {
    const msg = webhookCreateBackdropKeepToast({
      ...pristine, name: 'n', symbol: 's', symbolName: 'x', entryValue: '1', sizeValue: '2',
    })
    expect(msg).toContain('적은 내용 5곳(웹훅 이름·종목 코드·종목명 외 2곳)')
  })

  it('max 는 1 미만으로 내려가지 않는다 — 이름 0개짜리 토스트를 만들지 않는다', () => {
    const msg = webhookCreateBackdropKeepToast({ ...pristine, name: 'n', symbol: 's' }, { max: 0 })
    expect(msg).toBe('적은 내용 2곳(웹훅 이름 외 1곳)이 있어 배경 클릭으로는 닫지 않았습니다 — 닫으려면 아래 [취소] 를 누르세요.')
  })

  it('기본 상한은 3 이다', () => {
    expect(WEBHOOK_CREATE_KEEP_NAME_MAX).toBe(3)
  })
})

describe('배선 — 패널이 실제로 이 한 벌을 쓴다', () => {
  it('★배경 핸들러가 바로 onClose() 를 부르지 않는다★ (이 한 벌이 안 걸려 있던 결함)', () => {
    expect(panelSrc).not.toContain('onClick={() => !submitting && onClose()}')
  })

  it('폼 배경이 `handleBackdrop` 으로 간다', () => {
    expect(panelSrc).toContain('onClick={handleBackdrop}')
    expect(panelSrc).toContain('const handleBackdrop = () => {')
  })

  it('판정은 `lib/webhookCreateDiscard` 한 벌이 한다 — 패널이 제 표를 짓지 않는다', () => {
    expect(panelSrc).toMatch(/import \{[^}]*webhookCreateBackdropKeepToast[^}]*\} from '\.\.\/\.\.\/lib\/webhookCreateDiscard'/)
    expect(panelSrc).toContain('webhookCreateBackdropKeepToast({')
  })

  it('★조용히 아무 일도 안 하지 않는다★ — 막은 회에는 토스트가 뜬다', () => {
    expect(panelSrc).toContain('if (keep) { toastWarn(keep); return }')
    expect(panelSrc).toMatch(/import \{[^}]*toastWarn[^}]*\} from '\.\.\/Toast'/)
  })

  it('스냅샷에 열넷이 전부 담긴다 — 한 칸이라도 빠지면 그 칸은 말없이 사라진다', () => {
    const call = panelSrc.slice(panelSrc.indexOf('webhookCreateBackdropKeepToast({'))
    const args = call.slice(0, call.indexOf('})'))
    for (const k of Object.keys(pristine)) expect(args).toContain(k)
  })

  it('★[취소] 는 묻지 않고 닫는다★ — 글자가 적힌 버튼을 고객이 ★고른★ 길이다', () => {
    // 이 한 벌(배경 클릭 판정)은 [취소] 에 ★0건★ 걸린다. 조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ 이
    // 초안을 버리는 플래그를 더했을 뿐이고, 닫는 것은 종전과 같다.
    expect(panelSrc).toContain('onClick={() => { keepDraftRef.current = false; onClose() }}')
    const at = panelSrc.indexOf('onClick={() => { keepDraftRef.current = false; onClose() }}')
    expect(panelSrc.slice(at, at + 120)).not.toContain('webhookCreateBackdropKeepToast')
  })

  it('submitting 중에는 종전처럼 아무 일도 하지 않는다', () => {
    expect(panelSrc).toContain('if (submitting) return')
  })
})

/**
 * imageProposeTarget — 「📷 이미지 전략등록」의 배치가 «담을 수 있는 계좌» 로 가는가
 * (BACKLOG ⓐ-3ᵖ¹⁴)
 *
 * 못박는 것: 이 창이 인식하는 종목은 언제나 국내주식(KRX)이다 — 활성 계좌가 코인·
 * 해외주식·국내 선물옵션이어도 그 자산군으로 등록하지 않는다. 등록은 200 으로 성공하고
 * 체결만 조용히 안 되는 자리였다.
 */
import { describe, it, expect } from 'vitest'
import {
  IMAGE_PROPOSE_ASSET_CLASS,
  IMAGE_PROPOSE_MARKET_LABEL,
  pickImageProposeTarget,
} from './imageProposeTarget'
import type { AssetClass } from '../types'

type Inst = {
  id: string
  backendId?: number
  brokerType: string
  assetClass?: AssetClass
  brokerName?: string
  accountNo?: string
}

const inst = (o: Partial<Inst> & { id: string }): Inst => ({
  brokerType: 'kiwoom', brokerName: '키움증권', accountNo: '1234', ...o,
})

const KIWOOM = inst({ id: 'a', backendId: 1, brokerType: 'kiwoom', assetClass: 'stock' })
const UPBIT = inst({ id: 'b', backendId: 2, brokerType: 'upbit', assetClass: 'crypto', brokerName: '업비트', accountNo: 'UP-1' })
const KIS_DERIV = inst({ id: 'c', backendId: 3, brokerType: 'kis', assetClass: 'kr_futures', brokerName: '한국투자 선물옵션', accountNo: 'F-9' })

describe('imageProposeTarget — 인식 종목은 국내주식이다', () => {
  it('이 창의 자산군은 KRX 고정 — 활성 계좌를 따라가지 않는다', () => {
    expect(IMAGE_PROPOSE_ASSET_CLASS).toBe('stock')
    expect(IMAGE_PROPOSE_MARKET_LABEL).toBe('국내주식')
  })

  it('활성 계좌가 연결된 국내주식이면 그대로 쓴다 — 종전 동작', () => {
    const v = pickImageProposeTarget({ instances: [KIWOOM, UPBIT], activeInst: KIWOOM })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(false)
    expect(v.switchNote).toBeNull()
  })

  it('활성 계좌가 코인이면 국내주식 계좌로 돌린다 — 코인 계좌에 KRX 코드를 넣지 않는다', () => {
    const v = pickImageProposeTarget({ instances: [UPBIT, KIWOOM], activeInst: UPBIT })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(true)
    expect(v.switchNote).toContain('코인 KR')
    expect(v.switchNote).toContain('국내주식 계좌 「키움증권 (1234)」')
  })

  it('활성 계좌가 국내 선물·옵션이어도 마찬가지다', () => {
    const v = pickImageProposeTarget({ instances: [KIS_DERIV, KIWOOM], activeInst: KIS_DERIV })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(true)
    expect(v.switchNote).toContain('국내 선물')
  })

  it('국내주식 계좌가 하나도 없으면 null — 조용히 다른 계좌에 넣지 않는다', () => {
    const v = pickImageProposeTarget({ instances: [UPBIT, KIS_DERIV], activeInst: UPBIT })
    expect(v.target).toBeNull()
    expect(v.switched).toBe(false)
    expect(v.switchNote).toBeNull()
  })

  it('국내주식 계좌가 있어도 백엔드 미연결이면 담을 수 없다', () => {
    const unlinked = inst({ id: 'd', assetClass: 'stock' })   // backendId 없음
    const v = pickImageProposeTarget({ instances: [unlinked], activeInst: unlinked })
    expect(v.target).toBeNull()
  })

  it('활성 계좌가 «국내주식인데 미연결» 이면 이유를 자산군 탓으로 바꿔 말하지 않는다', () => {
    const unlinked = inst({ id: 'd', assetClass: 'stock', brokerName: '삼성증권', accountNo: '77' })
    const v = pickImageProposeTarget({ instances: [unlinked, KIWOOM], activeInst: unlinked })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(true)
    expect(v.switchNote).toContain('아직 서버와 연결되지 않았습니다')
    expect(v.switchNote).not.toContain('인식된 종목은 국내주식인데')
  })

  it('assetClass 가 없으면 브로커로 추론한다 — 구버전 인스턴스', () => {
    // ★`kb` 를 쓰지 않는다★ 예전엔 이 자리가 KB증권이었는데, KB 는 어댑터가 없어
    //  이제 «주문이 안 나가는 계좌» 로 건너뛴다(아래 describe). 이 시험이 재는 것은
    //  «assetClass 가 없을 때 브로커로 자산군을 읽는가» 지 죽음 판정이 아니다.
    const legacy = inst({ id: 'e', backendId: 9, brokerType: 'kiwoom', brokerName: '키움증권', accountNo: '5' })
    const v = pickImageProposeTarget({ instances: [legacy], activeInst: legacy })
    expect(v.target?.id).toBe('e')
    expect(v.switched).toBe(false)
  })

  it('활성 계좌가 아예 없으면 «바꿨다» 고 말하지 않는다', () => {
    const v = pickImageProposeTarget({ instances: [KIWOOM], activeInst: undefined })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(false)
    expect(v.switchNote).toBeNull()
  })

  it('계좌번호를 못 읽었으면 빈 괄호를 지어내지 않는다', () => {
    const noNo = inst({ id: 'f', backendId: 4, assetClass: 'stock', brokerName: '미래에셋증권', accountNo: '' })
    const v = pickImageProposeTarget({ instances: [UPBIT, noNo], activeInst: UPBIT })
    expect(v.switchNote).toContain('「미래에셋증권」')
    expect(v.switchNote).not.toContain('()')
  })

  it('목록이 비어 있으면 null 이다', () => {
    const v = pickImageProposeTarget({ instances: [], activeInst: undefined })
    expect(v.target).toBeNull()
  })
})

/**
 * ★주문이 한 건도 안 나가는 계좌에 «배치» 를 넣지 않는다 (BACKLOG ᵈʳᵛ-a²ᵃ¹)★
 *
 * 이 창은 한 번 눌러 **여러 종목**을 등록한다. 어댑터가 없는 증권사(유안타·KB·NXT·
 * 삼성·미래에셋·대신·NH)로 들어가면 조건이 도달해도 엔진이 `broker is None` 으로
 * 떨어져 한 건도 안 나가는데, 화면은 「N개 등록 완료」라고 말했다.
 *
 * 재는 것은 «문구» 가 아니라 «주장» 이다 — 어느 계좌가 골라졌는가, 그리고 막을 때
 * 「계좌가 없다」는 거짓을 말하지 않는가.
 */
describe('imageProposeTarget — 주문이 안 나가는 계좌는 건너뛴다', () => {
  const KB = inst({ id: 'd1', backendId: 11, brokerType: 'kb', assetClass: 'stock', brokerName: 'KB증권', accountNo: 'KB-1' })
  const YUANTA = inst({ id: 'd2', backendId: 12, brokerType: 'yuanta', assetClass: 'stock', brokerName: '유안타증권', accountNo: 'Y-1' })

  it('활성 계좌가 «연결된 국내주식» 이어도 주문이 안 나가면 살아 있는 계좌로 돌린다', () => {
    const v = pickImageProposeTarget({ instances: [KB, KIWOOM], activeInst: KB })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(true)
    expect(v.switchNote).toContain('주문이 나가지 않습니다')
    // ★'연결되지 않았습니다' 는 거짓이다★ KB 계좌는 backendId 가 있다.
    expect(v.switchNote).not.toContain('연결되지 않았습니다')
    expect(v.switchNote).toContain('국내주식 계좌 「키움증권 (1234)」')
    expect(v.deadLine).toBeNull()
  })

  it('살아 있는 국내주식 계좌가 있으면 죽은 계좌가 앞에 있어도 그리로 간다', () => {
    const v = pickImageProposeTarget({ instances: [KB, YUANTA, KIWOOM], activeInst: UPBIT })
    expect(v.target?.id).toBe('a')
  })

  it('국내주식 계좌가 전부 죽어 있으면 등록을 막고 왜인지 말한다', () => {
    const v = pickImageProposeTarget({ instances: [KB, YUANTA], activeInst: KB })
    expect(v.target).toBeNull()
    expect(v.switched).toBe(false)
    expect(v.deadLine).toContain('주문이 나가지 않습니다')
    // 고객이 걸어 둔 계좌를 «없다» 고 하지 않는다(§178) — `registerTargetView` 가
    // 이 줄을 받으면 `mismatch`·`empty` 보다 먼저 이 갈래로 간다.
    expect(v.deadLine).not.toContain('추가하세요')
  })

  it('국내주식 계좌가 애초에 0건이면 이 함수는 아무 말도 하지 않는다', () => {
    const v = pickImageProposeTarget({ instances: [UPBIT], activeInst: UPBIT })
    expect(v.target).toBeNull()
    expect(v.deadLine).toBeNull()
  })

  it('살아 있는 계좌 하나뿐이면 종전과 한 글자도 다르지 않다', () => {
    const v = pickImageProposeTarget({ instances: [KIWOOM], activeInst: KIWOOM })
    expect(v.target?.id).toBe('a')
    expect(v.switched).toBe(false)
    expect(v.switchNote).toBeNull()
    expect(v.deadLine).toBeNull()
  })
})

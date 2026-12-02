/**
 * `ᵈʳᵛ-o¹ᵇ³` — PC 에 «이미 만든 계좌의 API 키를 고치는 자리» 가 생겼는지 못 박는다.
 *
 * ★무엇을 재나★ ⑴ 판정 한 벌(누구에게 그 버튼을 주는가) ⑵ 반쪽 입력을 막는가
 * ⑶ **화면이 실제로 그 자리를 그리는가**(소스 대조) ⑷ 그 자리가 `updateInstance` 를
 * 키와 함께 부르는가 — 이 넷이 다 참이어야 `NO_KEYS_NOTE` 가 가리킬 곳이 생긴다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  canRelinkInstanceKeys,
  relinkInputVerdict,
  RELINK_BUTTON_LABEL,
  RELINK_BUTTON_TITLE,
  RELINK_SAVED_PENDING_NOTE,
} from './instanceKeyRelink'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

describe('누구에게 [🔑 API 키 다시 넣기] 를 주는가', () => {
  it('코인 실계좌에는 준다 — 서버가 인스턴스 제 칸의 키로 거래소에 직접 묻는 갈래다', () => {
    for (const ac of ['crypto', 'spot', 'futures'] as const) {
      expect(canRelinkInstanceKeys({ assetClass: ac, isMock: false, backendId: 7 })).toBe(true)
    }
  })

  it('모의 계좌에는 주지 않는다 — 붙을 실계좌가 없어 넣어도 되는지 말해 줄 수 없다', () => {
    expect(canRelinkInstanceKeys({ assetClass: 'crypto', isMock: true, backendId: 7 })).toBe(false)
  })

  it('주식·선물옵션에는 주지 않는다 — 이 화면에서 키로 확인할 길이 없다', () => {
    for (const ac of ['stock', 'us_stock', 'kr_futures', 'kr_options'] as const) {
      expect(canRelinkInstanceKeys({ assetClass: ac, isMock: false, backendId: 7 })).toBe(false)
    }
  })

  it('서버에 행이 없으면 보낼 곳이 없다 — backendId 가 없으면 0픽셀이다', () => {
    expect(canRelinkInstanceKeys({ assetClass: 'crypto', isMock: false, backendId: undefined })).toBe(false)
    expect(canRelinkInstanceKeys({ assetClass: 'crypto', isMock: false, backendId: null })).toBe(false)
  })
})

describe('반쪽만 보내지 못하게 막는다', () => {
  it('둘 다 있으면 보낸다', () => {
    expect(relinkInputVerdict('AK', 'SK')).toBeNull()
  })

  it('둘 다 비면 무엇이 필요한지 적는다', () => {
    expect(relinkInputVerdict('  ', '')?.text).toContain('모두 입력')
  })

  it.each([
    ['', 'SK', 'Access Key'],
    ['AK', '   ', 'Secret Key'],
  ])('한쪽만 비면 어느 쪽이 비었는지 적는다 (%s/%s)', (k, s, expected) => {
    const v = relinkInputVerdict(k, s)
    expect(v).not.toBeNull()
    expect(v!.text).toContain(expected)
  })
})

describe('문구가 없는 자리를 짚지 않는다', () => {
  it('버튼 글자는 「설정」 같은 없는 자리 이름을 쓰지 않는다', () => {
    expect(RELINK_BUTTON_LABEL).toContain('API 키')
    expect(RELINK_BUTTON_LABEL).not.toContain('인스턴스 설정')
  })

  it('툴팁이 무엇은 안 바뀌는지까지 적는다', () => {
    expect(RELINK_BUTTON_TITLE).toContain('계좌·전략·주문 내역은 그대로')
  })

  it('저장 직후 문구가 「됐다」고 단정하지 않는다 (§178)', () => {
    expect(RELINK_SAVED_PENDING_NOTE).toContain('물어보는 중')
    expect(RELINK_SAVED_PENDING_NOTE).not.toContain('연결되었습니다')
  })
})

describe('화면이 실제로 그 자리를 그리는가 (소스 대조)', () => {
  const dash = src('components/trading/UnifiedDashboard.tsx')
  const modal = src('components/modals/InstanceKeyRelinkModal.tsx')

  it('통합 대시보드 계좌 표가 그 버튼을 그린다 — 판정은 상수 한 벌로 건다', () => {
    expect(dash).toContain('canRelinkInstanceKeys({')
    expect(dash).toContain('{RELINK_BUTTON_LABEL}')
    // 글자를 손으로 베껴 적은 사본이 없다(한 벌 규약).
    expect(dash).not.toContain("'🔑 API 키 다시 넣기'")
  })

  it('그 버튼이 여는 창이 실제로 마운트된다', () => {
    expect(dash).toContain('<InstanceKeyRelinkModal')
  })

  it('★이 조각의 핵심★ 그 창이 `updateInstance` 를 **키와 함께** 부른다', () => {
    // 여태 PC 에서 `updateInstance` 를 api_key 와 함께 부르는 자리는 0곳이었다.
    expect(modal).toContain('updateInstance(backendId, { api_key:')
    expect(modal).toContain('api_secret:')
  })

  it('넣은 뒤 「되는가」를 새 어휘로 짓지 않고 [🔗 연결 확인] 한 벌을 그대로 부른다', () => {
    expect(modal).toContain('recheckVerdictFromCryptoBalance')
  })

  it('저장된 키를 화면에 되띄우는 척하지 않는다 (§178)', () => {
    // 서버는 암호문만 들고 있다 — 두 칸은 늘 빈 값으로 열리고, 고객에게도 그렇게 적는다.
    expect(modal).toContain("const [apiKey, setApiKey] = useState('')")
    expect(modal).toContain("const [apiSecret, setApiSecret] = useState('')")
    expect(modal).toContain('화면에 다시 띄울 수 없습니다')
  })
})

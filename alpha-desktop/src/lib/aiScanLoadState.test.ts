import { describe, it, expect } from 'vitest'
import { AI_SCAN_UNREACHABLE_HINT, aiScanFailHint, aiScanStaleHint, aiScanLoadView } from './aiScanLoadState'

describe('aiScanLoadView', () => {
  it('첫 조회가 도는 동안은 loading — 아무 말도 하지 않는다', () => {
    expect(aiScanLoadView(true, false, false)).toEqual({ kind: 'loading' })
  })

  it('★한 번도 못 받았는데 조회가 끝났으면 unreachable — 「후보 없음」이라고 말하지 않는다★', () => {
    const v = aiScanLoadView(false, false, true)
    expect(v.kind).toBe('unreachable')
    // 스캔 결과를 단정하는 어휘가 들어가면 안 된다(§178).
    if (v.kind === 'unreachable') {
      expect(v.note).not.toMatch(/없습니다|없음/)
      expect(v.hint).toContain('연결')
    }
  })

  it('★[다시 시도] 로 재조회가 도는 동안에도 사유 카드는 그대로 있다★', () => {
    // pending 이 켜져도 loading 으로 되돌아가면 카드가 사라졌다 나타난다.
    expect(aiScanLoadView(true, false, true).kind).toBe('unreachable')
  })

  it('응답을 받았으면 ok — 목록이 0건이라는 말은 화면이 한다', () => {
    expect(aiScanLoadView(false, true, false)).toEqual({ kind: 'ok' })
  })

  it('★받아 둔 목록이 있으면 갱신 실패로 화면을 비우지 않는다 — stale★', () => {
    const v = aiScanLoadView(false, true, true)
    expect(v.kind).toBe('stale')
    if (v.kind === 'stale') expect(v.note).toContain('마지막으로 받은')
  })

  it('갱신이 도는 중에도 이미 받은 목록은 그대로 ok 로 그린다', () => {
    expect(aiScanLoadView(true, true, false)).toEqual({ kind: 'ok' })
  })

  it('갱신 실패 뒤 다시 도는 중이면 아직 stale 이다 — 실패 표식을 성급히 지우지 않는다', () => {
    expect(aiScanLoadView(true, true, true).kind).toBe('stale')
  })
})

/**
 * ★서버가 답한 회에 「연결을 확인해주세요」라고 말하지 않는다 (조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ`)★
 *
 * 백엔드 `app/api/routes/ai.py:148` 은 스캐너가 터지면 **503 으로 제 말을 보낸다.**
 * 그 회에 종전 문구를 쓰면 ⑴ 서버에 닿았는데 못 닿았다고 말하고 ⑵ 고객에게
 * **자기 인터넷을 보라**고 시킨다 — 기다리는 것이 할 일인데.
 */
describe('aiScanFailHint — 서버가 준 사유를 버리지 않는다', () => {
  it('★503 으로 온 스캐너 사유를 그대로 싣는다★', () => {
    const err = new Error('/api/ai/scan → 503: {"detail":"신호 스캐너 데이터 연결 안 됨"}')
    expect(aiScanFailHint(err)).toBe('신호 스캐너 데이터 연결 안 됨')
    // 서버에 닿은 회에 「연결을 확인해주세요」는 거짓이다.
    expect(aiScanFailHint(err)).not.toContain('확인해주세요')
  })

  it('사유가 아예 없으면 종전 문구 — 없는 사유를 지어내지 않는다(§178)', () => {
    expect(aiScanFailHint(undefined)).toBe(AI_SCAN_UNREACHABLE_HINT)
    expect(aiScanFailHint(null)).toBe(AI_SCAN_UNREACHABLE_HINT)
  })

  it('서버에 닿지도 못한 회는 종전 문구 그대로 — 등락상위와 어휘가 갈리지 않는다', () => {
    expect(aiScanFailHint(new TypeError('Failed to fetch'))).toBe(AI_SCAN_UNREACHABLE_HINT)
  })

  it('★인증이 끊긴 회는 「다시 로그인」이라고 말한다 — 연결 탓으로 돌리지 않는다★', () => {
    const err = new Error('/api/ai/scan → 403: {"detail":"Not authenticated"}')
    expect(aiScanFailHint(err)).toContain('로그인')
  })

  it('사유 없이 상태코드만 온 회는 종전 문구 뒤에 그 숫자를 남긴다', () => {
    expect(aiScanFailHint(new Error('/api/ai/scan → 502: '))).toContain('502')
  })

  it('★unreachable 카드가 그 사유를 그대로 든다★', () => {
    const err = new Error('/api/ai/scan → 503: {"detail":"신호 스캐너 데이터 연결 안 됨"}')
    const v = aiScanLoadView(false, false, true, err)
    expect(v.kind).toBe('unreachable')
    if (v.kind === 'unreachable') {
      expect(v.hint).toBe('신호 스캐너 데이터 연결 안 됨')
      // 머리말은 그대로다 — 「후보 없음」이라고 단정하지 않는다.
      expect(v.note).not.toMatch(/없습니다|없음/)
    }
  })

  it('사유를 안 넘기면 종전과 한 글자도 다르지 않다', () => {
    const v = aiScanLoadView(false, false, true)
    if (v.kind === 'unreachable') expect(v.hint).toBe(AI_SCAN_UNREACHABLE_HINT)
  })

  // ── 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ¹` — 낡은 목록 위 배지도 «왜» 낡았는지 말한다 ────────────
  it('★stale 배지도 서버가 답한 사유를 든다 — 낡은 값으로 매매하기 전에 읽을 수 있다★', () => {
    const err = new Error('/api/ai/scan → 503: {"detail":"신호 스캐너 데이터 연결 안 됨"}')
    const v = aiScanLoadView(false, true, true, err)
    expect(v.kind).toBe('stale')
    if (v.kind === 'stale') {
      expect(v.hint).toBe('신호 스캐너 데이터 연결 안 됨')
      // 종전 문장은 한 글자도 안 바뀐다 — 목록은 그대로 서 있다.
      expect(v.note).toBe('갱신하지 못했습니다 — 아래는 마지막으로 받은 목록입니다.')
    }
  })

  it('★stale 은 사유를 못 받은 회에 「연결을 확인해주세요」로 떨어지지 않는다(§178)★', () => {
    // 2xx 인데 형식이 다른 회가 여기로 온다 — 우리는 원인을 모른다.
    const v = aiScanLoadView(false, true, true)
    if (v.kind === 'stale') expect(v.hint).toBe('')
    const v2 = aiScanLoadView(false, true, true, null)
    if (v2.kind === 'stale') expect(v2.hint).toBe('')
  })

  it('stale 도 서버에 닿지 못한 회는 제품 한 벌의 어휘를 쓴다 — 새 말을 짓지 않는다', () => {
    const v = aiScanLoadView(false, true, true, new TypeError('Failed to fetch'))
    if (v.kind === 'stale') expect(v.hint).toBe(AI_SCAN_UNREACHABLE_HINT)
  })

  it('★stale 도 인증이 끊긴 회는 「다시 로그인」이라고 말한다★', () => {
    const err = new Error('/api/ai/scan → 403: {"detail":"Not authenticated"}')
    const v = aiScanLoadView(false, true, true, err)
    if (v.kind === 'stale') expect(v.hint).toContain('로그인')
  })

  it('aiScanStaleHint — 사유가 없으면 빈 문자열, 있으면 aiScanFailHint 와 같은 말', () => {
    expect(aiScanStaleHint(undefined)).toBe('')
    expect(aiScanStaleHint(null)).toBe('')
    expect(aiScanStaleHint(new Error('   '))).toBe('')
    const err = new Error('/api/ai/scan → 502: ')
    expect(aiScanStaleHint(err)).toBe(aiScanFailHint(err))
  })
})

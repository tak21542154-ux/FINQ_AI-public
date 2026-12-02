import { describe, it, expect } from 'vitest'
import {
  canAskOcxSetup, canRetryOcxSetup, ocxStatusText, ocxSetupResultText,
  canOpenOcxDownload, needsOcxDownload, ocxDownloadHintText, OCX_DOWNLOAD_URL,
  ocxSetupThrowText,
  type OcxStatus,
} from './ocxSetup'
import { BROKER_GUIDE_URL } from './brokerCatalog'

const st = (p: Partial<OcxStatus>): OcxStatus =>
  ({ supported: true, present: false, flag: null, ...p })

describe('canAskOcxSetup — 채널이 없는 실행에서는 버튼을 그리지 않는다(§178)', () => {
  it('두 채널이 다 있어야 참', () => {
    expect(canAskOcxSetup({ getOcxStatus: () => {}, setupOcxAgain: () => {} })).toBe(true)
  })
  it('하나만 있으면 거짓 — 구버전 preload', () => {
    expect(canAskOcxSetup({ getOcxStatus: () => {} })).toBe(false)
  })
  it('electronAPI 자체가 없는 브라우저 dev', () => {
    expect(canAskOcxSetup(undefined)).toBe(false)
    expect(canAskOcxSetup(null)).toBe(false)
  })
})

describe('canRetryOcxSetup', () => {
  it('★이 조각이 고치는 자리★ declined 로 닫힌 고객에게 버튼이 나온다', () => {
    expect(canRetryOcxSetup(st({ flag: 'declined' }))).toBe(true)
  })
  it('이미 깔려 있으면 다시 할 것이 없다', () => {
    expect(canRetryOcxSetup(st({ present: true, flag: 'present' }))).toBe(false)
  })
  it('OCX 를 못 쓰는 OS 에서는 누를 것이 없다', () => {
    expect(canRetryOcxSetup(st({ supported: false }))).toBe(false)
  })
  it('아직 상태를 모르면 그리지 않는다', () => {
    expect(canRetryOcxSetup(null)).toBe(false)
  })
})

describe('ocxStatusText — 모르는 것을 아는 척하지 않는다(§178)', () => {
  it('상태를 아직 못 받았으면 확인 중', () => {
    expect(ocxStatusText(null)).toContain('확인 중')
  })
  it('설치돼 있으면 그렇게 적는다', () => {
    expect(ocxStatusText(st({ present: true, flag: 'installed' }))).toContain('설치됨')
  })
  it('거절한 고객에게는 사유를 적는다', () => {
    expect(ocxStatusText(st({ flag: 'declined' }))).toContain('나중에')
  })
  it('설치 소스가 없던 경우도 사유를 적는다', () => {
    expect(ocxStatusText(st({ flag: 'no-source' }))).toContain('설치 파일')
  })
  it('installed 로 기록됐는데 모듈이 없으면 그 불일치를 숨기지 않는다', () => {
    expect(ocxStatusText(st({ present: false, flag: 'installed' }))).toContain('보이지 않습니다')
  })
  it('Windows 가 아니면 쓸 수 없다고 적는다', () => {
    expect(ocxStatusText(st({ supported: false }))).toContain('Windows')
  })
})

describe('ocxSetupResultText — 실패를 성공처럼 적지 않는다(§178)', () => {
  it('성공', () => {
    expect(ocxSetupResultText({ ok: true, result: 'installed' })).toContain('완료')
  })
  it('부팅이 도는 중', () => {
    expect(ocxSetupResultText({ ok: false, result: 'busy' })).toContain('잠시 후')
  })
  it('설치 소스 없음 — 다시 눌러도 소용없는 이유를 알려준다', () => {
    expect(ocxSetupResultText({ ok: false, result: 'no-source' })).toContain('설치 파일')
  })
  it('UAC 를 거절한 갈래', () => {
    expect(ocxSetupResultText({ ok: false, result: 'declined' })).toContain('관리자 권한')
  })
  it('응답 자체가 없으면 보내지 못했다고 적는다', () => {
    expect(ocxSetupResultText(null)).toContain('보내지 못했습니다')
  })
})

// ── 조각 ㋙″ — 설치본이 없는 고객에게 다음에 할 일을 준다 ─────────────────────
describe('OCX_DOWNLOAD_URL — 주소를 새로 만들지 않는다(§178)', () => {
  it('앱이 이미 쓰는 증권사 가이드 링크를 그대로 재사용한다', () => {
    expect(OCX_DOWNLOAD_URL).toBe(BROKER_GUIDE_URL.kiwoom)
    expect(OCX_DOWNLOAD_URL).toBeTruthy()
  })
})

describe('canOpenOcxDownload — 못 여는 실행에서는 링크를 그리지 않는다(§178)', () => {
  it('openExternal 이 있어야 참', () => {
    expect(canOpenOcxDownload({ openExternal: () => {} })).toBe(true)
  })
  it('구버전 preload · 브라우저 dev 는 거짓', () => {
    expect(canOpenOcxDownload({})).toBe(false)
    expect(canOpenOcxDownload(undefined)).toBe(false)
  })
})

describe('needsOcxDownload', () => {
  it('★이 조각이 고치는 자리★ no-source 로 막힌 고객에게 내려받기가 나온다', () => {
    expect(needsOcxDownload(st({ flag: 'no-source' }))).toBe(true)
  })
  it('방금 누른 결과가 no-source 면 상태 갱신 전에도 나온다', () => {
    expect(needsOcxDownload(null, { ok: false, result: 'no-source' })).toBe(true)
  })
  it('declined 는 파일이 PC 에 있는 갈래다 — 받으라고 하면 잘못된 안내다', () => {
    expect(needsOcxDownload(st({ flag: 'declined' }))).toBe(false)
  })
  it('이미 깔려 있으면 안 나온다', () => {
    expect(needsOcxDownload(st({ present: true, flag: 'present' }))).toBe(false)
  })
  it('OCX 를 못 쓰는 OS 에서는 안 나온다', () => {
    expect(needsOcxDownload(st({ supported: false, flag: 'no-source' }))).toBe(false)
  })
  it('설치에 성공한 결과로는 안 나온다', () => {
    expect(needsOcxDownload(null, { ok: true, result: 'installed' })).toBe(false)
  })
  it('상태를 아직 모르고 누른 적도 없으면 안 나온다', () => {
    expect(needsOcxDownload(null)).toBe(false)
  })
})

describe('ocxDownloadHintText — 받은 다음에 할 일까지 적는다', () => {
  it('다시 시도로 이어진다', () => {
    expect(ocxDownloadHintText()).toContain('다시 시도')
  })
})

describe('ocxSetupThrowText — 설치 요청이 앱 밖으로 나가지도 못한 갈래 (조각 ㉠²)', () => {
  it('영어 IPC 오류를 그대로 문장으로 쓰지 않는다 — 한국어 문장 + 괄호 사유', () => {
    const t = ocxSetupThrowText(new Error("Error invoking remote method 'ocx:setup': boom"))
    expect(t.startsWith('설치 요청을 보내지 못했습니다')).toBe(true)
    expect(t).toContain('앱을 다시 시작한 뒤')
    expect(t).toContain("(Error invoking remote method 'ocx:setup': boom)")
  })

  it('★`Error: ` 접두사를 얹지 않는다★ `String(e)` 가 하던 일이다', () => {
    expect(ocxSetupThrowText(new Error('boom'))).not.toContain('Error: boom')
  })

  it('사유가 없으면 모른다고 적는다(§178) — 성공처럼 침묵하지 않는다', () => {
    expect(ocxSetupThrowText(undefined)).toContain('앱이 사유를 알려주지 않았습니다')
    expect(ocxSetupThrowText({})).toContain('앱이 사유를 알려주지 않았습니다')
  })
})

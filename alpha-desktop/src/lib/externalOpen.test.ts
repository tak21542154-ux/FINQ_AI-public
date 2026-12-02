// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { isExternalWebUrl } from './externalOpen'
import { BROKER_GUIDE_URL } from './brokerCatalog'

describe('isExternalWebUrl', () => {
  it('http·https 는 내보낸다', () => {
    expect(isExternalWebUrl('https://openapi.kiwoom.com/')).toBe(true)
    expect(isExternalWebUrl('http://example.com/a?b=1#c')).toBe(true)
    expect(isExternalWebUrl('  https://upbit.com/mypage/open_api_management  ')).toBe(true)
    expect(isExternalWebUrl('HTTPS://WWW.OKX.COM/account/my-api')).toBe(true)
  })

  it('OS 핸들러를 엉뚱하게 부르는 스킴은 막는다', () => {
    expect(isExternalWebUrl('file:///C:/Windows/system32')).toBe(false)
    expect(isExternalWebUrl('javascript:alert(1)')).toBe(false)
    expect(isExternalWebUrl('data:text/html,<b>x</b>')).toBe(false)
    expect(isExternalWebUrl('about:blank')).toBe(false)
    expect(isExternalWebUrl('ms-settings:')).toBe(false)
  })

  it('빈 값·문자열이 아닌 것은 막는다', () => {
    expect(isExternalWebUrl('')).toBe(false)
    expect(isExternalWebUrl('   ')).toBe(false)
    expect(isExternalWebUrl('https://')).toBe(false)
    expect(isExternalWebUrl(null)).toBe(false)
    expect(isExternalWebUrl(undefined)).toBe(false)
    expect(isExternalWebUrl(123)).toBe(false)
  })

  it('고객에게 실제로 나가는 발급 페이지 주소는 전부 통과한다', () => {
    const urls = Object.values(BROKER_GUIDE_URL)
    expect(urls.length).toBeGreaterThan(0)
    const blocked = urls.filter((u) => !isExternalWebUrl(u))
    expect(blocked).toEqual([])
  })
})

// ── 메인 창에 그 규칙이 «실제로» 걸려 있는가 ────────────────────────────────
// 판정부만 맞고 창에 안 걸리면 고객 화면은 종전 그대로다. 이 저장소에는 메인
// 프로세스를 띄우는 테스트가 0건이라(vitest include 는 `src/**`), 걸린 사실은
// 소스로 못박는다.
describe('메인 창의 새창 요청 처리', () => {
  const main = fs.readFileSync(path.resolve(__dirname, '../../electron/main.ts'), 'utf-8')
  const createWindow = main.slice(main.indexOf('function createWindow'), main.indexOf("app.whenReady()"))

  it('메인 창에 setWindowOpenHandler 가 걸려 있다', () => {
    // ★`toContain` 이 아니라 «그 자리에 그 호출이 있는가» 로 센다★ 이름을 한 글자
    // 바꿔 두는 것만으로 초록이 되면 가드가 아니다(처음에 그렇게 짰다가 걸렸다).
    expect(createWindow).toMatch(/(^|[^\w.])mainWindow\.webContents\.setWindowOpenHandler\(/)
  })

  it('앱 안에 창을 띄우지 않고 거부한다', () => {
    expect(createWindow).toContain("action: 'deny'")
  })

  it('거부한 주소는 기본 브라우저(shell.openExternal)로 내보낸다', () => {
    expect(createWindow).toContain('shell.openExternal')
    expect(createWindow).toContain('isExternalWebUrl')
  })
})

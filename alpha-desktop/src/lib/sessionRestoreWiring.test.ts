// @vitest-environment node
// ↑ 소스 글자만 센다 — 세 파일 다 실제 DOM·Electron·네트워크를 여는 코드라
// vitest 렌더/실행 대상이 아니다(`wsReauthWiring.test.ts` 와 같은 수).
/**
 * sessionRestore 배선 — 순수 판정(`shouldRestoreMainScreen`, `sessionRestore.test.ts`)이
 * 실제로 세 자리에 걸려 있는지 못 박는다. 판정만 있고 부르는 자리가 0곳이면
 * 고객 화면은 한 픽셀도 안 바뀐다(2026-11-02 실사용 버그 수정 — 버그1·버그2).
 *
 *  ⑴ `api/backend.ts` `setAuthToken()` — 토큰이 설 때/질 때 `sessionStorage` 에
 *     "같은 실행에서 로그인해 있었다" 를 남기고/지운다. (버그1 — 새로고침 근거)
 *  ⑵ `components/login/Step1Login.tsx` — "자동 로그인" 체크 상태를 `localStorage`
 *     에 실제로 읽고/쓴다. (버그2 — 체크박스가 죽은 UI 였던 자리)
 *  ⑶ `store/useAppStore.ts` — 부팅 시 `screen` 초기값을 하드코딩 `'login'` 이
 *     아니라 위 두 근거 + 토큰 유무로 판정한다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없으면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BACKEND = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')
const STEP1 = readFileSync(resolve(__dirname, '../components/login/Step1Login.tsx'), 'utf-8')
const STORE = readFileSync(resolve(__dirname, '../store/useAppStore.ts'), 'utf-8')

describe('api/backend.ts setAuthToken() — alpha_session_active 배선(버그1)', () => {
  it('파일을 읽었다(못 읽으면 통과로 넘기지 않는다)', () => {
    expect(BACKEND.length).toBeGreaterThan(2000)
  })

  it('토큰이 서면 sessionStorage 에 session_active 를 남긴다', () => {
    expect(BACKEND).toMatch(/window\.sessionStorage\.setItem\('alpha_session_active', '1'\)/)
  })

  it('토큰이 지워지면(로그아웃·만료) session_active 도 같이 지운다', () => {
    expect(BACKEND).toMatch(/window\.sessionStorage\.removeItem\('alpha_session_active'\)/)
  })

  it('이 배선은 setAuthToken 함수 본문 안에 있다 — 다른 함수에 흩어져 있지 않다', () => {
    const body = BACKEND.slice(
      BACKEND.indexOf('export function setAuthToken'),
      BACKEND.indexOf('export function getAuthToken'),
    )
    expect(body).toContain('alpha_session_active')
  })
})

describe('components/login/Step1Login.tsx — alpha_auto_login 배선(버그2)', () => {
  it('파일을 읽었다', () => {
    expect(STEP1.length).toBeGreaterThan(2000)
  })

  it('체크박스 초기값을 localStorage 에서 읽는다 — saveId 와 같은 패턴', () => {
    expect(STEP1).toMatch(
      /useState\(\(\) => localStorage\.getItem\('alpha_auto_login'\) === '1'\)/,
    )
  })

  it('로그인 성공 시 체크 여부에 따라 실제로 쓴다/지운다', () => {
    expect(STEP1).toMatch(/if \(autoLogin\) localStorage\.setItem\('alpha_auto_login', '1'\)/)
    expect(STEP1).toMatch(/localStorage\.removeItem\('alpha_auto_login'\)/)
  })

  it('★죽은 UI 로 되돌아가지 않았다★ autoLogin 이 그냥 useState(false) 뿐인 선언이 없다', () => {
    expect(STEP1).not.toMatch(/const \[autoLogin, setAutoLogin\] = useState\(false\)/)
  })
})

describe('store/useAppStore.ts — 부팅 화면 판정 배선(버그1·버그2 공통)', () => {
  it('파일을 읽었다', () => {
    expect(STORE.length).toBeGreaterThan(2000)
  })

  it('판정을 순수함수 한 벌에서 가져온다 — 스토어가 규칙을 따로 짓지 않는다', () => {
    expect(STORE).toContain("from '../lib/sessionRestore'")
    expect(STORE).toContain('shouldRestoreMainScreen(')
  })

  it('세 근거(토큰·세션·자동로그인)를 모두 넘긴다', () => {
    const call = STORE.slice(
      STORE.indexOf('shouldRestoreMainScreen({'),
      STORE.indexOf('})', STORE.indexOf('shouldRestoreMainScreen({')),
    )
    expect(call).toContain("localStorage.getItem('alpha_token')")
    expect(call).toContain("sessionStorage.getItem('alpha_session_active')")
    expect(call).toContain("localStorage.getItem('alpha_auto_login')")
  })

  it('★옛 하드코딩으로 되돌아가지 않았다★ screen 초기값이 리터럴 \'login\' 이 아니다', () => {
    expect(STORE).not.toMatch(/screen:\s*'login',/)
    expect(STORE).toMatch(/screen:\s*bootScreen\(\),/)
  })

  it('저장소가 막힌 PC 는 추측하지 않고 로그인부터 — try/catch 로 폴백한다', () => {
    const fn = STORE.slice(STORE.indexOf('function bootScreen'), STORE.indexOf('export const useAppStore'))
    expect(fn).toMatch(/catch\s*{\s*return 'login'/)
  })
})

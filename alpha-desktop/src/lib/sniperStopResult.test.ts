import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  SNIPER_STOP_FAIL_FALLBACK,
  SNIPER_STOP_LIQUIDATE_FAIL_STATUS,
  sniperStopFailView,
  sniperStopSuccessView,
} from './sniperStopResult'

/** `apiFetch`(`src/api/backend.ts`)가 실패를 던지는 그 꼴 — 상태코드가 거기 들어 있다. */
const thrown = (status: number, body: string) =>
  new Error(`/api/sniper/7/stop?liquidate=true → ${status}: ${body}`)

const SNIPER_PY = join(__dirname, '../../../alpha-backend/app/api/routes/sniper.py')

describe('sniperStopSuccessView — 서버가 싣는 두 칸을 읽는다', () => {
  it('할 말이 없는 회는 종전 글자와 한 글자도 다르지 않다', () => {
    const v = sniperStopSuccessView({ liquidated: true, already_stopped: false, open_positions: [] })
    expect(v).toEqual({ stopped: true, kind: 'success', text: 'WILD_SNIPER 정지' })
  })

  it('옛 서버(칸이 아예 없다)·빈 응답도 종전 글자다 — 없는 칸을 지어내지 않는다', () => {
    expect(sniperStopSuccessView({}).text).toBe('WILD_SNIPER 정지')
    expect(sniperStopSuccessView(null).text).toBe('WILD_SNIPER 정지')
    expect(sniperStopSuccessView(undefined).kind).toBe('success')
  })

  it('이미 멈춰 있던 봇은 그 사실을 말한다 — 성공색으로 지나가지 않는다', () => {
    const v = sniperStopSuccessView({ already_stopped: true, open_positions: [] })
    expect(v.stopped).toBe(true)
    expect(v.kind).toBe('warn')
    expect(v.text).toContain('이미 멈춰 있었습니다')
  })

  it('거래소에 남은 포지션은 건수와 심볼을 그대로 적는다', () => {
    const v = sniperStopSuccessView({ open_positions: ['BTC/USDT', 'ETH/USDT'] })
    expect(v.kind).toBe('warn')
    expect(v.text).toContain('보유 포지션 2건')
    expect(v.text).toContain('BTC/USDT, ETH/USDT')
    expect(v.text).toContain('거래소에서 직접 확인')
  })

  it('셀 수 없는 칸은 아무 말도 안 한다(§178)', () => {
    expect(sniperStopSuccessView({ open_positions: 3 }).kind).toBe('success')
    expect(sniperStopSuccessView({ open_positions: ['', '   '] }).kind).toBe('success')
    expect(sniperStopSuccessView({ already_stopped: 'true' }).kind).toBe('success')
  })
})

describe('sniperStopFailView — 502 는 「정지 실패」가 아니다', () => {
  it('502 는 ⟪봇은 멈췄다⟫ 로 읽고 서버 문장을 접두사 없이 그대로 적는다', () => {
    const detail =
      '봇은 정지했지만 보유 포지션 2건을 청산하지 못했습니다 (BTC/USDT, ETH/USDT) — 거래소에서 직접 청산하세요.'
    const v = sniperStopFailView(thrown(502, JSON.stringify({ detail })))
    expect(v.stopped).toBe(true)
    expect(v.kind).toBe('warn')
    expect(v.text).toBe(detail)
    expect(v.text).not.toContain('정지 실패')
  })

  it('404(정지할 봇이 없다)는 종전 그대로 실패다 — 글자도 종전 꼴이다', () => {
    const detail = '정지할 WILD_SNIPER 봇이 없습니다 — 시작한 적이 없거나 서버가 재시작된 뒤입니다.'
    const v = sniperStopFailView(thrown(404, JSON.stringify({ detail })))
    expect(v.stopped).toBe(false)
    expect(v.kind).toBe('error')
    expect(v.text).toBe(`정지 실패: ${detail}`)
  })

  it('서버에 닿지도 못한 회는 실패다 — 상태코드가 없으면 봇이 멈췄다고 하지 않는다', () => {
    const v = sniperStopFailView(new Error('Failed to fetch'))
    expect(v.stopped).toBe(false)
    expect(v.kind).toBe('error')
    expect(v.text.startsWith('정지 실패: ')).toBe(true)
  })

  it('사유가 없는 회는 종전 기본 문구를 쓴다', () => {
    expect(sniperStopFailView(null).text).toBe(`정지 실패: ${SNIPER_STOP_FAIL_FALLBACK}`)
  })
})

describe('근거를 백엔드 소스에서 읽어 못박는다 — 서버가 바뀌면 여기가 빨강이다', () => {
  const src = readFileSync(SNIPER_PY, 'utf8')

  it('stop 라우트의 502 는 ⟪봇은 정지했지만 청산 실패⟫ 하나다', () => {
    expect(SNIPER_STOP_LIQUIDATE_FAIL_STATUS).toBe(502)
    expect(src).toContain('봇은 정지했지만 보유 포지션 ')
    // 그 502 는 `sniper_registry.stop()` 뒤에 올라온다 — 즉 봇은 이미 멈췄다.
    const stopIdx = src.indexOf('await sniper_registry.stop(')
    const raiseIdx = src.indexOf('봇은 정지했지만 보유 포지션 ')
    expect(stopIdx).toBeGreaterThan(0)
    expect(raiseIdx).toBeGreaterThan(stopIdx)
  })

  it('성공 본문이 싣는 두 칸이 그 이름 그대로 있다', () => {
    expect(src).toContain('"already_stopped": not was_running')
    expect(src).toContain('"open_positions": remaining')
  })
})

describe('화면이 이 한 벌을 실제로 부른다', () => {
  const panel = readFileSync(
    join(__dirname, '../components/trading/WildSniperPanel.tsx'), 'utf8',
  )

  it('[정지] 가 판정을 화면에서 짓지 않는다', () => {
    expect(panel).toContain('sniperStopSuccessView(res)')
    expect(panel).toContain('sniperStopFailView(e)')
    // 종전의 손박음 두 줄이 돌아오면 빨강이다.
    expect(panel).not.toContain("toastSuccess('WILD_SNIPER 정지')")
    expect(panel).not.toContain('정지 실패: ${apiErrorText(')
  })

  it('봇이 멈춘 회에는 화면을 다시 읽는다 — ⟪가동중⟫ 을 남겨 두지 않는다', () => {
    const body = panel.slice(panel.indexOf('const onStop'), panel.indexOf('if (!active) {'))
    const fail = body.slice(body.indexOf('sniperStopFailView(e)'))
    expect(fail).toContain('await poll()')
  })
})

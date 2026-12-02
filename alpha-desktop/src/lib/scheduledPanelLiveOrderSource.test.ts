// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (형제 `scheduledPanelVenueSource.test.ts` 머리말이 적어 둔 실측 그대로다).
/**
 * 전략패널 **등록 폼**이 「국내 선물·옵션은 주문이 전송되지 않는다」를 등록하기
 * **전에** 말하는지 소스로 못박는다. (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ — 2026-09-24)
 *
 * ★왜 필요했나(고치기 전 실측 · 추측 0건)★ `createScheduled` 를 부르는 PC 다섯 곳 중
 * 이 패널만 `liveOrderBlockedNotice` import 가 **0건**이었다. 그런데 이 폼은 국내
 * 선물·옵션을 일부러 받는다 — `isDeriv` 가 기본 사이즈를 1계약으로 잡고
 * `CHECKABLE_ASSET_CLASSES` 에도 두 자산군이 들어 있다. 그래서 고객은 등록을 끝내고
 * 목록 행의 `live_order_notice` 를 볼 때에야 주문이 안 나간다는 것을 알았다.
 *
 * ★왜 소스를 읽나★ `ScheduledStrategyPanel.tsx` 는 vitest 렌더 대상이 아니다.
 * 판정 자체는 `liveOrderBlockedNotice.test.ts` 가 이미 못박으므로, 여기서 잴 것은
 * **그 판정이 이 폼에 실제로 배선돼 있는가** 하나다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 블록을 못 가르면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`ScheduledStrategyPanel.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 등록 폼이 그려지는 곳 — 목록 행(`live_order_notice`)과 갈라 읽는다. */
const FORM = slice('{/* 등록 폼 */}', '{/* 만료 */}')

describe('전략패널 등록 폼 — 주문 미전송 고지', () => {
  it('판정을 화면에서 짓지 않는다 — `liveOrderBlockedNotice` 한 벌에서 뽑는다', () => {
    /* ★import 구문을 **글자 그대로** 적지 않는다★ `scripts/check_tracked_imports.py` 는
       추적 파일의 상대경로 import 를 전부 세는데, 시험 안에 적힌 이 한 줄도 **실제
       import 로 읽어** 「없는 경로」로 센다(`src/lib/` 기준이라 `../../lib/…` 는 저장소
       밖이다). 그래서 게이트가 8/9 로 빨갛게 남았다 — `licensePriceNotice.test.ts` 가
       같은 데 걸려 정규식으로 바꿔 둔 것과 같은 까닭이다. 여기서도 «꼴» 만 본다. */
    expect(SRC).toMatch(
      /import\s*\{\s*scheduledFormLiveOrderBlockedNotice\s*\}\s*from\s*'[^']*\/liveOrderBlockedNotice'/,
    )
    expect(SRC).toContain('const liveOrderBlocked = scheduledFormLiveOrderBlockedNotice(ac)')
  })

  it('등록에 실어 보내는 값과 **같은 값**으로 판정한다', () => {
    // 폼이 보내는 것은 `asset_class: ac` 다. 판정이 다른 값을 보면 화면이 말한 것과
    // 서버로 가는 것이 갈린다.
    expect(SRC).toContain('asset_class: ac,')
    expect(SRC).toContain('scheduledFormLiveOrderBlockedNotice(ac)')
  })

  it('등록 폼 안에서, 종목 입력보다 **위에** 편다', () => {
    expect(FORM).toContain('{liveOrderBlocked && (')
    expect(FORM).toContain('{liveOrderBlocked.mark} 주문 미전송')
    expect(FORM).toContain('{liveOrderBlocked.text}')
    const notice = FORM.indexOf('{liveOrderBlocked && (')
    const symbol = FORM.indexOf('{/* 종목 */}')
    expect(symbol).toBeGreaterThan(-1)
    expect(notice).toBeLessThan(symbol)
  })

  it('문구를 화면에 베껴 적지 않는다', () => {
    // 백엔드 `_LIVE_ORDER_ENABLED` 가 열리는 날 한 곳만 고치면 같이 조용해져야 한다.
    expect(SRC).not.toContain('국내 선물·옵션은 지금 주문이 증권사로 전송되지')
  })

  it('[등록] 을 막지 않는다 — 막는 것은 `deadActive` 뿐이다', () => {
    // 등록도 조건 감시·기록도 실제로 되는 일이다(§178 — 되는 일까지 막지 않는다).
    const submit = slice('const onSubmit = async () => {', 'const onCancel = async')
    expect(submit).toContain('const deadNow = deadInstanceNotice(active)')
    expect(submit).not.toContain('liveOrderBlocked')
  })
})
